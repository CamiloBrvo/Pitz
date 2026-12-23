// Salon en ligne : messages rapides répétés, reprise après une fermeture, pseudos, salon déjà en partie.
import { initPhysics } from '@pitz/game-core';
import { beforeAll, describe, expect, it } from 'vitest';
import en from '../packages/client/src/ui/i18n/en.json' with { type: 'json' };
import fr from '../packages/client/src/ui/i18n/fr.json' with { type: 'json' };
import { Hub, type Client, type Link } from '../packages/server/src/hub.ts';
import { cleanName } from '../packages/server/src/names.ts';
import { PROTOCOL, QUICK_MESSAGES, pingMessage, type ServerMessage } from '../packages/server/src/protocol.ts';
import { Player, World } from './net-sim.ts';

beforeAll(() => initPhysics());
const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

interface Peer { c: Client; got: ServerMessage[]; closed: boolean; say(m: object): void; count(t: ServerMessage['t']): number }
const peer = (hub: Hub): Peer => {
  const got: ServerMessage[] = [];
  const link: Link = { backlog: 0, send: (d) => { if (typeof d === 'string') got.push(JSON.parse(d) as ServerMessage); }, close: () => { p.closed = true; } };
  const p: Peer = { c: hub.connect(link), got, closed: false, say: (m) => p.c.receive(JSON.stringify(m)), count: (t) => got.filter((m) => m.t === t).length };
  return p;
};
const host = (hub: Hub, mode = 'quick'): { p: Peer; code: string } => {
  const p = peer(hub); p.say({ t: 'host', v: PROTOCOL, name: 'Ana', mode });
  return { p, code: [...hub.rooms.keys()].at(-1)! };
};

describe('messages rapides', () => {
  it('une touche maintenue 20 s ne ferme pas la liaison ; le surplus est ignoré', () => {
    for (const every of [16, 33, 90]) {
      const hub = new Hub({ seed: () => 5 }, 0); const { p } = host(hub); p.say({ t: 'ready', value: true });
      for (let t = 0; t < 20_000; t += every) { hub.update(t); p.say({ t: 'msg', m: 'hello' }); }
      expect(p.closed, `${every} ms`).toBe(false); expect(p.count('err')).toBe(0);
      // 3 d'avance, puis 0,7 par seconde.
      expect(p.count('msg')).toBeGreaterThan(10); expect(p.count('msg')).toBeLessThanOrEqual(18);
      // Les autres demandes gardent leur propre quota.
      p.say({ t: 'leave' }); expect(p.c.room).toBeNull(); expect(p.closed).toBe(false);
    }
  });
  it('un vrai abus ferme toujours : avalanche de messages, de demandes ou de textes illisibles', () => {
    const flood = (m: string | Uint8Array): string | undefined => {
      const hub = new Hub({}, 0); const { p } = host(hub);
      for (let i = 0; i < 400; i++) p.c.receive(m);
      const last = p.got.at(-1)!; expect(p.closed).toBe(true); return last.t === 'err' ? last.code : undefined;
    };
    expect(flood('{"t":"msg","m":"hello"}')).toBe('rateLimited');
    expect(flood('{"t":"ready","value":false}')).toBe('rateLimited');
    expect(flood(pingMessage(1))).toBe('rateLimited');
    expect(flood('{"t":"msg","m":"insulte"}')).toBe('badMessage');
    expect(flood('x'.repeat(300))).toBe('badMessage');
  });
  it('en partie, le vrai client garde sa place et reçoit encore les messages', async () => {
    const w = new World({ rtt: 60, jitter: 2, loss: 0 }, 9); const a = new Player(w, 'noble', 1); const b = new Player(w, 'noble', 2); await settle();
    const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    a.lobby.host('A', 'duel'); wait(400); b.lobby.join(a.lobby.code!, 'B'); wait(400); a.lobby.ready(true); b.lobby.ready(true); wait(1500);
    const session = b.session; let heard = 0; a.lobby.onMessage = () => { heard++; };
    for (let i = 0; i < 300; i++) { b.lobby.send(QUICK_MESSAGES[i % QUICK_MESSAGES.length]); wait(33); expect(b.lobby.status).toBe('playing'); }
    expect(b.session).toBe(session); expect(heard).toBeGreaterThan(3); expect(heard).toBeLessThan(15);
  });
});

