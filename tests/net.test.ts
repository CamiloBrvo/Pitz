import { Bot, Match, initPhysics, type MatchEvent } from '@pitz/game-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultUrl } from '../packages/client/src/net/lobby.ts';
import { cleanName } from '../packages/server/src/names.ts';
import { SnapshotReader, SnapshotWriter, newInput, quantize } from '../packages/server/src/protocol.ts';
import { Arbiter } from '../packages/server/src/room.ts';
import { Player, World, judge, playNet, quantile, surprises } from './net-sim.ts';

beforeAll(() => initPhysics());
const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('protocole', () => {
  it('transmet tout l’état du match, sans oublier de champ', () => {
    const m = new Match({ mode: 'normal' }, 5); const w = new SnapshotWriter(); const r = new SnapshotReader(m.state);
    const bots = m.state.players.map((p) => new Bot(p.id, 'noble', 9)); let size = 0;
    for (let t = 0; t < 6000 && m.state.phase !== 'over'; t++) {
      m.step(bots.map((b) => b.think(m)));
      const bytes = w.write(m.state, { score: [1, 2], over: false, winner: null }, () => null); size = Math.max(size, bytes.length);
      r.read(new DataView(bytes.buffer));
      const want = structuredClone(m.state);
      for (const p of want.players) if (p.action !== 'dive') { p.diveX = 0; p.diveZ = 0; }
      const got = structuredClone(r.state);
      for (const p of got.players) if (p.action !== 'dive') { p.diveX = 0; p.diveZ = 0; }
      const round = (_: string, v: unknown): unknown => (typeof v === 'number' ? Math.round(Math.fround(v) * 1e4) / 1e4 + 0 : v);
      expect(JSON.stringify(got, round)).toBe(JSON.stringify(want, round));
    }
    expect(size).toBeLessThan(320);
    m.dispose();
  });

  it('refuse les pseudos interdits, garde les autres', () => {
    for (const ok of ['Camille', 'Élodie', 'Ixchel_7', 'Constance', "N'Golo", 'Björn', 'Culminant']) expect(cleanName(ok)).toBe(ok);
    for (const bad of ['Hitler', 'F.u.c.k', 'c0nnard', 'con', 'a\u202eb', '<b>x</b>', 'x'.repeat(17), '...', 'PuTe']) expect(cleanName(bad), bad).toBeNull();
    expect(cleanName('  ')).toBe('Joueur');
  });

  it('choisit l’adresse du serveur', () => {
    const page = (host: string, search = '', protocol = 'http:') => ({ protocol, host, hostname: host.split(':')[0], port: host.split(':')[1] ?? '', search });
    expect(defaultUrl(page('localhost:5180'))).toBe('ws://localhost:5185');
    expect(defaultUrl(page('192.168.1.4:5185'))).toBe('ws://192.168.1.4:5185');
    expect(defaultUrl(page('jeu.test', '', 'https:'))).toBe('wss://jeu.test');
    expect(defaultUrl(page('localhost:5180', '?server=ws://a.test:9'))).toBe('ws://a.test:9');
    expect(defaultUrl(page('localhost:5180', '?server=javascript:1'))).toBe('ws://localhost:5185');
  });
});

describe('arbitre', () => {
  const duel = (delay: (t: number) => number): { score: [number, number]; log: string[]; rewinds: number } => {
    const a = new Arbiter({ mode: 'duel', pointsToWin: 3 }, [true, true], 'noble', 11); const ref = new Match({ mode: 'duel', pointsToWin: 3 }, 11);
    const bots = [new Bot(0, 'noble', 1), new Bot(1, 'noble', 2)]; const out: MatchEvent[] = []; const log: string[] = [];
    const queue: { at: number; seat: number; i: ReturnType<typeof newInput> }[] = [];
    for (let t = 1; t < 60 * 200 && !a.confirmed.over; t++) {
      const inputs = bots.map((b) => { const i = { ...b.think(ref), tick: t }; quantize(i); return i; });
      ref.step(inputs);
      inputs.forEach((i, seat) => queue.push({ at: t + (seat === 1 ? delay(t) : 0), seat, i }));
      for (let k = 0; k < queue.length;) { if (queue[k].at <= t) { a.input(queue[k].seat, queue[k].i); queue.splice(k, 1); } else k++; }
      a.step(out);
    }
    for (const e of out) if (e.type === 'strike' || e.type === 'point') log.push(`${e.type} ${e.tick} ${e.type === 'strike' ? e.quality : e.team}`);
    const score: [number, number] = [a.confirmed.score[0], a.confirmed.score[1]];
    a.dispose(); ref.dispose();
    return { score, log, rewinds: a.rewinds };
  };
  it('juge une commande en retard de 200 ms comme si elle était arrivée à l’heure', () => {
    const onTime = duel(() => 0); const late = duel(() => 12);
    expect(onTime.log.length).toBeGreaterThan(5);
    expect(onTime.rewinds).toBe(0); expect(late.rewinds).toBeGreaterThan(20);
    expect(late.log).toEqual(onTime.log); expect(late.score).toEqual(onTime.score);
  });
  it('ignore les commandes hors fenêtre, répétées ou modifiées après coup', () => {
    const a = new Arbiter({ mode: 'duel' }, [true, false], 'noble', 3); const out: MatchEvent[] = [];
    for (let t = 1; t <= 100; t++) { a.input(0, { ...newInput(), tick: t }); a.step(out); }
    const before = JSON.stringify(a.match.state);
    for (const tick of [0, 50, 99, 100, 100 + 46, 4e9]) a.input(0, { ...newInput(), tick, moveX: 1 });
    a.step(out);
    expect(a.rewinds).toBe(0); expect(a.lead(0)).toBeLessThanOrEqual(0); expect(before).toContain('"tick":100');
    a.dispose();
  });
});

