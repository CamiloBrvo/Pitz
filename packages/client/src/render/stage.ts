import * as THREE from 'three/webgpu';
import type { Ambience, QualityPreset, Settings, StageLook } from '../app/contracts.ts';
import { CourtLight } from './fx-light.ts';
import { LOCAL, REMOTE, SunShadow } from './fx-shadow.ts';
import { moteGlow } from './fx-life.ts';
import { Post, live, still, veil } from './post.ts';
import { MOODS, Sky, air, haze, type Hour } from './sky.ts';
import { stepWind } from './wind.ts';

/** `pixels` : plafond affiché ; `inner` : pixels calculés au départ ; `most` : part la plus haute de la résolution affichée. */
interface Preset { post: boolean; ao: boolean; steps: number; pixels: number; inner: number; most: number }
const PRESET: Record<QualityPreset, Preset> = {
  low: { post: false, ao: false, steps: 0, pixels: 2.1e6, inner: 2.1e6, most: 1 }, medium: { post: true, ao: true, steps: 12, pixels: 6e6, inner: 1.2e6, most: 0.8 }, high: { post: true, ao: true, steps: 20, pixels: 8.3e6, inner: 1.7e6, most: 1 },
};
const QUERY = new URLSearchParams(location.search);

export class Stage {
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight();
  readonly #hemi = new THREE.HemisphereLight(); readonly #court = new CourtLight(); readonly #shadow: SunShadow; readonly #sky = new Sky();
  #post: Post | null = null;
  /** Mettre à faux puis rappeler `rebuild` coupe l'occlusion ambiante. */
  ambientOcclusion = QUERY.get('ao') !== '0';
  /** À lever quand le jeu est en pause : l'image n'est plus refaite qu'une fois sur quatre. */
  idle = false;
  #tick = 0; #scale = 1; #slow = 0; #fast = 0; #wait = 3; #sinceUp = 99; #load = 0; #probe = false; #warming = false; #ready: Promise<void> | null = null; #fresh = 0; #count = 0; #remote = 0; readonly #seen = new WeakSet<THREE.Material>();
  readonly renderer: THREE.WebGPURenderer;
  readonly camera: THREE.PerspectiveCamera;
  #preset: QualityPreset = 'high'; #settings: Settings; #built = ''; #hour: Hour | null = null; #look: StageLook = {};
  ambience: Ambience = 'dawn';

