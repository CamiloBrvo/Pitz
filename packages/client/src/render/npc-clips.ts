// Gestes du public. Chaque geste est une fonction du temps, résolue sur le squelette de chaque variante (24 os, taille et proportions propres),
// puis rangée dans une texture : deux texels par os et par image (rotation, translation). La carte graphique lit cette texture, le processeur n'anime personne.
import * as THREE from 'three/webgpu';

/** Ordre des os dans crowd_people.glb (chr_npc.py). */
export const BONES = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'fingers_l', 'thigh_l', 'calf_l', 'foot_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'fingers_r', 'thigh_r', 'calf_r', 'foot_r', 'item'] as const;
export const NB = BONES.length;
const PELVIS = 1; const SPINE = [2, 3, 4]; const CHEST = 4; const NECK = 5; const HEAD = 6; const ITEM = 23;
const L = 0; const R = 1; type Side = 0 | 1; const CLAV = [7, 15]; const UPPER = [8, 16]; const LOWER = [9, 17]; const HAND = [10, 18]; const FING = [11, 19]; const THIGH = [12, 20]; const CALF = [13, 21]; const FOOT = [14, 22]; const SG = [1, -1];

export type V = [number, number, number];
/** Squelette d'une variante, dans la pose du maillage exporté. x = sa gauche, y = haut, z = devant. */
export interface Frame { joints: V[]; ends: Record<string, V>; seat: boolean; H: number; /** Épaisseur habillée par tranche de 5 cm, devant et sur le côté : les mains restent hors des étoffes. */ front?: Float32Array; side?: Float32Array }
/** Bras libre, bras qui garde sa pose d'origine (objet en main), ou deux mains sur l'objet « item ». */
export type Arms = 'free' | 'held' | 'item';
export interface Kit { l: Arms; r: Arms }

const { sin, cos, PI, max, min, abs, sqrt, floor } = Math; const TAU = PI * 2;
const ss = (a: number, b: number, x: number): number => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const q0 = new THREE.Quaternion(); const v0 = new THREE.Vector3(); const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3(); const v3 = new THREE.Vector3(); const e0 = new THREE.Euler();

/** Corps à poser. Les réglages repartent de zéro à chaque image ; `solve` en déduit les 24 os. */
export class Pose {
  readonly f: Frame; readonly kit: Kit; readonly k: number;
  /** Bassin : décalage en mètres, puis lacet, tangage (avant positif), roulis. */
  hip: V = [0, 0, 0]; turn: V = [0, 0, 0];
  /** Buste et tête : lacet, tangage (avant positif), roulis. */
  back: V = [0, 0, 0]; head: V = [0, 0, 0]; shrug: [number, number] = [0, 0]; curl: [number, number] = [0, 0]; wrist: [number, number] = [0, 0]; twist: [number, number] = [0, 0];
  /** Pieds : décalage du pied et bascule. */
  foot: [V, V] = [[0, 0, 0], [0, 0, 0]]; toe: [number, number] = [0, 0];
  item: V = [0, 0, 0]; spin: V = [0, 0, 0];
  /** Personne assise : 0 sur son banc, 1 debout devant lui. */ up = 0;
  readonly #arm: [{ u: V; f: V; to: V | null; pole: V; keep: boolean }, { u: V; f: V; to: V | null; pole: V; keep: boolean }];
  readonly #rest: { u: V; f: V }[]; readonly #q = BONES.map(() => new THREE.Quaternion()); readonly #p = BONES.map(() => new THREE.Vector3());

