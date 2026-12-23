import { beforeAll, describe, expect, it } from 'vitest';
import { BOTS, Match, NO_INPUT, PLAYERS, chargeFor, initPhysics, shotLaunch, type MatchEvent, type PlayerInput, type Shot } from '@pitz/game-core';
import { InputBatch, SnapshotReader, SnapshotWriter, newInput, readInputs, sameInput } from '../packages/server/src/protocol.ts';

beforeAll(() => initPhysics());
type Strike = Extract<MatchEvent, { type: 'strike' }>;

/** Le joueur 0 arme puis relâche quand la balle, lâchée près de lui, passe à la hauteur voulue. */
function strike(shot: Shot, y = 0.95, vy = y > 1.1 ? 3 : 0, charge = 0.95, passed: 'clean' | 'none' = 'none', yaw = 0): { e: Strike; m: Match } {
  const m = new Match({ mode: 'quick', endless: true, firstServe: 0 }, 7); const p = m.state.players[0];
  const hold = Math.round(charge * PLAYERS.strike.chargeTimeSec * 60); const all = m.state.players.map(() => ({ ...NO_INPUT }));
  m.setRally({ x: 3, y: 5, z: 12 }, 1); p.x = 0; p.z = 6;
  for (let i = 0; i < hold; i++) { all[0] = { ...NO_INPUT, strike: true, shot, aimYaw: yaw }; Object.assign(m.state.ball, { x: 3, y: 5, z: 12, vx: 0, vy: 0, vz: 0 }); m.step(all); }
  if (passed === 'clean') { m.state.lastTouchTeam = 0; m.state.lastTouchPlayer = 1; m.state.touches = 1; m.state.setUp = true; m.state.lastTouchTick = m.state.tick - 60; }
  Object.assign(m.state.ball, { x: p.x + 0.12, y, z: p.z - 0.1, vx: 0, vy, vz: 0 }); all[0] = { ...NO_INPUT, aimYaw: yaw };
  for (let i = 0; i < 8; i++) { m.step(all); const e = m.events.find((x): x is Strike => x.type === 'strike'); if (e) return { e, m }; }
  throw new Error('pas de frappe');
}

describe('trois frappes', () => {
  it('la haute monte plus que la tendue, l’amortie retombe près', () => {
    const top = (s: Shot): number => { const { speed, elev } = shotLaunch(s, 1); return (speed * Math.sin(elev)) ** 2 / 19.62; };
    const far = (s: Shot): number => { const { speed, elev } = shotLaunch(s, 1); return (speed ** 2 * Math.sin(2 * elev)) / 9.81; };
    expect(top('high')).toBeGreaterThan(top('flat') * 2); expect(far('soft')).toBeLessThan(5.5); expect(far('flat')).toBeGreaterThan(14);
    for (const s of ['flat', 'high', 'soft'] as const) { const r = strike(s); expect(r.e.shot).toBe(s); r.m.dispose(); }
  });
  it('chargeFor donne la distance demandée', () => {
    for (const d of [4, 6, 9]) { const { speed, elev } = shotLaunch('high', chargeFor('high', d)); expect((speed ** 2 * Math.sin(2 * elev)) / 9.81).toBeCloseTo(d, 1); }
  });
  it('coude puis épaule sur balle haute, moins forts, jamais directs vers un ara', () => {
    const hip = strike('flat'); const elbow = strike('flat', 1.28); const shoulder = strike('flat', 1.48);
    expect([hip.e.kind, elbow.e.kind, shoulder.e.kind]).toEqual(['normal', 'elbow', 'shoulder']);
    expect(elbow.e.speed).toBeLessThan(hip.e.speed); expect(shoulder.e.speed).toBeLessThan(hip.e.speed);
    expect(hip.m.state.direct).toBe(true); expect(elbow.m.state.direct).toBe(false); expect(shoulder.m.state.direct).toBe(false);
    for (const r of [hip, elbow, shoulder]) r.m.dispose();
  });
  it('une passe propre rend la frappe suivante plus forte', () => {
    const a = strike('flat'); const b = strike('flat', 0.95, 0, 0.95, 'clean');
    expect(a.e.boosted).toBe(false); expect(b.e.boosted).toBe(true); expect(b.e.speed).toBeGreaterThan(a.e.speed * 1.03); a.m.dispose(); b.m.dispose();
  });
});

