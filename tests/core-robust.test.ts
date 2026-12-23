// Solidité du moteur : entrées folles, retour en arrière exact, déterminisme, échanges qui finissent.
import { beforeAll, describe, expect, it } from 'vitest';
import { ALLEY_X, ALLEY_Z, BACK_Z, Bot, END_X, Match, PLAYERS, initPhysics, random, type BotLevel, type MatchState, type ModeName, type PlayerInput } from '@pitz/game-core';

beforeAll(() => initPhysics());

const MODES: readonly ModeName[] = ['normal', 'quick', 'duel'];
const HOSTILE = [NaN, Infinity, -Infinity, 1e308, -1e308, -0, 5e-324, 2, -2];
const botsFor = (m: Match, level: BotLevel, seed: number): Bot[] => m.state.players.map((p) => new Bot(p.id, level, seed));
const finite = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'object' && v !== null ? Object.values(v).every(finite) : true);
/** Joueur dans son camp, jamais dans la banquette, marge comprise. */
function check(s: MatchState): void {
  for (const p of s.players) {
    const z = p.z * (p.team === 0 ? 1 : -1); const x = Math.abs(p.x); const e = 1e-9;
    expect(z >= PLAYERS.midlineGap - e && z <= BACK_Z - PLAYERS.radius + e && x <= END_X - PLAYERS.radius + e, `joueur ${p.id} en ${p.x}, ${p.z}`).toBe(true);
    expect(x <= ALLEY_X - PLAYERS.wallGap + e || z >= ALLEY_Z + PLAYERS.wallGap - e, `joueur ${p.id} dans la banquette en ${p.x}, ${p.z}`).toBe(true);
    expect(p.stamina >= 0 && p.stamina <= PLAYERS.stamina.max && p.charge >= 0 && p.charge <= 1).toBe(true);
  }
}

describe('entrées folles', () => {
  it.each(MODES)('%s : l’état reste fini et les règles tiennent', (mode) => {
    for (let seed = 1; seed <= 6; seed++) {
      const m = new Match({ mode }, seed); const r = { s: seed * 977 }; const n = m.state.players.length; let live = 0;
      const inp: PlayerInput[] = Array.from({ length: n }, () => ({ tick: 0, moveX: 0, moveZ: 0, aimYaw: 0, strike: false, dive: false, sprint: false, callBall: false, shot: 'flat' as const }));
      const num = (span: number): number => (random(r) < 0.1 ? HOSTILE[Math.floor(random(r) * HOSTILE.length)] : (random(r) - 0.5) * span);
      for (let t = 0; t < 9000 && m.state.phase !== 'over'; t++) {
        for (const i of inp) {
          if (random(r) < 0.08) { i.moveX = num(4); i.moveZ = num(4); i.aimYaw = num(20); }
          if (random(r) < 0.08) i.strike = random(r) < 0.5; if (random(r) < 0.05) i.dive = random(r) < 0.5;
          if (random(r) < 0.05) i.sprint = random(r) < 0.5; if (random(r) < 0.05) i.callBall = random(r) < 0.5;
        }
        const before = m.state.score[0] + m.state.score[1]; m.step(inp);
        const won = m.events.filter((e) => e.type === 'point'); expect(won.length).toBeLessThanOrEqual(1);
        expect(m.state.score[0] + m.state.score[1] - before).toBe(won.length ? won[0].points : 0);
        if (!finite(m.state)) throw new Error(`valeur non finie, graine ${seed}, pas ${t}`);
        check(m.state);
        live = m.state.phase === 'serve' || m.state.phase === 'rally' ? live + 1 : 0; expect(live, 'échange sans fin').toBeLessThan(60 * 90);
      }
      m.dispose();
    }
  });
  it('une commande absente vaut neutre', () => { const m = new Match({ mode: 'normal' }, 1); expect(() => { for (let i = 0; i < 60; i++) m.step([]); }).not.toThrow(); expect(finite(m.state)).toBe(true); });
  it('tous poussent dans les coins sans entrer dans la banquette', () => {
    for (let k = 0; k < 16; k++) {
      const m = new Match({ mode: 'normal', endless: true }, k); const a = (k / 16) * Math.PI * 2; const r = { s: k + 1 };
      for (const p of m.state.players) { p.x = (random(r) - 0.5) * 6; p.z = (p.team === 0 ? 1 : -1) * (13 + random(r) * 3); }
      const inp = m.state.players.map((p) => ({ tick: 0, moveX: Math.cos(a), moveZ: Math.sin(a), aimYaw: a, strike: false, dive: p.id === 0, sprint: true, callBall: false, shot: 'flat' as const }));
      for (let i = 0; i < 200; i++) { inp[0].dive = i % 70 === 0; m.step(inp); if (i > 0) check(m.state); }
      m.dispose();
    }
  });
});

describe('exactitude', () => {
  it.each(MODES)('%s : deux exécutions sont identiques au bit près', (mode) => {
    const run = (): string => {
      const m = new Match({ mode }, 77); const bots = botsFor(m, 'noble', 5); let h = 0;
      for (let t = 0; t < 6000 && m.state.phase !== 'over'; t++) { m.step(bots.map((b) => b.think(m))); const s = JSON.stringify(m.state); for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; }
      const end = `${h} ${JSON.stringify(m.state)}`; m.dispose(); return end;
    };
    expect(run()).toBe(run());
  });
  it('restaurer puis rejouer redonne exactement les mêmes pas et événements, même en plein contact', () => {
    let contacts = 0;
    for (const seed of [1, 2, 3, 4]) {
      const m = new Match({ mode: 'normal' }, seed); const bots = botsFor(m, 'noble', seed); const inputs: PlayerInput[][] = []; const states: MatchState[] = []; const log: string[] = [];
      for (let t = 0; t < 2500 && m.state.phase !== 'over'; t++) {
        states.push(m.snapshot()); if (m.state.contacts) contacts++; inputs.push(bots.map((b) => ({ ...b.think(m) }))); m.step(inputs[t]); log.push(JSON.stringify([m.state, m.events]));
      }
      // Un monde qui vient de jouer plus loin, comme au retour en arrière du serveur, et un monde neuf.
      const back = new Match({ mode: 'normal' }, 9); const L = 15;
      for (let t = 0; t + L < inputs.length; t += 7) {
        const fresh = t % 5 === 0 ? new Match({ mode: 'normal' }, 9) : null;
        for (const x of fresh ? [back, fresh] : [back]) {
          x.restore(states[t]);
          for (let k = 0; k < L; k++) { x.step(inputs[t + k]); if (JSON.stringify([x.state, x.events]) !== log[t + k]) throw new Error(`écart, graine ${seed}, pas ${t}+${k}`); }
        }
        fresh?.dispose();
      }
      m.dispose(); back.dispose();
    }
    expect(contacts).toBeGreaterThan(100);
  });
  it('un instantané ne partage rien avec le match', () => {
    const a = new Match({ mode: 'normal' }, 3); const s = a.snapshot(); const b = new Match({ mode: 'normal' }, 4); b.restore(s); const want = JSON.stringify(s);
    for (let i = 0; i < 100; i++) { a.step([]); b.step([]); } expect(JSON.stringify(s)).toBe(want); expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });
});
