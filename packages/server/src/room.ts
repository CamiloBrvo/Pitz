import { Bot, Match, RULES, type BotLevel, type MatchConfig, type MatchEvent, type MatchState, type ModeName, type PlayerInput } from '@pitz/game-core';
import {
  MAX_AHEAD, REWIND_TICKS, SNAPSHOT_EVERY, SnapshotWriter, copyInput, copyState, newInput, sameInput,
  type Confirmed,
} from './protocol.ts';

const RING = 128;
/** Sans commande : on répète 30 pas, puis neutre, puis un bot prend la place au bout de 3 s. */
const REPEAT_TICKS = 30;
const AWAY_TICKS = 180;

interface Pilot {
  human: boolean;
  /** Vrai quand un bot tient la place : siège vide, joueur déconnecté ou absent. */
  auto: boolean;
  bot: Bot | null;
  /** Dernier pas dont la commande est connue. Seules les commandes suivantes sont acceptées. */
  last: number;
  heard: number;
  carry: PlayerInput;
  carried: boolean;
}

/**
 * Match arbitré par le serveur. Une commande en retard de moins de 250 ms est rejugée à son propre pas :
 * on revient à l'état d'alors et on rejoue. Les points ne sont annoncés qu'une fois les commandes connues.
 */
export class Arbiter {
  readonly match: Match;
  readonly confirmed: Confirmed = { score: [0, 0], over: false, winner: null };
  /** Pas au-delà duquel plus rien ne peut changer. */
  final = 0;
  rewinds = 0;
  readonly #pilots: Pilot[];
  readonly #inputs: PlayerInput[][];
  readonly #known: boolean[][];
  readonly #states: MatchState[];
  readonly #events: MatchEvent[][] = Array.from({ length: RING }, () => []);
  readonly #writer = new SnapshotWriter();
  readonly #level: BotLevel;
  readonly #seed: number;
  #dirty = Infinity;

