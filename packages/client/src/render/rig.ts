import * as THREE from 'three/webgpu';
import { BACK, solveGrip } from './grip.ts';
import { Relief } from './touch.ts';

/** Os canoniques (rig « game engine »). Les personnages exportés utilisent ces noms. */
export const BONES = [
  'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r',
] as const;
export type BoneName = (typeof BONES)[number];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;

const CHILD: Partial<Record<BoneName, BoneName>> = {
  upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r',
  thigh_l: 'calf_l', calf_l: 'foot_l', thigh_r: 'calf_r', calf_r: 'foot_r',
};
const CANON: Partial<Record<BoneName, [number, number, number]>> = {
  upperarm_l: [0.1, -1, 0], lowerarm_l: [0.04, -1, 0.06], upperarm_r: [-0.1, -1, 0], lowerarm_r: [-0.04, -1, 0.06],
  thigh_l: [0, -1, 0], calf_l: [0, -1, 0], thigh_r: [0, -1, 0], calf_r: [0, -1, 0],
};
/** Points qui ne doivent pas passer sous le sol, avec leur rayon. */
const GROUND: [BoneName, number][] = [
  ['foot_l', 0.075], ['foot_r', 0.075], ['ball_l', 0.025], ['ball_r', 0.025], ['calf_l', 0.06], ['calf_r', 0.06],
  ['pelvis', 0.13], ['spine_03', 0.13], ['head', 0.08], ['hand_l', 0.04], ['hand_r', 0.04],
];

/** Attaches des mains : corps, poitrine, bassin, tête, cuisse du même côté, partenaire (converti en repère du corps par `Actors`). */
export const HOLDS = 6;
export const HOLD = { body: 0, chest: 1, pelvis: 2, head: 3, thigh: 4, mate: 5 } as const;
const HOLD_BONE = [-1, B.spine_03, B.pelvis, B.head, -2, -1] as const;
const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'] as const;
/** Une phalange : os, repos, axe de flexion dans l'os, part de flexion, décalage de rythme. */
interface Joint { b: THREE.Object3D; rest: THREE.Quaternion; ax: THREE.Vector3; k: number; f: number; left: boolean; tight?: THREE.Quaternion; loose?: THREE.Quaternion; flat?: THREE.Quaternion }

/** Posture : angles (x, y, z) par os dans les axes du personnage, qui regarde +Z, sa gauche vers +X. */
export class Pose {
  readonly r = new Float32Array(BONES.length * 3);
  /** Déplacement du bassin et bascule du corps entier. */
  x = 0; y = 0; z = 0; pitch = 0; roll = 0; yaw = 0;
  /** 1 : les jambes visent `feet` (appuis plantés) et `y` abaisse le bassin. 0 : jambes en angles, corps posé au sol. */
  ik = 0;
  /** Par pied, gauche puis droit, dans le repère du corps : x, garde au sol, z, orientation, talon levé (+) ou pointe levée (-). */
  readonly feet = new Float32Array(10);
  /**
   * Poignets visés, par attache (voir HOLD), puis par main, gauche puis droite : x, y, z, poids.
   * Attache 0 : repère du corps. Les autres : point de la posture debout, porté par l'os auquel il est attaché.
   */
  readonly hands = new Float32Array(HOLDS * 8);
  /** Coude écarté du corps, de 0 à 1. */
  el = 0; er = 0;
  /** Prise de la balle, par main, de 0 à 1 : le point visé est alors le centre de la balle. `under` : de 0, balle bercée à deux mains, à 1, posée sur la paume. */
  gl = 0; gr = 0; under = 0;
  /** Paume à plat sur un partenaire, gauche puis droite : poids, normale de sa peau, direction des doigts. Rempli à chaque image par l'acteur ; le point visé est alors sur la peau. */
  readonly palm = new Float32Array(14);
  /** Doigts, de 0 (main ouverte) à 1 (poing). */
  fl = 0.35; fr = 0.35;
  /** Genou gauche et genou droit posés au sol, de 0 à 1. */
  kl = 0; kr = 0;
  /** Appuis voulus : demi-écart, avance de chaque pied, orientation des jambes, vivacité du replacement. */
  width = 0.15; zl = 0; zr = 0; legYaw = 0; quick = 0;
  /** Pied gauche et pied droit repliés sous le corps, en mètres (sauts). */
  tl = 0; tr = 0;
  clear(): this {
    this.r.fill(0); this.hands.fill(0); this.x = this.y = this.z = this.pitch = this.roll = this.yaw = this.ik = this.zl = this.zr = this.legYaw = this.quick = this.tl = this.tr = this.el = this.er = this.kl = this.kr = 0;
    this.width = 0.15; this.fl = this.fr = 0.35; this.gl = this.gr = this.under = 0; return this;
  }
  hand(left: boolean, x: number, y: number, z: number, w: number, hold = 0): void { const i = hold * 8 + (left ? 0 : 4); this.hands[i] = x; this.hands[i + 1] = y; this.hands[i + 2] = z; this.hands[i + 3] = w; }
  add(b: number, x: number, y = 0, z = 0): void { const i = b * 3; this.r[i] += x; this.r[i + 1] += y; this.r[i + 2] += z; }
  damp(t: Pose, k: number): void {
    for (let i = 0; i < this.r.length; i++) this.r[i] += (t.r[i] - this.r[i]) * k;
    this.x += (t.x - this.x) * k; this.y += (t.y - this.y) * k; this.z += (t.z - this.z) * k;
    this.ik += (t.ik - this.ik) * k; this.tl += (t.tl - this.tl) * k; this.tr += (t.tr - this.tr) * k; this.kl += (t.kl - this.kl) * k; this.kr += (t.kr - this.kr) * k;
    this.el += (t.el - this.el) * k; this.er += (t.er - this.er) * k; this.fl += (t.fl - this.fl) * k; this.fr += (t.fr - this.fr) * k;
    for (let i = 0; i < this.hands.length; i += 4) {
      const fresh = this.hands[i + 3] < 0.02;
      if (t.hands[i + 3] > 0) for (let j = 0; j < 3; j++) this.hands[i + j] += (t.hands[i + j] - this.hands[i + j]) * (fresh ? 1 : k);
      this.hands[i + 3] += (t.hands[i + 3] - this.hands[i + 3]) * k;
    }
    this.pitch += (t.pitch - this.pitch) * k; this.roll += (t.roll - this.roll) * k; this.yaw += (t.yaw - this.yaw) * k;
  }
}

