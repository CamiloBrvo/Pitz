/**
 * Doublures : un match fictif, jamais simulé, que les scènes placent et font marcher. `Actors` l'affiche comme un vrai,
 * la partie en cours n'est donc jamais touchée.
 */
import { Match, wrap, type MatchEvent, type PlayerInput } from '@pitz/game-core';
import type { ClipName, GameSession, PerformOptions } from '../app/contracts.ts';
import type { Actors } from '../render/actors.ts';
import type { Subject } from './moves.ts';

/** Gestes hors jeu, réalisés par le lot Animation. */
export interface Performer { perform?(player: number, clip: ClipName, options?: PerformOptions): void; release?(player: number): void }

interface Walk { x: number; z: number; speed: number; yaw: number | null; on: boolean }
const HEAD = 1.46; const CUT: MatchEvent = { type: 'serve', tick: 0, player: 0 };

export class Puppets implements GameSession {
  readonly match: Match;
  readonly localId: number;
  readonly alpha = 1; readonly online = false;
  readonly ballOffset = { x: 0, y: 0, z: 0 };
  names: readonly string[] = []; paused = false; timeScale = 1;
  /** Têtes suivies par la caméra, amorties pour ne pas transmettre chaque pas. */
  readonly heads: Subject[];
  /** Balle posée ou portée, et point regardé par tous. */
  readonly ball: Subject = { x: 0, y: 0.1, z: 0, yaw: 0 }; readonly gaze = { x: 0, y: 1.5, z: 0 };
  /** Joueur dont on suit le regard ; -1 : point fixe. */
  holder = -1;
  #moved = false;
  readonly #walks: Walk[]; readonly #turn: number[];

  constructor(perTeam: number, localId = 0) {
    this.match = new Match({ mode: perTeam === 1 ? 'duel' : 'normal' }, 1); this.localId = localId;
    (this.match.events as MatchEvent[]).length = 0;
    const s = this.match.state; s.phase = 'pause';
    this.heads = s.players.map((p) => ({ x: p.x, y: HEAD, z: p.z, yaw: p.yaw }));
    this.#walks = s.players.map(() => ({ x: 0, z: 0, speed: 0, yaw: null, on: false })); this.#turn = s.players.map((p) => p.yaw);
  }

  advance(_dt: number, _read: (o: PlayerInput) => void, _on: (e: readonly MatchEvent[]) => void): void { /* rien à simuler */ }
  dispose(): void { this.match.dispose(); }

  place(i: number, x: number, z: number, yaw: number): void {
    const p = this.match.state.players[i]; if (!p) return; p.x = x; p.z = z; p.yaw = yaw; p.vx = p.vz = 0; this.#moved = true; this.#turn[i] = yaw; this.#walks[i].on = false;
    const h = this.heads[i]; h.x = x; h.y = HEAD; h.z = z; h.yaw = yaw;
  }
  /** Marche jusqu'à un point, puis se tourne vers `yaw`. */
  walk(i: number, x: number, z: number, speed: number, yaw: number | null = null): void { const w = this.#walks[i]; if (!w) return; w.x = x; w.z = z; w.speed = speed; w.yaw = yaw; w.on = true; }
  turn(i: number, yaw: number): void { if (this.#turn[i] !== undefined) this.#turn[i] = yaw; }
  look(x: number, y: number, z: number): void { this.gaze.x = x; this.gaze.y = y; this.gaze.z = z; }
  /** Met la balle dans les mains d'un joueur, ou la pose. */
  give(i: number): void { const s = this.match.state; this.holder = i; if (i >= 0) { s.phase = 'serve'; s.server = i; s.tossed = false; } else s.phase = 'pause'; }

  update(dt: number, actors: Actors): void {
    const s = this.match.state; s.tick += dt * 60;
    for (const p of s.players) {
      const w = this.#walks[p.id]; const k = 1 - Math.exp(-7 * dt);
      let tx = 0; let tz = 0;
      if (w.on) {
        const dx = w.x - p.x; const dz = w.z - p.z; const d = Math.hypot(dx, dz);
        if (d < 0.04) { w.on = false; if (w.yaw !== null) this.#turn[p.id] = w.yaw; }
        else { const v = Math.min(w.speed, d * 2.6 + 0.12); tx = (dx / d) * v; tz = (dz / d) * v; if (d > 0.35) this.#turn[p.id] = Math.atan2(dx, -dz); }
      }
      p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k; if (!w.on && Math.hypot(p.vx, p.vz) < 0.02) p.vx = p.vz = 0;
      p.x += p.vx * dt; p.z += p.vz * dt; p.yaw = wrap(p.yaw + wrap(this.#turn[p.id] - p.yaw) * (1 - Math.exp(-4.5 * dt)));
    }
    if (this.holder >= 0) { const p = s.players[this.holder]; this.ball.x = p.x + Math.sin(p.yaw) * 0.42; this.ball.y = 1.15; this.ball.z = p.z - Math.cos(p.yaw) * 0.42; }
    s.ball.x = this.ball.x; s.ball.y = this.ball.y; s.ball.z = this.ball.z;
    // Une place changée d'un coup se lit comme une remise en jeu : le corps s'y pose sans glisser.
    const ev = this.match.events as MatchEvent[]; if (this.#moved) ev.push(CUT); actors.capture(this.match); ev.length = 0; this.#moved = false;
  }
  /** Après la pose des corps : relève la place des têtes. */
  after(dt: number, actors: Actors): void { trackHeads(this.heads, this.match, actors, dt); }
}

const bones = new WeakMap<object, { matrixWorld: { elements: number[] } } | null>();
/** Têtes réelles si le squelette est connu, amorties ; sinon la place du joueur. */
export function trackHeads(out: Subject[], m: Match, actors: Actors, dt: number): void {
  for (const p of m.state.players) {
    const a = actors.list[p.id]; const h = out[p.id]; if (!a || !h) continue;
    let b = bones.get(a); if (b === undefined) { b = (a.root.getObjectByName('head') as unknown as { matrixWorld: { elements: number[] } } | undefined) ?? null; bones.set(a, b); }
    const e = b?.matrixWorld.elements; const x = e ? e[12] : p.x; const y = e ? e[13] + 0.06 : HEAD; const z = e ? e[14] : p.z;
    const far = Math.hypot(x - h.x, z - h.z) > 1.2; const k = far ? 1 : 1 - Math.exp(-9 * dt); const ky = far ? 1 : 1 - Math.exp(-3.5 * dt);
    h.x += (x - h.x) * k; h.z += (z - h.z) * k; h.y += (y - h.y) * ky; h.yaw = far ? p.yaw : h.yaw + wrap(p.yaw - h.yaw) * (1 - Math.exp(-3 * dt));
  }
}
