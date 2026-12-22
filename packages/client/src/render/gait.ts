import type { Pose } from './rig.ts';

const { sin, cos, max, min, hypot, floor, PI } = Math;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (t: number): number => t * t * (3 - 2 * t);
const wrap = (a: number): number => Math.atan2(sin(a), cos(a));
/** Interpolation par morceaux sur la vitesse (m/s). */
const V = [0, 1, 2.5, 4.6, 6.4]; const CYCLE = [1.0, 0.86, 0.72, 0.6, 0.52]; const DUTY = [0.7, 0.62, 0.5, 0.37, 0.29];
const table = (t: readonly number[], v: number): number => { let i = 0; while (i < V.length - 2 && v > V[i + 1]) i++; const k = clamp((v - V[i]) / (V[i + 1] - V[i]), 0, 1); return t[i] + (t[i + 1] - t[i]) * k; };

interface Foot { x: number; z: number; yaw: number; fx: number; fz: number; fyaw: number; s: number; dur: number; swing: boolean; up: number; pitch: number }
const foot = (): Foot => ({ x: 0, z: 0, yaw: 0, fx: 0, fz: 0, fyaw: 0, s: 0, dur: 0.2, swing: false, up: 0, pitch: 0 });

/**
 * Appuis : chaque pied reste planté dans le monde jusqu'à son prochain pas, puis vise l'endroit où le corps sera.
 * La cadence suit la vitesse réelle, donc rien ne glisse, quels que soient départ, arrêt ou changement de direction.
 */
export class Gait {
  readonly #f = [foot(), foot()] as const;
  #phase = 0; #moving = false; #rx = NaN; #rz = 0;
  /** Un pied ne se pose jamais au-delà de cette abscisse : pied des banquettes. */
  wall = Infinity;
  /** Avance du pied gauche sur le droit, de -1 à 1 : règle le balancement des bras. */
  lead = 0;
  /** Oscillation verticale du bassin, en mètres. */
  bob = 0;
  /** Le pied vient de se poser à cette image : 0 non, 1 gauche, 2 droit. */
  landed = 0;

