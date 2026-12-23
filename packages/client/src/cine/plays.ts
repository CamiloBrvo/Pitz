/**
 * Échanges écrits pour les cinématiques, joués par le vrai moteur : départ fixé, puis commandes calculées à chaque pas.
 * Chaque règle montrée à l'écran est donc la vraie règle, avec sa vraie trajectoire.
 */
import { DT, NO_INPUT, PLAYERS, Path, yawTo, type BallState, type Match, type PlayerInput, type Team } from '@pitz/game-core';
import type { Mark } from './set.ts';

/** Une frappe attendue : qui, vers où, avec quelle force (0 à 1). */
export interface Hit { by: number; yaw: number; power: number }
export interface Play {
  at: readonly Mark[];
  ball: Partial<BallState>;
  last: Team | null;
  /** Graine des petits écarts de frappe. */
  seed?: number;
  hits: readonly Hit[];
  /** Plongeon : qui, à quel pas, vers quel cap. */
  dive?: { by: number; tick: number; yaw: number };
  /** Courses des autres joueurs : qui, où, à partir de quel pas. */
  runs?: readonly { by: number; x: number; z: number; tick: number; sprint?: boolean }[];
}

const HIP = PLAYERS.strike.hipHeight; const CHARGE = PLAYERS.strike.chargeTimeSec / DT; const clamp = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);

/** Donne les commandes d'un échange. Réutilisé d'une scène à l'autre, sans allocation par pas. */
export class Conductor {
  readonly inputs: PlayerInput[] = Array.from({ length: 4 }, () => ({ ...NO_INPUT }));
  readonly #path = new Path(150); #play: Play | null = null; #hit = 0; #tick = 0; #meet = -1;

  start(m: Match, play: Play): void {
    const s = m.state; this.#play = play; this.#hit = this.#tick = 0; this.#meet = -1;
    play.at.forEach((k, i) => { const p = s.players[i]; if (!p) return; p.x = k[0]; p.z = k[1]; p.yaw = k[2]; p.vx = p.vz = 0; p.action = 'idle'; p.actionTick = s.tick; p.lock = 0; p.charge = 0; p.swingTick = -999; p.stamina = 100; p.strikeHeld = p.diveHeld = false; });
    m.setRally(play.ball, play.last); s.rng.s = play.seed ?? 7; s.golden = false; s.winner = null; s.score[0] = s.score[1] = 0;
  }

  /** Avance d'un pas. */
  step(m: Match): void {
    const play = this.#play; if (!play) return; const s = m.state; const b = s.ball; const t = this.#tick++;
    for (const p of s.players) { const i = this.inputs[p.id]; i.moveX = i.moveZ = 0; i.strike = i.dive = i.sprint = false; i.aimYaw = yawTo(b.x - p.x, b.z - p.z); }
    if (play.runs) for (const r of play.runs) if (t >= r.tick) { const p = s.players[r.by]; const i = this.inputs[r.by]; const dx = r.x - p.x; const dz = r.z - p.z; i.moveX = clamp(dx * 1.6); i.moveZ = clamp(dz * 1.6); i.sprint = !!r.sprint && Math.hypot(dx, dz) > 1.2; }
    const d = play.dive; if (d && t >= d.tick && t < d.tick + 4) { const i = this.inputs[d.by]; i.moveX = Math.sin(d.yaw); i.moveZ = -Math.cos(d.yaw); i.dive = true; }
    const h = play.hits[this.#hit];
    if (h && s.phase === 'rally') {
      const p = s.players[h.by]; const i = this.inputs[h.by]; const c = this.#path.run(b);
      if (this.#meet < 0) this.#meet = this.#where(p.x, p.z, p.team === 0 ? 1 : -1, h.power) + t; const n = Math.max(0, Math.min(this.#meet - t, c.length - 1));
      // La balle passe juste à côté de la hanche, jamais au travers du corps.
      const dx = c.x[n] - Math.cos(h.yaw) * 0.38 - p.x; const dz = c.z[n] - Math.sin(h.yaw) * 0.38 - p.z;
      i.moveX = clamp(dx * 2.4); i.moveZ = clamp(dz * 2.4); i.aimYaw = n < 34 ? h.yaw : i.aimYaw; i.strike = n <= h.power * CHARGE + 3 && n > 1;
    }
    m.step(this.inputs);
    for (const e of m.events) if (e.type === 'strike' && h && e.player === h.by) { this.#hit++; this.#meet = -1; }
  }

  /** Pas où la balle passe à hauteur de hanche, à portée de course du joueur. */
  #where(x: number, z: number, side: number, power: number): number {
    const c = this.#path; let best = 0; let cost = 1e9; const least = power * CHARGE * 0.8 + 6;
    for (let n = 0; n < c.length; n++) {
      if (c.z[n] * side < 0.4 || n < least) continue; const far = Math.hypot(c.x[n] - x, c.z[n] - z); const late = Math.max(0, far - 0.4 - n * DT * PLAYERS.runSpeed * 0.7);
      const k = Math.abs(c.y[n] - HIP) * 3 + far * 0.35 + late * 6 + n * 0.004; if (k < cost) { cost = k; best = n; }
    }
    return best;
  }
}

const N = 0; const S = Math.PI;
/** La hanche : la balle arrive du nord, le joueur la renvoie. */
export const HIPS: Play = { at: [[0.5, 6.4, N], [-1.9, 9.2, N], [-1.2, -7, S], [1.6, -9, S]], ball: { x: -0.4, y: 1.6, z: -2.6, vx: 0.7, vy: 5.6, vz: 7.2 }, last: 1, hits: [{ by: 0, yaw: -0.12, power: 0.75 }] };
/** Le talus : la balle monte sur la pente, revient, touche le sol une fois, puis la hanche. */
export const SLOPE: Play = { at: [[1.98, 7.9, N], [-1.7, 10.6, N], [-0.6, -6, S], [1.6, -9, S]], ball: { x: 1.01, y: 2.59, z: -1.07, vx: 5.09, vy: 2.43, vz: 5.04 }, last: 1, seed: 171, hits: [{ by: 0, yaw: 0.08, power: 0.44 }] };
/** La passe : deux partenaires, une touche chacun, puis la balle repart. */
export const PASS: Play = { at: [[1.5, 7.6, N], [-1.6, 5.2, N], [-1.2, -6, S], [1.6, -9, S]], ball: { x: 0.8, y: 1.7, z: -1.8, vx: 0.5, vy: 5.4, vz: 7.2 }, last: 1, hits: [{ by: 0, yaw: -0.95, power: 0 }, { by: 1, yaw: 0.15, power: 0.6 }] };
/** Le point : deux rebonds chez l'adversaire, qui plonge trop tard. */
export const POINT: Play = { at: [[0.6, 3.4, N], [-1.8, 8, N], [0.4, -10.4, S], [-2.2, -6.5, S]], ball: { x: 0.17, y: 1.58, z: 0.73, vx: 0.68, vy: 4.57, vz: -5.27 }, last: 0, hits: [], runs: [{ by: 2, x: -1.5, z: -8.7, tick: 30, sprint: true }], dive: { by: 2, tick: 116, yaw: 1.5 } };
/** L'ara : une frappe armée à fond vers la tête centrale est. */
export const MACAW: Play = { at: [[-0.58, 5.9, N], [1.9, 9.8, N], [-1.2, -6.4, S], [1.4, -9.4, S]], ball: { x: -1.4, y: 1.6, z: -2.6, vx: 0.2, vy: 5.6, vz: 7.2 }, last: 1, seed: 34627, hits: [{ by: 0, yaw: 1.01, power: 1 }] };
