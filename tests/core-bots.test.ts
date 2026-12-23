// Les bots ne se ridiculisent pas : chiffres mesurés sur des matchs entiers, avec de la marge.
import { beforeAll, describe, expect, it } from 'vitest';
import { BOT_LEVELS, Bot, Match, initPhysics, type BotLevel } from '@pitz/game-core';

beforeAll(() => initPhysics());

function watch(levels: readonly BotLevel[], games: number) {
  const r = { dives: 0, vain: 0, pairs: 0, strikes: 0, stolen: 0, human: 0, serves: 0, hits: 0, timeouts: 0, fixed: 0, lost: 0 };
  for (let k = 0; k < games; k++) {
    const m = new Match({ mode: 'normal' }, k + 77); const s = m.state; const bots = s.players.map((p) => new Bot(p.id, levels[p.id], k * 13 + 5));
    const diving = [false, false, false, false]; let pair = false; let half = s.half; let from = s.players.map((p) => ({ x: p.x, z: p.z })); let since = 0;
    while (s.phase !== 'over' && s.tick < 90_000) {
      const p0 = s.players[0]; const taken = s.phase === 'rally' && s.lastTouchPlayer !== 0 && (p0.action === 'charge' || p0.action === 'swing') && Math.hypot(p0.x - s.ball.x, p0.z - s.ball.z) < 2.2;
      const first = s.phase === 'serve'; m.step(bots.map((b) => b.think(m)));
      const both = s.players.filter((p) => p.team === s.half && (p.action === 'charge' || p.action === 'swing') && Math.hypot(p.x - s.ball.x, p.z - s.ball.z) < 1.8).length > 1;
      if (both && !pair) { pair = true; r.pairs++; }
      for (const e of m.events) {
        if (e.type === 'dive') { r.dives++; diving[e.player] = true; }
        if (e.type === 'toss') r.serves++;
        if (e.type === 'strike') { r.strikes++; diving[e.player] = false; if (first && e.player === s.server) r.hits++; if (e.player === 0) r.human++; if (e.player === 1 && taken) r.stolen++; }
        if (e.type === 'point' && e.reason === 'serveTimeout') r.timeouts++;
        if (e.type === 'point' && (e.reason === 'backLine' || e.reason === 'secondBounce') && s.tick - since > 90) {
          r.lost++; if (s.players.every((p) => p.team !== s.half || Math.hypot(p.x - from[p.id].x, p.z - from[p.id].z) < 0.6)) r.fixed++;
        }
      }
      if (s.half !== half || s.phase !== 'rally') { half = s.half; pair = false; from = s.players.map((p) => ({ x: p.x, z: p.z })); since = s.tick; }
      for (const p of s.players) if (diving[p.id] && p.action !== 'dive') { diving[p.id] = false; r.vain++; }
    }
    m.dispose();
  }
  return r;
}

describe('bots', () => {
  it.each(BOT_LEVELS)('%s : plongeons utiles, un seul joueur sur la balle, personne ne la regarde tomber, services joués', (level) => {
    const r = watch([level, level, level, level], 12);
    expect(r.dives).toBeGreaterThan(5); expect(r.vain / r.dives).toBeLessThan(0.15);
    expect(r.pairs / r.strikes).toBeLessThan(0.02); expect(r.fixed / r.lost).toBeLessThan(0.06);
    expect(r.timeouts).toBe(0); expect(r.hits / r.serves).toBeGreaterThan(0.9);
  });
  it('le coéquipier laisse la balle que l’humain est en train de frapper', () => {
    const r = watch(['warrior', 'noble', 'warrior', 'warrior'], 20);
    expect(r.human).toBeGreaterThan(200); expect(r.stolen / r.human).toBeLessThan(0.012);
  });
  it('un bot qui prend une place en cours de match joue la vraie balle, pas une balle imaginaire', () => {
    const start = (warm: boolean): Match => {
      const m = new Match({ mode: 'duel' }, 1); const bot = new Bot(0, 'villager', 3); const other = { tick: 0, moveX: 0, moveZ: 0, aimYaw: Math.PI, strike: false, dive: false, sprint: false, callBall: false, shot: 'flat' as const };
      if (warm) for (let i = 0; i < 60; i++) m.step([bot.think(m), other]);
      for (let i = 0; i < 500; i++) m.step([]);
      m.setRally({ x: 2.5, y: 4, z: 15, vy: 3 }, 1); m.state.players[0].x = -1; m.state.players[0].z = 9; m.state.lastTouchTick = m.state.tick - 200;
      for (let i = 0; i < 25; i++) m.step([bot.think(m), other]);
      return m;
    };
    for (const warm of [false, true]) { const p = start(warm).state.players[0]; expect(p.z).toBeGreaterThan(9.3); expect(p.x).toBeGreaterThan(-0.9); }
  });
});
