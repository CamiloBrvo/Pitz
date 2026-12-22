import { Bot, Match, type BotLevel, type MatchConfig, type MatchEvent, type Team } from '@pitz/game-core';

export interface Result {
  winner: Team | null; score: [number, number]; ticks: number; clock: number;
  points: Extract<MatchEvent, { type: 'point' }>[]; touches: number[]; quality: Record<string, number>; events: Record<string, number>;
}

export function play(config: MatchConfig, levels: readonly BotLevel[], seed: number, maxTicks = 60 * 60 * 25): Result {
  const m = new Match(config, seed);
  const bots = m.state.players.map((p) => new Bot(p.id, levels[p.team], seed * 31 + 7));
  const r: Result = { winner: null, score: [0, 0], ticks: 0, clock: 0, points: [], touches: [], quality: {}, events: {} };
  while (m.state.phase !== 'over' && m.state.tick < maxTicks) {
    const before = m.state.rallyTouches;
    m.step(bots.map((b) => b.think(m)));
    for (const e of m.events) {
      r.events[e.type] = (r.events[e.type] ?? 0) + 1;
      if (e.type === 'point') { r.points.push({ ...e }); r.touches.push(Math.max(before, m.state.rallyTouches)); }
      if (e.type === 'strike') r.quality[e.quality] = (r.quality[e.quality] ?? 0) + 1;
    }
  }
  r.winner = m.state.winner; r.score = [...m.state.score]; r.ticks = m.state.tick; r.clock = m.state.clockTicks;
  m.dispose();
  return r;
}
