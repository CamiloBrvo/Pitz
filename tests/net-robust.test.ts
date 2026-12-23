// Serveur et client face aux coupures, départs, messages hostiles et salons abandonnés.
import { Bot, Match, initPhysics, random, type MatchEvent, type MatchState, type Phase } from '@pitz/game-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalSession } from '../packages/client/src/app/local-session.ts';
import { Hub, type Client, type Link } from '../packages/server/src/hub.ts';
import { PROTOCOL, SnapshotReader, SnapshotWriter, newInput, type Confirmed, type ServerMessage } from '../packages/server/src/protocol.ts';
import { Arbiter } from '../packages/server/src/room.ts';
import { Player, World } from './net-sim.ts';

beforeAll(() => initPhysics());
const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('image réseau', () => {
  /** Une autre valeur valable pour chaque champ. Un texte inconnu ici fait échouer le test : l'ajouter, et vérifier protocol.ts. */
  const TEXT: Record<string, readonly string[]> = { phase: ['serve', 'rally', 'pause', 'over'], action: ['idle', 'charge', 'swing', 'strike', 'whiff', 'dive', 'getUp', 'body'], kind: ['normal', 'low', 'jump', 'dive', 'elbow', 'shoulder'], shot: ['flat', 'high', 'soft'] };
  const TEAMS = ['winner', 'lastTouchTeam', 'serving', 'half'];
  /** Fixés par la place du joueur, jamais transmis. */
  const FIXED = ['id', 'team'];
  const other = (key: string, v: unknown): unknown[] => {
    if (TEAMS.includes(key)) return [0, 1];
    if (key === 'side') return [1, -1];
    if (typeof v === 'boolean') return [true, false];
    if (typeof v === 'string') { if (!TEXT[key]) throw new Error(`champ texte inconnu : ${key}`); return [...TEXT[key]]; }
    if (typeof v === 'number') return [0, 1, 2];
    throw new Error(`champ de type inconnu : ${key}`);
  };
  it('chaque champ de MatchState survit au voyage', () => {
    const m = new Match({ mode: 'normal' }, 5); m.state.tick = 5000; const w = new SnapshotWriter(); const c: Confirmed = { score: [0, 0], over: false, winner: null }; let seen = 0;
    const lost: string[] = [];
    const visit = (path: (string | number)[], node: unknown): void => {
      const key = String(path.filter((k) => typeof k === 'string').at(-1));
      if (typeof node === 'object' && node !== null) { for (const k of Object.keys(node)) visit([...path, Array.isArray(node) ? Number(k) : k], (node as Record<string, unknown>)[k]); return; }
      if (FIXED.includes(key)) return;
      seen++;
      for (const v of other(key, node)) {
        const s = structuredClone(m.state); let at = s as unknown as Record<string | number, unknown>;
        for (const k of path.slice(0, -1)) at = at[k] as Record<string | number, unknown>;
        // La direction du plongeon n'est envoyée que pendant un plongeon : elle ne sert pas ailleurs.
        if (key === 'diveX' || key === 'diveZ') at.action = 'dive';
        at[path.at(-1)!] = v;
        const bytes = w.write(s, c, () => null); const r = new SnapshotReader(new Match({ mode: 'normal' }, 5).state); r.read(new DataView(bytes.buffer));
        let got: unknown = r.state; for (const k of path) got = (got as Record<string | number, unknown>)?.[k];
        if (got !== v) lost.push(`${path.join('.')} : ${String(v)} devient ${String(got)}`);
      }
    };
    visit([], m.state);
    expect(lost).toEqual([]); expect(seen).toBeGreaterThan(110); m.dispose();
  });
});

