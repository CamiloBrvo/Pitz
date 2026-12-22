import { MATCH_TICKS_PER_SECOND } from './time.ts';
import type { MatchEvent, Quality } from '@pitz/game-core';

/** Statistiques du match, comptées seulement à partir des événements. */
export class Stats {
  quality: Record<Quality, number> = { perfect: 0, good: 0, poor: 0, dig: 0 };
  misses = 0; dives = 0; macaws: [number, number] = [0, 0]; longest = 0; topSpeed = 0;
  #rally = 0; #first = -1; #last = 0;

  add(e: MatchEvent, localId: number): void {
    if (this.#first < 0) this.#first = e.tick;
    this.#last = e.tick;
    if (e.type === 'strike') {
      this.#rally++; if (this.#rally > this.longest) this.longest = this.#rally;
      if (e.player === localId) { this.quality[e.quality]++; if (e.speed > this.topSpeed) this.topSpeed = e.speed; }
    } else if (e.type === 'whiff' && e.player === localId) this.misses++;
    else if (e.type === 'dive' && e.player === localId) this.dives++;
    else if (e.type === 'point') { if (e.reason === 'macaw') this.macaws[e.team]++; this.#rally = 0; } else if (e.type === 'serve' || e.type === 'replay') this.#rally = 0;
  }
  get strikes(): number { const q = this.quality; return q.perfect + q.good + q.poor + q.dig; }
  get seconds(): number { return this.#first < 0 ? 0 : (this.#last - this.#first) / MATCH_TICKS_PER_SECOND; }
}
