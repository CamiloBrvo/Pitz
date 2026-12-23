import { existsSync, readdirSync, statSync } from 'node:fs';
import { PROTOCOL } from '../packages/server/src/protocol.ts';
import { request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bot, type MatchEvent } from '@pitz/game-core';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { GameSession } from '../packages/client/src/app/contracts.ts';
import { createLobby, type Lobby } from '../packages/client/src/net/index.ts';
import { startServer, type RunningServer, type ServerOptions } from '../packages/server/src/server.ts';

let server: RunningServer | null = null; const timers: NodeJS.Timeout[] = []; const lobbies: Lobby[] = [];
afterEach(async () => {
  timers.splice(0).forEach(clearInterval); lobbies.splice(0).forEach((l) => l.leave());
  await server?.close(); server = null;
});
const until = async (what: string, ok: () => boolean, ms = 5000): Promise<void> => {
  const end = Date.now() + ms;
  while (!ok()) { if (Date.now() > end) throw new Error(`trop long : ${what}`); await new Promise((r) => setTimeout(r, 10)); }
};
const start = async (o: ServerOptions = {}): Promise<string> => { server = await startServer({ port: 0, seed: () => 4, ...o }); return `ws://127.0.0.1:${server.port}`; };

interface Seat { lobby: Lobby; session: GameSession | null; events: MatchEvent[] }
function player(url: string): Seat {
  const lobby = createLobby(url); const seat: Seat = { lobby, session: null, events: [] };
  lobbies.push(lobby);
  lobby.onMatch = (s) => {
    seat.session = s; const bot = new Bot(s.localId, 'champion', s.localId + 3); let last = performance.now();
    timers.push(setInterval(() => {
      const now = performance.now();
      s.advance((now - last) / 1000, (o) => Object.assign(o, bot.think(s.match)), (e) => seat.events.push(...e));
      last = now;
    }, 16));
  };
  return seat;
}
async function duel(url: string): Promise<[Seat, Seat]> {
  const a = player(url); const b = player(url);
  a.lobby.host('Ana', 'duel'); await until('code', () => a.lobby.code !== null);
  expect(a.lobby.code).toMatch(/^[ACDEFGHJKMNPQRTUVWXY3479]{5}$/);
  b.lobby.join(a.lobby.code!, 'Bea'); await until('salon', () => b.lobby.status === 'waiting');
  a.lobby.ready(true); b.lobby.ready(true);
  await until('départ', () => a.session !== null && b.session !== null);
  return [a, b];
}
/** Connexion brute, pour les messages hostiles. */
async function raw(url: string): Promise<{ ws: WebSocket; codes: string[]; closed: () => boolean }> {
  const ws = new WebSocket(url); const codes: string[] = []; let closed = false;
  ws.on('message', (d, bin) => { if (!bin) { const m = JSON.parse(String(d)); if (m.t === 'err') codes.push(m.code); } });
  ws.on('close', () => { closed = true; }); ws.on('error', () => {});
  await until('ouverture', () => ws.readyState !== WebSocket.CONNECTING);
  return { ws, codes, closed: () => closed };
}