describe('changement de camp', () => {
  const lobby = async (mode: 'quick' | 'duel', n: number): Promise<{ w: World; p: Player[]; wait: (ms: number) => void }> => {
    const w = new World({ rtt: 40, jitter: 0, loss: 0 }, 3); const p = Array.from({ length: n }, (_, i) => new Player(w, 'noble', i + 1)); await settle();
    const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    p[0].lobby.host('A', mode); wait(300);
    for (const [i, x] of p.slice(1).entries()) { x.lobby.join(p[0].lobby.code!, `J${i + 2}`); wait(300); }
    return { w, p, wait };
  };
  const team = (x: Player): number => x.lobby.players.find((q) => q.you)!.team;
  it('deux amis se retrouvent dans le même camp et jouent ensemble', async () => {
    const { w, p, wait } = await lobby('quick', 2); expect(p.map(team)).toEqual([0, 1]);
    p[1].lobby.ready(true); wait(200); p[1].lobby.team(0); wait(200);
    expect(p.map(team)).toEqual([0, 0]); expect(p[0].lobby.players.map((q) => q.name)).toEqual(['A', 'J2', 'Bot 3', 'Bot 4']);
    expect(p[1].lobby.players.find((q) => q.you)!.ready).toBe(false);
    for (const x of p) x.lobby.ready(true); wait(1500);
    expect(p.map((x) => x.session!.localId)).toEqual([0, 1]);
    const game = [...w.hub.rooms.values()][0].game!; expect([0, 1, 2, 3].map((i) => game.isAuto(i))).toEqual([false, false, true, true]);
    // Pendant la partie : sans effet.
    p[1].lobby.team(1); wait(300); expect(team(p[1])).toBe(0); expect(p[1].lobby.status).toBe('playing'); expect(game.isAuto(1)).toBe(false);
  });
  it('camp plein ou même camp : sans effet', async () => {
    const { p, wait } = await lobby('quick', 3); expect(p.map(team)).toEqual([0, 1, 0]);
    p[1].lobby.team(0); p[0].lobby.team(0); wait(200); expect(p.map(team)).toEqual([0, 1, 0]);
    const d = await lobby('duel', 2); d.p[1].lobby.team(0); d.wait(200); expect(d.p.map(team)).toEqual([0, 1]);
  });
  it('la place garde son jeton : une coupure ramène dans le nouveau camp', async () => {
    const { w, p, wait } = await lobby('quick', 2); p[1].lobby.team(0); wait(200); w.cutLast(); wait(2500);
    expect(p[1].lobby.status).toBe('waiting'); expect(p.map(team)).toEqual([0, 0]);
    // La place d'un joueur coupé n'est pas libre.
    w.cutLast(); wait(100); p[0].lobby.team(1); wait(200); expect(team(p[0])).toBe(1);
  });
  it('refusé en salon public', async () => {
    const w = new World({ rtt: 40, jitter: 0, loss: 0 }, 3); const p = [new Player(w, 'noble', 1)]; await settle(); const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    p[0].lobby.quick('A'); wait(300); p[0].lobby.team(1); wait(300); expect(team(p[0])).toBe(0);
  });
});

describe('coupures', () => {
  const duel = async (points: number): Promise<{ w: World; a: Player; b: Player; wait: (ms: number) => void; game: () => Arbiter | null }> => {
    const w = new World({ rtt: 60, jitter: 2, loss: 0 }, 9, points); const a = new Player(w, 'noble', 1); const b = new Player(w, 'noble', 2); await settle();
    const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    a.lobby.host('A', 'duel'); wait(400); b.lobby.join(a.lobby.code!, 'B'); wait(400); a.lobby.ready(true); b.lobby.ready(true); wait(600);
    return { w, a, b, wait, game: () => [...w.hub.rooms.values()][0].game };
  };
  it('reprise à chaque phase du match, y compris en pleine frappe', async () => {
    for (const when of ['serve', 'rally', 'pause', 'charge', 'swing'] as const) {
      const { w, a, b, wait, game } = await duel(20); wait(2000); let found = false;
      for (let i = 0; i < 6000 && !found; i++) { wait(17); const s = game()!.match.state; found = when === 'charge' || when === 'swing' ? s.players[1].action === when : s.phase === when; }
      expect(found, when).toBe(true);
      w.cutLast(); expect(game()!.isAuto(1)).toBe(true); wait(2500);
      expect(b.lobby.status, when).toBe('playing'); expect(game()!.isAuto(1), when).toBe(false);
      wait(1000); expect(Math.abs(b.session!.match.state.tick - a.session!.match.state.tick)).toBeLessThan(12); expect(b.session!.match.state.score).toEqual(a.session!.match.state.score);
    }
  });
  it('coupé pendant le dernier point : la fin est annoncée au retour, une seule fois', async () => {
    const { w, a, b, wait, game } = await duel(1); const session = b.session!; wait(500);
    // B reste coupé jusqu'à la fin de la partie et la fermeture de celle-ci.
    w.blocked = true; w.cutLast(); for (let i = 0; i < 4000 && game(); i++) wait(200);
    expect(game()).toBeNull(); expect(b.events.filter((e) => e.type === 'over')).toHaveLength(0);
    // Le client continue d'afficher la même session : elle doit se terminer.
    b.keep = session; w.blocked = false; wait(4000);
    expect(b.events.filter((e) => e.type === 'over')).toHaveLength(1); expect(session.match.state.phase).toBe('over');
    expect(session.match.state.winner).toBe(a.events.flatMap((e) => (e.type === 'over' ? [e.winner] : []))[0]);
    expect(b.lobby.status).toBe('waiting');
  });
  it('coupé pendant l’écran de fin : pas de seconde annonce', async () => {
    const { w, a, b, wait, game } = await duel(1); for (let i = 0; i < 4000 && !b.events.some((e) => e.type === 'over'); i++) wait(100);
    expect(game()).not.toBeNull(); w.cutLast(); wait(3000); expect(b.lobby.status).toBe('playing');
    for (const x of [a, b]) expect(x.events.filter((e) => e.type === 'over')).toHaveLength(1);
  });
  it('revanche lancée pendant la coupure : une nouvelle session, pas l’ancienne', async () => {
    const { w, a, b, wait, game } = await duel(1); for (let i = 0; i < 4000 && game(); i++) wait(200); wait(200);
    const old = b.session; expect(b.lobby.status).toBe('waiting');
    a.lobby.ready(true); b.lobby.ready(true); wait(600); const second = b.session; expect(second).not.toBeNull(); expect(second).not.toBe(old);
    // Coupé pendant toute la fin de la deuxième ; A relance seul.
    w.blocked = true; w.cutLast(); for (let i = 0; i < 4000 && game(); i++) wait(200);
    a.lobby.ready(true); wait(150); expect(game()).not.toBeNull(); w.blocked = false; wait(4000);
    expect(b.lobby.status).toBe('playing'); expect(b.session).not.toBe(second); expect(game()!.isAuto(1)).toBe(false);
  });
  it('départ pendant une frappe : le bot finit le geste, l’autre continue', async () => {
    const { a, b, wait, game } = await duel(20); let found = false;
    for (let i = 0; i < 6000 && !found; i++) { wait(17); found = game()!.match.state.players[1].action === 'charge'; }
    expect(found).toBe(true); b.lobby.leave(); wait(500); expect(game()!.isAuto(1)).toBe(true); expect(a.lobby.players[1].bot).toBe(true);
    const t = game()!.match.state.tick; const n = a.official.length; wait(15_000); expect(game()!.match.state.tick).toBeGreaterThan(t + 800); expect(a.official.length).toBeGreaterThan(n);
  });
  it('quand le seul joueur pas prêt s’en va, la partie part', async () => {
    const w = new World({ rtt: 20, jitter: 0, loss: 0 }, 9); const a = new Player(w, 'noble', 1); const b = new Player(w, 'noble', 2); await settle(); const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    a.lobby.host('A', 'duel'); wait(200); b.lobby.join(a.lobby.code!, 'B'); wait(200); a.lobby.ready(true); wait(200); expect(a.lobby.status).toBe('waiting');
    b.lobby.leave(); wait(300); expect(a.lobby.status).toBe('playing');
  });
});

