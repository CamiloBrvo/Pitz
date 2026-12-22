import { beforeAll, describe, expect, it } from 'vitest';
import { DT, Match, NO_INPUT, PLAYERS, initPhysics, type PlayerInput } from '@pitz/game-core';
import { FrameClock } from '../packages/client/src/app/frame-clock.ts';

beforeAll(initPhysics);

/** Joue une suite de commandes et relève la position du joueur 0, en gardant la balle au loin. */
function run(steps: readonly [number, Partial<PlayerInput>][]): { x: number; z: number; v: number }[] {
  const m = new Match({ mode: 'duel' }, 5); const s = m.state; const p = s.players[0]; const out: { x: number; z: number; v: number }[] = [];
  s.phase = 'rally'; s.tossed = true; p.x = 0; p.z = 9; p.vx = p.vz = 0; p.lock = 0; p.stamina = 100;
  const all = s.players.map(() => ({ ...NO_INPUT }));
  for (const [n, i] of steps) for (let k = 0; k < n; k++) {
    Object.assign(s.ball, { x: 0, y: 6, z: -12, vx: 0, vy: 0, vz: 0 }); all[0] = { ...NO_INPUT, ...i, tick: s.tick };
    m.step(all); out.push({ x: p.x, z: p.z, v: Math.hypot(p.vx, p.vz) });
  }
  m.dispose(); return out;
}

describe('déplacement', () => {
  it('répond dès le premier pas, atteint vite sa vitesse et la garde', () => {
    const t = run([[60, { moveX: 1 }]]);
    expect(t[0].v).toBeGreaterThan(0.4);
    expect(t.findIndex((q) => q.v > PLAYERS.runSpeed * 0.9) * DT).toBeLessThan(0.28);
    expect(t.at(-1)!.v).toBeLessThanOrEqual(PLAYERS.runSpeed + 1e-6);
  });
  it('s’arrête court, sans glisser', () => {
    const t = run([[30, { moveX: 1 }], [30, {}]]);
    expect(t.at(-1)!.v).toBe(0); expect(t.at(-1)!.x - t[29].x).toBeLessThan(0.5);
  });
  it('change de vitesse sans à-coup, demi-tour, sprint et plongeon compris', () => {
    const t = run([[20, { moveZ: 1 }], [15, { moveX: -1 }], [15, { moveX: 1 }], [20, { moveX: 1, moveZ: -1, sprint: true }], [1, { moveX: -1, dive: true }], [80, { moveX: -1 }]]);
    for (let i = 1; i < t.length; i++) expect(Math.hypot(t[i].x - t[i - 1].x, t[i].z - t[i - 1].z)).toBeLessThan(0.15);
    // On repart déjà pendant le relevé, avant de pouvoir refaire un geste.
    expect(Math.max(...t.slice(100, 125).map((q) => q.v))).toBeGreaterThan(0.6);
  });
});

describe('cadence des images', () => {
  const play = (gap: (i: number) => number, n = 600): { out: number[]; real: number } => {
    const c = new FrameClock(); let now = 1000; c.tick(now); let real = 0; const out: number[] = [];
    for (let i = 0; i < n; i++) { const g = gap(i); now += g; real += g / 1000; out.push(c.tick(now)); }
    return { out, real };
  };
  it('efface le tremblement sans dériver', () => {
    const { out, real } = play((i) => 1000 / 60 + (i % 2 ? 1.5 : -1.5));
    const late = out.slice(60); expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.0008);
    expect(Math.abs(out.reduce((a, b) => a + b, 0) - real)).toBeLessThan(0.012);
  });
  it('garde le temps réel quand des images sautent ou à 120 images/s', () => {
    for (const f of [(i: number) => (i % 17 ? 1000 / 60 : 2000 / 60), () => 1000 / 120, (i: number) => (i % 40 ? 1000 / 60 : 26)]) {
      const { out, real } = play(f); expect(Math.abs(out.reduce((a, b) => a + b, 0) - real)).toBeLessThan(0.02);
    }
  });
});
