import { Bot, DT, Match, NO_INPUT, type BotLevel, type MatchConfig, type MatchEvent, type PlayerInput, type Style } from '@pitz/game-core';
import type { GameSession } from './contracts.ts';

export interface LocalOptions {
  config: MatchConfig;
  seed: number;
  names: readonly string[];
  mateLevel: BotLevel;
  foeLevel: BotLevel;
  foeStyle?: Style;
  /** Fait jouer un bot à la place de l'humain (démonstration du menu, mesures). */
  autoplay?: boolean;
  /** Commande des adversaires fournie de l'extérieur (didacticiel). */
  foeInput?: (match: Match, id: number) => PlayerInput;
}

export class LocalSession implements GameSession {
  readonly match: Match;
  readonly localId = 0;
  readonly online = false;
  readonly ballOffset = { x: 0, y: 0, z: 0 };
  names: readonly string[];
  paused = false;
  timeScale = 1;
  alpha = 0;
  beforeStep: ((match: Match) => void) | null = null;
  #acc = 0;
  #gone = false;
  readonly #bots: (Bot | null)[];
  readonly #inputs: PlayerInput[];
  readonly #foeInput: LocalOptions['foeInput'];

  constructor(o: LocalOptions) {
    this.match = new Match(o.config, o.seed);
    this.names = o.names;
    this.#foeInput = o.foeInput;
    this.#bots = this.match.state.players.map((p) => {
      if (p.id === this.localId && !o.autoplay) return null;
      if (p.team === 1 && o.foeInput) return null;
      const b = new Bot(p.id, p.team === 0 ? o.mateLevel : o.foeLevel, o.seed + 17);
      if (p.team === 1 && o.foeStyle) b.style = o.foeStyle;
      b.generous = p.team === 0 && !o.autoplay;
      return b;
    });
    this.#inputs = this.match.state.players.map(() => ({ ...NO_INPUT }));
  }

  advance(dt: number, read: (out: PlayerInput) => void, onEvents: (e: readonly MatchEvent[]) => void): void {
    if (this.paused || this.#gone || !Number.isFinite(dt)) return;
    this.#acc = Math.min(this.#acc + dt * this.timeScale, DT * 6);
    while (this.#acc >= DT) {
      this.#acc -= DT;
      const m = this.match;
      this.beforeStep?.(m);
      for (const p of m.state.players) {
        const b = this.#bots[p.id];
        if (b) this.#inputs[p.id] = b.think(m);
        else if (p.team === 1 && this.#foeInput) this.#inputs[p.id] = this.#foeInput(m, p.id);
        else { const i = this.#inputs[p.id]; i.tick = m.state.tick; read(i); }
      }
      m.step(this.#inputs);
      onEvents(m.events);
      // La fin du match, ou un retour au menu, peut fermer la partie ici.
      if (this.#gone) return;
    }
    this.alpha = this.#acc / DT;
  }

  dispose(): void { if (!this.#gone) { this.#gone = true; this.match.dispose(); } }
}