  constructor(f: Frame, kit: Kit) {
    this.f = f; this.kit = kit; this.k = f.H / 1.6; const arm = (): { u: V; f: V; to: V | null; pole: V; keep: boolean } => ({ u: [0, -1, 0], f: [0, -1, 0], to: null, pole: [0, -1, 0], keep: false }); this.#arm = [arm(), arm()];
    this.#rest = [L, R].map((s) => ({ u: this.#dir(UPPER[s], LOWER[s]), f: this.#dir(LOWER[s], HAND[s]) }));
  }
  #dir(a: number, b: number): V { const p = this.f.joints[a]; const q = this.f.joints[b]; v0.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); return [v0.x, v0.y, v0.z]; }
  /** Vêtement ample à cette hauteur : les mains se joignent au lieu de se croiser. */
  wide(y: number): boolean { return (this.f.front?.[floor(y / 0.05)] ?? 0) > 0.15; }
  /** Écart du bras pendant : assez pour que la main longe le vêtement. */
  #open(s: Side): number { const j = this.f.joints; const a = j[UPPER[s]]; const n = this.#len(UPPER[s], LOWER[s]) + this.#len(LOWER[s], HAND[s]); const w = this.f.side; if (!w) return 0.17; let m = 0; for (let y = a[1] - n * 1.15; y < a[1] - n * 0.45; y += 0.05) m = max(m, w[max(0, floor(y / 0.05))] ?? 0); return max(0.17, min(0.55, (m + 0.055 - abs(a[0])) / (n * 0.92))); }
  free(s: Side): boolean { return (s === L ? this.kit.l : this.kit.r) === 'free'; }
  get seat(): boolean { return this.f.seat && this.up < 0.5; }
  /** Épaule au repos : repère des gestes, assis ou debout. */
  get high(): number { return this.f.joints[UPPER[L]][1]; }
  reset(): void {
    this.up = 0;
    for (const v of [this.hip, this.turn, this.back, this.head, this.item, this.spin, this.foot[0], this.foot[1]]) v.fill(0); for (const v of [this.shrug, this.curl, this.wrist, this.toe, this.twist]) v.fill(0); this.curl[L] = 0.10; this.curl[R] = 0.16;
    for (const s of [L, R] as Side[]) { const a = this.#arm[s]; a.to = null; a.keep = !this.free(s) || this.f.seat; a.u = [...this.#rest[s].u]; a.f = [...this.#rest[s].f]; if (!a.keep) { a.u = [SG[s] * this.#open(s), -1, 0.03]; a.f = [SG[s] * 0.02, -1, 0.24]; } }
  }
  /** Bras par directions, dans le repère du buste. Sans effet sur une main occupée. */
  arm(s: Side, u: V, f: V): void { if (!this.free(s)) return; const a = this.#arm[s]; a.u = [u[0] * SG[s], u[1], u[2]]; a.f = [f[0] * SG[s], f[1], f[2]]; a.to = null; a.keep = false; }
  /** Main posée en un point du corps (mètres, x vers l'extérieur), coude vers `pole`. */
  reach(s: Side, x: number, y: number, z: number, pole: V = [1, -0.4, -0.3]): void { if (!this.free(s)) return; const a = this.#arm[s]; const i = floor(y / 0.05); const w = this.f.front; if (w && z > 0.02 && x < 0.2 && y < this.f.joints[NECK][1]) z = max(z, max(w[i] ?? 0, w[i - 1] ?? 0) + 0.035 + 0.02 * s); else if (this.f.side && z <= 0.05) x = max(x, (this.f.side[i] ?? 0) + 0.01); a.to = [x * SG[s], y, z]; a.pole = [pole[0] * SG[s], pole[1], pole[2]]; a.keep = false; }
  /** Balancement léger ajouté au bras en place. */
  swing(s: Side, x: number, z: number, bend = 0): void { const a = this.#arm[s]; if (a.to || !this.free(s) || this.seat) return; a.u = [a.u[0] + x, a.u[1], a.u[2] + z]; a.f = [a.f[0] + x, a.f[1], a.f[2] + z + bend]; }

  /** Bras chargé : l'objet monte ou s'avance avec la main, sans changer de prise. */
  lift(k: number, sway = 0): void {
    if (this.kit.l === 'item' && this.kit.r === 'item') { this.item[1] += 0.16 * k * this.k; this.item[2] += 0.05 * k; this.item[0] += 0.03 * sway; this.spin[2] += 0.07 * sway; this.spin[1] -= 0.10 * k; return; }
    for (const s of [L, R] as Side[]) if ((s === L ? this.kit.l : this.kit.r) === 'held') { const a = this.#arm[s]; a.u = [a.u[0] + SG[s] * 0.25 * k + 0.08 * sway, a.u[1] + 0.45 * k, a.u[2] + 0.35 * k]; a.f = [a.f[0] + 0.22 * sway, a.f[1] + 0.35 * k, a.f[2] + 0.1 * k]; }
  }

  #aim(b: number, parent: THREE.Quaternion, rest: V, d: THREE.Vector3): void { v3.set(rest[0], rest[1], rest[2]).normalize().applyQuaternion(parent); q0.setFromUnitVectors(v3, v2.copy(d).normalize()); this.#q[b].copy(q0).multiply(parent); }
  /** Position de l'os `b`, enfant de `a`. */
  #hang(b: number, a: number): void { const j = this.f.joints; this.#p[b].set(j[b][0] - j[a][0], j[b][1] - j[a][1], j[b][2] - j[a][2]).applyQuaternion(this.#q[a]).add(this.#p[a]); }
  /** Deux segments vers une cible : rend le coude ou le genou dans `out`. */
  #two(a: THREE.Vector3, to: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3): void {
    v0.subVectors(to, a); const d = min(v0.length(), (l1 + l2) * 0.998); v0.normalize(); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d); const h = sqrt(max(0, l1 * l1 - x * x)); pole.addScaledVector(v0, -pole.dot(v0)).normalize(); out.copy(a).addScaledVector(v0, x).addScaledVector(pole, h); to.copy(a).addScaledVector(v0, d);
  }
  #len(a: number, b: number): number { const p = this.f.joints[a]; const q = this.f.joints[b]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }

  solve(): void {
    const j = this.f.joints; const q = this.#q; const p = this.#p; q[0].identity(); p[0].set(0, 0, 0); const eul = (b: number, a: number, v: V, k: number): void => { q[b].copy(q[a]).multiply(q0.setFromEuler(e0.set(v[1] * k, v[0] * k, v[2] * k, 'YXZ'))); };
    if (this.f.seat && this.up > 0) {                                                // le poids passe sur les pieds, puis les jambes se tendent
      const c = ss(0, 0.55, this.up); const g = ss(0.22, 1, this.up); const leg = (this.#len(THIGH[L], CALF[L]) + this.#len(CALF[L], FOOT[L])) * 0.985; const high = (j[FOOT[L]][1] + j[FOOT[R]][1]) / 2 + leg - (j[THIGH[L]][1] - j[PELVIS][1]); this.hip[1] += (high - j[PELVIS][1]) * g; this.hip[2] += ((j[FOOT[L]][2] + j[FOOT[R]][2]) / 2 + 0.05 - j[PELVIS][2]) * c; this.back[1] += 0.62 * sin(PI * min(1, this.up * 1.05)) * (1 - 0.4 * this.up); this.head[1] -= 0.25 * sin(PI * this.up);
    }
    q[PELVIS].setFromEuler(e0.set(this.turn[1], this.turn[0], this.turn[2], 'YXZ')); p[PELVIS].set(j[PELVIS][0] + this.hip[0], j[PELVIS][1] + this.hip[1], j[PELVIS][2] + this.hip[2]);
    let a = PELVIS; for (const b of SPINE) { this.#hang(b, a); eul(b, a, this.back, 1 / 3); a = b; }
    this.#hang(NECK, CHEST); eul(NECK, CHEST, this.head, 0.45); this.#hang(HEAD, NECK); eul(HEAD, NECK, this.head, 0.55);
    q[ITEM].setFromEuler(e0.set(this.spin[1], this.spin[0], this.spin[2], 'YXZ')); p[ITEM].set(j[ITEM][0] + this.item[0], j[ITEM][1] + this.item[1], j[ITEM][2] + this.item[2]);
    if (this.kit.l === 'item' || this.kit.r === 'item') p[ITEM].add(v0.copy(p[CHEST]).sub(v1.set(j[CHEST][0], j[CHEST][1], j[CHEST][2])).multiplyScalar(0.8));
    for (const s of [L, R] as Side[]) {
      const [cl, up, lo, ha, fi] = [CLAV[s], UPPER[s], LOWER[s], HAND[s], FING[s]]; const arm = this.#arm[s]; const kind = s === L ? this.kit.l : this.kit.r; this.#hang(cl, CHEST);
      // La clavicule monte avec le bras : sans elle, l'épaule s'écrase.
      const high = arm.to ? ss(0.75, 1.1, (arm.to[1] - j[CHEST][1]) / (0.42 * this.k)) : ss(-0.45, 0.9, arm.u[1] / Math.hypot(...arm.u)); q[cl].copy(q[CHEST]).multiply(q0.setFromEuler(e0.set(0, 0, SG[s] * (this.shrug[s] + high * 0.5)))); this.#hang(up, cl); const l1 = this.#len(up, lo); const l2 = this.#len(lo, ha); const ru = this.#rest[s].u; const rf = this.#rest[s].f; let glued = false;
      if (kind === 'item') { v1.set(j[ha][0] - j[ITEM][0], j[ha][1] - j[ITEM][1], j[ha][2] - j[ITEM][2]).applyQuaternion(q[ITEM]).add(p[ITEM]); glued = true; } else if (arm.to) v1.set(arm.to[0], arm.to[1], arm.to[2]).sub(p[0].set(j[CHEST][0], j[CHEST][1], j[CHEST][2])).applyQuaternion(q[CHEST]).add(p[CHEST]);
      p[0].set(0, 0, 0);
      if (glued || arm.to) {
        const pole = glued ? new THREE.Vector3(j[lo][0] - (j[up][0] + j[ha][0]) / 2, j[lo][1] - (j[up][1] + j[ha][1]) / 2, j[lo][2] - (j[up][2] + j[ha][2]) / 2) : new THREE.Vector3(...arm.pole); if (pole.lengthSq() < 1e-6) pole.set(SG[s], -0.5, -0.3); pole.applyQuaternion(q[CHEST]); const to = v1.clone(); const el = new THREE.Vector3(); this.#two(p[up], to, l1, l2, pole, el);
        this.#aim(up, q[cl], ru, el.clone().sub(p[up])); this.#hang(lo, up); this.#aim(lo, q[up], rf, to.sub(p[lo])); this.#hang(ha, lo); if (glued) q[ha].copy(q[ITEM]); else q[ha].copy(q[lo]);
      } else { const d = new THREE.Vector3(...arm.u).applyQuaternion(q[CHEST]); this.#aim(up, q[cl], ru, d); this.#hang(lo, up); d.set(...arm.f).applyQuaternion(q[CHEST]); this.#aim(lo, q[up], rf, d); this.#hang(ha, lo); q[ha].copy(q[lo]); }
      if (!glued) {
        // Pronation partagée entre l'avant-bras et la main, puis flexion du poignet autour de l'axe des doigts.
        const ax = new THREE.Vector3(j[ha][0] - j[lo][0], j[ha][1] - j[lo][1], j[ha][2] - j[lo][2]).normalize(); if (this.twist[s]) { q[ha].multiply(q0.setFromAxisAngle(ax, this.twist[s] * SG[s])); q[lo].multiply(q0.setFromAxisAngle(ax, this.twist[s] * SG[s] * 0.45)); }
        if (this.wrist[s]) q[ha].multiply(q0.setFromAxisAngle(this.#across(s, v2), this.wrist[s]));
      }
      this.#hang(fi, ha); q[fi].copy(q[ha]); if (this.curl[s]) q[fi].multiply(q0.setFromAxisAngle(this.#across(s, v2), this.curl[s]));
    }
    for (const s of [L, R] as Side[]) {
      const [th, ca, fo] = [THIGH[s], CALF[s], FOOT[s]]; this.#hang(th, PELVIS); const to = new THREE.Vector3(j[fo][0] + this.foot[s][0], j[fo][1] + this.foot[s][1], j[fo][2] + this.foot[s][2]); const kn = new THREE.Vector3(); const pole = this.f.seat && this.up < 0.02 ? new THREE.Vector3(j[ca][0] - (j[th][0] + j[fo][0]) / 2, j[ca][1] - (j[th][1] + j[fo][1]) / 2, j[ca][2] - (j[th][2] + j[fo][2]) / 2) : new THREE.Vector3(SG[s] * 0.12, 0, 1).applyQuaternion(q[PELVIS]);
      this.#two(p[th], to, this.#len(th, ca), this.#len(ca, fo), pole, kn); this.#aim(th, q[PELVIS], this.#dir(th, ca), kn.sub(p[th])); this.#hang(ca, th); this.#aim(ca, q[th], this.#dir(ca, fo), to.sub(p[ca])); this.#hang(fo, ca); q[fo].setFromEuler(e0.set(this.toe[s], this.turn[0] * 0.5, 0, 'YXZ'));
    }
  }
  /** Axe des articulations des doigts : positif ferme la main. */
  #across(s: Side, out: THREE.Vector3): THREE.Vector3 { const j = this.f.joints; const a = j[HAND[s]]; const b = this.f.ends[s === L ? 'tip_l' : 'tip_r']; const c = j[FING[s]]; const u = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]); const w = new THREE.Vector3(b[0] - c[0], b[1] - c[1], b[2] - c[2]); return out.crossVectors(u, w).normalize(); }
  /** Écrit rotation puis articulation posée de chaque os : `R (x - repos) + p`. Un fondu entre deux gestes opposés garde ainsi des bras entiers. */
  write(out: Float32Array, at: number): void { for (let b = 0; b < NB; b++) { const o = at + b * 8; const q = this.#q[b]; out[o] = q.x; out[o + 1] = q.y; out[o + 2] = q.z; out[o + 3] = q.w; out[o + 4] = this.#p[b].x; out[o + 5] = this.#p[b].y; out[o + 6] = this.#p[b].z; out[o + 7] = 1; } }
}

/** `u` de 0 à 1 sur la boucle. */
type Act = (p: Pose, u: number) => void;
interface Clip { len: number; fps: number; act: Act }
const w = (u: number, n = 1, ph = 0): number => sin(u * TAU * n + ph);
/** Impulsion : monte vite, retombe doucement. `c` = centre dans la boucle. */
const hit = (u: number, c: number, rise = 0.1, fall = 0.2): number => { let d = u - c; d -= Math.round(d); return d < 0 ? ss(-rise, 0, d) : ss(fall, 0, d); };
const breathe: Act = (p, u) => { p.back[1] += 0.012 * w(u, 2); p.shrug[0] += 0.015 * w(u, 2, 0.4); p.shrug[1] += 0.015 * w(u, 2, 0.4); };
/** Le poids passe d'une jambe à l'autre. */
const shift = (p: Pose, a: number): void => { if (p.seat) { p.back[2] += a * 0.05; return; } p.hip[0] += a * 0.045 * p.k; p.hip[1] -= abs(a) * 0.012; p.turn[2] += -a * 0.05; p.back[2] += a * 0.075; p.turn[0] += a * 0.05; };
const crouch = (p: Pose, d: number): void => { if (!p.seat) { p.hip[1] -= d * p.k; p.hip[2] -= d * 0.35 * p.k; p.back[1] += d * 1.1; } else p.back[1] += d * 0.6; };
const hop = (p: Pose, h: number): void => { if (p.seat) { p.back[1] -= h * 0.4; p.shrug[0] += h; p.shrug[1] += h; return; } p.hip[1] += h * p.k; p.foot[0][1] += h * p.k; p.foot[1][1] += h * p.k; p.toe[0] += h * 2.4; p.toe[1] += h * 2.4; };
const both = (f: (s: Side) => void): void => { f(L); f(R); };

export type ClipId = 'idle0' | 'idle1' | 'idle2' | 'idle3' | 'talk0' | 'talk1' | 'listen' | 'point' | 'cheer0' | 'cheer1' | 'cheer2' | 'cheer3' | 'shout' | 'worry' | 'tense' | 'groan' | 'sad' | 'approve' | 'clap' | 'refuse' | 'awe' | 'rise' | 'bow' | 'walk' | 'blow' | 'hush0' | 'drum' | 'drumroll' | 'drumrest' | 'shell' | 'rattle' | 'rattleroll' | 'fan' | 'shade' | 'censer' | 'bless' | 'watch' | 'alert' | 'up' | 'down' | 'upidle' | 'upclap' | 'upawe' | 'upcheer';
/** Bras chargés : hauteur et balancement que chaque geste ajoute à l'objet tenu. */
const LADEN: Partial<Record<ClipId, (u: number) => [number, number]>> = { cheer0: (u) => [0.75 + 0.35 * w(u), w(u)], cheer1: (u) => [0.7 + 0.25 * w(u, 2), w(u)], cheer2: (u) => [0.35 + 0.2 * w(u, 2), 0.5 * w(u)], cheer3: (u) => [0.5 + 0.6 * hit(u, 0.35, 0.22, 0.45), 0.4], awe: (u) => [0.8 + 0.1 * w(u, 2), 0.3 * w(u)], clap: (u) => [0.25 + 0.15 * w(u, 2), 0.3 * w(u)], approve: (u) => [0.35 * ss(0.03, 0.25, u) * ss(0.97, 0.75, u), 0], rise: (u) => [0.3 + 0.05 * w(u), 0.2 * w(u)], shout: (u) => [0.4 * ss(0, 0.16, u) * ss(1, 0.84, u), 0.3 * w(u, 3) * ss(0, 0.16, u) * ss(1, 0.84, u)], groan: (u) => [-0.35 * ss(0.1, 0.4, u) * ss(1, 0.88, u), 0], sad: () => [-0.3, 0], tense: (u) => [0.15, 0.1 * w(u, 2)], worry: (u) => [0.2, 0.15 * w(u)], talk0: (u) => [0.1 * w(u, 2), 0.4 * w(u, 3)], talk1: (u) => [0.1 * w(u, 3), 0.3 * w(u, 2)], idle0: (u) => [0.03 * w(u, 2), 0.12 * w(u)], idle1: (u) => [0.05, 0.12 * w(u)] };
/** Objets qui doivent rester en place : panier sur la tête, sangle au front, hampe au sol, instruments. */
const FIXED = /villager_(m3|f4)|servant_m1|guard|musician/;

export const CLIPS: Record<ClipId, Clip> = {
  idle0: { len: 7.2, fps: 10, act: (p, u) => { breathe(p, u); const a = sin(u * TAU + 0.5 * w(u)); shift(p, a); both((s) => p.swing(s, 0, 0.03 * w(u, 1, s + 0.6))); p.head[0] = 0.10 * w(u, 1, 1.3); p.head[2] = 0.04 * w(u, 2, 2); } },
  idle1: { len: 8, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.7 * w(u, 1, 0.8)); if (p.seat) { p.back[1] += 0.05; } else { const y = p.f.joints[UPPER[L]][1] - 0.27 * p.k; const wide = p.wide(y); p.reach(L, wide ? 0.035 : -0.10, y, 0.13, [1, -0.8, -0.1]); p.reach(R, wide ? 0.03 : -0.08, y + 0.035, 0.15, [1, -0.8, -0.1]); p.curl[0] = p.curl[1] = 0.2; } p.head[0] = 0.12 * w(u, 1, 2); } },
  idle2: { len: 7, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.75 + 0.2 * w(u)); if (!p.seat) p.reach(R, 0.185 * p.k, 0.96 * p.k, 0.03, [1, 0.1, -0.55]); p.wrist[R] = 0.5; p.swing(L, 0, 0.03 * w(u, 1, 1)); p.head[0] = 0.09 * w(u, 1, 4); p.head[2] = -0.05; } },
  idle3: { len: 7.6, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.5 * w(u, 1, 2.2)); if (!p.seat) { const y = (0.93 + 0.006 * w(u, 2)) * p.k; p.reach(L, 0.045, y, 0.185 * p.k, [1, -0.5, -0.4]); p.reach(R, 0.04, y - 0.02, 0.215 * p.k, [1, -0.5, -0.4]); } p.head[1] = 0.05 + 0.03 * w(u, 1, 1); p.head[0] = 0.08 * w(u, 2, 2); } },
  talk0: { len: 5, fps: 14, act: (p, u) => { breathe(p, u); shift(p, 0.5 * w(u)); const g = w(u, 3); const h = w(u, 2, 1); both((s) => { const x = s ? h : g; p.arm(s, [0.28, -1, 0.14 + 0.08 * x], [0.10 + 0.28 * x, 0.05 + 0.35 * x, 0.9]); p.twist[s] = 0.9 + 0.4 * x; p.curl[s] = -0.25; }); p.head[1] = 0.05 * w(u, 5) - 0.02; p.head[2] = 0.07 * w(u, 2, 2); p.back[0] = 0.07 * w(u, 1, 1); } },
  talk1: { len: 5.6, fps: 14, act: (p, u) => { breathe(p, u); shift(p, 0.7); const g = w(u, 3) * (0.6 + 0.4 * w(u)); p.arm(R, [0.24, -1, 0.26 + 0.1 * g], [-0.05 + 0.3 * w(u, 2), 0.45 + 0.35 * g, 0.85]); p.twist[R] = 0.8; p.curl[R] = -0.3 + 0.3 * w(u, 3); if (!p.seat) p.reach(L, 0.185 * p.k, 0.96 * p.k, 0.03, [1, 0.1, -0.55]); p.head[1] = 0.06 * w(u, 4); p.back[1] += 0.05; } },
  listen: { len: 5.4, fps: 12, act: (p, u) => { breathe(p, u); shift(p, -0.6 + 0.15 * w(u)); p.reach(R, 0.015, p.f.ends.mouth[1] - 0.085 * p.k, p.f.ends.mouth[2] + 0.045, [0.7, -1, 0.15]); p.reach(L, p.wide(p.f.joints[UPPER[L]][1] - 0.29 * p.k) ? 0.05 : -0.06, p.f.joints[UPPER[L]][1] - 0.29 * p.k, 0.13, [1, -0.8, -0.1]); p.curl[R] = 0.35; p.head[1] = 0.07 * (hit(u, 0.25, 0.05, 0.1) + hit(u, 0.38, 0.05, 0.1) + hit(u, 0.8, 0.05, 0.12)); p.head[2] = 0.07; } },
  point: { len: 3.6, fps: 16, act: (p, u) => { breathe(p, u); const a = ss(0.02, 0.17, u) * ss(0.98, 0.78, u); const j = 0.05 * w(u, 5) * a; shift(p, -0.5 * a); if (p.free(R)) p.arm(R, [0.17 + 0.05 * a, -1 + 1.12 * a, 0.03 + 0.95 * a], [0.02 - 0.05 * a, -1 + 1.22 * a + j, 0.24 + 0.8 * a]); else p.arm(L, [0.17 + 0.05 * a, -1 + 1.12 * a, 0.03 + 0.95 * a], [0.02 - 0.05 * a, -1 + 1.22 * a + j, 0.24 + 0.8 * a]); p.curl[R] = -0.5 * a; p.curl[L] = -0.5 * a; p.back[1] += 0.08 * a; p.back[0] = 0.14 * a; } },
  cheer0: { len: 0.95, fps: 24, act: (p, u) => { const h = max(0, sin((u - 0.15) * TAU * 0.5 / 0.5)) * (u > 0.15 && u < 0.65 ? 1 : 0); hop(p, h * 0.17); crouch(p, 0.07 * hit(u, 0.05, 0.2, 0.12) + 0.09 * hit(u, 0.75, 0.1, 0.2)); both((s) => { p.arm(s, [0.42, 1 - 0.15 * h, 0.12], [0.16 + 0.12 * w(u, 1, s), 1, 0.10]); p.curl[s] = -0.45; }); p.head[1] = -0.22; p.back[1] -= 0.08; } },
  cheer1: { len: 1.15, fps: 22, act: (p, u) => { const b = 0.5 - 0.5 * cos(u * TAU * 2); crouch(p, 0.05 * b); shift(p, 0.8 * w(u)); both((s) => { const x = w(u, 2, s * PI); p.arm(s, [0.45, 0.85 + 0.12 * x, 0.25], [-0.05 + 0.3 * w(u, 1, s), 1, 0.25 + 0.3 * x]); p.curl[s] = 0.5; }); p.head[1] = -0.14; p.head[2] = 0.08 * w(u); } },
  cheer2: { len: 0.96, fps: 24, act: (p, u) => { const c = 0.5 - 0.5 * cos(u * TAU * 2); crouch(p, 0.02 * c); shift(p, 0.3 * w(u)); both((s) => { p.reach(s, 0.018 + 0.13 * c, p.high - 0.13 * p.k + 0.02 * c, 0.34 * p.k, [1, -0.8, 0]); p.curl[s] = -0.35; p.twist[s] = 0.3; }); p.head[1] = -0.05; p.head[2] = 0.05 * w(u); } },
  cheer3: { len: 0.9, fps: 22, act: (p, u) => { const x = hit(u, 0.35, 0.22, 0.45); crouch(p, 0.05 * hit(u, 0.8, 0.2, 0.3)); shift(p, -0.6 + 0.4 * x); p.arm(R, [0.32, 0.25 + 0.75 * x, 0.35 - 0.2 * x], [-0.05, 1, 0.35 - 0.3 * x]); p.arm(L, [0.35, -1, 0.05 - 0.25 * x], [-0.05, 0.25, 0.9]); p.curl[0] = p.curl[1] = 0.8; p.back[0] = 0.20 * x - 0.05; p.head[1] = -0.16 * x; } },
  shout: { len: 2.6, fps: 16, act: (p, u) => { const a = ss(0, 0.16, u) * ss(1, 0.84, u); crouch(p, 0.03 * a); p.back[1] += 0.10 * a * (1 + 0.4 * w(u, 3)); both((s) => { if (p.free(s)) p.reach(s, 0.055 + 0.12 * (1 - a), p.f.ends.mouth[1] - (0.02 + 0.45 * (1 - a)) * p.k, p.f.ends.mouth[2] + 0.055, [1, -0.5, 0]); p.curl[s] = -0.1; }); p.head[1] = -0.12 * a; } },
  worry: { len: 5.2, fps: 12, act: (p, u) => { breathe(p, u); shift(p, 0.7 * w(u)); const t = p.f.ends.top; both((s) => p.reach(s, 0.085, t[1] - 0.075 * p.k, t[2] - 0.01, [1, 0.05, 0.25])); p.head[1] = 0.05 + 0.04 * w(u, 2); p.head[0] = 0.09 * w(u, 1, 2); p.back[1] += 0.03; } },
  tense: { len: 4.4, fps: 12, act: (p, u) => { breathe(p, u); crouch(p, 0.035 + 0.012 * w(u, 2)); shift(p, 0.5 * w(u, 1, 1)); p.back[1] += 0.12; both((s) => { p.reach(s, 0.022, p.f.ends.mouth[1] - (0.10 + 0.01 * w(u, 4)) * p.k, p.f.ends.mouth[2] + 0.075, [0.7, -1, 0.1]); p.curl[s] = 0.5; }); p.head[1] = -0.12; } },
  groan: { len: 3.4, fps: 16, act: (p, u) => { const a = hit(u, 0.16, 0.14, 0.30); const d = ss(0.22, 0.45, u) * ss(1, 0.88, u); crouch(p, 0.05 * a); both((s) => { p.arm(s, [0.17 + 0.5 * a, -1 + 0.55 * a, 0.03 + 0.35 * a], [0.02 + 0.35 * a, -1 + 1.45 * a, 0.24 + 0.55 * a]); p.twist[s] = 0.9 * a; p.curl[s] = -0.4 * a; }); p.head[1] = -0.30 * a + 0.30 * d; p.head[0] = 0.28 * d * w(u, 3); p.back[1] += 0.12 * d; p.shrug[0] = p.shrug[1] = 0.15 * a - 0.1 * d; } },
  sad: { len: 5, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.6); p.back[1] += 0.14; p.head[1] = 0.34 + 0.03 * w(u); p.head[0] = 0.14 * w(u); p.shrug[0] = p.shrug[1] = -0.10; both((s) => p.swing(s, 0, 0.05)); } },
  approve: { len: 3.6, fps: 14, act: (p, u) => { breathe(p, u); const a = ss(0.03, 0.25, u) * ss(0.97, 0.75, u); p.arm(L, [0.22, -1, 0.10 + 0.30 * a], [0.12, -1 + 1.75 * a, 0.24 + 0.4 * a]); if (!p.free(L)) p.arm(R, [0.22, -1, 0.10 + 0.30 * a], [0.12, -1 + 1.75 * a, 0.24 + 0.4 * a]); p.twist[0] = p.twist[1] = -0.7 * a; p.curl[0] = p.curl[1] = -0.4 * a; p.head[1] = 0.12 * (hit(u, 0.4, 0.07, 0.12) + hit(u, 0.62, 0.07, 0.12)); p.back[1] += 0.04 * a; } },
  clap: { len: 1.5, fps: 18, act: (p, u) => { breathe(p, u); const c = 0.5 - 0.5 * cos(u * TAU * 2); both((s) => { p.reach(s, 0.02 + 0.075 * c, p.high - 0.22 * p.k + (s ? 0.02 : -0.01), 0.27 * p.k, [1, -1, -0.1]); p.curl[s] = -0.25; }); p.head[1] = 0.03 * w(u, 2); } },
  refuse: { len: 3.8, fps: 14, act: (p, u) => { breathe(p, u); const a = ss(0, 0.2, u) * ss(1, 0.8, u); p.head[0] = 0.30 * a * w(u, 3); p.head[1] = 0.12 * a; p.back[0] = 0.10 * a; shift(p, 0.5 * a); p.arm(R, [0.22, -1, 0.15 * a], [0.02 + 0.4 * a * w(u, 2), -1 + 0.9 * a, 0.24 + 0.5 * a]); p.curl[1] = -0.3 * a; } },
  awe: { len: 3, fps: 16, act: (p, u) => { const a = 0.88 + 0.12 * w(u, 2); crouch(p, 0.03 + 0.03 * w(u, 2)); both((s) => { p.arm(s, [0.75, 0.75 * a, 0.30], [0.30 + 0.1 * w(u, 1, s), 1, 0.12]); p.curl[s] = -0.5; p.twist[s] = -0.4; }); p.head[1] = -0.36; p.back[1] -= 0.13; shift(p, 0.5 * w(u)); } },
  walk: { len: 1.12, fps: 24, act: (p, u) => {
    if (p.seat) return; const S = 0.29 * p.k; both((s) => { const t = (u + s * 0.5) % 1; const on = t < 0.6; const x = on ? S * (1 - t / 0.3) : S * (-1 + 2 * ss(0.6, 1, t)); const y = on ? 0 : 0.075 * sin(((t - 0.6) / 0.4) * PI); p.foot[s] = [-SG[s] * 0.035, y + 0.045 * ss(0.42, 0.6, t) * (on ? 1 : ss(0.8, 0.6, t)), x]; p.toe[s] = on ? 0.55 * ss(0.40, 0.6, t) - 0.18 * ss(0.10, 0, t) : 0.55 * ss(0.85, 0.6, t) - 0.18 * ss(0.85, 1, t); });
    p.hip[1] = -0.030 + 0.014 * cos((u * 2 + 0.2) * TAU * 1); p.hip[0] = 0.018 * w(u, 1, 0.3); p.turn[0] = 0.10 * cos(u * TAU); p.turn[2] = -0.03 * w(u); p.back[0] = -0.17 * cos(u * TAU); p.back[1] = 0.05; p.head[0] = 0.07 * cos(u * TAU); both((s) => { const x = cos(u * TAU) * SG[s]; p.arm(s, [0.15, -1, -0.02 - 0.26 * x], [0.02, -1, 0.26 - 0.34 * x]); });
  } },
  rise: { len: 3.2, fps: 14, act: (p, u) => { breathe(p, u); const a = 0.8 + 0.2 * w(u); if (!p.seat) { p.hip[1] += 0.035 * a * p.k; both((s) => { p.foot[s][1] = 0.03 * a; p.toe[s] = 0.35 * a; }); } p.back[1] += p.seat ? -0.12 * a : 0.06; p.back[0] = 0.06 * w(u, 1, 1); p.head[1] = -0.10 * a; both((s) => { p.arm(s, [0.34, -1, 0.10], [0.10, -0.25 + 0.15 * w(u, 2, s), 0.8]); p.curl[s] = -0.2; p.shrug[s] = 0.1 * a; }); } },
  bow: { len: 5, fps: 12, act: (p, u) => { const a = ss(0, 0.2, u) * ss(1, 0.82, u); breathe(p, u); p.arm(R, [0.17 + 0.10 * a, -1, 0.03 + 0.3 * a], [0.02 - 0.75 * a, -1 + 1.3 * a, 0.24 + 0.35 * a]); p.curl[1] = -0.3 * a; p.back[1] += 0.50 * a; p.head[1] = 0.32 * a; if (!p.seat) { p.hip[2] -= 0.06 * a; p.turn[1] = 0.16 * a; } } },
  // Métiers. Les boucles des musiciens durent deux temps ; `npc.ts` règle leur vitesse sur la musique.
  blow: { len: 6.4, fps: 14, act: (p, u) => { const a = ss(0, 0.10, u) * ss(1, 0.90, u); breathe(p, u); p.spin[1] = -0.10 * a - 0.03 * w(u, 4) * a; p.item[1] = 0.012 * a; p.back[1] -= 0.09 * a; p.head[1] = -0.05 * a; p.back[0] = 0.08 * w(u); shift(p, 0.4 * w(u)); p.shrug[0] = p.shrug[1] = 0.08 * a; } },
  hush0: { len: 6, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.6 * w(u)); p.item[1] = -0.30 * p.k; p.item[2] = -0.04; p.spin[1] = 0.35 + 0.02 * w(u); p.head[0] = 0.12 * w(u, 1, 1); } },
  drum: { len: 1.7, fps: 26, act: (p, u) => { both((s) => { const h = s ? hit(u, 0.0, 0.11, 0.13) + hit(u, 0.625, 0.10, 0.12) : hit(u, 0.25, 0.11, 0.13) + hit(u, 0.75, 0.10, 0.12) + hit(u, 0.875, 0.06, 0.08) * 0.8; const up = 1 - min(1, h); p.reach(s, 0.085, 1.115 + 0.17 * up, 0.40 - 0.05 * up, [1, -0.35, -0.2]); p.curl[s] = -0.35; p.wrist[s] = -0.35 * up; }); crouch(p, 0.022 + 0.018 * w(u, 2, 1)); shift(p, 0.35 * w(u)); p.head[1] = 0.10 + 0.06 * w(u, 2); p.back[0] = 0.09 * w(u, 2); p.back[1] += 0.08; } },
  drumroll: { len: 0.86, fps: 30, act: (p, u) => { both((s) => { const h = hit((u * 4 + s * 0.5) % 1, 0.2, 0.25, 0.4); const up = 1 - h; p.reach(s, 0.075, 1.115 + 0.10 * up, 0.40 - 0.03 * up, [1, -0.35, -0.2]); p.curl[s] = -0.3; p.wrist[s] = -0.25 * up; }); crouch(p, 0.05); shift(p, 0.3 * w(u)); p.back[1] += 0.14; p.head[1] = -0.05 + 0.04 * w(u, 2); } },
  drumrest: { len: 7, fps: 10, act: (p, u) => { breathe(p, u); both((s) => p.reach(s, 0.12, 1.125, 0.36, [1, -0.5, -0.3])); shift(p, 0.6 * w(u)); p.head[0] = 0.10 * w(u, 1, 1); } },
  shell: { len: 0.85, fps: 28, act: (p, u) => { const h = hit(u, 0.1, 0.16, 0.25) + hit(u, 0.6, 0.12, 0.22) * 0.8; const j = p.f.joints; const d = 1 - min(1, h); const it = j[ITEM]; if (p.kit.r === 'free') p.reach(R, 0.02 + 0.12 * d, it[1] - 0.06 + 0.05 * d, it[2] + 0.13 + 0.10 * d, [1, -0.6, 0]); p.item[1] = 0.012 * w(u, 2); p.spin[1] = 0.05 * h; shift(p, 0.5 * w(u)); crouch(p, 0.02 + 0.015 * w(u, 2)); p.head[1] = 0.08 + 0.05 * w(u, 2, 1); } },
  rattle: { len: 0.85, fps: 28, act: (p, u) => { both((s) => { const x = w(u, 2, s * PI); const h = hit(u, 0.5 * s, 0.14, 0.24); p.arm(s, [0.42, -1, 0.24 + 0.05 * x], [0.05 + 0.12 * x, 0.72 - 0.42 * h, 0.72]); p.wrist[s] = 0.35 * h; }); shift(p, 0.8 * w(u)); crouch(p, 0.025 + 0.02 * w(u, 2)); p.head[1] = 0.04 * w(u, 2); p.head[2] = 0.05 * w(u); p.back[0] = 0.09 * w(u); } },
  rattleroll: { len: 1.2, fps: 28, act: (p, u) => { both((s) => { const x = w(u, 6, s * 2); p.arm(s, [0.55, 0.55, 0.30], [0.02 + 0.16 * x, 1, 0.18 + 0.1 * x]); p.wrist[s] = 0.25 * x; }); shift(p, 0.7 * w(u)); crouch(p, 0.03 + 0.02 * w(u, 2)); p.head[1] = -0.14; } },
  fan: { len: 2.3, fps: 18, act: (p, u) => { breathe(p, u); const x = w(u); p.arm(L, [0.42, -0.72 + 0.10 * x, 0.38], [0.18 + 0.42 * x, 0.15 + 0.12 * x, 0.85]); p.arm(R, [0.2, -1, 0.02], [-0.2, -1, 0.25]); p.back[0] = 0.09 * x; shift(p, 0.3 * w(u, 1, -0.6)); p.wrist[0] = 0.22 * w(u, 1, -0.5); } },
  shade: { len: 7.6, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.5 * w(u)); p.spin[2] = 0.030 * w(u, 1, 0.6); p.spin[1] = 0.025 * w(u, 2); p.item[1] = 0.008 * w(u, 2); p.head[1] = 0.04; } },
  censer: { len: 3.2, fps: 16, act: (p, u) => { breathe(p, u); const x = w(u); p.arm(R, [0.24, -0.85, 0.42 + 0.10 * x], [-0.05 + 0.35 * x, -0.25 + 0.12 * w(u, 2), 0.95]); p.arm(L, [0.24, -1, 0.25], [-0.25, 0.35, 0.85]); p.curl[0] = -0.4; p.twist[0] = 0.9; p.back[1] += 0.08; p.back[0] = -0.10 * x; p.head[1] = 0.12; shift(p, 0.3 * x); } },
  bless: { len: 6, fps: 12, act: (p, u) => { const a = ss(0, 0.2, u) * ss(1, 0.8, u); breathe(p, u); p.arm(L, [0.40, -1 + 1.45 * a, 0.10 + 0.35 * a], [0.06, -0.9 + 1.9 * a, 0.3]); p.arm(R, [0.32, -1 + 1.1 * a, 0.10 + 0.4 * a], [0.02, -0.7 + 1.6 * a, 0.5]); p.curl[0] = -0.45 * a; p.head[1] = -0.26 * a; p.back[1] -= 0.08 * a; } },
  watch: { len: 9, fps: 10, act: (p, u) => { breathe(p, u); shift(p, 0.35 * w(u)); p.head[0] = 0.38 * sin(u * TAU + 0.8 * w(u)); p.back[0] = 0.07 * w(u); p.back[1] -= 0.03; } },
  alert: { len: 3.4, fps: 14, act: (p, u) => { breathe(p, u); if (!p.seat) { p.foot[0][0] = 0.05; p.foot[1][0] = -0.05; } crouch(p, 0.03); p.item[1] = 0.02; p.back[1] += 0.05; p.head[0] = 0.12 * w(u); p.shrug[0] = p.shrug[1] = 0.06; } },
  // Nobles assis : se lever, réagir debout, se rasseoir. Début et fin tenus : le relais avec le geste suivant ne se voit pas.
  up: { len: 1.5, fps: 24, act: (p, u) => { p.up = ss(0.06, 0.80, u); breathe(p, u); } },
  down: { len: 1.9, fps: 22, act: (p, u) => { p.up = 1 - ss(0.10, 0.86, u); breathe(p, u); } },
  upidle: { len: 7.6, fps: 10, act: (p, u) => { p.up = 1; CLIPS.idle3.act(p, u); } },
  upclap: { len: 1.5, fps: 18, act: (p, u) => { p.up = 1; CLIPS.clap.act(p, u); } },
  upawe: { len: 3, fps: 16, act: (p, u) => { p.up = 1; CLIPS.awe.act(p, u); } },
  upcheer: { len: 0.9, fps: 22, act: (p, u) => { p.up = 1; CLIPS.cheer3.act(p, u); } },
};
const COMMON: ClipId[] = ['idle0', 'idle1', 'idle2', 'idle3', 'talk0', 'talk1', 'listen', 'point', 'cheer0', 'cheer1', 'cheer2', 'cheer3', 'shout', 'worry', 'tense', 'groan', 'sad', 'approve', 'clap', 'refuse', 'awe', 'rise', 'bow', 'walk'];
const SEATED: ClipId[] = ['up', 'down', 'upidle', 'upclap', 'upawe', 'upcheer'];
/** Gestes de chaque emploi. Tout le reste retombe sur `idle0`. */
const TRADE: Record<string, { kit: Kit; clips: ClipId[] }> = {
  noble_m2: { kit: { l: 'free', r: 'held' }, clips: COMMON }, noble_f1: { kit: { l: 'item', r: 'item' }, clips: COMMON }, villager_m3: { kit: { l: 'held', r: 'free' }, clips: COMMON }, villager_f2: { kit: { l: 'item', r: 'item' }, clips: COMMON }, villager_f4: { kit: { l: 'held', r: 'free' }, clips: COMMON },
  servant_m1: { kit: { l: 'item', r: 'item' }, clips: ['idle0', 'shade', 'walk'] }, servant_f1: { kit: { l: 'free', r: 'free' }, clips: ['idle0', 'fan', 'clap', 'approve', 'walk'] },
  musician_m1: { kit: { l: 'item', r: 'item' }, clips: ['idle0', 'blow', 'hush0', 'walk'] }, musician_m2: { kit: { l: 'free', r: 'free' }, clips: ['idle0', 'drum', 'drumroll', 'drumrest'] }, musician_m3: { kit: { l: 'item', r: 'free' }, clips: ['idle0', 'shell', 'hush0', 'walk'] }, musician_m4: { kit: { l: 'free', r: 'free' }, clips: ['idle0', 'rattle', 'rattleroll', 'walk'] },
  priest_m1: { kit: { l: 'free', r: 'free' }, clips: ['idle0', 'idle1', 'idle2', 'idle3', 'talk0', 'talk1', 'listen', 'point', 'censer', 'bless', 'approve', 'walk'] }, guard_m1: { kit: { l: 'held', r: 'item' }, clips: ['idle0', 'watch', 'alert', 'walk'] },
};
export const trade = (name: string): { kit: Kit; clips: ClipId[] } => TRADE[name] ?? { kit: { l: 'free', r: 'free' }, clips: COMMON };