  /** Replace les deux pieds sous le corps, sans pas. */
  snap(): void { this.#rx = NaN; }
  /** Position actuelle d'un pied dans le monde. */
  at(i: 0 | 1): Readonly<{ x: number; z: number }> { return this.#f[i]; }
  /** Repart d'un pied dont la position réelle est connue (relevé). */
  plant(i: 0 | 1, x: number, z: number, yaw: number): void { const f = this.#f[i]; f.x = x; f.z = z; f.yaw = yaw; f.swing = false; f.up = 0; f.pitch = 0; }

  /** `x, z, theta` : place du corps dans le monde. `stance` donne les appuis voulus ; le résultat va dans `out.feet`. */
  update(stance: Pose, out: Pose, x: number, z: number, theta: number, vx: number, vz: number, dt: number): void {
    const v = hypot(vx, vz); const f = this.#f; this.landed = 0;
    const jump = !(hypot(x - this.#rx, z - this.#rz) < 1.2); this.#rx = x; this.#rz = z;
    const la = theta + stance.legYaw; const ls = sin(la); const lc = cos(la);
    if (jump) { this.#moving = false; for (let i = 0; i < 2; i++) { const g = f[i]; this.#nominal(stance, i, ls, lc); g.x = x + nx; g.z = z + nz; g.yaw = la + (i ? -0.2 : 0.2); g.swing = false; g.up = g.pitch = 0; } }
    const go = this.#moving ? v > 0.45 : v > 0.7; const across = v > 0.01 ? Math.abs(vx * lc - vz * ls) / v : 0; const T = table(CYCLE, v) * (1 - 0.32 * across); const duty = table(DUTY, v); const sw = 1 - duty; const ux = v > 0.01 ? vx / v : 0; const uz = v > 0.01 ? vz / v : 0;
    if (go && !this.#moving) {
      // Départ : le pied le plus en retard dans la direction de course pousse, puis part le premier.
      const l = f[0].x * ux + f[0].z * uz; const r = f[1].x * ux + f[1].z * uz; this.#phase = l < r ? 0 : 0.5;
    }
    this.#moving = go; const run = clamp(v / 4.6, 0, 1.4);
    if (go) this.#phase = (this.#phase + dt / T) % 1;
    for (let i = 0; i < 2; i++) {
      const g = f[i]; const o = f[1 - i]; this.#nominal(stance, i, ls, lc); const c = (this.#phase + i * 0.5) % 1;
      if (!g.swing) {
        let start = false;
        if (go) {
          // Un appui dépassé par un changement de direction repart plus tôt.
          const far = hypot(x + nx - g.x, z + nz - g.z); start = c < sw * 0.6 || (far > 0.62 && !o.swing); if (start) g.dur = c < sw * 0.6 ? sw * T : 0.2;
        } else {
          const e = hypot(x + nx - g.x, z + nz - g.z) + max(0, Math.abs(wrap(la - g.yaw)) - 0.35) * 0.3; const eo = hypot(o.x - x + nx, o.z - z + nz);
          start = !o.swing && e > (stance.quick > 0 ? 0.09 : 0.13) && (e >= eo * 0.6 || stance.quick > 0); if (start) g.dur = stance.quick > 0 ? 0.1 : 0.21;
        }
        if (start) { g.swing = true; g.s = 0; g.fx = g.x; g.fz = g.z; g.fyaw = g.yaw; }
      }
      if (g.swing) {
        g.s = min(1, g.s + dt / g.dur); const left = (1 - g.s) * g.dur; const reach = go ? v * duty * T * 0.5 : v * 0.06;
        const tx = clamp(x + nx + vx * left + ux * reach, -this.wall, this.wall); const tz = z + nz + vz * left + uz * reach; const k = smooth(g.s);
        g.x = g.fx + (tx - g.fx) * k; g.z = g.fz + (tz - g.fz) * k; g.yaw = g.fyaw + wrap(la + (i ? -1 : 1) * (0.2 - 0.14 * min(1, run)) - g.fyaw) * min(1, k * 1.3);
        const arc = sin(PI * Math.pow(g.s, 0.8)); g.up = arc * (go ? 0.05 + 0.2 * run : 0.05);
        const fwd = ux * ls + uz * lc; g.pitch = (go ? 1.15 * run * max(0, fwd) : 0.35) * sin(PI * clamp(g.s * 1.25, 0, 1)) - 0.2 * run * max(0, fwd) * smooth(clamp((g.s - 0.7) / 0.3, 0, 1));
        if (g.s >= 1) { g.swing = false; g.up = 0; this.landed = i + 1; }
      } else {
        // Fin d'appui : le talon décolle quand le corps est passé devant.
        const behind = (x - g.x) * ls + (z - g.z) * lc; const want = clamp((behind - 0.16) * 2.2, 0, 0.95); g.pitch += (want - g.pitch) * min(1, dt * 26);
      }
    }
    const cs = cos(theta); const sn = sin(theta);
    for (let i = 0; i < 2; i++) { const g = f[i]; const j = i * 5; const dx = g.x - x; const dz = g.z - z; out.feet[j] = dx * cs - dz * sn; out.feet[j + 1] = g.up; out.feet[j + 2] = dx * sn + dz * cs; out.feet[j + 3] = wrap(g.yaw - theta); out.feet[j + 4] = g.pitch; }
    const span = max(0.35, v * duty * T); const k = min(1, dt * 22);
    this.lead += (clamp((out.feet[2] - out.feet[7]) / span, -1, 1) - this.lead) * k;
    // Au plus bas au milieu de l'appui, au plus haut pendant la suspension.
    const m = this.#phase - (sw + duty / 2); this.bob += ((go ? -cos(4 * PI * (m - floor(m))) * (0.012 + 0.024 * run) : 0) - this.bob) * k;
  }

  #nominal(p: Pose, i: number, s: number, c: number): void { const lx = i ? -p.width : p.width; const lz = i ? p.zr : p.zl; nx = lx * c + lz * s; nz = -lx * s + lz * c; }
}
let nx = 0; let nz = 0;