/**
 * Fondu par inertie. La posture affichée est la posture voulue plus un écart qui s'éteint : quand la cible bouge
 * d'un trait continu, elle est suivie sans retard ; quand elle saute (changement d'action, appui, regard), le saut passe
 * dans l'écart, avec la vitesse en cours, et l'articulation ne casse ni en position ni en vitesse.
 */
const N0 = BONES.length * 3; const N1 = N0 + 19; const NC = N1 + HOLDS * 8;
export class Inertia {
  readonly #t = new Float32Array(NC); readonly #o = new Float32Array(NC); readonly #ov = new Float32Array(NC); readonly #out = new Float32Array(NC); readonly #v = new Float32Array(NC);
  readonly #pt = new Float32Array(NC); readonly #pd = new Float32Array(NC); readonly #held = new Uint8Array(NC); #fresh = true;
  /** Hauteur affichée au-dessus du sol. */
  lift = 0;
  /** `w` : raideur (1/s) avec laquelle l'écart s'éteint. `snap` : pas de fondu, le corps vient d'être replacé. */
  step(to: Pose, out: Pose, lift: number, w: number, dt: number, snap: boolean): void {
    const t = this.#t; gather(to, t, lift); const o = this.#o; const ov = this.#ov; const y = this.#out; const v = this.#v; const pt = this.#pt; const pd = this.#pd; const held = this.#held;
    if (snap || this.#fresh) { this.#fresh = false; y.set(t); pt.set(t); o.fill(0); ov.fill(0); v.fill(0); pd.fill(0); held.fill(1); }
    else if (dt > 0) {
      const e = Math.exp(-w * dt); const slow = Math.min(1, dt * 60);
      for (let i = 0; i < NC; i++) {
        // Main sans attache : son point visé ne se voit pas, il peut sauter.
        if (i >= N1 && (i - N1) % 4 < 3) { const k = N1 + ((i - N1) | 3); if (y[k] < 0.02) { pt[i] = t[i]; y[i] = t[i]; o[i] = ov[i] = v[i] = pd[i] = 0; held[i] = 1; continue; } if (t[k] <= 0) t[i] = pt[i]; }
        const d = t[i] - pt[i]; const eps = i < N0 ? 0.03 : i < N0 + 6 || i === N0 + 15 ? 0.007 : 0.05;
        if (!held[i] && Math.abs(d - pd[i]) > eps * (0.4 + 0.6 * slow)) { o[i] = y[i] + v[i] * dt - t[i]; ov[i] = v[i]; held[i] = 1; }
        else {
          // Une image après un saut, la vitesse de la nouvelle cible est connue : l'écart en part.
          if (held[i]) { held[i] = 0; ov[i] -= d / dt; }
          const c = (ov[i] + w * o[i]) * dt; o[i] = (o[i] + c) * e; ov[i] = (ov[i] - w * c) * e; pd[i] = d;
        }
        const n = t[i] + o[i]; v[i] = (n - y[i]) / dt; y[i] = n; pt[i] = t[i];
      }
    }
    this.lift = Math.max(0, y[N0 + 15]); scatter(y, out);
  }
}
/** Même fondu pour la place du corps au sol : un élan soudain devient une poussée, un écart au sol se résorbe. */
export class Glide {
  x = 0; z = 0; vx = 0; vz = 0; #ox = 0; #oz = 0; #ux = 0; #uz = 0; #px = 0; #pz = 0; #dx = 0; #dz = 0; #held = true;
  step(x: number, z: number, w: number, dt: number, snap: boolean, gate = 0.013): void {
    if (snap) { this.x = this.#px = x; this.z = this.#pz = z; this.vx = this.vz = this.#ox = this.#oz = this.#ux = this.#uz = this.#dx = this.#dz = 0; this.#held = true; return; }
    if (dt <= 0) return; const dx = x - this.#px; const dz = z - this.#pz;
    // Seuil au-dessus de toute accélération ordinaire de la course : elle passe telle quelle, sans retard.
    if (!this.#held && Math.hypot(dx - this.#dx, dz - this.#dz) > gate) { this.#ox = this.x + this.vx * dt - x; this.#oz = this.z + this.vz * dt - z; this.#ux = this.vx; this.#uz = this.vz; this.#held = true; }
    else {
      if (this.#held) { this.#held = false; this.#ux -= dx / dt; this.#uz -= dz / dt; } const e = Math.exp(-w * dt); const cx = (this.#ux + w * this.#ox) * dt; const cz = (this.#uz + w * this.#oz) * dt;
      this.#ox = (this.#ox + cx) * e; this.#oz = (this.#oz + cz) * e; this.#ux = (this.#ux - w * cx) * e; this.#uz = (this.#uz - w * cz) * e; this.#dx = dx; this.#dz = dz;
    }
    const nx = x + this.#ox; const nz = z + this.#oz; this.vx = (nx - this.x) / dt; this.vz = (nz - this.z) / dt; this.x = nx; this.z = nz; this.#px = x; this.#pz = z;
  }
}
/** Suivi amorti d'une valeur seule, continu en vitesse. */
export class Spring {
  x = 0; v = 0;
  step(to: number, w: number, dt: number): number { const e = Math.exp(-w * dt); const o = this.x - to; const c = (this.v + w * o) * dt; this.x = to + (o + c) * e; this.v = (this.v - w * c) * e; return this.x; }
  set(x: number): void { this.x = x; this.v = 0; }
}
function gather(p: Pose, a: Float32Array, lift: number): void {
  a.set(p.r); a.set(p.hands, N1); let i = N0; a[i++] = p.x; a[i++] = p.y; a[i++] = p.z; a[i++] = p.pitch; a[i++] = p.roll; a[i++] = p.yaw; a[i++] = p.ik; a[i++] = p.tl; a[i++] = p.tr; a[i++] = p.kl; a[i++] = p.kr; a[i++] = p.el; a[i++] = p.er; a[i++] = p.fl; a[i++] = p.fr; a[i++] = lift; a[i++] = p.gl; a[i++] = p.gr; a[i] = p.under;
}
function scatter(a: Float32Array, p: Pose): void {
  for (let i = 0; i < N0; i++) p.r[i] = a[i]; for (let i = N1; i < NC; i++) p.hands[i - N1] = (i - N1) % 4 === 3 ? unit(a[i]) : a[i]; let i = N0;
  p.x = a[i++]; p.y = a[i++]; p.z = a[i++]; p.pitch = a[i++]; p.roll = a[i++]; p.yaw = a[i++]; p.ik = unit(a[i++]); p.tl = Math.max(0, a[i++]); p.tr = Math.max(0, a[i++]); p.kl = unit(a[i++]); p.kr = unit(a[i++]); p.el = a[i++]; p.er = a[i++]; p.fl = a[i++]; p.fr = a[i++]; i++; p.gl = unit(a[i++]); p.gr = unit(a[i++]); p.under = unit(a[i]);
}
const unit = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Minimum arrondi sur une largeur k : aucune cassure quand la jambe devient la limite. */
const soft = (a: number, b: number, k: number): number => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

const LEGS = [[B.thigh_l, B.calf_l, B.foot_l, B.ball_l], [B.thigh_r, B.calf_r, B.foot_r, B.ball_r]] as const;
const ARMS = [[B.upperarm_l, B.lowerarm_l, B.hand_l], [B.upperarm_r, B.lowerarm_r, B.hand_r]] as const;
const hj = new THREE.Vector3(); const tgt = new THREE.Vector3(); const pole = new THREE.Vector3(); const dir = new THREE.Vector3(); const mid = new THREE.Vector3();
const ax = new THREE.Vector3(); const ay = new THREE.Vector3(); const az = new THREE.Vector3(); const mt = new THREE.Matrix4(); const qa = new THREE.Quaternion(); const qb = new THREE.Quaternion(); const qf = new THREE.Quaternion(); const pp = new THREE.Vector3();
/** Demi-largeur de la ceinture par maillage : mesurée une seule fois. */
const widths = new WeakMap<THREE.BufferGeometry, number>();
const e = new THREE.Euler(); const q = new THREE.Quaternion(); const v = new THREE.Vector3();

/** Applique une posture à un squelette quelconque portant les noms canoniques. */
export class Rig {
  readonly #bones: (THREE.Object3D | null)[];
  readonly #parent: Int16Array;
  readonly #rest: THREE.Quaternion[] = [];
  readonly #restParent: THREE.Quaternion[] = [];
  readonly #cal: THREE.Quaternion[] = [];
  readonly #cum: THREE.Quaternion[] = BONES.map(() => new THREE.Quaternion());
  readonly #world: THREE.Quaternion[] = BONES.map(() => new THREE.Quaternion());
  readonly #body = new THREE.Quaternion();
  readonly #base = new THREE.Vector3();
  readonly #toLocal = new THREE.Matrix4();
  readonly #model: THREE.Object3D;
  readonly pelvisHeight: number;
  /** Du centre du bassin au bord de la ceinture, sur le côté : c'est là que la balle frappe. */
  readonly hipRadius: number;
  readonly #fingers: readonly Joint[];
  /** Prise de chaque main : centre de la balle, doigts et paume dans le repère canonique de la main. */
  readonly #grips: ({ c: THREE.Vector3; flat: THREE.Vector3; at: THREE.Vector3; turn: THREE.Quaternion } | null)[] = [null, null];
  readonly #at = new THREE.Vector3();
  /** Positions au repos, dans le repère du corps. */
  readonly #pos: THREE.Vector3[];
  readonly #heel: number;

  constructor(model: THREE.Object3D) {
    this.#model = model;
    const at = model.parent; if (at) model.removeFromParent();
    model.updateMatrixWorld(true);
    const inv = new THREE.Quaternion(); model.getWorldQuaternion(inv).invert();
    this.#bones = BONES.map((n) => model.getObjectByName(n) ?? null);
    this.#parent = new Int16Array(BONES.length).fill(-1);
    const pos = this.#bones.map((b) => (b ? model.worldToLocal(b.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3()));
    this.#bones.forEach((b, i) => {
      const w = new THREE.Quaternion(); const pw = new THREE.Quaternion();
      if (b) {
        b.getWorldQuaternion(w).premultiply(inv); b.parent!.getWorldQuaternion(pw).premultiply(inv);
        for (let p = b.parent; p; p = p.parent) { const k = this.#bones.indexOf(p); if (k >= 0) { this.#parent[i] = k; break; } }
      }
      this.#rest.push(w); this.#restParent.push(pw);
      const c = new THREE.Quaternion(); const n = BONES[i]; const child = CHILD[n];
      if (child && b) {
        const dir = pos[B[child]].clone().sub(pos[i]).normalize();
        c.setFromUnitVectors(dir, new THREE.Vector3(...CANON[n]!).normalize());
      } else if (n.startsWith('hand')) c.copy(this.#cal[i - 1]);
      this.#cal.push(c);
    });
    this.#pos = pos; this.#heel = Math.max(0.03, pos[B.foot_l].y - pos[B.ball_l].y);
    this.hipRadius = beltWidth(model, pos[B.pelvis].y);
    this.#base.copy(pos[B.pelvis]); this.pelvisHeight = this.#base.y;
    const pel = this.#bones[B.pelvis];
    if (pel) this.#toLocal.copy(pel.parent!.matrixWorld).invert().multiply(model.matrixWorld);
    this.#fingers = fingers(model, inv); this.#helpers(model); this.#relief = new Relief(model);
    const axes = new Map(this.#fingers.map((j) => [j.b, j.ax] as const));
    (['l', 'r'] as const).forEach((s, n) => {
      const g = solveGrip(model, s, axes); const h = B[`hand_${s}`]; const cal = this.#cal[h];
      if (!g) { this.#grips[n] = { c: new THREE.Vector3(n ? 0.12 : -0.12, -0.07, 0), flat: new THREE.Vector3(n ? 0.02 : -0.02, -0.07, 0), at: new THREE.Vector3(), turn: basis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(n ? 1 : -1, 0, 0)).invert() }; return; }
      // Le calcul a plié les doigts : on les remet au repos.
      for (const j of this.#fingers) if (g.tight.has(j.b)) { j.tight = g.tight.get(j.b)!; j.loose = g.loose.get(j.b)!; j.b.quaternion.copy(j.rest); }
      const o = solveGrip(model, s, axes, BACK)!; for (const j of this.#fingers) if (o.tight.has(j.b)) { j.flat = o.tight.get(j.b)!; j.b.quaternion.copy(j.rest); }
      const flat = o.centre.addScaledVector(o.normal, -BACK).applyQuaternion(cal);
      this.#grips[n] = { c: g.centre.applyQuaternion(cal), flat, at: new THREE.Vector3(), turn: basis(g.along.applyQuaternion(cal), g.normal.applyQuaternion(cal)).invert() };
    });
    if (at) at.add(model);
  }

  bone(n: BoneName): THREE.Object3D | null { return this.#bones[B[n]]; }

  apply(p: Pose, lift: number): void {
    e.set(p.pitch, p.yaw, p.roll, 'YXZ'); this.#body.setFromEuler(e);
    for (let i = 0; i < BONES.length; i++) {
      if (!this.#bones[i]) continue; const par = this.#parent[i]; const k = i * 3;
      const l = LIMIT[i]; if (l) e.set(bound(p.r[k], l[0], l[1]), bound(p.r[k + 1], l[2], l[3]), bound(p.r[k + 2], l[4], l[5]), 'YXZ'); else e.set(p.r[k], p.r[k + 1], p.r[k + 2], 'YXZ');
      q.setFromEuler(e); this.#cum[i].copy(par < 0 ? this.#body : this.#cum[par]).multiply(q);
    }
    for (let s = 0; s < 2; s++) { this.#clav[s].copy(this.#cum[ARMS[s][0] - 1]); this.#shoulder(s); }
    const pel = this.#bones[B.pelvis]; if (!pel) return;
    pp.set(this.#base.x + p.x, this.#base.y + p.y + lift, this.#base.z + p.z);
    if (p.ik > 0.001) { pp.y = this.#standing(p, pp, lift); for (let s = 0; s < 2; s++) this.#leg(s, p, pp, lift); }
    for (let h = 0; h < HOLD.mate; h++) for (let s = 0; s < 2; s++) if (p.hands[h * 8 + s * 4 + 3] > 0.01) this.#arm(s, p, pp, h);
    for (let i = 0; i < BONES.length; i++) {
      const b = this.#bones[i]; if (!b) continue; const par = this.#parent[i];
      this.#world[i].copy(this.#cum[i]).multiply(this.#cal[i]).multiply(this.#rest[i]);
      // Parent réel de l'os : os canonique, ou nœud intermédiaire resté au repos relatif.
      q.copy(par < 0 ? this.#restParent[i] : this.#world[par]);
      if (par >= 0) q.multiply(tmp.copy(this.#rest[par]).invert().multiply(this.#restParent[i]));
      b.quaternion.copy(q.invert().multiply(this.#world[i]));
    }
    this.#correct(); pel.position.copy(v.copy(pp).applyMatrix4(this.#toLocal));
    pel.updateMatrixWorld(true);
    let low = 9;
    for (const [n, r] of GROUND) {
      const b = this.#bones[B[n]]; if (!b) continue;
      const y = b.matrixWorld.elements[13] - this.#ground - r; if (y < low) low = y;
    }
    // Sans appuis visés, le point le plus bas touche le sol ; avec, on interdit seulement de le traverser.
    const free = -low + lift; const held = Math.max(0, -low - 0.012);
    const dy = free + (held - free) * Math.min(1, p.ik); pp.y += dy; pel.matrixWorld.elements[13] += dy;
    pel.position.copy(v.copy(pp).applyMatrix4(this.#toLocal)); this.#at.copy(pp);
  }

  /** Hauteur du bassin que les deux jambes peuvent atteindre sans s'étirer. */
  #standing(p: Pose, at: THREE.Vector3, lift: number): number {
    let y = at.y;
    for (let s = 0; s < 2; s++) {
      const [t, c, f] = LEGS[s]; const j = s * 5; this.#joint(t, B.pelvis, at, hj); this.#ankle(p, s, lift);
      const len = (this.#len(t, c) + this.#len(c, f)) * 0.985; const h2 = (hj.x - tgt.x) ** 2 + (hj.z - tgt.z) ** 2;
      const top = tgt.y + Math.sqrt(Math.max(0.09, len * len - h2)) - (hj.y - at.y);
      // Le pied en l'air ne tire pas le bassin vers le bas.
      // Un pied trop loin talonne et finit par décoller (gait.ts) : il n'aspire jamais le bassin vers le sol.
      const low = -soft(-top, -(y - 0.13), 0.08); y += (soft(y, low, 0.05) - y) * Math.max(0, 1 - Math.max(0, p.feet[j + 1]) * 8) * (1 - (s ? p.kr : p.kl));
    }
    return y;
  }
  #len(a: number, b: number): number { return this.#pos[a].distanceTo(this.#pos[b]); }
  /** Position d'une articulation attachée à `from`, dont la position est `at`. */
  #joint(i: number, from: number, at: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.subVectors(this.#pos[i], this.#pos[from]).applyQuaternion(this.#cum[from]).add(at); }

  /** Cheville visée : le pied pivote sur la pointe ou sur le talon, jamais dans le vide. Remplit `tgt` et `qf`. */
  #ankle(p: Pose, s: number, lift: number, more = 0): void {
    const f = LEGS[s][2]; const j = s * 5; const yaw = p.feet[j + 3]; const tuck = s ? p.tr : p.tl; const a = p.feet[j + 4] + tuck * 2.2 + more;
    const toe = this.#pos[LEGS[s][3]].z - this.#pos[f].z; const r = a > 0 ? toe : -0.05; const h = this.#heel;
    // Pivot au sol, puis cheville tournée autour de lui.
    const back = -r * Math.cos(a) + h * Math.sin(a); const up = r * Math.sin(a) + h * Math.cos(a);
    const z = r + back; tgt.set(p.feet[j] + Math.sin(yaw) * z, this.#pos[f].y - h + up + p.feet[j + 1] + lift + tuck, p.feet[j + 2] + Math.cos(yaw) * z);
    e.set(a, yaw, 0, 'YXZ'); qf.setFromEuler(e);
  }

  #leg(s: number, p: Pose, at: THREE.Vector3, lift: number): void {
    const [t, c, f, b] = LEGS[s]; this.#joint(t, B.pelvis, at, hj); this.#ankle(p, s, lift);
    const kn = s ? p.kr : p.kl;
    // Jambe arrière au bout de sa longueur : le talon monte autour de la pointe, plutôt que le pied entier ne glisse.
    if (kn < 0.01 && p.feet[s * 5 + 4] > -0.05) {
      const L = (this.#len(t, c) + this.#len(c, f)) * 0.962; const w = p.feet[s * 5 + 3]; const back = (hj.x - tgt.x) * Math.sin(w) + (hj.z - tgt.z) * Math.cos(w); const on = Math.min(1, Math.max(0, 1 + back * 6)) * (1 - Math.min(1, Math.max(0, p.feet[s * 5 + 1]) * 4)); let more = 0;
      for (let k = 0; k < 5 && on > 0; k++) { const over = hj.distanceTo(tgt) - L; if (over < 0.0005 || more > 0.7) break; more = Math.min(0.7, more + (over / 0.12) * on); this.#ankle(p, s, lift, more); }
    }
    const yaw = p.feet[s * 5 + 3] * (1 - kn); pole.set(Math.sin(yaw), 0.12, Math.cos(yaw));
    if (kn > 0.01) {
      // Genou au sol : la hauteur du bassin décide où il se pose, et le tibia repose derrière lui, orteils retournés.
      const l1 = this.#len(t, c); const l2 = this.#len(c, f); const dh = Math.min(l1 * 0.98, Math.max(0.02, hj.y - KNEE)); const up = this.#pos[f].y + 0.045;
      mid.set(hj.x * 1.15, up, hj.z + Math.sqrt(l1 * l1 - dh * dh) - Math.sqrt(l2 * l2 - (up - KNEE) ** 2)); tgt.lerp(mid, kn); e.set(1.25, 0, 0); q.setFromEuler(e); qf.slerp(q, kn);
    }
    this.#two(t, c, hj, pole, p.ik);
    this.#cum[f].slerp(qf, p.ik); this.#cum[b].copy(this.#cum[f]);
  }

  /** Os de torsion et formes correctives, quand le modèle les a. */
  readonly #twists: { b: THREE.Object3D; rest: THREE.Quaternion; ax: THREE.Vector3; top: number; low: number; dir: THREE.Vector3; k: number }[] = [];
  readonly #shapes: { w: number[]; i: number; kind: number; s: number }[] = [];
  #helpers(model: THREE.Object3D): void {
    (['l', 'r'] as const).forEach((n, s) => {
      const add = (name: string, on: number, top: number, low: number, dir: THREE.Vector3, k: number): void => { const b = model.getObjectByName(`${name}_${n}`); if (!b) return; this.#twists.push({ b, rest: b.quaternion.clone(), ax: dir.clone().applyQuaternion(this.#cal[on].clone().multiply(this.#rest[on]).multiply(b.quaternion).invert()).normalize(), top, low, dir, k }); };
      const [u, l, h] = ARMS[s]; const t = LEGS[s][0];
      // Épaule et cuisse : la peau du tronc ne suit pas la rotation du membre. Avant-bras : elle suit la main.
      add('upperarm_twist', u, u - 1, u, HANG_DIR[s], -0.65); add('lowerarm_twist', l, l, h, HANG_DIR[s + 2], 0.9); add('thigh_twist', t, B.pelvis, t, HANG_LEG, -0.6);
    });
    model.traverse((o) => { const m = o as THREE.Mesh; const d = m.morphTargetDictionary; if (!d || !m.morphTargetInfluences) return; SHAPES.forEach((n, kind) => { for (let s = 0; s < 2; s++) { const i = d[`${n}_${s ? 'r' : 'l'}`]; if (i !== undefined) this.#shapes.push({ w: m.morphTargetInfluences!, i, kind, s }); } }); });
  }
  #correct(): void {
    for (const t of this.#twists) {
      q.copy(this.#cum[t.top]).invert().multiply(this.#cum[t.low]); let a = 2 * Math.atan2(q.x * t.dir.x + q.y * t.dir.y + q.z * t.dir.z, q.w); if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI;
      t.b.quaternion.copy(t.rest).multiply(q.setFromAxisAngle(t.ax, a * t.k));
    }
    for (const f of this.#shapes) {
      const leg = f.kind > 2; const a = leg ? LEGS[f.s][0] : ARMS[f.s][0]; let k = 0;
      if (f.kind === 2 || f.kind === 4) { const da = leg ? HANG_LEG : HANG_DIR[f.s]; const db = leg ? HANG_LEG : HANG_DIR[f.s + 2]; v.copy(da).applyQuaternion(this.#cum[a]); sd.copy(db).applyQuaternion(this.#cum[a + 1]); k = v.angleTo(sd) / 2.09; }
      else if (f.kind === 3) { sd.copy(HANG_LEG).applyQuaternion(this.#cum[a]).applyQuaternion(qb.copy(this.#cum[B.pelvis]).invert()); k = Math.atan2(sd.z, -sd.y) / 1.57; }
      else { sd.copy(HANG_DIR[f.s]).applyQuaternion(this.#cum[a]).applyQuaternion(qb.copy(this.#cum[B.spine_03]).invert()); const up = Math.acos(Math.max(-1, Math.min(1, -sd.y))); const over = unit((up - 1.2) / 1.42); k = f.kind === 0 ? over : unit(up / 1.57) * unit(sd.z) * (1 - over); }
      f.w[f.i] = unit(k);
    }
  }
  readonly #clav = [new THREE.Quaternion(), new THREE.Quaternion()];
  /**
   * Rythme de l'épaule : passé 30° d'élévation, la clavicule prend un tiers du mouvement. Elle monte, avance avec le bras tendu
   * devant et recule quand il s'ouvre. La direction du bras ne change pas : c'est son attache qui se place.
   */
  #shoulder(s: number): void {
    const u = ARMS[s][0]; const c = this.#cum[u - 1]; const ch = this.#cum[B.spine_03]; const d = s ? -1 : 1; qb.copy(ch).invert(); sd.copy(HANG_DIR[s]).applyQuaternion(this.#cum[u]).applyQuaternion(qb);
    const up = Math.acos(Math.max(-1, Math.min(1, -sd.y))); const k = up - 0.52; const rise = k <= 0 ? 0 : Math.min(0.78, (k * k) / (k + 0.35) * 0.2); const side = Math.sin(up);
    // Bras tendu devant : l'épaule avance ; bras au ciel ou derrière : l'omoplate recule.
    const fwd = sd.z * 0.3 * side - Math.max(0, up - 1.7) * 0.16;
    e.set(0, -d * fwd, d * rise, 'YZX'); q.setFromEuler(e); c.copy(qb.multiply(this.#clav[s])).premultiply(q).premultiply(ch);
  }

  #arm(s: number, p: Pose, at: THREE.Vector3, hold: number): void {
    // L'épaule dépend du bras, et le bras de l'épaule : deux passes suffisent.
    this.#reachFor(s, p, at, hold, false); this.#shoulder(s); this.#reachFor(s, p, at, hold, true);
  }
  readonly #old = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  #reachFor(s: number, p: Pose, at: THREE.Vector3, hold: number, last: boolean): void {
    const [u, l, h] = ARMS[s]; for (let i = 0; i < 3; i++) if (last) this.#cum[u + i].copy(this.#old[i]); else this.#old[i].copy(this.#cum[u + i]);
    const j = hold * 8 + s * 4; const w = p.hands[j + 3]; const out = s ? p.er : p.el;
    // Chaîne bassin → épaule.
    this.#joint(B.spine_01, B.pelvis, at, hj); mid.copy(hj);
    for (let i: number = B.spine_01; i !== u;) { const n: number = i < B.spine_03 ? i + 1 : i === B.spine_03 ? u - 1 : u; this.#joint(n, i, mid, hj); mid.copy(hj); i = n; }
    this.#held(HOLD_BONE[hold] === -2 ? LEGS[s][0] : HOLD_BONE[hold], p.hands[j], p.hands[j + 1], p.hands[j + 2], at, tgt);
    const flat = p.palm[s * 7]; const g = Math.max(flat, s ? p.gr : p.gl); if (flat > 0.001) this.#flat(s, p); else if (g > 0.001) this.#cup(s, p.under, g); pole.set((s === 0 ? 1 : -1) * (0.45 + 0.75 * out), -1 + 0.95 * out, -0.45);
    // Le coude plie vers l'arrière : l'axe avant de l'os regarde à l'opposé du coude.
    this.#two(u, l, hj, pole, w, -1, g); const i = h * 3; e.set(p.r[i], p.r[i + 1], p.r[i + 2], 'YXZ'); q.setFromEuler(e); this.#cum[h].slerp(qa.copy(this.#cum[l]).multiply(q), w);
    if (g > 0.001) {
      this.#cum[h].slerp(qg, g * w);
      // L'avant-bras prend la moitié de la rotation du poignet : la peau ne se tord pas en un seul point.
      q.copy(this.#cum[l]).invert().multiply(this.#cum[h]); const lx = HANG_AXIS[s]; let a = 2 * Math.atan2(q.x * lx.x + q.y * lx.y + q.z * lx.z, q.w); if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI; this.#cum[l].multiply(q.setFromAxisAngle(lx, a * 0.5));
    }
  }
  /** Main sous la balle : `tgt` passe du centre de la balle au poignet, `qg` reçoit l'orientation de la main. */
  #cup(s: number, under: number, k: number): void {
    const g = this.#grips[s]; if (!g) return; const d = s ? -1 : 1;
    // Paume sur le flanc bas de la balle, doigts vers l'avant et vers l'intérieur.
    az.set(-d * (0.8 - 0.62 * under), 0.6 + 0.4 * under, 0.12 - 0.12 * under).normalize(); ay.set(-d * (0.3 + 0.12 * under), -0.12 + 0.12 * under, 1).normalize();
    basisInto(ay, az, qg); qg.multiply(g.turn).premultiply(this.#body); tgt.addScaledVector(g.at.copy(g.c).applyQuaternion(qg), -k);
  }
  /** Paume posée à plat : `tgt` passe du point de la peau au poignet. */
  #flat(s: number, p: Pose): void {
    const g = this.#grips[s]; if (!g) return; const i = s * 7; az.set(-p.palm[i + 1], -p.palm[i + 2], -p.palm[i + 3]); ay.set(p.palm[i + 4], p.palm[i + 5], p.palm[i + 6]);
    basisInto(ay, az, qg); qg.multiply(g.turn); tgt.addScaledVector(g.at.copy(g.flat).applyQuaternion(qg), -p.palm[i]);
  }
  readonly #relief: Relief;
  /** Point et normale de la peau du dos, dans le monde, après `apply`. x et y : posture debout, `away` : distance laissée. */
  skin(bone: BoneName, x: number, y: number, away: number, root: THREE.Object3D, out: THREE.Vector3, n: THREE.Vector3): void {
    const k = this.pelvisHeight / REF; const b = B[bone]; const o = this.#bones[b]; this.#relief.read(x * k, y * k, out, n); if (!o) return; root.getWorldQuaternion(qa); qb.copy(qa).multiply(this.#cum[b]); n.applyQuaternion(qb);
    // Un vrai sommet sert de repère : l'omoplate glisse sous la main, la main suit.
    if (this.#relief.track(x * k, y * k)) { out.sub(this.#relief.rest).applyQuaternion(qb).add(this.#relief.live).addScaledVector(n, away + 0.004); return; }
    const w = o.matrixWorld.elements; out.sub(this.#pos[b]).applyQuaternion(qb).addScaledVector(n, away + 0.004); out.x += w[12]; out.y += w[13]; out.z += w[14];
  }
  /** Centre de la balle tenue par cette main, dans le monde. Après `apply`. */
  held(left: boolean, root: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    const s = left ? 0 : 1; const h = ARMS[s][2]; const b = this.#bones[h]; const g = this.#grips[s]; if (!b || !g) return out.copy(root.position).setY(1);
    const w = b.matrixWorld.elements; root.getWorldQuaternion(qa); return out.copy(g.c).applyQuaternion(this.#cum[h]).applyQuaternion(qa).add(mid.set(w[12], w[13], w[14]));
  }
  /** Point de la posture debout, porté par un os. `bone` négatif : repère du corps, sans attache. */
  #held(bone: number, x: number, y: number, z: number, at: THREE.Vector3, out: THREE.Vector3): void {
    if (bone < 0) { out.set(x, y, z); return; }
    mid2.copy(at); for (let i: number = B.pelvis; i !== bone;) { const n = bone <= B.head ? i + 1 : bone; this.#joint(n, i, mid2, out); mid2.copy(out); i = n; }
    const k = this.pelvisHeight / REF; out.set(x * k, y * k, z * k).sub(this.#pos[bone]).applyQuaternion(this.#cum[bone]).add(mid2);
  }
  /** Même calcul après `apply`, dans le monde : sert à poser la main d'un autre joueur sur ce corps. */
  point(bone: BoneName, x: number, y: number, z: number, root: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 { this.#held(B[bone], x, y, z, this.#at, out); return root.localToWorld(out); }

  /** Phalanges : `curl` par main, plus un léger mouvement propre à chaque doigt. `point` tend l'index droit. */
  hands(l: number, r: number, point: number, time: number, gl = 0, gr = 0, tl = 1, tr = 1, palm: Float32Array | null = null): void {
    for (const j of this.#fingers) {
      const c = j.left ? l : j.f === 7 ? r + (-0.3 - r) * point : r; const live = Math.sin(time * (0.7 + j.f * 0.13) + j.f * 2.1) * 0.06 * (1 - c);
      j.b.quaternion.copy(j.rest).multiply(tmp.setFromAxisAngle(j.ax, (c + live) * j.k));
      const g = j.left ? gl : gr; if (g > 0.001 && j.tight && j.loose) j.b.quaternion.slerp(tmp.slerpQuaternions(j.loose, j.tight, j.left ? tl : tr), g);
      // À plat sur un dos : chaque doigt s'arrête au contact.
      const h = palm ? palm[j.left ? 0 : 7] : 0; if (h > 0.001 && j.flat) j.b.quaternion.slerp(j.flat, Math.min(1, h));
    }
  }

  /** Chaîne à deux os de `from` vers `tgt`, pliée du côté de `pole`. */
  #two(a: number, b: number, from: THREE.Vector3, bend: THREE.Vector3, w: number, face = 1, exact = 0): void {
    const end = a === B.thigh_l ? B.foot_l : a === B.thigh_r ? B.foot_r : b + 1; const l1 = this.#len(a, b); const l2 = this.#len(b, end);
    dir.subVectors(tgt, from);
    // Extension amortie : le genou ne claque pas quand la jambe arrive au bout de sa longueur.
    const far = l1 + l2; const zone = far * 0.045; const raw = Math.max(Math.abs(l1 - l2) + 0.03, dir.length()); const d = raw > far - zone ? far - zone * Math.exp(-(raw - far + zone) / zone) * 0.95 - zone * 0.05 : raw; dir.normalize();
    bend.addScaledVector(dir, -bend.dot(dir)); if (bend.lengthSq() < 1e-5) bend.set(0, 0, 1); bend.normalize();
    const k = (l1 * l1 + d * d - l2 * l2) / (2 * d); const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    mid.copy(from).addScaledVector(dir, k).addScaledVector(bend, h);
    this.#aim(qa, from, mid, bend, face); tgt.copy(from).addScaledVector(dir, d); this.#aim(qb, mid, tgt, bend, face);
    // Au repos, le bras ne pend pas tout à fait droit : sans cette correction, la main arrive à 3 cm de sa cible.
    if (exact > 0.001) { const n = a === B.upperarm_l ? 0 : 2; qa.multiply(q.identity().slerp(HANG[n], exact)); qb.multiply(q.identity().slerp(HANG[n + 1], exact)); }
    this.#cum[a].slerp(qa, w); this.#cum[b].slerp(qb, w);
  }
  /** Rotation qui couche l'axe -Y du membre sur le segment, son avant vers `front`. */
  #aim(out: THREE.Quaternion, a: THREE.Vector3, b: THREE.Vector3, front: THREE.Vector3, face: number): void {
    ay.subVectors(a, b).normalize(); az.copy(front).multiplyScalar(face); az.addScaledVector(ay, -az.dot(ay)).normalize(); ax.crossVectors(ay, az);
    out.setFromRotationMatrix(mt.makeBasis(ax, ay, az));
  }

  #ground = 0;
  /** Hauteur du sol sous le personnage, dans le monde. */
  setGround(y: number): void { this.#ground = y; void this.#model; }
}
/** Redresse chaque segment du bras de sa direction au repos vers -Y ; axe de l'avant-bras, du poignet vers le coude. */
const HANG = (['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r'] as const).map((n) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...CANON[n]!).normalize(), new THREE.Vector3(0, -1, 0)));
/** Formes correctives : bras levé, bras tendu devant, coude, hanche, genou. */
const SHAPES = ['arm_up', 'arm_fwd', 'elbow', 'hip', 'knee'] as const; const HANG_LEG = new THREE.Vector3(0, -1, 0);
const HANG_DIR = (['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'] as const).map((n) => new THREE.Vector3(...CANON[n]!).normalize());
const HANG_AXIS = (['lowerarm_l', 'lowerarm_r'] as const).map((n) => new THREE.Vector3(...CANON[n]!).normalize().negate());
const qg = new THREE.Quaternion(); const bx = new THREE.Vector3(); const bz = new THREE.Vector3();
/** Repère d'une main : Y le long des doigts, Z sortant de la paume. */
function basisInto(along: THREE.Vector3, normal: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion { bz.copy(normal).normalize(); mid3.copy(along).addScaledVector(bz, -along.dot(bz)).normalize(); bx.crossVectors(mid3, bz); return out.setFromRotationMatrix(mt.makeBasis(bx, mid3, bz)); }
const basis = (along: THREE.Vector3, normal: THREE.Vector3): THREE.Quaternion => basisInto(along, normal, new THREE.Quaternion());
const sd = new THREE.Vector3();
/** Butée douce : libre jusqu'à 85 % de la course, puis de plus en plus ferme. */
const bound = (x: number, lo: number, hi: number): number => { const m = (lo + hi) / 2; const h = (hi - lo) / 2; const u = (x - m) / h; const f = Math.abs(u); return f <= 0.85 ? x : m + h * Math.sign(u) * (0.85 + 0.15 * Math.tanh((f - 0.85) / 0.15)); };
/** Course de chaque articulation, en radians : flexion mini et maxi, rotation, inclinaison. */
const LIMIT: (readonly [number, number, number, number, number, number] | null)[] = BONES.map((n) => (n === 'neck_01' || n === 'head' ? [-0.6, 0.6, -0.8, 0.8, -0.5, 0.5]
  : n.startsWith('lowerarm') ? [-2.6, 0.5, -1.5, 1.5, -0.4, 0.4] : n.startsWith('hand') ? [-1.25, 1.25, -0.7, 0.7, -1.2, 1.2] : n.startsWith('calf') ? [-0.5, 2.7, -0.35, 0.35, -0.3, 0.3] : n.startsWith('upperarm') ? [-3.4, 1.4, -1.7, 1.7, -3.4, 3.4] : null));
const mid3 = new THREE.Vector3(); const tmp = new THREE.Quaternion(); const mid2 = new THREE.Vector3();
/** Hauteur de bassin du corps sur lequel les points d'attache ont été relevés. */
const REF = 0.865;
/** Hauteur de l'articulation du genou quand il touche le sol. */
const KNEE = 0.065;

/** Axe de flexion de chaque doigt, déduit du plan de la paume au repos : indépendant de l'orientation des os. */
function fingers(model: THREE.Object3D, inv: THREE.Quaternion): Joint[] {
  const out: Joint[] = []; const at = (n: string): THREE.Vector3 | null => { const b = model.getObjectByName(n); return b ? model.worldToLocal(b.getWorldPosition(new THREE.Vector3())) : null; };
  for (const s of ['l', 'r'] as const) {
    const i = at(`index_01_${s}`); const p = at(`pinky_01_${s}`); if (!i || !p) continue; const across = i.clone().sub(p).normalize().multiplyScalar(s === 'l' ? -1 : 1);
    FINGERS.forEach((f, n) => {
      for (let k = 1; k <= 3; k++) {
        const b = model.getObjectByName(`${f}_0${k}_${s}`); if (!b) continue; const w = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv).invert();
        // Le pouce se rabat en travers de la paume, moins que les autres doigts.
        const a = across.clone(); if (f === 'thumb') { const d = at(`thumb_03_${s}`)!.sub(at(`thumb_01_${s}`)!).normalize(); a.copy(i).sub(at(`thumb_01_${s}`)!).cross(d).normalize(); a.addScaledVector(d, -a.dot(d)).normalize(); a.negate(); }
        out.push({ b, rest: b.quaternion.clone(), ax: a.applyQuaternion(w).normalize(), k: f === 'thumb' ? 0.85 : k === 1 ? 1.35 : k === 2 ? 1.65 : 1.05, f: n + (s === 'l' ? 0 : 7), left: s === 'l' });
      }
    });
  }
  return out;
}

/** Bord latéral de la ceinture au repos, bras exclus. */
function beltWidth(model: THREE.Object3D, y0: number): number {
  let best = 0; const p = new THREE.Vector3();
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh) return; let w = widths.get(m.geometry);
    if (w === undefined) {
      w = 0; const g = m.geometry; const si = g.attributes.skinIndex; const sw = g.attributes.skinWeight; m.skeleton.update();
      for (let i = 0; i < g.attributes.position.count; i++) {
        let top = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, top)) top = k;
        if (/arm|hand|clavicle|finger|thumb/.test(m.skeleton.bones[si.getComponent(i, top)]?.name ?? '')) continue;
        model.worldToLocal(m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld));
        if (Math.abs(p.y - y0 - 0.04) < 0.08 && Math.abs(p.z) < 0.07) w = Math.max(w, Math.abs(p.x));
      }
      widths.set(g, w);
    }
    best = Math.max(best, w);
  });
  return best > 0.1 && best < 0.4 ? best : 0.17;
}

/** Mannequin gris : prototype et secours si un modèle manque. */
export function mannequin(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardNodeMaterial({ color: 0x9a7458, roughness: 0.75 });
  const belt = new THREE.MeshStandardNodeMaterial({ color, roughness: 0.8 });
  const mk = (n: string, p: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone(); b.name = n; b.position.set(x, y, z); p.add(b); return b;
  };
  const cap = (b: THREE.Object3D, r: number, l: number, dy: number, m: THREE.Material = mat): void => {
    const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m); c.position.y = dy; c.castShadow = true; b.add(c);
  };
  const pel = mk('pelvis', g, 0, 0.88, 0); const s1 = mk('spine_01', pel, 0, 0.1, 0); const s2 = mk('spine_02', s1, 0, 0.12, 0); const s3 = mk('spine_03', s2, 0, 0.12, 0);
  const n = mk('neck_01', s3, 0, 0.2, 0); const h = mk('head', n, 0, 0.08, 0);
  cap(pel, 0.15, 0.08, 0.02, belt); cap(s1, 0.155, 0.1, 0.02, belt); cap(s3, 0.14, 0.12, 0.05); cap(n, 0.05, 0.06, 0.02); cap(h, 0.09, 0.07, 0.09);
  for (const [s, k] of [['l', 1], ['r', -1]] as const) {
    const c = mk(`clavicle_${s}`, s3, k * 0.04, 0.15, 0); const u = mk(`upperarm_${s}`, c, k * 0.15, 0, 0); const lo = mk(`lowerarm_${s}`, u, 0, -0.27, 0); const ha = mk(`hand_${s}`, lo, 0, -0.24, 0);
    cap(u, 0.045, 0.2, -0.13); cap(lo, 0.037, 0.18, -0.12); cap(ha, 0.035, 0.07, -0.05);
    const t = mk(`thigh_${s}`, pel, k * 0.09, -0.03, 0); const cf = mk(`calf_${s}`, t, 0, -0.4, 0); const f = mk(`foot_${s}`, cf, 0, -0.38, 0); mk(`ball_${s}`, f, 0, -0.05, 0.13);
    cap(t, 0.075, 0.28, -0.2); cap(cf, 0.05, 0.28, -0.19);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.24), mat); foot.position.set(0, -0.04, 0.06); foot.castShadow = true; f.add(foot);
  }
  return g;
}
