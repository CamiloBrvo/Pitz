import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Match, NO_INPUT, PLAYERS, initPhysics, type PlayerInput } from '@pitz/game-core';
import { Career, RIVALS, type Store } from '../packages/client/src/solo/career.ts';
import { Stats } from '../packages/client/src/ui/stats.ts';
import { timing, watchCharge } from '../packages/client/src/ui/timing.ts';
import { Tutorial, activeTutorial, tutorialProgress } from '../packages/client/src/solo/tutorial.ts';

function memory(): Store & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); } };
}

/** Joueur scripté : lit l'état réel, comme quelqu'un d'attentif, et n'agit que par PlayerInput. */
function player(tuto: Tutorial, m: Match, release: number): PlayerInput {
  const s = m.state; const p = s.players[0]; const b = s.ball; const o: PlayerInput = { ...NO_INPUT };
  const go = (x: number, z: number, near = 0.1): void => {
    const d = Math.hypot(x - p.x, z - p.z); if (d > near) { o.moveX = (x - p.x) / d; o.moveZ = (z - p.z) / d; }
  };
  const id = tuto.stepId;
  if (id === 'move') { go(tuto.target!.x, tuto.target!.z); return o; }
  if (id === 'dive') {
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (b.vz > 0 && b.z > 1.5) { go(b.x + b.vx * 0.3, b.z + b.vz * 0.3); o.dive = d < 3 && s.bounces > 0; }
    return o;
  }
  if (id === 'shots') o.shot = tuto.count === 0 ? 'high' : 'soft';
  if (id === 'slope') o.aimYaw = p.x >= 0 ? 0.5 : -0.5;
  if (id === 'score' && tuto.target) o.aimYaw = Math.atan2(tuto.target.x - p.x, p.z - tuto.target.z);
  if (id === 'match' && s.phase === 'serve' && !s.tossed) { o.strike = s.server === 0 && s.tick % 80 < 2; return o; }
  if (id === 'match' && b.z > 0) { const k = Math.max(0, Math.min(0.5, (b.vy + 3) / 9)); go(b.x + b.vx * k + 0.3, b.z + b.vz * k + 0.2, 0.15); }
  // Maintenir, puis relâcher un peu avant le passage à la hanche.
  const eta = b.vz > 0.5 ? (p.z - b.z) / b.vz : b.vy < 0 ? (b.y - 1) / -b.vy : 9;
  o.strike = b.z > 0.5 ? eta > release : id !== 'match' || b.vz > 0;
  if (id !== 'match' && b.vz <= 0) o.strike = false;
  return o;
}

function run(tuto: Tutorial, m: Match, act: (t: Tutorial, m: Match) => PlayerInput, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds * 60 && !tuto.done; i++) {
    tuto.beforeStep(m); m.step([act(tuto, m), tuto.think(m)]); tuto.afterEvents(m.events, m); each?.();
  }
}

beforeAll(() => initPhysics());
beforeEach(() => { vi.stubGlobal('localStorage', memory()); });