describe('fermeture non voulue', () => {
  it('fermé par le quota en pleine partie, le client reprend sa place', async () => {
    const w = new World({ rtt: 60, jitter: 2, loss: 0 }, 9); const a = new Player(w, 'noble', 1); const b = new Player(w, 'noble', 2); await settle();
    const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    a.lobby.host('A', 'duel'); wait(400); b.lobby.join(a.lobby.code!, 'B'); wait(400); a.lobby.ready(true); b.lobby.ready(true); wait(1500);
    const room = [...w.hub.rooms.values()][0]; const session = b.session;
    room.seats[1].client!.fail('rateLimited'); expect(room.game!.isAuto(1)).toBe(true); wait(200);
    expect(b.lobby.status).toBe('connecting'); expect(b.lobby.error).toBeNull();
    wait(3000);
    expect(b.lobby.status).toBe('playing'); expect(b.session).toBe(session); expect(room.game!.isAuto(1)).toBe(false);
    expect(Math.abs(b.session!.match.state.tick - room.game!.match.state.tick)).toBeLessThan(15);
  });
  it('sans place à reprendre, ou remplacé par un autre onglet : l’erreur reste affichée', async () => {
    const w = new World({ rtt: 20, jitter: 0, loss: 0 }, 9); const a = new Player(w, 'noble', 1); await settle();
    const wait = (ms: number): void => w.clock.run(w.clock.now + ms);
    a.lobby.host('A', 'duel'); wait(300); [...w.hub.clients][0].fail('replaced'); wait(3000);
    expect(a.lobby.status).toBe('error'); expect(a.lobby.error).toBe('replaced');
    a.lobby.host('A', 'duel'); wait(15); [...w.hub.clients][0].fail('rateLimited'); wait(3000);
    expect(a.lobby.status).toBe('error'); expect(a.lobby.error).toBe('rateLimited');
  });
});

describe('pseudos', () => {
  it('les vrais noms qui contiennent un mot refusé passent', () => {
    for (const ok of ['Dominique', 'Véronique', 'Monique', 'Unique', 'Montenegro', 'Nazim', 'MONIQUE', 'Dominique75', 'Monique 2', 'Nazim13', 'Jean-Dominique', 'Dominique Roy',
      'Nazir', 'Ignazio', 'Ana Zidane', 'Jeanne Grenier', 'Angélique', 'Janique', 'Moniquette', 'Negroni', 'Scunthorpe']) expect(cleanName(ok), ok).toBe(ok);
  });
  it('les insultes restent refusées, en chiffres, séparées ou collées', () => {
    for (const bad of ['nique', 'Nique', 'niquer', 'n1que', 'n.i.q.u.e', 'n 1 q u 3', 'ni que', 'NiqueTaMere', 'jeniquetamere', 'nique ta mere', 'jenique', 'xXniqueXx', 'xn.i.q.u.ex', 'niiique', 'Monique nique', 'nazinique',
      'nazi', 'n4z1', 'naz1', 'nazi88', 'Nazi 88', 'n a z i', 'na zi', 'n-4-z-1', 'nazis', 'neonazi', 'Nazim nazi', 'negro', 'n3gr0', 'n e g r o', 'nègre', 'negros', 'sale negro',
      'cunt', 'c.u.n.t', 'rapist', 'r4p1st', 'fuck', 'fuck55', 'f u c k', 'connard', 'c0nn4rd', 'c 0 n n a r d', 'encul3', 'put3', 'c0n', 'c.0.n', 'p d', 'ss', 'S5', 'b1te', 'a55hole']) expect(cleanName(bad), bad).toBeNull();
  });
  it('tous les pseudos proposés par défaut passent, en français et en anglais', () => {
    const bad: string[] = [];
    for (const nick of [fr['online.nick'], en['online.nick']]) for (let n = 10; n <= 99; n++) { const name = nick.replace('{n}', String(n)); if (cleanName(name) !== name) bad.push(name); }
    expect(bad).toEqual([]); expect(cleanName('55')).toBe('55');
  });
});

describe('salon privé déjà en partie', () => {
  it('le dit, au lieu de « complet », et accepte l’ami à la fin', () => {
    const hub = new Hub({ seed: () => 5, pointsToWin: 1 }, 0); const { p, code } = host(hub); p.say({ t: 'ready', value: true });
    const room = hub.rooms.get(code)!; expect(room.game).not.toBeNull(); expect(room.humans).toBeLessThan(room.seats.length);
    const friend = peer(hub); friend.say({ t: 'join', v: PROTOCOL, name: 'Bob', code });
    expect(friend.got).toEqual([{ t: 'err', code: 'matchRunning' }]); expect(friend.closed).toBe(true);
    for (let t = 0; t < 600_000 && room.game; t += 8) hub.update(t);
    expect(room.game).toBeNull();
    const again = peer(hub); again.say({ t: 'join', v: PROTOCOL, name: 'Bob', code }); expect(again.count('seat')).toBe(1);
  });
  it('un salon sans place reste « complet », en partie ou non', () => {
    const hub = new Hub({ seed: () => 5 }, 0); const { p, code } = host(hub, 'duel'); const b = peer(hub); b.say({ t: 'join', v: PROTOCOL, name: 'Bob', code });
    const late = (): ServerMessage[] => { const c = peer(hub); c.say({ t: 'join', v: PROTOCOL, name: 'Eve', code }); return c.got; };
    expect(late()).toEqual([{ t: 'err', code: 'roomFull' }]);
    p.say({ t: 'ready', value: true }); b.say({ t: 'ready', value: true }); expect(hub.rooms.get(code)!.game).not.toBeNull();
    expect(late()).toEqual([{ t: 'err', code: 'roomFull' }]);
  });
  it('a un texte dans les deux langues', () => {
    for (const texts of [fr, en] as Record<string, string>[]) { expect(texts['online.err.matchRunning']).toBeTruthy(); expect(texts['online.err.matchRunning']).not.toBe(texts['online.err.roomFull']); }
  });
});
