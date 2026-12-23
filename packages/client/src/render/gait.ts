import type { Pose } from './rig.ts';

const { sin, cos, max, min, hypot, floor, exp, PI } = Math;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** Départ et arrivée très doux : le pied quitte le sol avant d'avancer, et ne le frôle pas en se posant. */
const glide = (t: number): number => { const k = clamp(t, 0, 1); return k * k * k * (k * (6 * k - 15) + 10); };
const wrap = (a: number): number => Math.atan2(sin(a), cos(a));
/** Interpolation par morceaux sur la vitesse (m/s). */
const V = [0, 1, 2.5, 4.6, 6.4]; const CYCLE = [1.0, 0.86, 0.72, 0.6, 0.52]; const DUTY = [0.7, 0.62, 0.5, 0.37, 0.29];
const table = (t: readonly number[], v: number): number => { let i = 0; while (i < V.length - 2 && v > V[i + 1]) i++; const k = clamp((v - V[i]) / (V[i + 1] - V[i]), 0, 1); return t[i] + (t[i + 1] - t[i]) * k; };
/** Écart horizontal au-delà duquel un pied planté ne peut plus rester en arrière (m). */
const REACH = 0.6;
/** Part de l'envol pendant laquelle le pied avance encore. */
const PUT = 0.86;
/** Le même retard, quand l'autre pied porte déjà : le pied arrière quitte le sol plus tôt. */
const LATE = 0.5;
/** Anticipation du corps au moment de poser un pied : un appui se place là où l'élan va, pas là où il est (s). */
const FORESEE = 0.11;

interface Foot { x: number; z: number; yaw: number; fx: number; fz: number; fyaw: number; fpitch: number; s: number; dur: number; swing: boolean; up: number; high: number; pitch: number; rest: number; ax: number; az: number; avx: number; avz: number }
const foot = (): Foot => ({ x: 0, z: 0, yaw: 0, fx: 0, fz: 0, fyaw: 0, fpitch: 0, s: 0, dur: 0.2, swing: false, up: 0, high: 0.05, pitch: 0, rest: 1, ax: 0, az: 0, avx: 0, avz: 0 });

/**
 * Appuis : chaque pied reste planté dans le monde jusqu'à son prochain pas, puis vise l'endroit où le corps sera.
 * La cadence suit la vitesse réelle, donc rien ne glisse. Quand la direction change, le pied le plus en retard repart
 * aussitôt et la cadence se recale sur lui : un seul pas pivote, au lieu de plusieurs petits pas de rattrapage.
 */
export class Gait {
  readonly #f = [foot(), foot()] as const;
  #phase = 0; #moving = false; #rx = NaN; #rz = 0; #slow = 0; #px = 0; #pz = 0; #ax = 0; #az = 0; #pace = 0;
  /** Un pied ne se pose jamais au-delà de cette abscisse : pied des banquettes. */
  wall = Infinity;
  /** Avance du pied gauche sur le droit, de -1 à 1 : règle le balancement des bras. */
  lead = 0;
  /** Oscillation verticale du bassin, en mètres. */
  bob = 0;
  /** Le pied vient de se poser à cette image : 0 non, 1 gauche, 2 droit. */
  landed = 0;
  /** Nombre de pas commencés, pour les mesures. */
  count = 0;

