import * as THREE from 'three/webgpu';
import type { Ambience, QualityPreset, Settings, StageLook } from '../app/contracts.ts';
import { CourtLight } from './fx-light.ts';
import { CLOSE, LOCAL, REMOTE, SunShadow } from './fx-shadow.ts';
import { moteGlow } from './fx-life.ts';
import { Post, live, still, veil } from './post.ts';
import { MOODS, Sky, air, haze, type Hour } from './sky.ts';
import { stepWind } from './wind.ts';

/** `pixels` : plafond affiché ; `inner` : pixels calculés au départ ; `start` : part de départ ; `most` : part la plus haute de la résolution affichée. */
interface Preset { post: boolean; ao: boolean; steps: number; pixels: number; inner: number; start: number; most: number }
const PRESET: Record<QualityPreset, Preset> = {
  low: { post: false, ao: false, steps: 0, pixels: 2.1e6, inner: 2.1e6, start: 1, most: 1 }, medium: { post: true, ao: true, steps: 10, pixels: 6e6, inner: 1.45e6, start: 0.7, most: 0.75 }, high: { post: true, ao: true, steps: 14, pixels: 8.3e6, inner: 2.75e6, start: 0.9, most: 1 },
};
const QUERY = new URLSearchParams(location.search);

export class Stage {
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight();
  readonly #hemi = new THREE.HemisphereLight(); readonly #court = new CourtLight(); readonly #shadow: SunShadow; readonly #sky = new Sky();
  #post: Post | null = null; #chain: Post | null = null;
  /** Mettre à faux puis rappeler `rebuild` coupe l'occlusion ambiante. */
  ambientOcclusion = QUERY.get('ao') !== '0';
  /** Avancement, 0 à 1, des préparations que la scène lance d'elle-même : de quoi faire vivre un écran de chargement. */
  onWarm: ((part: number) => void) | null = null;
  readonly #jobs: Promise<unknown>[] = [];
  readonly #doomed: WebGLProgram[] = []; #drop: ((p: WebGLProgram) => void) | null = null;
  /** À lever quand le jeu est en pause : l'image n'est plus refaite qu'une fois sur quatre. */
  idle = false;
  #tick = 0; #scale = 1; #slow = 0; #fast = 0; #wait = 3; #sinceUp = 99; #load = 0; #probe = false; #warming = false; #ready: Promise<void> | null = null; #fresh = 0; #count = 0; #remote = 0; readonly #seen = new WeakSet<THREE.Material>();
  #age = 0; #now = 0; readonly #known = new Map<THREE.Mesh, number>();
  readonly renderer: THREE.WebGPURenderer;
  readonly camera: THREE.PerspectiveCamera;
  #preset: QualityPreset = 'high'; #settings: Settings; #built = ''; #hour: Hour | null = null; #look: StageLook = {};
  ambience: Ambience = 'dawn';

