import * as THREE from 'three/webgpu';
import { cameraPosition, mx_fractal_noise_float, time, builtinAOContext, unpackRGBToNormal, packNormalToRGB, mrt, normalView, textureSize, vec2, pass, sample, screenUV, color, fog, positionWorld, smoothstep, float, mix, normalWorldGeometry, dot, normalize, vec3, max, pow, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { moteGlow } from './fx-life.ts';
import type { Ambience, QualityPreset, Settings } from '../app/contracts.ts';

interface Mood { sun: number; sunI: number; az: number; el: number; zenith: number; horizon: number; glow: number; ground: number; hemi: number; fog: number; away: number; clouds: number; fogNear: number; fogFar: number; exposure: number; mist: number; motes: number; glowAt: number; glowK: number }
/** Le soleil d'aube vient du nord-nord-est : choix ROUGE pour que la lumière rase l'allée malgré les bâtiments. */
const MOODS: Record<Ambience, Mood> = {
  dawn: { sun: 0xffc27a, sunI: 5.2, az: 24, el: 25, zenith: 0x4f86b8, horizon: 0xf4d3a4, glow: 0xffb066, ground: 0x7a5238, hemi: 1.05, fog: 0xf0c48c, away: 0xb4bcc6, clouds: 0.5, fogNear: 90, fogFar: 1900, exposure: 1.0, mist: 0.34, motes: 1, glowAt: 1.5, glowK: 0.17 },
  noon: { sun: 0xfff0d6, sunI: 5.4, az: 165, el: 68, zenith: 0x2f77bd, horizon: 0xbfdcea, glow: 0xffffff, ground: 0x8a6a4c, hemi: 1.25, fog: 0xd2dfe0, away: 0xb9d2de, clouds: 0.65, fogNear: 200, fogFar: 2300, exposure: 0.92, mist: 0.1, motes: 0.12, glowAt: 3.4, glowK: 0.1 },
};
const PRESET: Record<QualityPreset, { ratio: number; shadow: number; post: boolean; samples: number; ao: boolean; pixels: number }> = {
  low: { ratio: 1, shadow: 1024, post: false, samples: 0, ao: false, pixels: 2.1e6 }, medium: { ratio: 1.25, shadow: 2048, post: true, samples: 0, ao: false, pixels: 3.7e6 }, high: { ratio: 1.75, shadow: 2048, post: true, samples: 4, ao: true, pixels: 3.7e6 },
};

const AO_FAR = 38; const CONTACT = 2;

export class Stage {
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight();
  readonly #hemi = new THREE.HemisphereLight();
  #sky: THREE.Mesh | null = null;
  #pipe: THREE.RenderPipeline | null = null;
  /** Passes et cibles de l'image finale, à libérer avec elle. */
  readonly #passes: { dispose(): void }[] = [];
  /** Caméra de la pré-passe d'occlusion : même vue, portée courte, pour ignorer la vallée. */
  readonly #close = new THREE.PerspectiveCamera(60, 1, 0.1, AO_FAR);
  /** Mettre à faux puis rappeler `rebuild` coupe l'occlusion ambiante. */
  ambientOcclusion = new URLSearchParams(location.search).get('ao') !== '0';
  /** Calque des objets qui portent une ombre de contact : sans la vallée ni les gradins du fond. */
  readonly #contact = new THREE.Layers(); #tick = 0; #occ = false;
  #scale = 1; #slow = 0; #fast = 0;
  readonly renderer: THREE.WebGPURenderer;
  readonly camera: THREE.PerspectiveCamera;
  #preset: QualityPreset = 'high'; #settings: Settings; #env: THREE.RenderTarget | null = null;
  ambience: Ambience = 'dawn'; #built = '';

  private constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, settings: Settings) {
    this.#contact.set(CONTACT); this.renderer = renderer; this.camera = camera; this.#settings = settings;
    const s = this.sun; s.castShadow = true; const c = s.shadow.camera; c.left = -23; c.right = 23; c.top = 23; c.bottom = -23; c.near = 10; c.far = 120;
    s.shadow.bias = -0.0005; s.shadow.normalBias = 0.035; s.shadow.radius = 2.5;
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
    this.rebuild(); this.#scale = 1; this.resize();
  }

  #glow: ReturnType<typeof bloom> | null = null;
  /** Halo : le seuil suit l'ambiance, pour que le sol clair de midi ne voile pas les joueurs. */
  #bloom(): void { const m = MOODS[this.ambience]; if (this.#glow) { this.#glow.strength.value = m.glowK; this.#glow.threshold.value = m.glowAt; } }
  /** Reconstruit la chaîne d'image du préréglage courant. */
  rebuild(): void {
    const p = PRESET[this.#preset]; this.#pipe?.dispose(); this.#pipe = null; this.#occ = false; this.#glow = null; for (const d of this.#passes.splice(0)) d.dispose();
    if (p.post) {
      const pipe = new THREE.RenderPipeline(this.renderer); const sc = pass(this.scene, this.camera, { samples: p.samples });
      this.#passes.push(sc);
      if (p.ao && this.ambientOcclusion) {
        // Occlusion de contact : elle n'assombrit que la lumière indirecte, jamais le soleil.
        const pre = pass(this.scene, this.#close); pre.transparent = false; pre.setLayers(this.#contact); pre.setResolutionScale(0.5); pre.setMRT(mrt({ output: packNormalToRGB(normalView) })); const nt = pre.getTextureNode('output'); nt.value.type = THREE.UnsignedByteType;
        const occ = ao(pre.getTextureNode('depth'), sample((q) => unpackRGBToNormal(nt.sample(q))), this.#close); occ.resolutionScale = 0.5; occ.radius.value = 0.9; occ.thickness.value = 1; occ.distanceExponent.value = 1.4; occ.scale.value = 1.8; occ.samples.value = 12;
        // Le bruit de la méthode se répète tous les 5 pixels : neuf lectures suffisent à l'effacer.
        const map = occ.getTextureNode(); const px = vec2(1).div(vec2(textureSize(map, 0))); const at = (x: number, y: number) => map.sample(screenUV.add(px.mul(vec2(x, y)))).r;
        const soft = at(0, 0).mul(2).add(at(1.6, 0)).add(at(-1.6, 0)).add(at(0, 1.6)).add(at(0, -1.6)).add(at(1.4, 1.4)).add(at(-1.4, 1.4)).add(at(1.4, -1.4)).add(at(-1.4, -1.4)).mul(0.1);
        sc.contextNode = builtinAOContext(soft); this.#passes.push(pre, occ); this.#occ = true; this.#tick = 0;
      }
      const col = sc.getTextureNode('output'); const glow = bloom(col, 0.16, 0.55, 1); this.#glow = glow; this.#bloom(); const lit = col.add(glow); this.#passes.push(glow);
      if (p.samples > 0) pipe.outputNode = lit;
      else { pipe.outputColorTransform = false; const aa = fxaa(renderOutput(lit)); pipe.outputNode = aa; const input = (aa as unknown as { textureNode: { dispose?(): void } }).textureNode; this.#passes.push(aa, { dispose: () => input.dispose?.() }); }
      this.#pipe = pipe;
    }
  }

  setAmbience(a: Ambience): void {
    if (this.#sky && this.ambience === a) return; this.ambience = a; const m = MOODS[a]; const az = (m.az * Math.PI) / 180; const el = (m.el * Math.PI) / 180;
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    this.sun.position.copy(d).multiplyScalar(60); this.sun.color.set(m.sun); this.sun.intensity = m.sunI;
    this.#hemi.color.set(m.zenith).lerp(new THREE.Color(m.horizon), 0.45); this.#hemi.groundColor.set(m.ground); this.#hemi.intensity = m.hemi;
    this.renderer.toneMappingExposure = m.exposure; moteGlow.value = m.motes; this.#bloom();
    this.#sky?.geometry.dispose(); (this.#sky?.material as THREE.Material | undefined)?.dispose(); if (this.#sky) this.scene.remove(this.#sky);
    const sm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const n = normalize(positionWorld); const up = max(n.y, 0); const s = max(dot(n, vec3(d.x, d.y, d.z)), 0);
    const base = mix(color(m.horizon), color(m.zenith), smoothstep(0, 0.55, pow(up, float(0.75))));
    // Voiles d'altitude, étirés par le vent et éclairés du côté du soleil.
    const q = n.xz.div(up.add(0.16)); const veil = mx_fractal_noise_float(vec3(q.x.mul(0.75).add(q.y.mul(0.2)).add(time.mul(0.004)), q.y.mul(2.1), 3.7), 4).mul(0.5).add(0.5);
    const cloud = smoothstep(0.5, 0.92, veil).mul(smoothstep(0.03, 0.22, up)).mul(m.clouds); const sky = mix(base, mix(color(m.horizon), color(0xffffff), 0.45).mul(pow(s, float(3)).mul(0.5).add(1.1)), cloud);
    sm.colorNode = sky.add(color(m.glow).mul(pow(s, float(7)).mul(0.42).add(pow(s, float(420)).mul(9))));
    this.#sky = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 20), sm); this.#sky.renderOrder = -10; this.#sky.frustumCulled = false;
    const only = new THREE.Scene(); only.add(this.#sky); const g = new THREE.Mesh(new THREE.CircleGeometry(1800, 24), new THREE.MeshBasicNodeMaterial({ color: m.ground })); g.rotation.x = -Math.PI / 2; g.position.y = -20; only.add(g);
    const pm = new THREE.PMREMGenerator(this.renderer); this.#env?.dispose(); this.#env = pm.fromScene(only, 0.02, 1, 2500); pm.dispose(); g.geometry.dispose(); g.material.dispose();
    this.scene.environment = this.#env.texture; this.scene.environmentIntensity = 0.42;
    this.scene.add(this.#sky);
    // Brouillard atmosphérique, plus dense au ras du sol à l'aube.
    const dist = positionWorld.sub(vec3(0, 0, 0)).length(); const far = smoothstep(m.fogNear, m.fogFar, dist);
    const low = smoothstep(26, 0, positionWorld.y).mul(smoothstep(28, 170, dist)).mul(m.mist);
    // La brume est dorée face au soleil et bleutée dans son dos.
    const face = dot(normalize(positionWorld.sub(cameraPosition)), vec3(d.x, d.y, d.z)).mul(0.5).add(0.5);
    this.scene.fogNode = fog(mix(color(m.away), color(m.fog), smoothstep(0.25, 0.92, face)), max(far, low).min(0.86)); void normalWorldGeometry;
  }

  resize(): void {
    const w = innerWidth; const h = innerHeight; const p = PRESET[this.#preset];
    // Plafond de pixels : 2560 x 1440 en natif, au-delà l'écran haute densité agrandit l'image.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, p.ratio, Math.sqrt(p.pixels / (w * h))) * this.#scale); this.renderer.setSize(w, h);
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
  /** Les corps et accessoires arrivent en cours de partie : le calque est revu de temps en temps. */
  #tag(o: THREE.Object3D): void { if (o.userData.distant || o.name.startsWith('FX_') || /macaw|maize|spout/i.test(o.name)) return;
    // Le peuple des gradins nord est loin et nombreux : le compter deux fois ne se verrait pas.
    const crowd = o as THREE.InstancedMesh; if (crowd.isInstancedMesh && crowd.boundingSphere && crowd.boundingSphere.center.z < -14) return;
    o.layers.enable(CONTACT); for (const c of o.children) this.#tag(c); }
  render(): void {
    if (this.#pipe && this.#occ && this.#tick++ % 40 === 0) for (const c of this.scene.children) if (!(c as THREE.Light).isLight) this.#tag(c);
    if (this.#pipe) { const c = this.#close; const s = this.camera; c.position.copy(s.position); c.quaternion.copy(s.quaternion); if (c.aspect !== s.aspect || c.fov !== s.fov) { c.aspect = s.aspect; c.fov = s.fov; c.updateProjectionMatrix(); } this.#pipe.render(); }
    else this.renderer.render(this.scene, this.camera);
  }
}
