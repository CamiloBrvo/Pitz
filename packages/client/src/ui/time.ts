import { PHYSICS } from '@pitz/game-core';
export const MATCH_TICKS_PER_SECOND = PHYSICS.tickRate;
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