describe('didacticiel', () => {
  it.each([1, 2, 3])('un joueur scripté franchit les 7 étapes (graine %i)', (seed) => {
    const m = new Match(Tutorial.config(), seed); const tuto = new Tutorial(() => 'keyboard'); tuto.start(m);
    const log: string[] = []; let slow = 1; let texts = 0; let last = 0;
    run(tuto, m, (t, x) => player(t, x, 0.05), 420, () => {
      if (tuto.step !== last) { last = tuto.step; log.push(`${tuto.step}@${Math.round(m.state.tick / 60)}`); }
      slow = Math.min(slow, tuto.timeScale); if (tuto.text().split(/[.!?](?:\s|$)/).filter(Boolean).length > 1) texts++;
    });
    console.log(seed, log.join(' '), 'fin', Math.round(m.state.tick / 60), 's', m.state.score);
    expect(tuto.done).toBe(true); expect(last).toBe(7); expect(slow).toBe(0.6); expect(texts).toBe(0);
    expect(tutorialProgress().done).toBe(true);
    tuto.dispose(); expect(activeTutorial()).toBeNull(); m.dispose();
  });
  it('aide après trois échecs, progression gardée, étapes passables', () => {
    const m = new Match(Tutorial.config(), 5); const tuto = new Tutorial(() => 'gamepad', 1); tuto.start(m);
    expect(tuto.help()).toBe(false); expect(m.config.windowScale![0]).toBe(1.3);
    run(tuto, m, () => ({ ...NO_INPUT }), 40);
    expect(tuto.step).toBe(2); expect(tuto.help()).toBe(true); expect(m.config.windowScale![0]).toBeGreaterThanOrEqual(2);
    tuto.skip(); expect(tuto.step).toBe(3); expect(m.config.windowScale![0]).toBe(1.3);
    expect(new Tutorial(() => 'gamepad').step).toBe(3);
    for (let i = 0; i < 5; i++) tuto.skip();
    expect(tuto.done).toBe(true); m.dispose();
  });
  it('une progression d’avant les trois frappes reprend à cette leçon', () => {
    for (const [step, want] of [[1, 2], [4, 3], [5, 3]]) { localStorage.setItem('pitz.tutorial', JSON.stringify({ step, done: false })); expect(new Tutorial(() => 'keyboard').step).toBe(want); }
  });
  it('déjà fini, relancé puis quitté : repart de zéro ; jamais fini : reprend', () => {
    const m = new Match(Tutorial.config(), 5); let tuto = new Tutorial(() => 'keyboard'); tuto.start(m); tuto.skip(); tuto.skip(); tuto.dispose();
    expect(tutorialProgress()).toEqual({ step: 2, done: false });
    tuto = new Tutorial(() => 'keyboard'); tuto.start(m); for (let i = 0; i < 5; i++) tuto.skip(); expect(tuto.done).toBe(true); tuto.dispose();
    tuto = new Tutorial(() => 'keyboard'); tuto.start(m); tuto.skip(); tuto.skip(); tuto.dispose();
    expect(tutorialProgress()).toEqual({ step: 0, done: true }); expect(new Tutorial(() => 'keyboard').step).toBe(1); m.dispose();
  });
  it('le premier envoi est ralenti à 60 % et arrive à portée de hanche', () => {
    const m = new Match(Tutorial.config(), 2); const tuto = new Tutorial(() => 'keyboard', 1); tuto.start(m);
    let close = 9; let slow = 1;
    run(tuto, m, () => ({ ...NO_INPUT }), 4, () => {
      const b = m.state.ball; const p = m.state.players[0]; slow = Math.min(slow, tuto.timeScale);
      if (m.state.bounces === 1) close = Math.min(close, Math.hypot(b.x - p.x, b.z - p.z, (b.y - PLAYERS.strike.hipHeight) * 0.6));
    });
    expect(slow).toBe(0.6); expect(close).toBeLessThan(0.6); m.dispose();
  });
  it.each([[0.5, 11.8], [-2.9, 5], [2.9, 13], [0, 4.2]])('la balle vient au joueur immobile, même en (%f, %f)', (x, z) => {
    const m = new Match(Tutorial.config(), 2); const tuto = new Tutorial(() => 'keyboard', 1); tuto.start(m);
    m.state.players[0].x = x; m.state.players[0].z = z; let close = 9;
    run(tuto, m, () => ({ ...NO_INPUT }), 4, () => { const b = m.state.ball; const p = m.state.players[0]; if (m.state.bounces === 1) close = Math.min(close, Math.hypot(b.x - p.x, b.z - p.z, (b.y - PLAYERS.strike.hipHeight) * 0.6)); });
    expect(close).toBeLessThan(0.65); m.dispose();
  });
});