describe('vraies connexions', () => {
  it('deux clients jouent un point et voient le même score', async () => {
    const [a, b] = await duel(await start({ pointsToWin: 1 }));
    expect(a.session!.names).toEqual(['Ana', 'Bea']);
    await until('fin', () => a.session!.match.state.phase === 'over' && b.session!.match.state.phase === 'over', 50_000);
    // La phase peut précéder l'événement d'un pas : on attend l'événement lui-même.
    await until('événement de fin', () => [a, b].every((s) => s.events.some((e) => e.type === 'over')), 5_000);
    expect(a.session!.match.state.score).toEqual(b.session!.match.state.score);
    expect(a.session!.match.state.winner).toBe(b.session!.match.state.winner);
    for (const s of [a, b]) {
      expect(s.events.filter((e) => e.type === 'over').length).toBe(1);
      expect(s.events.some((e) => e.type === 'strike' && e.player === s.session!.localId)).toBe(true);
    }
  });

  it('reprend la place après une coupure', async () => {
    const [a, b] = await duel(await start());
    await new Promise((r) => setTimeout(r, 800));
    const room = [...server!.hub.rooms.values()][0]; const game = room.game!; const before = b.session;
    room.seats[1].client!.kick();
    expect(game.isAuto(1)).toBe(true);
    await until('coupure vue', () => a.lobby.players[1].bot && b.lobby.status === 'connecting');
    await until('retour', () => b.lobby.status === 'playing' && !game.isAuto(1));
    expect(b.session).toBe(before); expect(a.lobby.players[1].bot).toBe(false);
    await new Promise((r) => setTimeout(r, 500));
    expect(Math.abs(b.session!.match.state.tick - game.match.state.tick)).toBeLessThan(15);
  });

  it('exclu pour abus en pleine partie, le client revient à sa place', async () => {
    const [, b] = await duel(await start()); const game = [...server!.hub.rooms.values()][0].game!; const before = b.session;
    for (let i = 0; i < 20; i++) b.lobby.send('hello');
    await new Promise((r) => setTimeout(r, 300)); expect(b.lobby.status).toBe('playing');
    for (let i = 0; i < 400; i++) b.lobby.send('hello');
    await until('exclusion', () => b.lobby.status === 'connecting' && game.isAuto(1));
    await until('retour', () => b.lobby.status === 'playing' && !game.isAuto(1));
    expect(b.session).toBe(before); expect(b.lobby.error).toBeNull();
  });

  it('la place expire après le délai', async () => {
    const url = await start({ resumeMs: 200 }); const [, b] = await duel(url);
    [...server!.hub.rooms.values()][0].seats[1].client!.kick();
    await until('expiration', () => b.lobby.error === 'expired');
    expect(b.lobby.status).toBe('error');
  });

  it('résiste aux messages mal formés et aux avalanches', async () => {
    const url = await start({ maxPerAddress: 6 }); const [a] = await duel(url); const hub = server!.hub;
    const junk = ['', '{', 'null', '[]', '{"t":"host"}', '{"t":"host","v":3,"name":5,"mode":"duel"}', '{"t":"host","v":3,"name":"x","mode":"__proto__"}', '{"t":"msg","m":"salut"}', '{"t":"ready","value":1}'];
    const bad = await raw(url); for (const j of junk) bad.ws.send(j);
    await until('exclu', bad.closed); expect(bad.codes).toEqual(['badMessage']);
    const bin = await raw(url);
    for (const b of [[], [9], [1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1, 255, 0, 0, 0, 0], [3, ...Array(60).fill(255)]]) bin.ws.send(Uint8Array.from(b));
    await until('exclu', bin.closed);
    const huge = await raw(url); huge.ws.send('x'.repeat(5000)); await until('trop gros', huge.closed);
    const flood = await raw(url); for (let i = 0; i < 2000; i++) flood.ws.send(new Uint8Array(9).fill(2, 0, 1));
    await until('avalanche', flood.closed); expect(flood.codes).toEqual(['rateLimited']);
    const guess = await raw(url); guess.ws.send(JSON.stringify({ t: 'join', v: PROTOCOL, name: 'x', code: 'AAAAA' })); await until('refus', guess.closed); expect(guess.codes).toEqual(['roomNotFound']);
    const old = await raw(url); old.ws.send('{"t":"quick","v":0,"name":"x"}'); await until('version', old.closed); expect(old.codes).toEqual(['version']);
    // Le client triche sur sa propre connexion : valeurs infinies et pas lointains.
    const crowd = await Promise.all(Array.from({ length: 8 }, () => raw(url)));
    await until('limite', () => crowd.filter((c) => c.codes[0] === 'tooManyConnections').length === 4);
    crowd.forEach((c) => c.ws.close());
    const t = a.session!.match.state.tick; await new Promise((r) => setTimeout(r, 300));
    expect(a.session!.match.state.tick).toBeGreaterThan(t); expect(hub.rooms.size).toBe(1);
  });

  it('ne sert aucun fichier hors du jeu', async () => {
    await start({ static: true }); const port = server!.port;
    // `fetch` corrige les « .. » avant l'envoi : il faut une requête brute.
    const ask = (path: string, method = 'GET'): Promise<{ status: number; body: string }> => new Promise((ok, no) => {
      request({ host: '127.0.0.1', port, path, method }, (r) => { let body = ''; r.setEncoding('latin1').on('data', (d: string) => { body += d; }).on('end', () => ok({ status: r.statusCode!, body })); }).on('error', no).end();
    });
    for (const p of ['/../package.json', '/../../package.json', '/%2e%2e/package.json', '/..%2f..%2fpackage.json', '/assets/../../package.json', '//../package.json', '/....//package.json', '/..\\package.json',
      '/%00', '/%', '/../dist-autre/x', 'http://x/../../../package.json', '/assets', '/../../../../../../../../etc/passwd']) {
      const r = await ask(p); expect(r.status, p).toBe(404); expect(r.body, p).toBe('Introuvable');
    }
    expect((await ask('/', 'POST')).status).toBe(404); expect((await ask('/', 'DELETE')).status).toBe(404);
  });

  it('referme les fichiers des téléchargements interrompus', async () => {
    const root = fileURLToPath(new URL('../dist', import.meta.url)); if (!existsSync(root)) return;
    const big = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(root, f)).isFile()).sort((a, b) => statSync(join(root, b)).size - statSync(join(root, a)).size)[0];
    if (statSync(join(root, big)).size < 2e6) return; // rien d'assez gros pour être interrompu
    await start({ static: true }); const open = (): number => readdirSync('/dev/fd').length; const before = open();
    for (let i = 0; i < 40; i++) await new Promise<void>((ok) => { const q = request({ host: '127.0.0.1', port: server!.port, path: `/${encodeURI(big)}` }, (r) => { r.once('data', () => { q.destroy(); ok(); }); r.on('error', () => {}); }); q.on('error', () => ok()); q.end(); });
    await until('fermeture', () => open() < before + 15);
  });
});