/** Où lire un geste : première rangée, nombre d'images, durée. */
export interface Track { row: number; frames: number; len: number; /** Joué une fois : la dernière image est tenue. */ once?: boolean }
export type Tracks = Partial<Record<ClipId, Track>>;
/** Une colonne de texture par variante. Une image de garde ferme chaque boucle, le filtrage fait le reste. */
export class Motion {
  readonly tex: THREE.DataTexture; readonly tracks: Tracks[]; readonly width: number; readonly height: number;
  constructor(tex: THREE.DataTexture, tracks: Tracks[]) { this.tex = tex; this.tracks = tracks; this.width = tex.image.width as number; this.height = tex.image.height as number; }
  static async bake(list: readonly { name: string; frame: Frame }[]): Promise<Motion> {
    const kits = list.map((l) => { const t = trade(l.name); return l.frame.seat ? { kit: t.kit, clips: [...t.clips, ...SEATED] } : t; }); const rows = (c: ClipId): number => Math.round(CLIPS[c].len * CLIPS[c].fps) + 1; const H = max(...kits.map((k) => k.clips.reduce((n, c) => n + rows(c), 0))) + 1; // dernière rangée : articulations au repos
    const W = NB * 2 * list.length; const half = new Uint16Array(W * H * 4); const now = new Float32Array(NB * 8); const last = new Float32Array(NB * 8); const tracks: Tracks[] = []; let t = performance.now();
    for (let m = 0; m < list.length; m++) {
      list[m].frame.joints.forEach((j, b) => { const at = ((H - 1) * W + m * NB * 2 + b * 2) * 4; for (let k = 0; k < 3; k++) half[at + k] = THREE.DataUtils.toHalfFloat(j[k]); });
      const p = new Pose(list[m].frame, kits[m].kit); const tr: Tracks = {}; let row = 0; const laden = !FIXED.test(list[m].name) && !(p.free(L) && p.free(R));
      for (const id of kits[m].clips) {
        const n = rows(id) - 1; const c: Clip = CLIPS[id]; const once = id === 'up' || id === 'down'; tr[id] = { row, frames: n, len: c.len, once };
        for (let i = 0; i <= n; i++) {
          p.reset(); const u = once ? i / n : (i % n) / n; c.act(p, u); if (laden) { const g = LADEN[id]?.(u); if (g) p.lift(g[0], g[1]); } p.solve(); p.write(now, 0);
          for (let b = 0; b < NB; b++) { const o = b * 8; const s = (i ? now[o] * last[o] + now[o + 1] * last[o + 1] + now[o + 2] * last[o + 2] + now[o + 3] * last[o + 3] : now[o + 3]) < 0 ? -1 : 1; for (let k = 0; k < 4; k++) now[o + k] *= s; }
          last.set(now); const at = ((row + i) * W + m * NB * 2) * 4; for (let k = 0; k < now.length; k++) half[at + k] = THREE.DataUtils.toHalfFloat(now[k]);
        }
        row += n + 1; if (performance.now() - t > 6) { await new Promise((ok) => { setTimeout(ok, 0); }); t = performance.now(); }
      }
      tracks.push(tr);
    }
    const tex = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; tex.name = 'Gestes du public'; return new Motion(tex, tracks);
  }
}
