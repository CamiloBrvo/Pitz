import rulesJson from '../config/rules.json' with { type: 'json' };
import courtJson from '../config/court.json' with { type: 'json' };
import physicsJson from '../config/physics.json' with { type: 'json' };
import playersJson from '../config/players.json' with { type: 'json' };
import botsJson from '../config/bots.json' with { type: 'json' };

export const RULES = rulesJson;
export const COURT = courtJson;
export const PHYSICS = physicsJson;
export const PLAYERS = playersJson;
export const BOTS = botsJson;

export const DT = 1 / PHYSICS.tickRate;
export const msToTicks = (ms: number): number => (ms / 1000) * PHYSICS.tickRate;

export type BotLevel = keyof typeof botsJson;
export const BOT_LEVELS: readonly BotLevel[] = ['villager', 'warrior', 'noble', 'champion'];
export type ModeName = 'normal' | 'quick' | 'duel';