describe('retour sur la frappe', () => {
  /** Balle envoyée vers la hanche ; le joueur relâche `early` pas avant le passage. */
  const shot = (release: number): string | null => {
    const m = new Match({ mode: 'duel', firstServe: 0 }, 4); const p = m.state.players[0]; let out: string | null = null;
    m.setRally({ x: p.x + 0.3, y: 1.1, z: -5, vy: 4.1, vz: (p.z + 5) / 1.44 }, 1);
    for (let i = 0; i < 160 && !out; i++) {
      watchCharge(m.state, 0); m.step([{ ...NO_INPUT, strike: i > 30 && i < release }, { ...NO_INPUT }]);
      for (const e of m.events) out ??= timing(e, m.state, 0);
    }
    m.dispose(); return out;
  };
  it('distingue trop tôt, parfait et trop tard', () => {
    const all = Array.from({ length: 60 }, (_, i) => shot(50 + i)); const at = all.indexOf('perfect');
    expect(at).toBeGreaterThan(0); expect(new Set(all.slice(0, at))).toEqual(new Set(['early', 'good']));
    const after = all.slice(all.lastIndexOf('perfect') + 1); expect(after).toContain('late'); expect(after).not.toContain('early');
  });
  it('donne un seul conseil et retient les records', () => {
    const s = new Stats(); expect(s.advice(true)).toBe('advice.few');
    s.misses = 4; s.early = 3; expect(s.advice(false)).toBe('advice.early');
    s.longest = 5; expect(s.records().size).toBe(0); s.longest = 7; expect([...s.records()]).toEqual(['longest']); expect(s.records().size).toBe(0);
  });
});

describe('carrière', () => {
  it('le rival se souvient, monte de niveau et change de tactique', () => {
    const c = new Career(memory());
    expect(c.greeting('weaver')).toBe('rival.weaver.first');
    const before = [c.level('weaver'), c.style('weaver')];
    c.begin('weaver', null, []); c.settle(true);
    expect([c.level('weaver'), c.style('weaver')]).not.toEqual(before);
    expect(c.level('weaver')).toBe('noble'); expect(c.greeting('weaver')).toBe('rival.weaver.avenge');
    c.begin('weaver', null, []); c.settle(false); expect(c.greeting('weaver')).toBe('rival.weaver.proud');
  });
  it('mise gagnée, perdue, rendue après une fermeture brutale', () => {
    const store = memory(); let c = new Career(store);
    c.begin('council', { good: 'cacao', amount: 5 }, []); expect(c.data.goods.cacao).toBe(3);
    c = new Career(store); expect(c.data.goods.cacao).toBe(8);
    c.begin('council', { good: 'cacao', amount: 5 }, []); c.settle(true); expect(c.data.goods.cacao).toBe(13);
    c.begin('council', { good: 'cacao', amount: 5 }, []); const r = c.data.reputation; c.settle(false);
    expect(c.data.goods.cacao).toBe(8); expect(c.data.reputation).toBe(r);
    expect(new Career(store).data).toEqual(c.data);
  });
  it('jamais bloqué à zéro ni en négatif', () => {
    const c = new Career(memory());
    for (let i = 0; i < 60; i++) {
      const good = (['cacao', 'cloth', 'jade'] as const)[i % 3];
      const q = c.begin(RIVALS[i % 3], { good, amount: 99 }, []); expect(q.foeLevel).toBeTruthy(); c.settle(false);
      expect(Object.values(c.data.goods).reduce((a, b) => a + b)).toBeGreaterThan(0);
      expect(Math.min(c.data.reputation, ...Object.values(c.data.goods))).toBeGreaterThanOrEqual(0);
    }
  });
  it('survit à un stockage absent, bloqué ou corrompu', () => {
    expect(new Career(null).data.goods.cacao).toBe(8);
    expect(new Career({ getItem: () => { throw new Error('non'); }, setItem: () => { throw new Error('non'); } }).data.version).toBe(1);
    for (const raw of ['{', 'null', '{"version":1,"goods":null,"rivals":{"council":{"wins":"x"}}}', '{"version":9}']) {
      expect(new Career({ getItem: () => raw, setItem: () => {} }).data.goods.cacao).toBe(8);
    }
  });
});
