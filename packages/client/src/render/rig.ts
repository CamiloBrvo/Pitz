import * as THREE from 'three/webgpu';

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

/** Posture : angles (x, y, z) par os dans les axes du personnage, qui regarde +Z, sa gauche vers +X. */
export class Pose {
  readonly r = new Float32Array(BONES.length * 3);
  /** Déplacement du bassin et bascule du corps entier. */
  x = 0; y = 0; z = 0; pitch = 0; roll = 0; yaw = 0;
  /** 1 : les jambes visent `feet` (appuis plantés) et `y` abaisse le bassin. 0 : jambes en angles, corps posé au sol. */
  ik = 0;
  /** Par pied, gauche puis droit, dans le repère du corps : x, garde au sol, z, orientation, talon levé (+) ou pointe levée (-). */
  readonly feet = new Float32Array(10);
  /** Par main, gauche puis droite : x, y, z du poignet dans le repère du corps, puis poids. */
  readonly hands = new Float32Array(8);
  /** Appuis voulus : demi-écart, avance de chaque pied, orientation des jambes, vivacité du replacement. */
  width = 0.15; zl = 0; zr = 0; legYaw = 0; quick = 0;
  /** Pied gauche et pied droit repliés sous le corps, en mètres (sauts). */
  tl = 0; tr = 0;
  clear(): this {
    this.r.fill(0); this.hands.fill(0); this.x = this.y = this.z = this.pitch = this.roll = this.yaw = this.ik = this.zl = this.zr = this.legYaw = this.quick = this.tl = this.tr = 0;
    this.width = 0.15; return this;
  }
  hand(left: boolean, x: number, y: number, z: number, w: number): void { const i = left ? 0 : 4; this.hands[i] = x; this.hands[i + 1] = y; this.hands[i + 2] = z; this.hands[i + 3] = w; }
  add(b: number, x: number, y = 0, z = 0): void { const i = b * 3; this.r[i] += x; this.r[i + 1] += y; this.r[i + 2] += z; }
  damp(t: Pose, k: number): void {
    for (let i = 0; i < this.r.length; i++) this.r[i] += (t.r[i] - this.r[i]) * k;
    this.x += (t.x - this.x) * k; this.y += (t.y - this.y) * k; this.z += (t.z - this.z) * k;
    this.ik += (t.ik - this.ik) * k; this.tl += (t.tl - this.tl) * k; this.tr += (t.tr - this.tr) * k;
    for (let i = 0; i < 8; i += 4) {
      const fresh = this.hands[i + 3] < 0.02;
      if (t.hands[i + 3] > 0) for (let j = 0; j < 3; j++) this.hands[i + j] += (t.hands[i + j] - this.hands[i + j]) * (fresh ? 1 : k);
      this.hands[i + 3] += (t.hands[i + 3] - this.hands[i + 3]) * k;
    }
    this.pitch += (t.pitch - this.pitch) * k; this.roll += (t.roll - this.roll) * k; this.yaw += (t.yaw - this.yaw) * k;
  }
}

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
    if (at) at.add(model);
  }

  bone(n: BoneName): THREE.Object3D | null { return this.#bones[B[n]]; }

  apply(p: Pose, lift: number): void {
    e.set(p.pitch, p.yaw, p.roll, 'YXZ'); this.#body.setFromEuler(e);
    for (let i = 0; i < BONES.length; i++) {
      if (!this.#bones[i]) continue; const par = this.#parent[i]; const k = i * 3;
      e.set(p.r[k], p.r[k + 1], p.r[k + 2], 'YXZ'); q.setFromEuler(e);
      this.#cum[i].copy(par < 0 ? this.#body : this.#cum[par]).multiply(q);
    }
    const pel = this.#bones[B.pelvis]; if (!pel) return;
    pp.set(this.#base.x + p.x, this.#base.y + p.y + lift, this.#base.z + p.z);
    if (p.ik > 0.001) { pp.y = this.#standing(p, pp, lift); for (let s = 0; s < 2; s++) this.#leg(s, p, pp, lift); }
    for (let s = 0; s < 2; s++) if (p.hands[s * 4 + 3] > 0.01) this.#arm(s, p, pp);
    for (let i = 0; i < BONES.length; i++) {
      const b = this.#bones[i]; if (!b) continue; const par = this.#parent[i];
      this.#world[i].copy(this.#cum[i]).multiply(this.#cal[i]).multiply(this.#rest[i]);
      // Parent réel de l'os : os canonique, ou nœud intermédiaire resté au repos relatif.
      q.copy(par < 0 ? this.#restParent[i] : this.#world[par]);
      if (par >= 0) q.multiply(tmp.copy(this.#rest[par]).invert().multiply(this.#restParent[i]));
      b.quaternion.copy(q.invert().multiply(this.#world[i]));
    }
    pel.position.copy(v.copy(pp).applyMatrix4(this.#toLocal));
    pel.updateMatrixWorld(true);
    let low = 9;
    for (const [n, r] of GROUND) {
      const b = this.#bones[B[n]]; if (!b) continue;
      const y = b.matrixWorld.elements[13] - this.#ground - r; if (y < low) low = y;
    }
    // Sans appuis visés, le point le plus bas touche le sol ; avec, on interdit seulement de le traverser.
    const free = -low + lift; const held = Math.max(0, -low - 0.012);
    const dy = free + (held - free) * Math.min(1, p.ik); pp.y += dy; pel.matrixWorld.elements[13] += dy;
    pel.position.copy(v.copy(pp).applyMatrix4(this.#toLocal));
  }

  /** Hauteur du bassin que les deux jambes peuvent atteindre sans s'étirer. */
  #standing(p: Pose, at: THREE.Vector3, lift: number): number {
    let y = at.y;
    for (let s = 0; s < 2; s++) {
      const [t, c, f] = LEGS[s]; const j = s * 5; this.#joint(t, B.pelvis, at, hj); this.#ankle(p, s, lift);
      const len = (this.#len(t, c) + this.#len(c, f)) * 0.985; const h2 = (hj.x - tgt.x) ** 2 + (hj.z - tgt.z) ** 2;
      const top = tgt.y + Math.sqrt(Math.max(0.09, len * len - h2)) - (hj.y - at.y);
      // Le pied en l'air ne tire pas le bassin vers le bas.
      if (top < y) y += (top - y) * Math.max(0, 1 - Math.max(0, p.feet[j + 1]) * 14);
    }
    return y;
  }
  #len(a: number, b: number): number { return this.#pos[a].distanceTo(this.#pos[b]); }
  /** Position d'une articulation attachée à `from`, dont la position est `at`. */
  #joint(i: number, from: number, at: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.subVectors(this.#pos[i], this.#pos[from]).applyQuaternion(this.#cum[from]).add(at); }

  /** Cheville visée : le pied pivote sur la pointe ou sur le talon, jamais dans le vide. Remplit `tgt` et `qf`. */
  #ankle(p: Pose, s: number, lift: number): void {
    const f = LEGS[s][2]; const j = s * 5; const yaw = p.feet[j + 3]; const tuck = s ? p.tr : p.tl; const a = p.feet[j + 4] + tuck * 2.2;
    const toe = this.#pos[LEGS[s][3]].z - this.#pos[f].z; const r = a > 0 ? toe : -0.05; const h = this.#heel;
    // Pivot au sol, puis cheville tournée autour de lui.
    const back = -r * Math.cos(a) + h * Math.sin(a); const up = r * Math.sin(a) + h * Math.cos(a);
    const z = r + back; tgt.set(p.feet[j] + Math.sin(yaw) * z, this.#pos[f].y - h + up + p.feet[j + 1] + lift + tuck, p.feet[j + 2] + Math.cos(yaw) * z);
    e.set(a, yaw, 0, 'YXZ'); qf.setFromEuler(e);
  }

  #leg(s: number, p: Pose, at: THREE.Vector3, lift: number): void {
    const [t, c, f, b] = LEGS[s]; this.#joint(t, B.pelvis, at, hj); this.#ankle(p, s, lift);
    const yaw = p.feet[s * 5 + 3]; pole.set(Math.sin(yaw), 0.12, Math.cos(yaw));
    this.#two(t, c, hj, pole, p.ik);
    this.#cum[f].slerp(qf, p.ik); this.#cum[b].copy(this.#cum[f]);
  }

  #arm(s: number, p: Pose, at: THREE.Vector3): void {
    const [u, l, h] = ARMS[s]; const j = s * 4; const w = p.hands[j + 3];
    // Chaîne bassin → épaule.
    this.#joint(B.spine_01, B.pelvis, at, hj); mid.copy(hj);
    for (let i: number = B.spine_01; i !== u;) { const n: number = i < B.spine_03 ? i + 1 : i === B.spine_03 ? u - 1 : u; this.#joint(n, i, mid, hj); mid.copy(hj); i = n; }
    tgt.set(p.hands[j], p.hands[j + 1], p.hands[j + 2]); pole.set(s === 0 ? 0.45 : -0.45, -1, -0.45);
    // Le coude plie vers l'arrière : l'axe avant de l'os regarde à l'opposé du coude.
    this.#two(u, l, hj, pole, w, -1); this.#cum[h].slerp(this.#cum[l], w);
  }

  /** Chaîne à deux os de `from` vers `tgt`, pliée du côté de `pole`. */
  #two(a: number, b: number, from: THREE.Vector3, bend: THREE.Vector3, w: number, face = 1): void {
    const end = a === B.thigh_l ? B.foot_l : a === B.thigh_r ? B.foot_r : b + 1; const l1 = this.#len(a, b); const l2 = this.#len(b, end);
    dir.subVectors(tgt, from); const d = Math.min((l1 + l2) * 0.998, Math.max(Math.abs(l1 - l2) + 0.03, dir.length())); dir.normalize();
    bend.addScaledVector(dir, -bend.dot(dir)); if (bend.lengthSq() < 1e-5) bend.set(0, 0, 1); bend.normalize();
    const k = (l1 * l1 + d * d - l2 * l2) / (2 * d); const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    mid.copy(from).addScaledVector(dir, k).addScaledVector(bend, h);
    this.#aim(qa, from, mid, bend, face); tgt.copy(from).addScaledVector(dir, d); this.#aim(qb, mid, tgt, bend, face);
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
const tmp = new THREE.Quaternion();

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
