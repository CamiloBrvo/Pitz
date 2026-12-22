import * as THREE from 'three/webgpu';
import { pass, color, fog, positionWorld, smoothstep, float, mix, normalWorldGeometry, dot, normalize, vec3, max, pow, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import type { Ambience, QualityPreset, Settings } from '../app/contracts.ts';

interface Mood { sun: number; sunI: number; az: number; el: number; zenith: number; horizon: number; glow: number; ground: number; hemi: number; fog: number; fogNear: number; fogFar: number; exposure: number; mist: number }
/** Le soleil d'aube vient du nord-nord-est : choix ROUGE pour que la lumière rase l'allée malgré les bâtiments. */
const MOODS: Record<Ambience, Mood> = {
  dawn: { sun: 0xffc27a, sunI: 5.2, az: 24, el: 25, zenith: 0x4f86b8, horizon: 0xf4d3a4, glow: 0xffb066, ground: 0x7a5238, hemi: 1.05, fog: 0xe9c79c, fogNear: 90, fogFar: 1900, exposure: 1.0, mist: 0.34 },
  noon: { sun: 0xfff0d6, sunI: 5.4, az: 165, el: 68, zenith: 0x2f77bd, horizon: 0xbfdcea, glow: 0xffffff, ground: 0x8a6a4c, hemi: 1.25, fog: 0xc6dbe2, fogNear: 200, fogFar: 2300, exposure: 0.92, mist: 0.1 },
};
const PRESET: Record<QualityPreset, { ratio: number; shadow: number; post: boolean; samples: number }> = {
  low: { ratio: 1, shadow: 1024, post: false, samples: 0 }, medium: { ratio: 1.25, shadow: 2048, post: true, samples: 0 }, high: { ratio: 1.75, shadow: 2048, post: true, samples: 4 },
};

export class Stage {
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight();
  readonly #hemi = new THREE.HemisphereLight();
  #sky: THREE.Mesh | null = null;
  #pipe: THREE.RenderPipeline | null = null;
  #scale = 1; #slow = 0; #fast = 0;
  readonly renderer: THREE.WebGPURenderer;
  readonly camera: THREE.PerspectiveCamera;
  #preset: QualityPreset = 'high'; #settings: Settings; #env: THREE.RenderTarget | null = null;
  ambience: Ambience = 'dawn'; #built = '';

  private constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, settings: Settings) {
    this.renderer = renderer; this.camera = camera; this.#settings = settings;
    const s = this.sun; s.castShadow = true; const c = s.shadow.camera; c.left = -23; c.right = 23; c.top = 23; c.bottom = -23; c.near = 10; c.far = 120;
    s.shadow.bias = -0.0004; s.shadow.normalBias = 0.03; s.shadow.radius = 2.5;
    this.scene.add(s, s.target, this.#hemi);
  }

  static async create(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, settings: Settings): Promise<Stage> {
    const force = settings.renderer === 'webgl' || new URLSearchParams(location.search).has('webgl');
    const samples = PRESET[settings.quality].samples;
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: samples > 0 && !PRESET[settings.quality].post, forceWebGL: force, powerPreference: 'high-performance' });
    await renderer.init();
    renderer.toneMapping = THREE.AgXToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    const st = new Stage(renderer, camera, settings); st.apply(settings); st.setAmbience('dawn');
    return st;
  }

  get backend(): string { return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; }

  apply(s: Settings): void {
    this.#settings = s; if (this.#built === s.quality) return; this.#built = s.quality; this.#preset = s.quality; const p = PRESET[s.quality];
    this.sun.shadow.mapSize.set(p.shadow, p.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.#pipe?.dispose(); this.#pipe = null;
    if (p.post) {
      const pipe = new THREE.RenderPipeline(this.renderer); const sc = pass(this.scene, this.camera, { samples: p.samples });
      const col = sc.getTextureNode('output'); const lit = col.add(bloom(col, 0.16, 0.55, 0.95));
      if (p.samples > 0) pipe.outputNode = lit;
      else { pipe.outputColorTransform = false; pipe.outputNode = fxaa(renderOutput(lit)); }
      this.#pipe = pipe;
    }
    this.#scale = 1; this.resize();
  }

  setAmbience(a: Ambience): void {
    this.ambience = a; const m = MOODS[a]; const az = (m.az * Math.PI) / 180; const el = (m.el * Math.PI) / 180;
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    this.sun.position.copy(d).multiplyScalar(60); this.sun.color.set(m.sun); this.sun.intensity = m.sunI;
    this.#hemi.color.set(m.zenith).lerp(new THREE.Color(m.horizon), 0.45); this.#hemi.groundColor.set(m.ground); this.#hemi.intensity = m.hemi;
    this.renderer.toneMappingExposure = m.exposure;
    this.#sky?.geometry.dispose(); (this.#sky?.material as THREE.Material | undefined)?.dispose(); if (this.#sky) this.scene.remove(this.#sky);
    const sm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const n = normalize(positionWorld); const up = max(n.y, 0); const s = max(dot(n, vec3(d.x, d.y, d.z)), 0);
    const base = mix(color(m.horizon), color(m.zenith), smoothstep(0, 0.55, pow(up, float(0.75))));
    sm.colorNode = base.add(color(m.glow).mul(pow(s, float(7)).mul(0.42).add(pow(s, float(420)).mul(9))));
    this.#sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 20), sm); this.#sky.renderOrder = -10; this.#sky.frustumCulled = false;
    const only = new THREE.Scene(); only.add(this.#sky); const g = new THREE.Mesh(new THREE.CircleGeometry(1800, 24), new THREE.MeshBasicNodeMaterial({ color: m.ground })); g.rotation.x = -Math.PI / 2; g.position.y = -20; only.add(g);
    const pm = new THREE.PMREMGenerator(this.renderer); this.#env?.dispose(); this.#env = pm.fromScene(only, 0.02, 1, 2500); pm.dispose();
    this.scene.environment = this.#env.texture; this.scene.environmentIntensity = 0.42;
    this.scene.add(this.#sky);
    // Brouillard atmosphérique, plus dense au ras du sol à l'aube.
    const dist = positionWorld.sub(vec3(0, 0, 0)).length(); const far = smoothstep(m.fogNear, m.fogFar, dist);
    const low = smoothstep(26, 0, positionWorld.y).mul(smoothstep(28, 170, dist)).mul(m.mist);
    this.scene.fogNode = fog(color(m.fog), max(far, low).min(0.86)); void normalWorldGeometry;
  }

  resize(): void {
    const w = innerWidth; const h = innerHeight; const p = PRESET[this.#preset];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, p.ratio) * this.#scale); this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 78 : 60; this.camera.updateProjectionMatrix();
  }

  /** Baisse la résolution si l'image tarde, la remonte si elle est à l'aise. */
  adapt(dt: number): void {
    if (!this.#settings.dynamicResolution || document.hidden) return;
    this.#slow = dt > 1 / 48 ? this.#slow + dt : Math.max(0, this.#slow - dt); this.#fast = dt < 1 / 57 ? this.#fast + dt : 0;
    if (this.#slow > 1.2 && this.#scale > 0.55) { this.#scale = Math.max(0.55, this.#scale - 0.12); this.#slow = 0; this.#fast = 0; this.resize(); }
    else if (this.#fast > 9 && this.#scale < 1) { this.#scale = Math.min(1, this.#scale + 0.08); this.#fast = 0; this.resize(); }
  }

  get scale(): number { return this.#scale; }
  render(): void { if (this.#pipe) this.#pipe.render(); else this.renderer.render(this.scene, this.camera); }
}