  private constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, settings: Settings) {
    this.renderer = renderer; this.camera = camera; this.#settings = settings;
    const s = this.sun; s.castShadow = true; this.#shadow = new SunShadow(s, s.shadow); s.shadow.shadowNode = this.#shadow; s.shadow.autoUpdate = false;
    // WebGL 2 : three surveille chaque programme en cours de préparation. Le supprimer pendant ce temps (changement de lieu) laisserait l'attente sans fin.
    const gl = (renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl; if (gl) { const gone = new WeakSet<WebGLProgram>(); const ask = gl.getProgramParameter.bind(gl); const free = gl.deleteProgram.bind(gl); const asked = new WeakMap<WebGLProgram, number>();
      // Tant qu'une question « prêt ? » reste sans réponse, la suppression attend : la carte graphique la refuserait.
      const late = (p: WebGLProgram): void => { if (asked.has(p) && !gl.isContextLost() && !ask(p, 0x91b1)) setTimeout(() => { late(p); }, 400); else free(p); }; const drop = (p: WebGLProgram | null): void => { if (!p || gone.has(p)) return; gone.add(p); late(p); }; this.#drop = drop; gl.deleteProgram = (p) => { if (this.#warming && p) this.#doomed.push(p); else drop(p); };
      // Même cas côté three : l'objet a été libéré avant la fin, il n'y a plus rien à terminer.
      const back = renderer.backend as unknown as { get(o: object): { programGPU?: WebGLProgram }; _completeCompile(o: unknown, p: object): void }; const finish = back._completeCompile; back._completeCompile = (o, p) => { if (back.get(p).programGPU) finish.call(back, o, p); };
      // Demander « ce programme est-il prêt ? » attend la carte graphique. Pour cent programmes à chaque image, la page se bloquait : une réponse négative vaut 150 ms, et 3 ms de questions par image au plus.
      let turn = 0; let spent = 0;
      gl.getProgramParameter = (p: WebGLProgram, what: number): unknown => {
        if (gone.has(p)) return true; if (what !== 0x91b1) return ask(p, what); const t = performance.now(); if (t - turn > 14) { turn = t; spent = 0; } if (spent > 3 || t - (asked.get(p) ?? -1e3) < 150) return false;
        const ok: unknown = ask(p, what); spent += performance.now() - t; if (ok) asked.delete(p); else asked.set(p, t); return ok;
      }; }
    // Un programme demandé en pleine image bloque la page le temps de sa compilation (jusqu'à plusieurs secondes en WebGL 2). Il se prépare plutôt à côté : l'objet apparaît quelques images plus tard.
    // Les images calculées une seule fois (reflets du ciel) et la chaîne d'image hors préparation restent immédiates, sinon elles manqueraient.
    const maker = renderer.backend as unknown as { createRenderPipeline(o: { camera: THREE.Camera; object: THREE.Object3D & { isQuadMesh?: boolean } }, jobs: Promise<unknown>[] | null): void }; const make = maker.createRenderPipeline;
    maker.createRenderPipeline = (o, jobs) => {
      if (jobs || !(o.camera === this.camera || o.camera.userData.sun === true || this.#warming && o.object.isQuadMesh)) { make.call(maker, o, jobs); return; }
      const mine: Promise<unknown>[] = []; make.call(maker, o, mine); for (const j of mine) this.#jobs.push(j.then(() => { this.#shadow.refresh(); if (!this.#warming) this.#jobs.length = 0; }));
    };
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

  /** Applique le préréglage courant à la chaîne d'image, unique et gardée. Les cartes d'ombre, elles, vivent aussi longtemps que la scène. */
  rebuild(): void {
    const p = PRESET[this.#preset]; if (p.post) { const c = (this.#chain ??= new Post(this.renderer, this.scene, this.camera, this.#shadow)); c.u.steps.value = p.steps; this.#shadow.every = this.#preset === 'high' ? 2 : 3; c.u.ao.value = p.ao && this.ambientOcclusion ? 1 : 0; this.#post = c; } else { this.#post = null; this.#chain?.rest(); } if (this.#scale) this.#post?.detail(this.#scale); this.#tune();
  }

  /** Réglages momentanés d'une scène filmée : mise au point (mètres), flou 0 à 1, exposition (1 = normale), fondu au noir 0 à 1. Absents : normaux. */
  look(v: StageLook): void { const l = this.#look; l.focus = v.focus; l.blur = v.blur; l.exposure = v.exposure; l.fade = v.fade; l.portrait = v.portrait; this.#tune(); }
  #tune(): void {
    const m = MOODS[this.#hour ?? 'dawn']; const l = this.#look; const e = m.exposure * (l.exposure ?? 1); const fade = Math.min(1, Math.max(0, l.fade ?? 0)); this.renderer.toneMappingExposure = e * (1 - fade) * 1.25; const p = this.#post; if (!p) return;
    p.u.exposure.value = e; p.u.fade.value = fade; p.u.blur.value = Math.min(1, Math.max(0, l.blur ?? 0)); p.u.focus.value = Math.max(0.2, l.focus ?? 4); p.u.portrait.value = l.portrait ? 1 : 0; p.u.dusk.value = this.#hour === 'dusk' ? 1 : 0; p.halo(m.bloom, m.bloomAt);
  }

  setAmbience(a: Hour): void {
    const h = (QUERY.get('hour') as Hour | null) ?? a; if (this.#hour === h || !MOODS[h]) return; this.#hour = h; this.ambience = h === 'rise' ? 'dawn' : h as Ambience; const m = MOODS[h];
    this.#sky.set(m, this.scene, this.renderer); const d = air.sunDir.value; this.sun.position.copy(d).multiplyScalar(60); this.sun.color.set(m.sun); this.sun.intensity = m.sunI;
    this.#hemi.color.set(m.sky); this.#hemi.groundColor.set(m.ground); this.#hemi.intensity = m.hemi; this.#court.aim(d, m.sunI, m.hemi); moteGlow.value = m.motes; this.#shadow.refresh(); this.#tune();
  }

  resize(): void {
    const w = innerWidth; const h = innerHeight; const p = PRESET[this.#preset]; const ratio = Math.min(devicePixelRatio, p.post ? 2 : 1, Math.sqrt((p.pixels * (this.backend === 'WebGPU' ? 1 : 0.6)) / (w * h)));
    if (!this.#scale) this.#scale = Math.min(p.start, Math.max(0.5, Math.round(Math.sqrt((p.inner * (this.backend === 'WebGPU' ? 1 : 0.8)) / (w * h * ratio * ratio)) * 20) / 20));
    // Avec la chaîne d'image, l'affichage reste en résolution native et seul le calcul interne varie.
    this.renderer.setPixelRatio(p.post ? ratio : ratio * this.#scale); this.renderer.setSize(w, h); this.#post?.detail(this.#scale);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 78 : 60; this.camera.updateProjectionMatrix();
  }

  /** Résolution interne adaptative : baisse vite si l'image tarde, remonte par petits pas s'il y a de la marge, et retient les montées qui échouent. */
  adapt(dt: number): void {
    stepWind(dt);
    if (!this.#settings.dynamicResolution || document.hidden || this.idle) return; const p = PRESET[this.#preset];
    this.#slow = dt > 1 / 50 ? this.#slow + dt : Math.max(0, this.#slow - dt * 0.6); this.#fast = dt < 1 / 57 ? this.#fast + dt : 0; this.#sinceUp += dt;
    // Tant que la cadence tient, une carte graphique chargée ne coûte pas plus que 65 % de netteté ; en dessous, seulement si le jeu ralentit vraiment.
    if ((this.#slow > 0.35 && this.#scale > 0.5) || (this.#load > 15.5 && this.#scale > 0.66)) { if (this.#sinceUp < 4) this.#wait = Math.min(60, this.#wait * 2); this.#step(-0.05 - (this.#slow > 0.35 ? 0.05 : 0)); }
    else if (this.#fast > this.#wait && this.#scale < p.most && this.#load * ((this.#scale + 0.05) / this.#scale) ** 2 < 12.5) { this.#step(0.05); this.#sinceUp = 0; }
  }
  #step(d: number): void { this.#scale = Math.min(PRESET[this.#preset].most, Math.max(0.5, Math.round((this.#scale + d) * 20) / 20)); this.#slow = this.#fast = this.#load = 0; if (this.#post) this.#post.detail(this.#scale); else this.resize(); }
  /** Temps réel d'une image, relevé de temps en temps, sans attente. */
  #gauge(from: number): void {
    const q = (this.renderer.backend as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue; if (this.#probe || this.#tick % 12) return; this.#probe = true;
    void (q ? q.onSubmittedWorkDone() : this.#fence()).then(() => { const ms = performance.now() - from; this.#load = this.#load ? this.#load + (ms - this.#load) * 0.2 : ms; this.#probe = false; });
  }

  #fence(): Promise<void> {
    const g = (this.renderer.backend as unknown as { gl: WebGL2RenderingContext }).gl; const f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!f) return Promise.resolve(); g.flush();
    return new Promise((ok) => { const look = (): void => { if (g.isContextLost() || g.getSyncParameter(f, g.SYNC_STATUS) === g.SIGNALED) { g.deleteSync(f); ok(); } else setTimeout(look, 1); }; setTimeout(look, 1); });
  }

  get scale(): number { return this.#scale; }
  /** Range chaque objet dans le calque de sa carte d'ombre. La vallée projette aussi, dans une carte à part dessinée une seule fois. */
  #sort(o: THREE.Object3D, far: boolean): void {
    if ((o as THREE.Mesh).isMesh) this.#known.set(o as THREE.Mesh, this.#now);
    if (o.name.startsWith('FX_')) { if ((o as THREE.Mesh).isMesh && o.name !== 'FX_sky') this.#prepare((o as THREE.Mesh).material as THREE.Material, o); for (const c of o.children) this.#sort(c, far); return; } far ||= o.userData.distant === true;
    if ((o as THREE.Mesh).isMesh) { if (far) { if (o.userData.shade !== false) { if (!/ground/i.test(o.name)) o.castShadow = true; o.receiveShadow = true; } o.layers.enable(REMOTE); this.#remote++; } else o.layers.enable(o.userData.close === true ? CLOSE : LOCAL); this.#prepare((o as THREE.Mesh).material as THREE.Material, o); }
    for (const c of o.children) this.#sort(c, far);
  }
  /** Une fois par matière : netteté des textures vues de biais, et déplacement à l'écran de ce que la carte graphique anime. */
  #prepare(m: THREE.Material | THREE.Material[], o: THREE.Object3D): void {
    if (Array.isArray(m)) { for (const x of m) this.#prepare(x, o); return; } if (this.#seen.has(m)) return; this.#seen.add(m); this.#fresh++; const n = m as THREE.MeshStandardNodeMaterial;
    for (const t of [n.map, n.normalMap, n.roughnessMap]) if (t && t.anisotropy < 6) { t.anisotropy = 6; if (t.version > 0) t.needsUpdate = true; }
    // Face au soleil bas, l'enduit poli renvoyait un éclat blanc qui voilait joueurs et balle : le terrain reste mat.
    if (/^MAT_(court_|marker|stucco|trim)/.test(n.name) && n.roughnessNode) { n.roughnessNode = (n.roughnessNode as THREE.Node<'float'>).max(0.93); n.needsUpdate = true; }
    if (!n.isNodeMaterial || n.mrtNode) return; const body = (o as THREE.SkinnedMesh).isSkinnedMesh || !!(o as THREE.Mesh).morphTargetInfluences?.length || o.userData.moves === true;
    const move = n.transparent ? veil : body ? live : n.positionNode || (o as THREE.InstancedMesh).isInstancedMesh ? still : null; if (move) { n.mrtNode = move; n.needsUpdate = true; }
  }
  /** Libère la carte graphique de ce qui a quitté la scène depuis dix secondes (ancien lieu, ancienne qualité, corps d'un match fini). Tout se recrée seul si l'objet revient. Une géométrie `userData.shared` prête ses tampons à d'autres : son propriétaire la libère. */
  #sweep(): void {
    const old = performance.now() - 10000; const kept = new Set<THREE.BufferGeometry>(); for (const [o, t] of this.#known) if (t > old) kept.add(o.geometry);
    for (const [o, t] of this.#known) if (t <= old) { this.#known.delete(o); (o as THREE.Object3D<THREE.Object3DEventMap & { dispose: object }>).dispatchEvent({ type: 'dispose' }); if (!kept.has(o.geometry) && !o.geometry.userData.shared) o.geometry.dispose(); }
  }
  #arrange(): void { this.#now = performance.now(); if (this.#age++ % 15 === 14) this.#sweep(); const n = this.#remote; this.#remote = 0; for (const c of this.scene.children) if (!(c as THREE.Light).isLight) this.#sort(c, false); if (n !== this.#remote) this.#shadow.refresh(); }
  /** À attendre sous l'écran de chargement : prépare les programmes de tout ce qui est dans la scène, même hors champ, page réactive. L'image est figée pendant ce temps. */
  async warm(progress?: (part: number) => void): Promise<void> { while (this.#ready) await this.#ready; this.#ready = this.#compile(progress ?? this.onWarm); try { await this.#ready; } finally { this.#ready = null; } }
  async #compile(progress?: ((part: number) => void) | null): Promise<void> {
    this.#warming = true; const cull: THREE.Object3D[] = []; const hid: THREE.Object3D[] = []; const open = (on: boolean): void => { for (const o of cull) o.frustumCulled = !on; for (const o of hid) o.visible = on; };
    const all = (): void => { cull.length = hid.length = 0; this.scene.traverse((o) => { if (o.frustumCulled) cull.push(o); if (!o.visible && !((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).geometry.getAttribute('position'))) hid.push(o); }); open(true); };
    try {
      // Le décor continue d'arriver pendant l'attente : on recommence tant qu'il apporte des matières, sinon elles seraient préparées d'un bloc, page figée.
      let turn = 0; do { this.#arrange(); this.#fresh = 0; all(); const job = this.#post ? this.#post.warm(progress) : this.renderer.compileAsync(this.scene, this.camera); open(false); await job; this.#arrange(); } while (this.#fresh > 0 && ++turn < 5);
      // Une image complète, tout visible, pour les ombres et la chaîne d'image ; la vraie image la recouvre aussitôt.
      turn = 0; this.#jobs.length = 0; do { await Promise.all(this.#jobs.splice(0)); this.#shadow.refresh(); all(); this.#draw(); open(false); } while (this.#jobs.length && ++turn < 6);
      this.#shadow.refresh(); this.#draw(); } finally { this.#warming = false; for (const p of this.#doomed.splice(0)) this.#drop?.(p); this.#fresh = this.#tick = 0; }
  }
  #draw(): void { this.#shadow.follow(this.camera, air.sunDir.value, this.#look.focus ?? 6.2); if (this.#post) this.#post.render(); else this.renderer.render(this.scene, this.camera); }
  render(): void {
    if (this.#warming) return; let many = 0; for (const c of this.scene.children) many += 1 + c.children.length; if (many !== this.#count) { this.#count = many; this.#tick = 0; }
    if (this.idle && this.#tick % 4) { this.#tick++; return; } const from = performance.now();
    if (this.#tick++ % 20 === 0) { this.#arrange(); this.#fresh = 0; }
    this.#draw(); this.#gauge(from);
  }
}
