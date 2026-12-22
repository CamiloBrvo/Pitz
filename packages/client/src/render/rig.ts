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
  clear(): this { this.r.fill(0); this.x = this.y = this.z = this.pitch = this.roll = this.yaw = 0; return this; }
  add(b: number, x: number, y = 0, z = 0): void { const i = b * 3; this.r[i] += x; this.r[i + 1] += y; this.r[i + 2] += z; }
  damp(t: Pose, k: number): void {
    for (let i = 0; i < this.r.length; i++) this.r[i] += (t.r[i] - this.r[i]) * k;
    this.x += (t.x - this.x) * k; this.y += (t.y - this.y) * k; this.z += (t.z - this.z) * k;
    this.pitch += (t.pitch - this.pitch) * k; this.roll += (t.roll - this.roll) * k; this.yaw += (t.yaw - this.yaw) * k;
  }
}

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
    this.#base.copy(pos[B.pelvis]); this.pelvisHeight = this.#base.y;
    const pel = this.#bones[B.pelvis];
    if (pel) this.#toLocal.copy(pel.parent!.matrixWorld).invert().multiply(model.matrixWorld);
    if (at) at.add(model);
  }

  bone(n: BoneName): THREE.Object3D | null { return this.#bones[B[n]]; }

  apply(p: Pose, lift: number): void {
    e.set(p.pitch, p.yaw, p.roll, 'YXZ'); this.#body.setFromEuler(e);
    for (let i = 0; i < BONES.length; i++) {
      const b = this.#bones[i]; if (!b) continue;
      const par = this.#parent[i]; const k = i * 3;
      e.set(p.r[k], p.r[k + 1], p.r[k + 2], 'YXZ'); q.setFromEuler(e);
      this.#cum[i].copy(par < 0 ? this.#body : this.#cum[par]).multiply(q);
      this.#world[i].copy(this.#cum[i]).multiply(this.#cal[i]).multiply(this.#rest[i]);
      // Parent réel de l'os : os canonique, ou nœud intermédiaire resté au repos relatif.
      q.copy(par < 0 ? this.#restParent[i] : this.#world[par]);
      if (par >= 0) q.multiply(tmp.copy(this.#rest[par]).invert().multiply(this.#restParent[i]));
      b.quaternion.copy(q.invert().multiply(this.#world[i]));
    }
    const pel = this.#bones[B.pelvis]; if (!pel) return;
    v.set(this.#base.x + p.x, this.#base.y + p.y, this.#base.z + p.z).applyMatrix4(this.#toLocal);
    pel.position.copy(v);
    // Pose les appuis exactement au sol.
    pel.updateMatrixWorld(true);
    let low = 9;
    for (const [n, r] of GROUND) {
      const b = this.#bones[B[n]]; if (!b) continue;
      const y = b.matrixWorld.elements[13] - this.#ground - r; if (y < low) low = y;
    }
    v.set(this.#base.x + p.x, this.#base.y + p.y - low + lift, this.#base.z + p.z).applyMatrix4(this.#toLocal);
    pel.position.copy(v);
  }

  #ground = 0;
  /** Hauteur du sol sous le personnage, dans le monde. */
  setGround(y: number): void { this.#ground = y; void this.#model; }
}
const tmp = new THREE.Quaternion();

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
