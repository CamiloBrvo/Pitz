// Pagne et cheveux : chaînes de ressorts posées sur les os du modèle. Sans ces os, rien n'est calculé.
import * as THREE from 'three/webgpu';
import { windAt, windTime } from './wind.ts';

/** Raideur (rappel vers la forme au repos, 1/s), amortissement (1/s), prise au vent, poids. */
interface Spec { names: readonly string[]; stiff: number; drag: number; wind: number; weight: number; round: 'legs' | 'back' }
const SPECS: readonly Spec[] = [
  { names: ['loin_f_1', 'loin_f_2', 'loin_f_3'], stiff: 7, drag: 3.2, wind: 4.5, weight: 1, round: 'legs' },
  { names: ['loin_b_1', 'loin_b_2', 'loin_b_3'], stiff: 7, drag: 3.2, wind: 5, weight: 1, round: 'legs' },
  { names: ['hair_1', 'hair_2', 'hair_3', 'hair_4'], stiff: 5.5, drag: 3.4, wind: 2.6, weight: 1.25, round: 'back' },
];
const gust = new THREE.Vector3(); let heure = 0;
const STEP = 1 / 120; const G = 9.8;

const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3(); const d = new THREE.Vector3(); const w = new THREE.Vector3(); const was = new THREE.Vector3();
const q0 = new THREE.Quaternion(); const q1 = new THREE.Quaternion(); const q2 = new THREE.Quaternion(); const s0 = new THREE.Vector3();

class Chain {
  readonly #bones: THREE.Object3D[]; readonly #rest: THREE.Quaternion[]; readonly #tip: THREE.Vector3[] = [];
  readonly #p: THREE.Vector3[]; readonly #o: THREE.Vector3[]; readonly #t: THREE.Vector3[]; readonly #len: number[] = [];
  readonly #spec: Spec; readonly #balls: { from: THREE.Object3D; to: THREE.Object3D; r: number }[] = []; #ready = false; readonly #phase: number; readonly #turn = new THREE.Quaternion(); #calm = 0;