  constructor(config: MatchConfig, humans: readonly boolean[], level: BotLevel, seed: number) {
    this.match = new Match(config, seed);
    this.#level = level; this.#seed = seed;
    const n = this.match.state.players.length;
    this.#pilots = Array.from({ length: n }, (_, i) => ({
      human: humans[i] ?? false, auto: !humans[i], bot: null, last: 0, heard: 0, carry: newInput(), carried: false,
    }));
    this.#inputs = Array.from({ length: RING }, () => Array.from({ length: n }, newInput));
    this.#known = Array.from({ length: RING }, () => Array.from({ length: n }, () => false));
    this.#states = Array.from({ length: RING }, () => structuredClone(this.match.state));
    for (const p of this.match.state.players) this.#inputs[0][p.id].aimYaw = p.yaw;
  }

  dispose(): void { this.match.dispose(); }

  /** Le joueur est parti, absent ou déconnecté : un bot joue jusqu'à sa prochaine commande. */
  release(seat: number, forever: boolean): void {
    const p = this.#pilots[seat];
    p.auto = true; p.carried = false;
    if (forever) p.human = false;
    for (let t = this.match.state.tick + 1; t <= p.last; t++) this.#known[t % RING][seat] = false;
    p.last = this.match.state.tick;
  }

  isAuto(seat: number): boolean { return this.#pilots[seat].auto; }
  /** Avance de la dernière commande reçue sur le serveur, en pas. */
  lead(seat: number): number { return this.#pilots[seat].last - this.match.state.tick; }

  input(seat: number, i: Readonly<PlayerInput>): void {
    const p = this.#pilots[seat]; const now = this.match.state.tick;
    if (!p.human || i.tick <= p.last || i.tick <= this.final || i.tick > now + MAX_AHEAD) return;
    if (i.tick <= now - REWIND_TICKS) {
      // Trop vieille pour être rejugée : elle vaut pour le prochain pas, sans perdre un appui bref.
      const strike = p.carried && p.carry.strike; const dive = p.carried && p.carry.dive;
      copyInput(p.carry, i); p.carry.strike ||= strike; p.carry.dive ||= dive;
      p.carried = true; p.last = i.tick; p.heard = now;
      return;
    }
    const slot = this.#inputs[i.tick % RING][seat];
    if (i.tick <= now && !sameInput(slot, i)) this.#dirty = Math.min(this.#dirty, i.tick);
    copyInput(slot, i); this.#known[i.tick % RING][seat] = true;
    p.last = i.tick; p.heard = now; p.auto = false; p.carried = false;
  }

  #assume(seat: number, t: number, live: boolean): void {
    const p = this.#pilots[seat]; const slot = this.#inputs[t % RING][seat];
    if (live && p.carried) { copyInput(slot, p.carry); p.carried = false; }
    else copyInput(slot, this.#inputs[(t - 1) % RING][seat]);
    if (t - p.heard > REPEAT_TICKS) { slot.moveX = slot.moveZ = 0; slot.strike = slot.dive = slot.sprint = slot.callBall = false; }
    slot.tick = t;
  }

  #advance(t: number): void {
    this.match.step(this.#inputs[t % RING]);
    copyState(this.#states[t % RING], this.match.state);
    this.#events[t % RING] = this.match.events.slice();
  }

  /** Avance d'un pas. Ajoute à `out` les événements devenus définitifs. */
  step(out: MatchEvent[]): void {
    const m = this.match; const now = m.state.tick;
    if (this.#dirty <= now) {
      this.rewinds++;
      m.restore(this.#states[(this.#dirty - 1) % RING]);
      for (let t = this.#dirty; t <= now; t++) {
        for (let i = 0; i < this.#pilots.length; i++) if (!this.#known[t % RING][i]) this.#assume(i, t, false);
        this.#advance(t);
      }
    }
    this.#dirty = Infinity;

    const t = now + 1;
    for (let i = 0; i < this.#pilots.length; i++) {
      const p = this.#pilots[i];
      if (!p.auto && t - p.heard > AWAY_TICKS) this.release(i, false);
      if (p.auto) {
        p.bot ??= new Bot(i, this.#level, this.#seed * 31 + 7);
        // Comme en solo, le partenaire d'un humain lui laisse la balle et la lui passe. Les places changent en cours de match.
        p.bot.generous = this.#pilots.some((q, j) => j !== i && !q.auto && m.state.players[j].team === m.state.players[i].team);
        copyInput(this.#inputs[t % RING][i], p.bot.think(m)); this.#inputs[t % RING][i].tick = t;
        this.#known[t % RING][i] = true; p.last = t;
      } else if (!this.#known[t % RING][i]) this.#assume(i, t, true);
    }
    this.#known[(t + MAX_AHEAD + 1) % RING].fill(false);
    this.#advance(t);

    let final = t;
    for (const p of this.#pilots) if (!p.auto) final = Math.min(final, Math.max(p.last, t - REWIND_TICKS));
    for (let k = this.final + 1; k <= final; k++) out.push(...this.#events[k % RING]);
    if (final > this.final) {
      this.final = final;
      const s = this.#states[final % RING]; const c = this.confirmed;
      c.score[0] = s.score[0]; c.score[1] = s.score[1]; c.over = s.phase === 'over'; c.winner = s.winner;
    }
  }

  snapshot(): Uint8Array<ArrayBuffer> {
    return this.#writer.write(this.match.state, this.confirmed, (p, t) => {
      const slot = this.#inputs[t % RING][p];
      return t === this.match.state.tick || (this.#known[t % RING][p] && slot.tick === t) ? slot : null;
    });
  }

  get snapshotDue(): boolean { return this.match.state.tick % SNAPSHOT_EVERY === 0; }
}

export const seatsOf = (mode: ModeName): number => RULES.modes[mode].playersPerTeam * 2;
