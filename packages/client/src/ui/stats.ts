import { MATCH_TICKS_PER_SECOND } from './time.ts';
import type { MatchEvent, MatchState, Quality } from '@pitz/game-core';
import type { Key } from './i18n/index.ts';
import { timing } from './timing.ts';

const BEST = 'pitz.best';
export type RecordName = 'topSpeed' | 'longest' | 'perfect';

/** Statistiques du match, comptées seulement à partir des événements. */
export class Stats {
  quality: Record<Quality, number> = { perfect: 0, good: 0, poor: 0, dig: 0 };
  misses = 0; dives = 0; macaws: [number, number] = [0, 0]; longest = 0; topSpeed = 0;
  early = 0; late = 0; far = 0;
  #rally = 0; #first = -1; #last = 0;

  add(e: MatchEvent, localId: number, state?: Readonly<MatchState>): void {
    const w = state ? timing(e, state, localId) : null;
    if (w === 'early') this.early++; else if (w === 'late') this.late++; else if (w === 'far') this.far++;
    if (this.#first < 0) this.#first = e.tick;
    this.#last = e.tick;
    if (e.type === 'strike') {
      this.#rally++; if (this.#rally > this.longest) this.longest = this.#rally;
      if (e.player === localId) { this.quality[e.quality]++; if (e.speed > this.topSpeed) this.topSpeed = e.speed; }
    } else if (e.type === 'whiff' && e.player === localId) this.misses++;
    else if (e.type === 'dive' && e.player === localId) this.dives++;
    else if (e.type === 'point') { if (e.reason === 'macaw') this.macaws[e.team]++; this.#rally = 0; } else if (e.type === 'serve' || e.type === 'replay') this.#rally = 0;
  }
  /** Un seul conseil, sur le défaut le plus fréquent. */
  advice(won: boolean): Key {
    const worst = Math.max(this.early, this.late, this.far);
    if (this.strikes + this.misses < 3) return 'advice.few';
    if (worst >= 2 && worst * 3 >= this.strikes + this.misses) return worst === this.early ? 'advice.early' : worst === this.late ? 'advice.late' : 'advice.far';
    if (this.quality.perfect * 2 > this.strikes) return won ? 'advice.sharp' : 'advice.space';
    return 'advice.steady';
  }
  /** Garde les meilleures marques sur cet appareil et rend celles qui viennent de tomber. */
  records(): ReadonlySet<RecordName> {
    const now: Record<RecordName, number> = { topSpeed: Math.round(this.topSpeed * 3.6), longest: this.longest, perfect: this.quality.perfect };
    const broken = new Set<RecordName>();
    try {
      const old = JSON.parse(localStorage.getItem(BEST) ?? '{}') as Partial<Record<RecordName, number>>;
      for (const k of Object.keys(now) as RecordName[]) { const o = Number(old[k]) || 0; if (now[k] > o) { if (o > 0) broken.add(k); old[k] = now[k]; } }
      localStorage.setItem(BEST, JSON.stringify(old));
    } catch { /* sans stockage, pas de record */ }
    return broken;
  }
  get strikes(): number { const q = this.quality; return q.perfect + q.good + q.poor + q.dig; }
  get seconds(): number { return this.#first < 0 ? 0 : (this.#last - this.#first) / MATCH_TICKS_PER_SECOND; }
}