  /** Replace les deux pieds sous le corps, sans pas. */
  snap(): void { this.#rx = NaN; }
  /** Position actuelle d'un pied dans le monde. */
  at(i: 0 | 1): Readonly<{ x: number; z: number }> { return this.#f[i]; }
  /** Repart d'un pied dont la position réelle est connue (relevé). */
  plant(i: 0 | 1, x: number, z: number, yaw: number): void { const f = this.#f[i]; f.x = x; f.z = z; f.yaw = yaw; f.swing = false; f.up = 0; f.pitch = 0; f.rest = 1; }

  /** `x, z, theta` : place du corps dans le monde. `stance` donne les appuis voulus ; le résultat va dans `out.feet`. */
  update(stance: Pose, out: Pose, x: number, z: number, theta: number, vx: number, vz: number, dt: number): void {
    const v = hypot(vx, vz); const f = this.#f; this.landed = 0;
    const jump = !(hypot(x - this.#rx, z - this.#rz) < 1.2); this.#rx = x; this.#rz = z;
    const la = theta + stance.legYaw; const ls = sin(la); const lc = cos(la);
    if (jump) { this.#moving = false; this.#ax = this.#az = 0; this.#px = vx; this.#pz = vz; this.#pace = v; for (let i = 0; i < 2; i++) { const g = f[i]; this.#nominal(stance, i, ls, lc); g.x = x + nx; g.z = z + nz; g.yaw = la + (i ? -0.2 : 0.2); g.swing = false; g.up = g.pitch = 0; g.rest = 1; } }
    // Accélération lissée : elle dit où l'élan sera quand le pied se posera.
    const q = 1 - exp(-20 * dt); this.#ax += (clamp((vx - this.#px) / dt, -40, 40) - this.#ax) * q; this.#az += (clamp((vz - this.#pz) / dt, -40, 40) - this.#az) * q; this.#px = vx; this.#pz = vz;
    const wx = vx + this.#ax * FORESEE; const wz = vz + this.#az * FORESEE; const w = hypot(wx, wz);
    // Un demi-tour passe par une vitesse nulle : on ne s'arrête que si elle le reste.
    this.#slow = v < 0.55 && w < 1.1 ? this.#slow + dt : 0; const go = this.#moving ? this.#slow < 0.07 : v > 0.35 && w > 0.9;
    this.#pace += (max(v, min(w, v + 1.2)) - this.#pace) * (1 - exp(-14 * dt)); const pace = this.#pace;
    const across = v > 0.3 ? Math.abs(vx * lc - vz * ls) / v : 0; const back = v > 0.3 ? max(0, -(vx * ls + vz * lc) / v) : 0; const T = table(CYCLE, pace) * (1 - 0.26 * across - 0.24 * back); const duty = table(DUTY, pace); const sw = 1 - duty; const ux = w > 0.05 ? wx / w : 0; const uz = w > 0.05 ? wz / w : 0;
    if (go && !this.#moving) {
      // Départ : le pied le plus en retard dans la direction de course part le premier, l'autre pousse.
      const l = f[0].x * ux + f[0].z * uz; const r = f[1].x * ux + f[1].z * uz; this.#phase = l < r ? 0 : 0.5; f[0].rest = f[1].rest = 1;
    }
    this.#moving = go; const run = clamp(pace / 4.6, 0, 1.4);
    if (go) this.#phase = (this.#phase + dt / T) % 1;
    for (let i = 0; i < 2; i++) {
      const g = f[i]; const o = f[1 - i]; this.#nominal(stance, i, ls, lc); const c = (this.#phase + i * 0.5) % 1;
      if (!g.swing) {
        g.rest += dt; let start = false; const dx = x + nx - g.x; const dz = z + nz - g.z; const far = hypot(dx, dz);
        if (go) {
          start = c < sw * 0.5 && g.rest > duty * T * 0.55;
          // Dépassé par un virage : ce pied part maintenant, et la cadence repart de lui.
          if (!start && far > (!o.swing && o.rest > 0.02 ? LATE : REACH) && dx * wx + dz * wz > 0 && g.rest > 0.05) { start = true; if (!o.swing || o.s > 0.45) this.#phase = i ? 0.5 : 0; }
          // Pied en retard : retour d'autant plus vif.
          if (start) g.dur = clamp(sw * T, 0.16, 0.34) * (1 - 0.35 * clamp((far - 0.4) / 0.4, 0, 1));
        } else {
          const e = far + max(0, Math.abs(wrap(la - g.yaw)) - 0.4) * 0.3; const eo = hypot(o.x - x + nx, o.z - z + nz);
          start = !o.swing && o.rest > 0.04 && e > (stance.quick > 0 ? 0.09 : 0.14) && (e >= eo * 0.6 || stance.quick > 0); if (start) g.dur = stance.quick > 0 ? 0.13 : 0.24;
        }
        if (start) { g.swing = true; g.s = 0; g.fx = g.x; g.fz = g.z; g.fyaw = g.yaw; g.fpitch = g.pitch; g.high = go ? 0.055 + 0.19 * run * (1 - 0.45 * back - 0.25 * across) : 0.05; g.ax = NaN; this.count++; }
      }
      if (g.swing) {
        g.s = min(1, g.s + dt / g.dur); const left = (1 - g.s) * g.dur; const reach = go ? min(0.38, w * duty * T * 0.43) : 0;
        // Vitesse moyenne d'ici la pose, d'après l'accélération en cours.
        const h = min(left, FORESEE) * 0.5; const ex = (vx + this.#ax * h) * left; const ez = (vz + this.#az * h) * left; const gx = go ? ux * reach : vx * 0.04; const gz = go ? uz * reach : vz * 0.04;
        // L'endroit visé, dans le monde, change avec la direction : il glisse vers sa nouvelle place, puis se fige avant la pose. Le pied freine le corps, il ne revient pas le chercher.
        const ax = x + nx + ex + gx; const az = z + nz + ez + gz; if (!(g.ax === g.ax)) { g.ax = ax; g.az = az; g.avx = g.avz = 0; }
        else { const W = 34 * (1 - ease((g.s - 0.4) / 0.3)); const e = exp(-W * dt); const ox = g.ax - ax; const oz = g.az - az; const cx = (g.avx + W * ox) * dt; const cz = (g.avz + W * oz) * dt; if (W > 0.5) { g.ax = ax + (ox + cx) * e; g.az = az + (oz + cz) * e; g.avx = (g.avx - W * cx) * e; g.avz = (g.avz - W * cz) * e; } else { g.ax += g.avx * dt; g.az += g.avz * dt; g.avx *= 0.25; g.avz *= 0.25; } }
        // Le corps a ralenti entre-temps : tant que le pied est en l'air, il se rapproche, sans grand écart ; près du sol, il ne bouge plus.
        const fx = g.ax - x; const fz = g.az - z; const far = Math.hypot(fx, fz);
        if (far > 0.48) { const q = (1 - (0.48 + 0.1 * (1 - exp((0.48 - far) / 0.1))) / far) * (1 - ease((g.s - 0.55) / 0.3)) * (1 - exp(-26 * dt)); g.ax -= fx * q; g.az -= fz * q; }
        const tx = clamp(g.ax, -this.wall, this.wall); const tz = g.az; // Le pied est arrivé avant de toucher : il se pose à la verticale, sans racler.
        const k = glide(g.s / PUT);
        g.x = g.fx + (tx - g.fx) * k; g.z = g.fz + (tz - g.fz) * k; g.yaw = g.fyaw + wrap(la + (i ? -1 : 1) * (0.2 - 0.14 * min(1, run)) - g.fyaw) * k;
        // Départ et pose sans choc : la hauteur et sa vitesse sont nulles aux deux bouts.
        const m = Math.pow(g.s, 0.74); g.up = g.high * sin(PI * m) ** 1.5;
        const fwd = v > 0.05 ? (vx * ls + vz * lc) / max(v, 1) : 0; const kick = (go ? 1.15 * run * max(0, fwd) : 0.3) * sin(PI * clamp(g.s * 1.2, 0, 1)) ** 2; const toe = -0.2 * run * max(0, fwd) * sin(PI * clamp((g.s - 0.55) / 0.45, 0, 1)) ** 2;
        g.pitch = g.fpitch * (1 - ease(g.s * 2.2)) + kick + toe;
        if (g.s >= 1) { g.swing = false; g.up = 0; g.rest = 0; this.landed = i + 1; }
      } else {
        // Fin d'appui : le talon décolle quand le corps est passé devant.
        const behind = (x - g.x) * ls + (z - g.z) * lc; const side = hypot(x + nx - g.x, z + nz - g.z); const want = clamp((max(behind, side - 0.12) - 0.16) * 2.2, 0, 0.95); g.pitch += (want - g.pitch) * (1 - exp(-24 * dt));
      }
    }
    const cs = cos(theta); const sn = sin(theta);
    for (let i = 0; i < 2; i++) { const g = f[i]; const j = i * 5; const dx = g.x - x; const dz = g.z - z; out.feet[j] = dx * cs - dz * sn; out.feet[j + 1] = g.up; out.feet[j + 2] = dx * sn + dz * cs; out.feet[j + 3] = wrap(g.yaw - theta); out.feet[j + 4] = g.pitch; }
    const span = max(0.35, pace * duty * T); const k = 1 - exp(-16 * dt);
    // Avance mesurée dans l'axe des jambes : le balancement des bras vaut aussi pour les pas de côté.
    const lz = stance.legYaw; const sl = sin(lz); const cl = cos(lz); this.lead += (clamp(((out.feet[0] - out.feet[5]) * sl + (out.feet[2] - out.feet[7]) * cl) / span, -1, 1) - this.lead) * k;
    // Au plus bas au milieu de l'appui, au plus haut pendant la suspension.
    const m = this.#phase - (sw + duty / 2); this.bob += ((go ? -cos(4 * PI * (m - floor(m))) * (0.01 + 0.022 * run) : 0) - this.bob) * k;
  }

  #nominal(p: Pose, i: number, s: number, c: number): void { const lx = i ? -p.width : p.width; const lz = i ? p.zr : p.zl; nx = lx * c + lz * s; nz = -lx * s + lz * c; }
}
let nx = 0; let nz = 0;
