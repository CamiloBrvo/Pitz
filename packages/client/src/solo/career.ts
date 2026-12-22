/**
 * Rivaux, réputation et paris. Les biens sont fictifs : ni argent réel, ni achat, ni conversion.
 * L'interface gère tout le cycle (mise, règlement, abandon). L'application n'a rien à appeler.
 */
import { BOT_LEVELS, type BotLevel, type Style } from '@pitz/game-core';
import type { Ambience, LocalMatchRequest, RivalId } from '../app/contracts.ts';
import type { Key } from '../ui/i18n/index.ts';

export type Good = 'cacao' | 'cloth' | 'jade';
export const GOODS: readonly Good[] = ['cacao', 'cloth', 'jade'];
export const RIVALS: readonly RivalId[] = ['council', 'weaver', 'returned'];
export interface Stake { good: Good; amount: number }
export type LineMoment = 'first' | 'avenge' | 'proud' | 'won' | 'lost';

interface RivalData { wins: number; losses: number; /** Positif : victoires du joueur d'affilée. */ streak: number; tactic: number }
export interface CareerData {
  version: 1;
  reputation: number;
  goods: Record<Good, number>;
  rivals: Record<RivalId, RivalData>;
  /** Mise engagée dans un match en cours. Rendue si le jeu a été fermé brutalement. */
  pending: { rival: RivalId; stake: Stake | null } | null;
}
export interface Settlement { won: boolean; reputation: number; stake: Stake | null; gift: number; line: Key; changed: boolean }

export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

const KEY = 'pitz.career';
const GIFT = 3;
const MAX_STAKE: Record<Good, number> = { cacao: 10, cloth: 4, jade: 2 };
/** Niveau de départ et tactiques essayées tour à tour, chacune après une défaite. */
const PROFILE: Record<RivalId, { base: number; tactics: readonly Style[]; ambience: Ambience }> = {
  weaver: { base: 1, tactics: ['patient', 'precise', 'balanced'], ambience: 'dawn' },
  returned: { base: 1, tactics: ['wild', 'balanced', 'precise'], ambience: 'noon' },
  council: { base: 2, tactics: ['precise', 'patient', 'balanced'], ambience: 'noon' },
};

const fresh = (): CareerData => ({
  version: 1, reputation: 0, goods: { cacao: 8, cloth: 2, jade: 0 },
  rivals: { council: rival(), weaver: rival(), returned: rival() }, pending: null,
});
const rival = (): RivalData => ({ wins: 0, losses: 0, streak: 0, tactic: 0 });
const count = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : d);

function parse(raw: string | null): CareerData {
  const d = fresh();
  if (!raw) return d;
  try {
    const o = JSON.parse(raw) as Partial<CareerData> | null;
    if (!o || o.version !== 1) return d;
    d.reputation = count(o.reputation, 0);
    for (const g of GOODS) d.goods[g] = count(o.goods?.[g], d.goods[g]);
    for (const id of RIVALS) {
      const r = o.rivals?.[id]; if (!r) continue;
      const streak = Number.isFinite(r.streak) ? Math.trunc(r.streak) : 0;
      d.rivals[id] = { wins: count(r.wins, 0), losses: count(r.losses, 0), streak, tactic: count(r.tactic, 0) };
    }
    const p = o.pending;
    if (p?.stake && GOODS.includes(p.stake.good)) d.goods[p.stake.good] += count(p.stake.amount, 0);
  } catch { return fresh(); }
  return d;
}

function browserStore(): Store | null { try { return globalThis.localStorage ?? null; } catch { return null; } }

export class Career {
  data: CareerData;
  readonly #store: Store | null;

  constructor(store: Store | null = browserStore()) {
    this.#store = store;
    let raw: string | null = null;
    try { raw = store?.getItem(KEY) ?? null; } catch { /* stockage bloqué */ }
    this.data = parse(raw);
    this.#save();
  }

  #save(): void { try { this.#store?.setItem(KEY, JSON.stringify(this.data)); } catch { /* partie gardée en mémoire */ } }
  reset(): void { this.data = fresh(); this.#save(); }

  level(id: RivalId): BotLevel {
    const { streak } = this.data.rivals[id];
    const shift = streak >= 3 ? 2 : streak >= 1 ? 1 : streak <= -2 ? -1 : 0;
    return BOT_LEVELS[Math.min(BOT_LEVELS.length - 1, Math.max(0, PROFILE[id].base + shift))];
  }
  style(id: RivalId): Style { const list = PROFILE[id].tactics; return list[this.data.rivals[id].tactic % list.length]; }

  /** Clé de la réplique avant le match : le rival se souvient du dernier résultat. */
  greeting(id: RivalId): Key {
    const r = this.data.rivals[id];
    return `rival.${id}.${r.wins + r.losses === 0 ? 'first' : r.streak > 0 ? 'avenge' : 'proud'}`;
  }

  maxStake(good: Good): number { return Math.min(MAX_STAKE[good], this.data.goods[good]); }
  get title(): Key {
    const r = this.data.reputation;
    return r >= 30 ? 'rep.4' : r >= 18 ? 'rep.3' : r >= 9 ? 'rep.2' : r >= 3 ? 'rep.1' : 'rep.0';
  }

  /** Engage la mise et prépare le match. Une mise trop forte est ramenée à ce que possède le joueur. */
  begin(id: RivalId, stake: Stake | null, names: readonly string[]): LocalMatchRequest {
    const amount = stake ? Math.min(Math.max(0, Math.floor(stake.amount)), this.maxStake(stake.good)) : 0;
    const real = stake && amount > 0 ? { good: stake.good, amount } : null;
    if (real) this.data.goods[real.good] -= real.amount;
    this.data.pending = { rival: id, stake: real };
    this.#save();
    return {
      kind: 'local', mode: 'quick', venue: 'copan', ambience: PROFILE[id].ambience, rival: id, names,
      // Le partenaire suit le niveau de base du rival : c'est au joueur de faire la différence.
      mateLevel: BOT_LEVELS[PROFILE[id].base], foeLevel: this.level(id), foeStyle: this.style(id),
    };
  }

  /** Annule une mise si le match n'a pas pu démarrer. */
  cancel(): void {
    const p = this.data.pending; if (!p) return;
    if (p.stake) this.data.goods[p.stake.good] += p.stake.amount;
    this.data.pending = null; this.#save();
  }

  /** Règle le match engagé par `begin`. Un abandon se règle comme une défaite. */
  settle(won: boolean): Settlement | null {
    const p = this.data.pending; if (!p) return null;
    const d = this.data; const r = d.rivals[p.rival];
    const before = d.reputation; const foe = BOT_LEVELS.indexOf(this.level(p.rival));
    if (won) {
      r.wins++; r.streak = Math.max(0, r.streak) + 1; r.tactic++;
      d.reputation += 1 + foe;
      if (p.stake) d.goods[p.stake.good] += p.stake.amount * 2;
      // Une victoire sans mise rapporte un présent modeste.
      else d.goods.cacao += 2;
    } else {
      r.losses++; r.streak = Math.min(0, r.streak) - 1;
      // On perd la mise, ou de la réputation si l'on n'a rien misé. Jamais les deux.
      if (!p.stake) d.reputation = Math.max(0, d.reputation - 1);
    }
    let gift = 0;
    if (GOODS.every((g) => d.goods[g] === 0)) { gift = GIFT; d.goods.cacao += gift; }
    d.pending = null; this.#save();
    return { won, reputation: d.reputation - before, stake: p.stake, gift, line: `rival.${p.rival}.${won ? 'lost' : 'won'}`, changed: won };
  }
}