describe('serveur', () => {
  const link = (): Link & { got: ServerMessage[]; closed: boolean } => { const l = { got: [] as ServerMessage[], closed: false, backlog: 0, send(d: string | Uint8Array) { if (typeof d === 'string') l.got.push(JSON.parse(d) as ServerMessage); }, close() { l.closed = true; } }; return l; };
  const say = (c: Client, m: object): void => c.receive(JSON.stringify(m));
  it('messages au hasard à chaque phase : personne d’autre n’est gêné', () => {
    const hub = new Hub({ seed: () => 5 }, 0); const r = { s: 12 }; let now = 0; const tick = (ms: number): void => { for (let i = 0; i < ms / 10; i++) hub.update((now += 10)); };
    const good = link(); const g = hub.connect(good); say(g, { t: 'host', v: PROTOCOL, name: 'Ana', mode: 'duel' }); say(g, { t: 'ready', value: true }); tick(100);
    const room = [...hub.rooms.values()][0]; const code = room.code; expect(room.game).not.toBeNull();
    const words = ['host', 'join', 'quick', 'resume', 'ready', 'team', 'msg', 'leave', '__proto__', 'constructor', '']; const values = [0, 1, -1, 2, null, true, 'duel', '__proto__', code, [], {}, 1e999, 'x'.repeat(70), PROTOCOL];
    for (let k = 0; k < 3000; k++) {
      const c = hub.connect(link());
      for (let i = 0; i < 8; i++) {
        const pick = <T>(a: readonly T[]): T => a[Math.floor(random(r) * a.length)];
        if (random(r) < 0.4) { const b = new Uint8Array(Math.floor(random(r) * 40)); for (let j = 0; j < b.length; j++) b[j] = Math.floor(random(r) * 256); if (b.length && random(r) < 0.7) b[0] = 1 + Math.floor(random(r) * 3); c.receive(b); }
        else say(c, { t: pick(words), v: random(r) < 0.8 ? PROTOCOL : pick(values), name: random(r) < 0.7 ? 'Bob' : pick(values), mode: random(r) < 0.7 ? 'quick' : pick(values), code: pick(values), token: pick(values), value: pick(values), team: pick(values), m: pick(values) });
      }
      if (random(r) < 0.7) c.disconnected(); if (k % 10 === 0) tick(10);
    }
    expect(good.closed).toBe(false); expect(g.room).toBe(room); expect(room.game!.match.state.tick).toBeGreaterThan(100); expect(hub.rooms.size).toBeLessThanOrEqual(100);
    // Tout le monde parti : il ne reste que le salon d'Ana.
    for (const c of [...hub.clients]) if (c !== g) c.disconnected();
    tick(40_000); expect([...hub.rooms.keys()]).toEqual([code]); expect(hub.clients.size).toBe(1);
  });
  it('les salons abandonnés se ferment et rendent la mémoire', () => {
    const hub = new Hub({ seed: () => 5 }, 0); let now = 0; const sizes: number[] = [];
    for (let round = 0; round < 12; round++) {
      for (let k = 0; k < 40; k++) { const c = hub.connect(link()); say(c, { t: 'host', v: PROTOCOL, name: 'A', mode: 'quick' }); say(c, { t: 'ready', value: true }); if (k % 2) c.disconnected(); else { hub.update((now += 5)); say(c, { t: 'leave' }); c.disconnected(); } }
      expect(hub.rooms.size).toBeGreaterThan(0);
      for (let i = 0; i < 20; i++) hub.update((now += 17)); hub.update((now += 31_000)); hub.update((now += 10));
      expect(hub.rooms.size).toBe(0); expect(hub.clients.size).toBe(0); { const u = process.memoryUsage(); sizes.push(u.external - u.arrayBuffers); }
    }
    // Les mondes Rapier vivent dans la mémoire WebAssembly, que rien ne ramasse : elle ne doit plus grandir après quelques tours.
    expect(sizes.at(-1)! - sizes[4]).toBeLessThan(1e6);
  });
  it('un salon plein de joueurs inactifs finit par se fermer', () => {
    const hub = new Hub({}, 0); const l = link(); const c = hub.connect(l); say(c, { t: 'host', v: PROTOCOL, name: 'A', mode: 'duel' });
    hub.update(9 * 60_000); expect(hub.rooms.size).toBe(1); hub.update(10 * 60_000 + 1); expect(hub.rooms.size).toBe(0); expect(l.closed).toBe(true); expect(l.got.at(-1)).toEqual({ t: 'err', code: 'idle' });
  });
});