describe('partenaire en ligne', () => {
  it('le bot placé à côté d’un humain lui laisse la balle, celui d’en face non', () => {
    const a = new Arbiter({ mode: 'normal' }, [true, false, false, false], 'noble', 3); const seen = new Map<number, boolean>(); const think = Bot.prototype.think;
    Bot.prototype.think = function (m) { seen.set(this.id, this.generous); return think.call(this, m); };
    try { a.step([]); } finally { Bot.prototype.think = think; }
    expect([...seen].sort()).toEqual([[1, true], [2, false], [3, false]]); a.dispose();
  });
});

describe('réseau simulé', () => {
  it('reste juste à 100 ms avec 2 % de pertes', async () => {
    // Un match seul compte trop peu de frappes pour juger un taux.
    let wrong = 0; let total = 0;
    for (const seed of [42, 1, 2]) {
      const r = await playNet({ rtt: 100, jitter: 6, loss: 0.02 }, 2, 'noble', seed, 5);
      expect(r.finished).toBe(true); expect(r.agreed).toBe(true);
      for (const p of r.players) {
        const j = judge(p);
        expect(j.total).toBeGreaterThan(5);
        wrong += j.missing + j.extra + j.quality; total += j.total;
        expect(quantile(p.corrections, 0.95)).toBeLessThan(0.05);
        expect(quantile(surprises(p), 0.5)).toBeLessThan(1.5);
        // Points et fin : annoncés une fois, comme sur le serveur.
        for (const type of ['point', 'over', 'strike'] as const) {
          const shown = p.events.filter((e) => e.type === type).length; const real = p.official.filter((e) => e.type === type).length;
          if (type === 'strike') expect(Math.abs(shown - real)).toBeLessThanOrEqual(3); else expect(shown).toBe(real);
        }
      }
    }
    expect(wrong / total).toBeLessThan(0.05);
  });

  it('tient à 30 et 144 images par seconde', async () => {
    for (const fps of [30, 144]) {
      const r = await playNet({ rtt: 80, jitter: 5, loss: 0.02 }, 2, 'champion', 7, 2, fps);
      expect(r.agreed).toBe(true);
      for (const p of r.players) { const j = judge(p); expect(j.missing + j.extra).toBeLessThanOrEqual(2); }
    }
  });

  it('un bot remplace le joueur coupé puis lui rend la main', async () => {
    const w = new World({ rtt: 60, jitter: 3, loss: 0 }, 3); const { clock } = w;
    const a = new Player(w, 'noble', 1); const b = new Player(w, 'noble', 2);
    await settle();
    a.lobby.host('Ana', 'duel'); clock.run(clock.now + 500);
    b.lobby.join(a.lobby.code!.toLowerCase(), 'Ana'); clock.run(clock.now + 500);
    expect(a.lobby.players.map((p) => p.name)).toEqual(['Ana', 'Ana 2']);
    a.lobby.ready(true); b.lobby.ready(true); clock.run(clock.now + 4000);
    const game = [...w.hub.rooms.values()][0].game!; const session = b.session;
    expect(game.isAuto(1)).toBe(false);
    w.cutLast();
    expect(b.lobby.status).toBe('connecting'); expect(game.isAuto(1)).toBe(true);
    clock.run(clock.now + 3000);
    expect(b.lobby.status).toBe('playing'); expect(b.session).toBe(session); expect(game.isAuto(1)).toBe(false);
    expect(Math.abs(b.session!.match.state.tick - game.match.state.tick)).toBeLessThan(15);
    // Onglet gelé : même chose, sans coupure.
    b.mute = true; clock.run(clock.now + 4000); expect(game.isAuto(1)).toBe(true);
    b.mute = false; clock.run(clock.now + 500); expect(game.isAuto(1)).toBe(false);
    // Départ définitif : la place reste au bot ; le dernier parti ferme le salon.
    b.lobby.leave(); clock.run(clock.now + 500); expect(a.lobby.players[1].bot).toBe(true);
    a.lobby.leave(); clock.run(clock.now + 500); expect(w.hub.rooms.size).toBe(0);
  });

  it('partie rapide : regroupe les joueurs, complète avec des bots, puis permet de rejouer', async () => {
    const w = new World({ rtt: 40, jitter: 2, loss: 0 }, 5, 1); const { clock } = w;
    const p = [1, 2, 3].map((n) => new Player(w, 'champion', n));
    await settle();
    for (const [i, x] of p.entries()) { x.lobby.quick(`Q${i}`); clock.run(clock.now + 200); }
    expect(w.hub.rooms.size).toBe(1); expect(p[0].lobby.code).toBeNull(); expect(p[0].lobby.status).toBe('waiting');
    clock.run(clock.now + 13_000);
    expect(p.every((x) => x.lobby.status === 'playing')).toBe(true);
    expect(p[0].lobby.players.filter((x) => x.bot).length).toBe(1);
    const got: string[] = []; p[1].lobby.onMessage = (from, m) => got.push(`${from}:${m}`);
    p[0].lobby.send('hello'); clock.run(clock.now + 200); expect(got).toEqual(['Q0:hello']);
    for (let i = 0; i < 300 && p[0].lobby.status === 'playing'; i++) clock.run(clock.now + 1000);
    expect(p[0].lobby.status).toBe('waiting');
    const first = p[0].session;
    for (const x of p) x.lobby.ready(true);
    clock.run(clock.now + 500);
    expect(p[0].lobby.status).toBe('playing'); expect(p[0].session).not.toBe(first);
  });
});
