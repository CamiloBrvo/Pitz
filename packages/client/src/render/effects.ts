import * as THREE from 'three/webgpu';
import { atan, attribute, color, cos, float, instanceIndex, length, max, mix, normalView, positionViewDirection, sin, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl';
import { ALLEY_X, ALLEY_Z, MACAWS, SLOPE_ANGLE, SLOPE_X, slopeHeight } from '@pitz/game-core';
import { hits, steps } from './actors.ts';
import { gltf } from './characters.ts';
import { TORCH } from './fx-shadow.ts';
import { carry } from './performance.ts';
import { DT, PHYSICS, Path, halfAt, type GameSessionLike } from './session-like.ts';
import type { Settings } from '../app/contracts.ts';

const N = 260; const CHIPS = 48;
/** Prochain point de chute prévu, lu par la caméra. Une seule partie à la fois. */
export const landing = { x: 0, z: 0, t: 0, known: false };

/** Poussière : un seul maillage instancié, tableau circulaire. */
class Dust {
  readonly mesh: THREE.InstancedMesh;
  readonly #vel = new Float32Array(N * 3); readonly #pos = new Float32Array(N * 3); readonly #age = new Float32Array(N).fill(9); readonly #life = new Float32Array(N).fill(1); readonly #size = new Float32Array(N);
  readonly #fade: THREE.InstancedBufferAttribute; readonly #tint: THREE.InstancedBufferAttribute; readonly #tone: THREE.InstancedBufferAttribute;
  readonly chips = new Chips();
  #n = 0; readonly #m = new THREE.Matrix4(); readonly #s = new THREE.Vector3(); readonly #p = new THREE.Vector3();
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1);
    this.#fade = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); this.#fade.setUsage(THREE.DynamicDrawUsage); g.setAttribute('fade', this.#fade);
    this.#tint = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); this.#tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tint', this.#tint);
    this.#tone = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); this.#tone.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tone', this.#tone);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const d = length(uv().sub(0.5)).mul(2);
    const gold = attribute<'float'>('tint', 'float');
    // Bouffée de stuc : contour bosselé, dessus au soleil, dessous dans l'ombre. Sans cela, elle se confond avec le sol. Rouge sur les pentes peintes. Éclat doré net pour une frappe parfaite.
    const at = uv().sub(0.5); const an = atan(at.y, at.x); const seed = float(instanceIndex).mul(2.399); const bump = sin(an.mul(3).add(seed)).mul(0.13).add(sin(an.mul(5).sub(seed.mul(1.7))).mul(0.08)); const e = mix(d.add(bump), d, gold); const lit = smoothstep(-0.32, 0.3, at.y.add(at.x.mul(0.35)).add(sin(an.mul(4).add(seed)).mul(0.05)));
    const stucco = mix(color(0x9a7f5a), color(0xf2e4c6), lit); const paint = mix(color(0x9a5a40), color(0xf0cdb0), lit); const tone = attribute<'float'>('tone', 'float');
    m.colorNode = mix(mix(stucco, paint, tone), color(0xff9a1f).mul(1.5), gold); m.opacityNode = smoothstep(0.98, mix(float(0.18), float(0.65), gold), e).mul(attribute<'float'>('fade', 'float')).mul(mix(float(0.5), float(0.95), gold));
    this.mesh = new THREE.InstancedMesh(g, m, N); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.#s.setScalar(0); for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, this.#m.makeScale(0, 0, 0));
  }
  burst(x: number, y: number, z: number, n: number, speed: number, size: number, gold = 0): void {
    // Choc au sol ou sur une pente : la poussière part à ras de la surface, et le stuc s'écaille si le coup est fort.
    const ax = Math.abs(x); const slope = ax > ALLEY_X && ax < SLOPE_X && Math.abs(z) < ALLEY_Z; const flat = gold === 0 && (y < 0.12 || slope); const tone = slope ? 1 : 0; if (flat && n >= 9 && speed > 0.8) this.chips.throw(x, y, z, Math.min(9, 2 + Math.round((n - 8) * 0.5)), 1.1 + speed * 0.8, slope ? -Math.sign(x) : 0, tone);
    // Sur la peinture rouge, une bouffée ordinaire disparaît.
    if (flat && slope) { n = Math.round(n * 1.7); size *= 1.35; }
    for (let i = 0; i < n; i++) {
      const k = this.#n; this.#n = (k + 1) % N; const a = Math.random() * 6.283; const r = speed * (0.3 + Math.random() * 0.7); const j = k * 3;
      const o = flat ? size * 0.35 : 0; this.#pos[j] = x + Math.cos(a) * o; this.#pos[j + 1] = y; this.#pos[j + 2] = z + Math.sin(a) * o; this.#tone.array[k] = tone;
      this.#vel[j] = Math.cos(a) * r; this.#vel[j + 1] = Math.random() * speed * (flat ? 0.32 : 0.55); this.#vel[j + 2] = Math.sin(a) * r;
      this.#age[k] = 0; this.#life[k] = 0.45 + Math.random() * 0.75; this.#size[k] = size * (0.6 + Math.random() * 0.8); this.#tint.array[k] = gold; if (gold > 0) { this.#life[k] *= 0.6; this.#vel[j + 1] = (Math.random() - 0.3) * speed; }
    }
  }
  update(dt: number, cam: THREE.Camera): void {
    const drag = Math.exp(-3.4 * dt);
    for (let i = 0; i < N; i++) {
      const u = (this.#age[i] += dt) / this.#life[i]; const j = i * 3;
      if (u >= 1) { if (this.#fade.array[i] !== 0) { this.#fade.array[i] = 0; this.mesh.setMatrixAt(i, this.#m.makeScale(0, 0, 0)); } continue; }
      for (let c = 0; c < 3; c++) { this.#vel[j + c] *= drag; this.#pos[j + c] += this.#vel[j + c] * dt; }
      this.#fade.array[i] = (1 - u) * (1 - u); this.#s.setScalar(this.#size[i] * (this.#tint.array[i] > 0 ? 1.1 - u * 0.7 : 0.5 + u * 1.7));
      this.mesh.setMatrixAt(i, this.#m.compose(this.#p.fromArray(this.#pos, j), cam.quaternion, this.#s));
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.#fade.needsUpdate = true; this.#tint.needsUpdate = true; this.#tone.needsUpdate = true; this.chips.update(dt);
  }
}

/** Écailles de stuc arrachées par la balle : peu nombreuses, minuscules, vite retombées. Un seul maillage, toujours présent. */
class Chips {
  readonly mesh: THREE.InstancedMesh; readonly #v = new Float32Array(CHIPS * 3); readonly #p = new Float32Array(CHIPS * 3); readonly #age = new Float32Array(CHIPS).fill(9); readonly #size = new Float32Array(CHIPS); readonly #low = new Float32Array(CHIPS); #n = 0;
  readonly #m = new THREE.Matrix4(); readonly #q = new THREE.Quaternion(); readonly #ax = new THREE.Vector3(); readonly #at = new THREE.Vector3(); readonly #s = new THREE.Vector3(); readonly #c = [new THREE.Color(0xe2cfa6), new THREE.Color(0xb5553a)] as const;
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true }), CHIPS); this.mesh.name = 'FX_ecailles'; this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.#m.makeScale(0, 0, 0); for (let i = 0; i < CHIPS; i++) { this.mesh.setMatrixAt(i, this.#m); this.mesh.setColorAt(i, this.#c[0]); } this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }
  throw(x: number, y: number, z: number, n: number, speed: number, side: number, tone: number): void {
    for (let i = 0; i < n; i++) {
      const k = this.#n; this.#n = (k + 1) % CHIPS; const j = k * 3; const a = Math.random() * 6.283; const h = speed * (0.35 + Math.random() * 0.65); this.#p[j] = x; this.#p[j + 1] = y; this.#p[j + 2] = z; this.#v[j] = Math.cos(a) * h + side * speed * 0.6; this.#v[j + 1] = speed * (0.6 + Math.random() * 0.9); this.#v[j + 2] = Math.sin(a) * h;
      this.#age[k] = 0; this.#size[k] = 0.007 + Math.random() * 0.013; this.#low[k] = 0; this.mesh.setColorAt(k, this.#c[tone === 1 && Math.random() < 0.6 ? 1 : 0]);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number): void {
    let any = false;
    for (let i = 0; i < CHIPS; i++) {
      if (this.#age[i] >= 1) { if (this.#low[i] >= 0) { this.#low[i] = -1; this.mesh.setMatrixAt(i, this.#m.makeScale(0, 0, 0)); any = true; } continue; } any = true;
      const u = (this.#age[i] += dt / 0.9); const j = i * 3; this.#v[j + 1] -= 9.8 * dt; for (let c = 0; c < 3; c++) this.#p[j + c] += this.#v[j + c] * dt;
      const ax = Math.abs(this.#p[j]); const g = 0.008 + (ax > ALLEY_X && Math.abs(this.#p[j + 2]) < ALLEY_Z ? slopeHeight(Math.min(ax, SLOPE_X)) : 0); if (this.#p[j + 1] < g) { this.#p[j + 1] = g; this.#v[j + 1] *= -0.32; this.#v[j] *= 0.5; this.#v[j + 2] *= 0.5; }
      const s = this.#size[i] * Math.min(1, (1 - u) * 5); this.#q.setFromAxisAngle(this.#ax.set(this.#v[j + 2] + 0.01, 0.4, -this.#v[j]).normalize(), i + u * 14 * (1 - u * 0.5));
      this.mesh.setMatrixAt(i, this.#m.compose(this.#at.fromArray(this.#p, j), this.#q, this.#s.set(s, s * 0.45, s)));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Éclat de frappe. La forme change avec la qualité, pas seulement la couleur : rayons et anneau plein, anneau brisé, ou simple bouffée. */
class Flash {
  readonly mesh: THREE.Mesh; readonly #age = uniform(9); readonly #perfect = uniform(0); readonly #good = uniform(0); readonly #poor = uniform(0); readonly #turn = uniform(0); #x = 0; #y = 0; #z = 0;
  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }); const p = uv().sub(0.5).mul(2); const r = length(p); const a = atan(p.y, p.x).add(this.#turn);
    const u = this.#age; const out = float(1).sub(float(1).sub(u).pow(3)); const fade = float(1).sub(u).pow(1.4);
    const edge = r.sub(out.mul(0.5).add(0.06)).abs(); const thin = float(0.05).sub(u.mul(0.03));
    // Onde de choc : trait fin, plus marqué d'un côté, au bord extérieur net et à l'intérieur fondu.
    const ring = smoothstep(thin, 0, edge).pow(1.7).mul(sin(a.add(1.1)).mul(0.3).add(0.7));
    // Gerbe : traits inégaux, tous hors de l'anneau, qui s'effilent en s'éloignant.
    const uneven = sin(a.mul(3).add(0.8)).mul(0.14).add(sin(a.mul(5)).mul(0.1)).add(0.84); const tip = out.mul(uneven); const root = out.mul(0.56).add(0.08); const along = r.sub(root).div(tip.sub(root).max(0.02));
    const rays = smoothstep(along.mul(0.05).add(0.945), 1, cos(a.mul(4.5)).abs()).mul(smoothstep(0, 0.08, along)).mul(smoothstep(1, 0.75, along));
    const core = smoothstep(0.3, 0, r).pow(2).mul(smoothstep(0.2, 0, u)).mul(0.5);
    const broken = smoothstep(thin.mul(1.25), thin.mul(0.3), edge).mul(smoothstep(-0.1, 0.25, cos(a.mul(3))));
    const lobes = sin(a.mul(5)).mul(0.08).add(sin(a.mul(3).add(1.7)).mul(0.1)); const puff = smoothstep(out.mul(0.75).add(lobes).add(0.12), out.mul(0.2), r).mul(0.6);
    m.colorNode = mix(mix(color(0xff9a1f).mul(1.5), color(0xfff4dc), this.#good), color(0x8d7355), this.#poor);
    m.opacityNode = max(ring.add(rays).add(core).min(1).mul(this.#perfect), max(broken.mul(0.9).add(core.mul(0.35)).mul(this.#good), puff.mul(this.#poor))).mul(fade);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); this.mesh.visible = false; this.mesh.renderOrder = 4; this.mesh.frustumCulled = false;
  }
  fire(x: number, y: number, z: number, q: string): void {
    this.#x = x; this.#y = y; this.#z = z; this.#age.value = 0; this.#turn.value = Math.random() * 6; this.#perfect.value = q === 'perfect' ? 1 : 0; this.#good.value = q === 'good' || q === 'dig' ? 1 : 0; this.#poor.value = q === 'poor' ? 1 : 0;
    this.mesh.scale.setScalar(q === 'perfect' ? 1.7 : q === 'good' ? 1.45 : q === 'dig' ? 1.1 : 0.95); this.mesh.visible = true;
  }
  update(dt: number, cam: THREE.Camera): void {
    if (!this.mesh.visible) return; this.#age.value += dt / (this.#perfect.value > 0 ? 0.3 : 0.24); if (this.#age.value >= 1) { this.mesh.visible = false; return; }
    // Devant le corps, tourné vers la caméra.
    const p = this.mesh.position.set(this.#x, this.#y, this.#z); const c = cam.position; const d = Math.max(0.5, p.distanceTo(c)); p.lerp(c, Math.min(0.4, 0.4 / d)); this.mesh.quaternion.copy(cam.quaternion);
  }
}

/** Caoutchouc patiné : planche de Blender, et un reflet de contour doux qui détache la balle des fonds sombres. */
function ballSkin(src: THREE.MeshStandardMaterial): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, normalScale: src.normalScale, roughnessMap: src.roughnessMap, aoMap: src.aoMap, metalness: 0 }); m.name = 'MAT_ball';
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
  // À l'ombre, seul le ciel éclaire et le relief s'efface : bandes, creux et stuc se lisent alors par leur couleur.
  if (m.map) { const c = texture(m.map, uv()).rgb; const l = c.dot(vec3(0.3, 0.55, 0.15)); m.colorNode = c.mul(l.div(0.02).pow(0.36).clamp(0.4, 2.0)).mul(vec3(1.50, 1.32, 1.18)); } m.envMapIntensity = 0.6;
  const edge = float(1).sub(normalView.dot(positionViewDirection).saturate()).pow(3.2); const sky = normalView.y.mul(0.35).add(0.65);
  m.emissiveNode = vec3(0.115, 0.082, 0.058).mul(edge).mul(sky); return m;
}

export class Effects {
  readonly group = new THREE.Group();
  readonly ball: THREE.Group; readonly ready: Promise<void>; readonly #near: THREE.Mesh; #far: THREE.Mesh | null = null;
  readonly dust = new Dust();
  readonly #shadow: THREE.Mesh; readonly #marker: THREE.Mesh; readonly #ring: THREE.Mesh; readonly #outline: THREE.Mesh; readonly #macaw: THREE.Mesh;
  readonly #mk = uniform(0); readonly #timing = uniform(0); readonly #shadowK = uniform(1); readonly #macawK = uniform(0);
  readonly #slope: THREE.Mesh; readonly #slopeK = uniform(0); #slopeOn = false; readonly #flash = [new Flash(), new Flash(), new Flash()]; #hits = hits.count; #steps = steps.count; #heat = 0; readonly #heatU = uniform(0); #slide = 0;
  readonly #path = new Path(220); #next = 0;
  readonly #trail: THREE.Mesh; readonly #ribbon = new THREE.BufferAttribute(new Float32Array(14 * 6), 3); readonly #hist = new Float32Array(14 * 3); #ti = 0; readonly #trailK = uniform(0);
  readonly #spin = new THREE.Quaternion(); readonly #ax = new THREE.Vector3();
  readonly #sc = new THREE.Vector3();
  readonly #goal = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 40), new THREE.MeshBasicNodeMaterial({ color: 0x18b394 }));
  readonly land = { x: 0, z: 0, t: 0, on: false };

  constructor() {
    this.ball = new THREE.Group();
    this.ball.name = 'PRP_balle'; this.ball.rotation.set(0.8, 0.8, 0); this.ball.rotateY(1.57);     // au repos, à l'accueil : bandes croisées et stuc face au regard
    const near: THREE.Mesh = this.#near = new THREE.Mesh(new THREE.SphereGeometry(PHYSICS.ball.radius, 32, 20) as THREE.BufferGeometry, new THREE.MeshStandardNodeMaterial({ color: 0x2a1c14, roughness: 0.6 })); near.castShadow = true; near.layers.enable(TORCH); this.ball.add(near);
    // Balle de bandes enroulées : la sphère simple ne sert que si le fichier manque.
    this.ready = gltf.loadAsync('models/env/ball.glb').then((g) => {
      const get = (n: string): THREE.Mesh => g.scene.getObjectByName(n) as THREE.Mesh; const a = get('PRP_ball_LOD0'); const b = get('PRP_ball_LOD1'); const m = ballSkin(a.material as THREE.MeshStandardMaterial);
      near.geometry.dispose(); near.geometry = a.geometry; near.material = m; near.position.copy(a.position); near.scale.copy(a.scale); near.quaternion.copy(a.quaternion);
      this.#far = new THREE.Mesh(b.geometry, m); this.#far.position.copy(b.position); this.#far.scale.copy(b.scale); this.#far.quaternion.copy(b.quaternion); this.#far.castShadow = true; this.#far.visible = false; this.ball.add(this.#far);
    }, (e: unknown) => { console.warn('Balle absente', e); });
    const flat = (size: number, order: number): [THREE.Mesh, THREE.MeshBasicNodeMaterial] => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2); const me = new THREE.Mesh(g, m); me.renderOrder = order; me.position.y = 0.012; return [me, m];
    };
    const r = length(uv().sub(0.5)).mul(2);
    const [sh, sm] = flat(1, 1); sm.colorNode = vec3(0.05, 0.025, 0.015); sm.opacityNode = smoothstep(1, 0.15, r).mul(this.#shadowK); this.#shadow = sh;
    // Trait clair cerné de sombre : lisible sur stuc clair, sur pente rouge et sur terre.
    const mark = (m: THREE.MeshBasicNodeMaterial, line: ReturnType<typeof float>, halo: ReturnType<typeof float>, tone: number, k: ReturnType<typeof uniform<'float', number>>): void => { m.colorNode = mix(color(0x2a120a), color(tone), line); m.opacityNode = max(line, halo.mul(0.82)).mul(k); };
    const band = (d: ReturnType<typeof float>, w: number, soft: number): ReturnType<typeof float> => smoothstep(w + soft, w, d.abs()) as unknown as ReturnType<typeof float>; const rr = r as unknown as ReturnType<typeof float>; const f = (n: unknown): ReturnType<typeof float> => n as ReturnType<typeof float>;
    const [mk, mm] = flat(1.2, 2); mark(mm, f(band(f(rr.sub(0.8)), 0.045, 0.03).add(smoothstep(0.13, 0.09, rr))), f(band(f(rr.sub(0.8)), 0.1, 0.07).add(smoothstep(0.24, 0.12, rr))), 0xfff6df, this.#mk); this.#marker = mk;
    // L'anneau de moment se referme sur le cercle et s'épaissit à l'approche du rebond.
    const [rg, rm] = flat(3.6, 2); const rad = mix(float(0.267), float(0.95), this.#timing); const w = mix(float(0.022), float(0.009), this.#timing); const dist = rr.sub(rad).abs(); mark(rm, f(smoothstep(w.add(0.01), w, dist)), f(smoothstep(w.mul(2).add(0.022), w, dist)), 0xffb63d, this.#mk); this.#ring = rg;
    // Premier choc sur une pente : losange, pour ne pas le confondre avec le point de chute.
    const [sl, slm] = flat(0.95, 2); const q = uv().sub(0.5).abs(); const dm = f(q.x.add(q.y).mul(2)); mark(slm, f(band(f(dm.sub(0.78)), 0.05, 0.03).add(smoothstep(0.16, 0.1, dm))), f(band(f(dm.sub(0.78)), 0.11, 0.07).add(smoothstep(0.28, 0.14, dm))), 0xfff6df, this.#slopeK); this.#slope = sl;
    const om = new THREE.MeshBasicNodeMaterial({ color: 0xfff3d8, side: THREE.BackSide }); this.#outline = new THREE.Mesh(new THREE.SphereGeometry(PHYSICS.ball.radius * 1.22, 20, 14), om); this.ball.add(this.#outline);
    const am = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }); am.colorNode = color(0xffd98a); am.opacityNode = smoothstep(0.1, 0.02, r.sub(0.8).abs()).mul(this.#macawK);
    this.#macaw = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), am); this.#macaw.renderOrder = 5;
    // Traînée : un seul ruban tourné vers la caméra, effilé vers l'arrière, fondu sur ses bords. Il s'arrête avant la balle et ne la couvre jamais.
    const tm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); const along = uv().x; const edge = smoothstep(1, 0.25, uv().y.sub(0.5).abs().mul(2)); tm.colorNode = mix(vec3(0.95, 0.82, 0.62), vec3(1.7, 1.05, 0.32), this.#heatU); tm.opacityNode = along.pow(1.6).mul(smoothstep(1, 0.86, along)).mul(edge).mul(this.#trailK).mul(1.5).min(1);
    const tg = new THREE.BufferGeometry(); const tuv = new Float32Array(14 * 4); const ti: number[] = []; for (let k = 0; k < 14; k++) { tuv[k * 4] = tuv[k * 4 + 2] = k / 13; tuv[k * 4 + 3] = 1; if (k < 13) ti.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2); }
    tg.setAttribute('position', this.#ribbon); tg.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); tg.setIndex(ti); this.#ribbon.setUsage(THREE.DynamicDrawUsage); this.#trail = new THREE.Mesh(tg, tm); this.#trail.name = 'FX_trainee'; this.#trail.frustumCulled = false; this.#trail.renderOrder = 2;
    this.#goal.visible = false;
    this.group.add(this.#goal, this.ball, this.#shadow, this.#marker, this.#ring, this.#slope, this.#macaw, this.#trail, this.dust.mesh, this.dust.chips.mesh); for (const f of this.#flash) this.group.add(f.mesh);
  }

  /** Repère du didacticiel : à plat au sol ou sur le talus, face à l'allée en hauteur. */
  target(p: Readonly<{ x: number; y: number; z: number }> | null, strong: boolean, time: number): void {
    this.#goal.visible = p !== null; if (!p) return;
    const flat = p.y < 0.5; this.#goal.position.set(p.x, Math.max(0.05, p.y), p.z); this.#goal.rotation.set(flat ? Math.PI / 2 : 0, flat ? 0 : Math.PI / 2, 0);
    // Sur un talus, il épouse la pente : debout, il y serait à moitié enfoui.
    const ax = Math.abs(p.x); const h = slopeHeight(ax); if (!flat && ax > ALLEY_X && ax < SLOPE_X && Math.abs(p.y - h) < 0.2) { this.#goal.position.y = h + 0.07; this.#goal.rotation.set(Math.PI / 2, Math.sign(p.x) * SLOPE_ANGLE, 0); }
    this.#goal.scale.setScalar((strong ? 1.25 : 1) + Math.sin(time * 5) * (strong ? 0.14 : 0.06));
  }

  update(dt: number, s: GameSessionLike, ball: THREE.Vector3, cam: THREE.Camera, set: Settings, aimed: { x: number; y: number; z: number } | null, scale: number): void {
    const st = s.match.state; const b = st.ball; const me = st.players[s.localId]; carry.me = s.localId;
    // Balle tenue : elle est au creux des mains affichées, pas à la place que lui donne la simulation.
    if (carry.on) ball.set(carry.x, carry.y, carry.z); this.ball.position.copy(ball);
    const w = this.#ax.set(b.wx, b.wy, b.wz); const wl = w.length();
    if (wl > 0.01 && !s.paused) this.ball.quaternion.premultiply(this.#spin.setFromAxisAngle(w.divideScalar(wl), wl * dt));
    this.#outline.visible = set.ballOutline;
    if (this.#far) { const away = ball.distanceToSquared(cam.position) > 64; this.#near.visible = !away; this.#far.visible = away; }
    const ax = Math.abs(ball.x); const onSlope = ax > ALLEY_X && Math.abs(ball.z) < ALLEY_Z; const g = onSlope ? slopeHeight(Math.min(ax, SLOPE_X)) : 0;
    this.#shadow.position.set(ball.x, g + (onSlope ? 0.06 : 0.012), ball.z); this.#shadow.rotation.z = onSlope ? Math.sign(ball.x) * SLOPE_ANGLE : 0; const h = Math.max(0, ball.y - g - 0.1);
    this.#shadow.scale.setScalar(0.34 + h * 0.13); this.#shadowK.value = Math.max(0.16, 0.72 - h * 0.12);
    this.#shadow.visible = ax < SLOPE_X;
    // Point de chute : seulement quand la balle vient dans notre camp ou y retombe.
    this.#next -= dt;
    const live = st.phase === 'rally' || (st.phase === 'serve' && st.tossed);
    if (this.#next <= 0) {
      this.#next = 0.05; this.#path.run(b, 1); const i = this.#path.firstBounce; this.land.on = live && i > 0 && set.landingMarker !== 'off';
      this.#slopeAt(live && set.landingMarker !== 'off', i); landing.known = live && i > 0; if (i > 0) { landing.x = this.#path.x[i]; landing.z = this.#path.z[i]; landing.t = i * DT; this.land.x = this.#path.x[i]; this.land.z = this.#path.z[i]; this.land.t = i * DT; }
    } else { this.land.t -= dt * scale; landing.t -= dt * scale; }
    // Échange fini : les repères s'éteignent tout de suite, même si le temps du jeu est ralenti ou arrêté par une scène.
    if (!live) { this.#mk.value = this.#slopeK.value = 0; this.land.on = this.#slopeOn = false; }
    const ours = halfAt(this.land.z) === me.team; const full = set.landingMarker === 'full';
    this.#mk.value += ((this.land.on ? (full ? (ours ? 0.95 : 0.4) : 0.32) : 0) - this.#mk.value) * Math.min(1, dt * 14);
    this.#marker.position.set(this.land.x, 0.014, this.land.z); this.#ring.position.set(this.land.x, 0.016, this.land.z);
    this.#ring.visible = full && ours; this.#timing.value = Math.min(1, Math.max(0, this.land.t / 1.3));
    this.#slopeK.value += ((this.#slopeOn ? (full ? 0.85 : 0.35) : 0) - this.#slopeK.value) * Math.min(1, dt * 14); this.#slope.visible = this.#slopeK.value > 0.01;
    this.#marker.visible = this.#mk.value > 0.01; this.#impacts(dt, s, cam);
    this.#macawK.value += ((aimed ? 0.75 : 0) - this.#macawK.value) * Math.min(1, dt * 12);
    if (aimed) { this.#macaw.position.set(aimed.x, aimed.y, aimed.z); this.#macaw.quaternion.copy(cam.quaternion); }
    const v = Math.hypot(b.vx, b.vy, b.vz); this.#trailK.value += (Math.min(0.34, Math.max(0, (v - 8) * 0.05)) + this.#heat * 0.4 - this.#trailK.value) * Math.min(1, dt * 8);
    this.#ti += dt; if (this.#ti > 1 / 90) { this.#ti = 0; if ((ball.x - this.#hist[39]) ** 2 + (ball.z - this.#hist[41]) ** 2 > 4) for (let i = 0; i < 14; i++) { this.#hist[i * 3] = ball.x; this.#hist[i * 3 + 1] = ball.y; this.#hist[i * 3 + 2] = ball.z; }
      this.#hist.copyWithin(0, 3); this.#hist[39] = ball.x; this.#hist[40] = ball.y; this.#hist[41] = ball.z;
    }
    this.#band(ball, cam);
    this.dust.update(dt, cam);
  }

  /** Bords du ruban, d'un point de passage au suivant. Le dernier point est la balle elle-même : aucun retard d'une image. */
  #band(ball: THREE.Vector3, cam: THREE.Camera): void {
    const h = this.#hist; h[39] = ball.x; h[40] = ball.y; h[41] = ball.z; const o = this.#ribbon.array as Float32Array;
    for (let i = 0; i < 14; i++) {
      const j = i * 3; const n = Math.min(13, i + 1) * 3; const q = Math.max(0, i - 1) * 3; const d = this.#ax.set(h[n] - h[q], h[n + 1] - h[q + 1], h[n + 2] - h[q + 2]); const c = this.#sc.copy(cam.position); c.x -= h[j]; c.y -= h[j + 1]; c.z -= h[j + 2]; d.cross(c); const l = d.length(); const w = 0.015 + 0.075 * (i / 13); if (l > 1e-5) d.multiplyScalar(w / l); else d.set(0, 0, 0);
      const k = i * 6; o[k] = h[j] + d.x; o[k + 1] = h[j + 1] + d.y; o[k + 2] = h[j + 2] + d.z; o[k + 3] = h[j] - d.x; o[k + 4] = h[j + 1] - d.y; o[k + 5] = h[j + 2] - d.z;
    }
    this.#ribbon.needsUpdate = true;
  }

  /** Premier choc sur une pente avant le sol, d'après la trajectoire déjà calculée. */
  #slopeAt(on: boolean, floor: number): void {
    this.#slopeOn = false; if (!on) return; const p = this.#path; const end = floor > 0 ? floor : p.length;
    for (let i = 2; i < end; i++) {
      const ax = Math.abs(p.x[i]); if (ax < ALLEY_X || ax > SLOPE_X || Math.abs(p.z[i]) > ALLEY_Z) continue; const y = slopeHeight(ax);
      if ((p.y[i] - y) * Math.cos(SLOPE_ANGLE) > PHYSICS.ball.radius + 0.03) continue;
      // Au pied d'une tête d'ara, le losange passerait dans la pierre.
      for (const m of MACAWS) if (Math.abs(p.z[i] - m.z) < 0.85 && Math.abs(p.x[i] - m.x) < 1) return;
      this.#slope.position.set(p.x[i], y + 0.075, p.z[i]); this.#slope.rotation.z = Math.sign(p.x[i]) * SLOPE_ANGLE; this.#slopeOn = true; return;
    }
  }

  /** Frappes, foulées et glissades arrivées depuis l'image précédente. */
  #impacts(dt: number, s: GameSessionLike, cam: THREE.Camera): void {
    const d = this.dust; this.#hits = Math.max(this.#hits, hits.count - 3); this.#steps = Math.max(this.#steps, steps.count - 8);
    for (; this.#hits < hits.count; this.#hits++) {
      const h = hits.ring[this.#hits % hits.ring.length]; this.#flash[this.#hits % 3].fire(h.x, h.y, h.z, h.quality); this.#heat = h.quality === 'perfect' ? 1 : 0;
      if (h.quality === 'perfect') { d.burst(h.x, h.y, h.z, 20, 4.6, 0.042, 1); d.burst(h.x, 0.05, h.z, 12, 2.6, 0.32); }
      else if (h.quality === 'good') d.burst(h.x, h.y, h.z, 6, 2.6, 0.1);
      else if (h.quality === 'poor') d.burst(h.x, h.y - 0.05, h.z, 9, 0.8, 0.3);
    }
    this.#heat = Math.max(0, this.#heat - dt / 0.7); this.#heatU.value = this.#heat;
    for (; this.#steps < steps.count; this.#steps++) { const q = steps.ring[this.#steps % steps.ring.length]; if (q.speed > 3) d.burst(q.x, 0.03, q.z, q.speed > 5.5 ? 3 : 2, 0.45, 0.17); }
    if ((this.#slide -= dt) <= 0) { this.#slide = 0.035; const m = s.match.state; for (const p of m.players) if (p.action === 'dive' && m.tick - p.actionTick > 8) d.burst(p.x, 0.05, p.z, 2, 0.9, 0.34); }
    for (const f of this.#flash) f.update(dt, cam);
  }
}