describe('arbitre', () => {
  it('un rebond ou un ara rejoué après retour en arrière est bien compté', () => {
    for (let delay = 1; delay <= 14; delay++) {
      const a = new Arbiter({ mode: 'duel', firstServe: 0 }, [true, true], 'noble', 3); const ref = new Match({ mode: 'duel', firstServe: 0 }, 3); const out: MatchEvent[] = []; const want: MatchEvent[] = [];
      const bots = [new Bot(0, 'champion', 1), new Bot(1, 'champion', 2)];
      const queue: { at: number; seat: number; i: ReturnType<typeof newInput> }[] = [];
      for (let t = 1; t < 1500; t++) {
        const inputs = bots.map((b) => ({ ...b.think(ref), tick: t })); ref.step(inputs); want.push(...ref.events.map((e) => ({ ...e })));
        inputs.forEach((i, seat) => queue.push({ at: t + (seat ? delay : 0), seat, i })); for (let k = 0; k < queue.length;) if (queue[k].at <= t) { a.input(queue[k].seat, queue[k].i); queue.splice(k, 1); } else k++;
        a.step(out);
      }
      expect(JSON.stringify(out)).toBe(JSON.stringify(want.filter((e) => e.tick <= a.final))); a.dispose(); ref.dispose();
    }
  });
});

describe('session locale', () => {
  it('fermée depuis un événement ou avec un temps invalide, elle ne plante pas', () => {
    const make = (): LocalSession => new LocalSession({ config: { mode: 'duel' }, seed: 1, names: ['a', 'b'], mateLevel: 'noble', foeLevel: 'noble', autoplay: true });
    const s = make(); s.advance(NaN, () => {}, () => {}); let n = 0; s.advance(0.1, () => {}, () => { n++; }); expect(n).toBeGreaterThan(3);
    const phases = new Set<Phase>(); for (let i = 0; i < 400; i++) s.advance(0.05, () => {}, () => phases.add((s.match.state as MatchState).phase)); expect(phases.has('rally')).toBe(true);
    let calls = 0; s.advance(0.1, () => {}, () => { calls++; s.dispose(); }); expect(calls).toBe(1); expect(() => { s.advance(0.1, () => {}, () => {}); s.dispose(); }).not.toThrow();
  });
});