describe('service', () => {
  /** Lance, arme puis relâche au bon moment ; rend le camp où la balle rebondit d'abord. */
  const serve = (toss: Shot, shot: Shot, hold: number, overlap = 0): { z: number; shot: Shot } => {
    const m = new Match({ mode: 'duel', endless: true, firstServe: 0 }, 11); const idle = { ...NO_INPUT, aimYaw: 0 }; let z = 99; let used: Shot = 'flat';
    for (let i = 0; i < 60; i++) m.step([idle, idle]);
    m.step([{ ...idle, strike: true, shot: toss }, idle]); expect(m.state.tossed).toBe(true);
    for (let i = 0; i < overlap; i++) m.step([{ ...idle, strike: true, shot }, idle]);
    if (!overlap) m.step([idle, idle]);
    for (let i = 0; i < 400 && z === 99; i++) {
      const b = m.state.ball; const p = m.state.players[0]; const ready = b.vy < 0 && b.y < 1.25;
      m.step([{ ...idle, strike: !ready && p.action !== 'swing' && (p.charge < hold || p.action === 'charge') && b.vy < 3, shot }, idle]);
      for (const e of m.events) { if (e.type === 'strike') used = e.shot; if (e.type === 'bounce') z = e.z; }
    }
    m.dispose(); return { z, shot: used };
  };
  it('aucun bouton ne perd le service : l’amortie devient tendue, la haute passe le milieu', () => {
    for (const s of ['flat', 'high', 'soft'] as const) { const r = serve(s, s, 1); expect(r.z).toBeLessThan(0); expect(r.shot).toBe(s === 'soft' ? 'flat' : s); }
  });
  it('un second bouton pressé avant de relâcher le premier arme quand même', () => { const r = serve('flat', 'high', 1, 3); expect(r.shot).toBe('high'); expect(r.z).toBeLessThan(0); });
});

describe('frappes dosées', () => {
  it('parfaites, elles gagnent en précision, pas en longueur', () => {
    for (const s of ['high', 'soft'] as const) { const r = strike(s, 0.95, 0, 0.5); expect(r.e.quality).toBe('perfect'); expect(r.e.speed).toBeLessThan(shotLaunch(s, r.e.charge).speed * 1.05); r.m.dispose(); }
  });
});

describe('réseau', () => {
  it('la frappe choisie voyage avec la commande et l’état', () => {
    for (const shot of ['flat', 'high', 'soft'] as const) {
      const b = new InputBatch(); const i: PlayerInput = { ...newInput(), tick: 40, strike: true, shot }; b.add(i);
      const u = b.take(); const got: PlayerInput[] = []; expect(readInputs(new DataView(u.buffer), newInput(), (x) => got.push({ ...x }))).toBe(true); expect(sameInput(got[0], i)).toBe(true);
      const { m } = strike(shot, 1.48); m.state.players[0].charge = 0.4; const r = new SnapshotReader(m.state);
      const s = new SnapshotWriter().write(m.state, { score: [0, 0], over: false, winner: null }, () => null); r.read(new DataView(s.buffer));
      expect(r.state.players[0].shot).toBe(shot); expect(r.state.players[0].kind).toBe('shoulder'); expect(r.state.setUp).toBe(m.state.setUp); expect(r.state.touches).toBe(m.state.touches); m.dispose();
    }
  });
  it('les bots connaissent les trois frappes', () => { for (const b of Object.values(BOTS)) expect(b.softUse + b.highUse).toBeLessThan(0.5); });
});