  constructor(bones: THREE.Object3D[], spec: Spec, body: THREE.Object3D, seed: number) {
    this.#bones = bones; this.#spec = spec; this.#phase = seed * 1.7; this.#rest = bones.map((x) => x.quaternion.clone());
    // Bout de chaque os dans son propre repère ; le dernier prolonge le précédent.
    for (let i = 0; i < bones.length; i++) this.#tip.push(i + 1 < bones.length ? bones[i + 1].position.clone() : this.#tip[i - 1].clone().multiplyScalar(0.9));
    const n = bones.length + 1; const mk = (): THREE.Vector3[] => Array.from({ length: n }, () => new THREE.Vector3()); this.#p = mk(); this.#o = mk(); this.#t = mk();
    body.updateMatrixWorld(true); for (let i = 0; i < bones.length; i++) this.#len.push(a.copy(this.#tip[i]).applyMatrix4(bones[i].matrixWorld).distanceTo(b.setFromMatrixPosition(bones[i].matrixWorld)));
    const add = (f: string, t: string, r: number): void => { const x = body.getObjectByName(f); const y = body.getObjectByName(t); if (x && y) this.#balls.push({ from: x, to: y, r }); };
    if (spec.round === 'legs') { add('thigh_l', 'calf_l', 0.095); add('thigh_r', 'calf_r', 0.095); add('calf_l', 'foot_l', 0.065); add('calf_r', 'foot_r', 0.065); } else { add('head', 'neck_01', 0.1); add('neck_01', 'spine_03', 0.09); add('spine_03', 'spine_01', 0.14); }
  }

  /** Prochaine image : la chaîne repart de son équilibre, sans rien garder de l'image précédente. */
  settle(): void { this.#ready = false; }

  #h = STEP;
  update(dt: number, time: number): void {
    const n = this.#bones.length; const p = this.#p; const o = this.#o; const t = this.#t; const s = this.#spec;
    // Forme au repos, portée par le corps.
    const par = this.#bones[0].parent!; par.matrixWorld.decompose(a, q0, s0); t[0].copy(this.#bones[0].position).applyMatrix4(par.matrixWorld); q1.copy(q0);
    for (let i = 0; i < n; i++) { q1.multiply(this.#rest[i]); a.copy(this.#tip[i]).applyQuaternion(q1).setLength(this.#len[i]); t[i + 1].copy(t[i]).add(a); }
    // Apparition, téléportation ou pivot en une image : le corps n'a pas bougé, il a été placé. Aucun élan ne passe aux tissus.
    const placed = !this.#ready || p[0].distanceToSquared(t[0]) > 0.16 || Math.abs(this.#turn.dot(q0)) < 0.9; this.#turn.copy(q0);
    if (placed) { for (let i = 0; i <= n; i++) { p[i].copy(t[i]); o[i].copy(t[i]); } this.#ready = true; this.#calm = 3; }
    // Les trois premières images relaxent la chaîne d'un coup : la pose du corps, elle aussi, vient d'être posée.
    const calm = this.#calm > 0; if (calm) this.#calm--;
    const steps = calm ? 90 : Math.min(4, Math.max(1, Math.round(dt / STEP))); const h = calm ? STEP : dt / steps;
    if (h > 0) {
      // L'élan est gardé en déplacement par pas : au ralenti, le pas raccourcit et l'élan avec lui, sinon le tissu bondit.
      const same = Math.min(4, h / this.#h); this.#h = h;
      was.copy(p[0]); // attache à l'image précédente, dans un vecteur à elle : `a` sert aussi aux collisions
      for (let k = 1; k <= steps; k++) {
        p[0].lerpVectors(was, t[0], k / steps); const keep = Math.exp(-s.drag * h) * (k === 1 ? same : 1); windAt(p[0].x, p[0].z, heure, gust); const force = Math.hypot(gust.x, gust.z); w.set(gust.x, force * 0.15, gust.z).multiplyScalar(s.wind);
        for (let i = 1; i <= n; i++) {
          const x = p[i]; b.copy(x); x.x += (x.x - o[i].x) * keep + (w.x + Math.sin(time * 6 + i * 1.3 + this.#phase) * s.wind * force * 0.35) * h * h; x.y += (x.y - o[i].y) * keep + (w.y - G * s.weight) * h * h; x.z += (x.z - o[i].z) * keep + w.z * h * h; o[i].copy(b);
          // Rappel vers le repos, plus ferme près de l'attache.
          x.lerp(t[i], 1 - Math.exp(-s.stiff * (s.round === 'back' ? 1.9 - 1.5 * (i / n) : 1.6 - i / n) * h));
        }
        for (let r = 0; r < 2; r++) { this.#collide(); for (let i = 1; i <= n; i++) { d.subVectors(p[i], p[i - 1]); const l = d.length() || 1; p[i].copy(p[i - 1]).addScaledVector(d, this.#len[i - 1] / l); } }
      }
    }
    // Rotation de chaque os vers le maillon suivant.
    q1.copy(q0);
    for (let i = 0; i < n; i++) { q2.copy(q1).multiply(this.#rest[i]); a.copy(this.#tip[i]).applyQuaternion(q2).normalize(); d.subVectors(p[i + 1], p[i]).normalize(); q0.setFromUnitVectors(a, d); q2.premultiply(q0); this.#bones[i].quaternion.copy(q1.invert().multiply(q2)); q1.copy(q2); }
  }

  #collide(): void {
    for (const g of this.#balls) {
      a.setFromMatrixPosition(g.from.matrixWorld); b.setFromMatrixPosition(g.to.matrixWorld).sub(a); const l = b.lengthSq() || 1;
      for (let i = 1; i < this.#p.length; i++) { const x = this.#p[i]; c.subVectors(x, a); const u = Math.min(1, Math.max(0, c.dot(b) / l)); c.addScaledVector(b, -u); const m = c.length(); if (m < g.r && m > 1e-4) x.addScaledVector(c, g.r / m - 1); }
    }
    // Un pan est large : il repose sur les deux cuisses à la fois et ne tombe jamais entre elles, ni ne passe de l'autre côté.
    if (this.#spec.round === 'legs' && this.#balls.length > 1) {
      const [l, r] = this.#balls; a.setFromMatrixPosition(l.from.matrixWorld).add(b.setFromMatrixPosition(r.from.matrixWorld)).multiplyScalar(0.5); b.setFromMatrixPosition(l.to.matrixWorld).add(c.setFromMatrixPosition(r.to.matrixWorld)).multiplyScalar(0.5).sub(a);
      const l2 = b.lengthSq() || 1; d.subVectors(this.#p[0], a); d.addScaledVector(b, -d.dot(b) / l2).normalize();
      for (let i = 1; i < this.#p.length; i++) { const x = this.#p[i]; c.subVectors(x, a); const u = c.dot(b) / l2; const far = Math.min(1, Math.max(0, (u - 0.75) / 0.6)); if (far >= 1) continue; c.addScaledVector(b, -Math.max(0, u)); const h = c.dot(d); const g = 0.105 * (1 - far); if (h < g) x.addScaledVector(d, (g - h) * (1 - far)); }
    }
    for (let i = 1; i < this.#p.length; i++) if (this.#p[i].y < 0.02) this.#p[i].y = 0.02;
  }
}

/** Un pan de tissu ou une queue de cheval par chaîne d'os présente dans le modèle. */
export class Cloth {
  readonly #chains: Chain[] = []; readonly #root: THREE.Object3D;
  constructor(body: THREE.Object3D, root: THREE.Object3D, seed: number) {
    this.#root = root;
    for (const s of SPECS) { const bones = s.names.map((n) => body.getObjectByName(n)); if (bones.every((x) => x !== undefined)) this.#chains.push(new Chain(bones as THREE.Object3D[], s, body, seed)); }
  }
  get active(): boolean { return this.#chains.length > 0; }
  /** À appeler quand le corps est placé d'un coup, ou à un changement de plan. */
  settle(): void { for (const x of this.#chains) x.settle(); }
  update(dt: number, time: number): void { if (!this.#chains.length) return; if (dt > 0.2) this.settle(); heure = windTime(); this.#root.updateMatrixWorld(true); for (const x of this.#chains) x.update(Math.min(dt, 0.05), time); }
}
