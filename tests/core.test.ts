import { beforeAll, describe, expect, it } from 'vitest';
import { MACAWS, Match, NO_INPUT, PHYSICS, RULES, canScoreOn, initPhysics, type MatchEvent, type PlayerInput } from '@pitz/game-core';
import { play } from './helpers.ts';

beforeAll(() => initPhysics());

const idle = (m: Match): PlayerInput[] => m.state.players.map((p) => ({ ...NO_INPUT, aimYaw: p.team === 0 ? 0 : Math.PI }));
function run(m: Match, ticks: number, stop?: (e: MatchEvent) => boolean, inputs = idle(m)): MatchEvent[] {
  const all: MatchEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    m.step(inputs);
    for (const e of m.events) { all.push({ ...e }); if (stop?.(e)) return all; }
  }
  return all;
}
const duel = (): Match => new Match({ mode: 'duel', firstServe: 0 }, 1);
const away = (m: Match): void => { for (const p of m.state.players) p.x = 3.1; };
const point = (ev: MatchEvent[]) => ev.find((e) => e.type === 'point');

describe('physique', () => {
  it('rebondit avec la restitution voulue', () => {
    const m = duel(); m.setRally({ x: 0, y: 2.1, z: -5 }, 0); away(m);
    let top = 0; let hit = false;
    for (let i = 0; i < 90 && m.state.bounces < 2; i++) { m.step(idle(m)); if (m.state.bounces) hit = true; if (hit) top = Math.max(top, m.state.ball.y); }
    expect(Math.sqrt((top - 0.1) / 2)).toBeCloseTo(PHYSICS.ball.restitution, 1);
  });
  it('la pente renvoie la balle vers l’allée sans compter de rebond', () => {
    const m = duel(); m.setRally({ x: 0, y: 1.5, z: -6, vx: 8, vy: 3 }, 0); away(m); m.state.players[1].x = -3;
    const ev = run(m, 500, (e) => e.type === 'bounce');
    expect(ev[0]).toMatchObject({ type: 'surface', what: 'slope' });
    expect(Math.abs(m.state.ball.x)).toBeLessThan(3.5);
  });
  it('la balle ne traverse jamais le sol ni les murs', () => {
    for (let k = 0; k < 40; k++) {
      const m = new Match({ mode: 'duel', endless: true }, k);
      m.setRally({ x: 0, y: 1, z: 0, vx: Math.cos(k) * 16, vy: (k % 5) * 2, vz: Math.sin(k) * 16 }, 0);
      for (let i = 0; i < 100; i++) { m.step(idle(m)); expect(m.state.ball.y).toBeGreaterThan(-0.1); }
      m.dispose();
    }
  });
});

describe('règles', () => {
  it('deuxième rebond : point pour l’adversaire', () => {
    const m = duel(); m.setRally({ y: 1, z: -6 }, 0); away(m);
    expect(point(run(m, 300))).toMatchObject({ team: 0, points: 1, reason: 'secondBounce' });
  });
  it('ligne de fond : valide en bas, dehors en haut', () => {
    const a = duel(); a.setRally({ y: 1, z: -18, vz: -9 }, 0); away(a);
    expect(point(run(a, 60))).toMatchObject({ team: 0, reason: 'backLine' });
    const b = duel(); b.setRally({ y: 4, z: -18, vz: -12 }, 0); away(b);
    expect(point(run(b, 60))).toMatchObject({ team: 1, reason: 'out' });
  });
  it('un ara direct vaut 2 points, seulement du bon côté', () => {
    for (const target of MACAWS) {
      const m = duel(); const s = Math.sign(target.x);
      m.setRally({ x: target.x - s * 1.5, y: target.y, z: target.z, vx: s * 12 }, 0); away(m); m.state.direct = true;
      const p = point(run(m, 40, (e) => e.type === 'point' || (e.type === 'surface' && e.what !== 'macaw')));
      if (canScoreOn(target, 0)) expect(p).toMatchObject({ team: 0, points: RULES.points.macaw, reason: 'macaw', macaw: target.index });
      else expect(p).toBeUndefined();
    }
    expect(MACAWS.filter((x) => canScoreOn(x, 0))).toHaveLength(4);
  });
  it('service trop long : point perdu', () => {
    expect(point(run(duel(), 700))).toMatchObject({ team: 1, reason: 'serveTimeout' });
  });
  it('le perdant du point sert', () => {
    const m = duel(); m.setRally({ y: 1, z: -6 }, 0); away(m); run(m, 400, (e) => e.type === 'serve');
    expect(m.state.serving).toBe(1); expect(m.state.score).toEqual([1, 0]);
  });
  it('quatre touches ou deux fois le même joueur : faute', () => {
    const all = Array.from({ length: 30 }, (_, i) => play({ mode: 'normal' }, ['villager', 'villager'], i + 900));
    for (const r of all) { expect(r.winner).not.toBeNull(); expect(Math.max(...r.score)).toBeGreaterThanOrEqual(8); expect(r.score[r.winner!]).toBe(Math.max(...r.score)); }
  });
  it('point en or à la limite de temps', () => {
    const m = duel(); m.state.clockTicks = m.timeLimitTicks - 2; m.setRally({ y: 1, z: -6 }, 0); away(m);
    run(m, 400, (e) => e.type === 'over');
    expect(m.state).toMatchObject({ phase: 'over', winner: 0, golden: true });
  });
});

describe('frappe', () => {
  /** Balle qui tombe devant le joueur ; on relâche `offset` ticks après le moment idéal. */
  function strike(offset: number) {
    const m = duel(); const p = m.state.players[0]; p.x = 0; p.z = 8;
    m.setRally({ x: 0.3, y: 3, z: 7.8 }, 1);
    const ideal = 39; const inp = idle(m);
    for (let i = 0; i < 90; i++) {
      inp[0].strike = i > ideal + offset - 30 && i < ideal + offset;
      m.step(inp);
      const e = m.events.find((x) => x.type === 'strike' || x.type === 'whiff'); if (e) return e;
    }
    return undefined;
  }
  it('le moment décide de la qualité', () => {
    expect(strike(0)).toMatchObject({ type: 'strike', quality: 'perfect' });
    expect(strike(-5)).toMatchObject({ type: 'strike', quality: 'good' });
    expect(strike(-9)).toMatchObject({ type: 'strike', quality: 'poor' });
    expect(strike(-20)).toMatchObject({ type: 'whiff' });
  });
});

describe('déterminisme et instantanés', () => {
  it('même graine, même match', () => {
    const a = play({ mode: 'quick' }, ['noble', 'warrior'], 42); const b = play({ mode: 'quick' }, ['noble', 'warrior'], 42);
    expect(a.score).toEqual(b.score); expect(a.ticks).toBe(b.ticks);
  });
  it('un instantané reprend la partie au même endroit', () => {
    const a = duel(); a.setRally({ x: 0, y: 2, z: -3, vx: 1, vz: -4 }, 0); away(a); for (let i = 0; i < 20; i++) a.step(idle(a));
    const b = duel(); b.restore(a.snapshot());
    for (let i = 0; i < 40; i++) { a.step(idle(a)); b.step(idle(b)); }
    expect(Math.hypot(a.state.ball.x - b.state.ball.x, a.state.ball.y - b.state.ball.y, a.state.ball.z - b.state.ball.z)).toBeLessThan(0.05);
  });
});