  private constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, settings: Settings) {
    this.renderer = renderer; this.camera = camera; this.#settings = settings;
    const s = this.sun; s.castShadow = true; this.#shadow = new SunShadow(s, s.shadow); s.shadow.shadowNode = this.#shadow; s.shadow.autoUpdate = false;
    this.scene.fogNode = haze(); this.scene.add(s, s.target, this.#hemi, this.#court);
  }

  static async create(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, settings: Settings): Promise<Stage> {
    const force = settings.renderer === 'webgl' || QUERY.has('webgl');
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: force, powerPreference: 'high-performance' });
    await renderer.init();
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    const st = new Stage(renderer, camera, settings); st.apply(settings); st.setAmbience('dawn');
    return st;
  }

  get backend(): string { return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; }

  apply(s: Settings): void {
    this.#settings = s; if (this.#built === s.quality) return; this.#built = s.quality; this.#preset = s.quality;
    this.rebuild(); this.#scale = 0; this.resize();
  }

  /** Reconstruit la chaîne d'image du préréglage courant. Les cartes d'ombre, elles, vivent aussi longtemps que la scène. */
  rebuild(): void {
    const p = PRESET[this.#preset]; this.#post?.dispose(); this.#post = p.post ? new Post(this.renderer, this.scene, this.camera, this.#shadow, { steps: p.steps, ao: p.ao && this.ambientOcclusion }) : null; if (this.#scale) this.#post?.detail(this.#scale); this.#tune();
  }

  /** Réglages momentanés d'une scène filmée : mise au point (mètres), flou 0 à 1, exposition (1 = normale), fondu au noir 0 à 1. Absents : normaux. */
  look(v: StageLook): void { const l = this.#look; l.focus = v.focus; l.blur = v.blur; l.exposure = v.exposure; l.fade = v.fade; this.#tune(); }
  #tune(): void {
    const m = MOODS[this.#hour ?? 'dawn']; const l = this.#look; const e = m.exposure * (l.exposure ?? 1); const fade = Math.min(1, Math.max(0, l.fade ?? 0)); this.renderer.toneMappingExposure = e * (1 - fade) * 1.25; const p = this.#post; if (!p) return;
    p.u.exposure.value = e; p.u.fade.value = fade; p.u.blur.value = Math.min(1, Math.max(0, l.blur ?? 0)); p.u.focus.value = Math.max(0.2, l.focus ?? 4); p.u.dusk.value = this.#hour === 'dusk' ? 1 : 0; p.halo(m.bloom, m.bloomAt);
  }

  setAmbience(a: Hour): void {
    const h = (QUERY.get('hour') as Hour | null) ?? a; if (this.#hour === h || !MOODS[h]) return; this.#hour = h; this.ambience = h as Ambience; const m = MOODS[h];
    this.#sky.set(m, this.scene, this.renderer); const d = air.sunDir.value; this.sun.position.copy(d).multiplyScalar(60); this.sun.color.set(m.sun); this.sun.intensity = m.sunI;
    this.#hemi.color.set(m.sky); this.#hemi.groundColor.set(m.ground); this.#hemi.intensity = m.hemi; this.#court.aim(d, m.sunI, m.hemi); moteGlow.value = m.motes; this.#shadow.refresh(); this.#tune();
  }

  resize(): void {
    const w = innerWidth; const h = innerHeight; const p = PRESET[this.#preset]; const ratio = Math.min(devicePixelRatio, p.post ? 2 : 1, Math.sqrt(p.pixels / (w * h)));
    if (!this.#scale) this.#scale = Math.min(p.most, Math.max(0.5, Math.round(Math.sqrt(p.inner / (w * h * ratio * ratio)) * 20) / 20));
    // Avec la chaîne d'image, l'affichage reste en résolution native et seul le calcul interne varie.
    this.renderer.setPixelRatio(p.post ? ratio : ratio * this.#scale); this.renderer.setSize(w, h); this.#post?.detail(this.#scale);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 78 : 60; this.camera.updateProjectionMatrix();
  }

  /** Résolution interne adaptative : baisse vite si l'image tarde, remonte par petits pas s'il y a de la marge, et retient les montées qui échouent. */
  adapt(dt: number): void {
    stepWind(dt);
    if (!this.#settings.dynamicResolution || document.hidden || this.idle) return; const p = PRESET[this.#preset];
    this.#slow = dt > 1 / 50 ? this.#slow + dt : Math.max(0, this.#slow - dt * 0.6); this.#fast = dt < 1 / 57 ? this.#fast + dt : 0; this.#sinceUp += dt;
    if ((this.#slow > 0.35 || this.#load > 15.5) && this.#scale > 0.5) { if (this.#sinceUp < 4) this.#wait = Math.min(60, this.#wait * 2); this.#step(-0.05 - (this.#slow > 0.35 ? 0.05 : 0)); }
    else if (this.#fast > this.#wait && this.#scale < p.most && this.#load * ((this.#scale + 0.05) / this.#scale) ** 2 < 12.5) { this.#step(0.05); this.#sinceUp = 0; }
  }
  #step(d: number): void { this.#scale = Math.min(PRESET[this.#preset].most, Math.max(0.5, Math.round((this.#scale + d) * 20) / 20)); this.#slow = this.#fast = this.#load = 0; if (this.#post) this.#post.detail(this.#scale); else this.resize(); }
  /** Temps réel d'une image, relevé de temps en temps en WebGPU ; en WebGL 2, seul le rythme d'affichage renseigne. */
  #gauge(from: number): void {
    const q = (this.renderer.backend as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue; if (!q || this.#probe || this.#tick % 12) return; this.#probe = true;
    void q.onSubmittedWorkDone().then(() => { const ms = performance.now() - from; this.#load = this.#load ? this.#load + (ms - this.#load) * 0.2 : ms; this.#probe = false; });
  }

  get scale(): number { return this.#scale; }
  /** Range chaque objet dans le calque de sa carte d'ombre. La vallée projette aussi, dans une carte à part dessinée une seule fois. */
  #sort(o: THREE.Object3D, far: boolean): void {
    if (o.name.startsWith('FX_')) { if ((o as THREE.Mesh).isMesh && o.name !== 'FX_sky') this.#prepare((o as THREE.Mesh).material as THREE.Material, o); for (const c of o.children) this.#sort(c, far); return; } far ||= o.userData.distant === true;
    if ((o as THREE.Mesh).isMesh) { if (far) { if (o.userData.shade !== false) { if (!/ground/i.test(o.name)) o.castShadow = true; o.receiveShadow = true; } o.layers.enable(REMOTE); this.#remote++; } else o.layers.enable(LOCAL); this.#prepare((o as THREE.Mesh).material as THREE.Material, o); }
    for (const c of o.children) this.#sort(c, far);
  }
  /** Une fois par matière : netteté des textures vues de biais, et déplacement à l'écran de ce que la carte graphique anime. */
  #prepare(m: THREE.Material | THREE.Material[], o: THREE.Object3D): void {
    if (Array.isArray(m)) { for (const x of m) this.#prepare(x, o); return; } if (this.#seen.has(m)) return; this.#seen.add(m); this.#fresh++; const n = m as THREE.MeshStandardNodeMaterial;
    for (const t of [n.map, n.normalMap, n.roughnessMap]) if (t && t.anisotropy < 12) { t.anisotropy = 12; if (t.version > 0) t.needsUpdate = true; }
    if (!n.isNodeMaterial || n.mrtNode) return; const body = (o as THREE.SkinnedMesh).isSkinnedMesh || !!(o as THREE.Mesh).morphTargetInfluences?.length || o.userData.moves === true;
    const move = n.transparent ? veil : body ? live : n.positionNode || (o as THREE.InstancedMesh).isInstancedMesh ? still : null; if (move) { n.mrtNode = move; n.needsUpdate = true; }
  }
  #arrange(): void { const n = this.#remote; this.#remote = 0; for (const c of this.scene.children) if (!(c as THREE.Light).isLight) this.#sort(c, false); if (n !== this.#remote) this.#shadow.refresh(); }
  /** À attendre sous l'écran de chargement : prépare les programmes de tout ce qui est dans la scène, même hors champ, page réactive. L'image est figée pendant ce temps. */
  async warm(): Promise<void> { while (this.#ready) await this.#ready; this.#ready = this.#compile(); try { await this.#ready; } finally { this.#ready = null; } }
  async #compile(): Promise<void> {
    this.#warming = true; const cull: THREE.Object3D[] = []; const hid: THREE.Object3D[] = [];
    try { this.#arrange(); this.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; cull.push(o); } if (!o.visible) { o.visible = true; hid.push(o); } }); const open = (on: boolean): void => { for (const o of cull) o.frustumCulled = !on; for (const o of hid) o.visible = on; };
      const job = this.#post ? this.#post.warm() : this.renderer.compileAsync(this.scene, this.camera); open(false); await job;
      // Une image complète, tout visible, pour les ombres et la chaîne d'image ; la vraie image la recouvre aussitôt.
      open(true); this.#draw(); open(false); this.#shadow.refresh(); this.#draw(); } finally { this.#warming = false; this.#fresh = this.#tick = 0; }
  }
  #draw(): void { this.#shadow.follow(this.camera, air.sunDir.value, this.#look.focus ?? 6.2); if (this.#post) this.#post.render(); else this.renderer.render(this.scene, this.camera); }
  render(): void {
    if (this.#warming) return; let many = 0; for (const c of this.scene.children) many += 1 + c.children.length; if (many !== this.#count) { this.#count = many; this.#tick = 0; }
    if (this.idle && this.#tick % 4) { this.#tick++; return; } const from = performance.now();
    if (this.#tick++ % 20 === 0) { this.#arrange(); if (this.#fresh > 5) { void this.warm(); return; } this.#fresh = 0; }
    this.#draw(); this.#gauge(from);
  }
}
