import { randomBytes, randomInt } from 'node:crypto';
import { DT, type BotLevel, type MatchEvent, type ModeName, type Team } from '@pitz/game-core';
import { cleanName } from './names.ts';
import {
  BIN_INPUT, BIN_PING, MODES, PROTOCOL, QUICK_MESSAGES, RESUME_MS, newInput, readInputs,
  type ClientMessage, type ErrorCode, type ServerMessage,
} from './protocol.ts';
import { Arbiter, seatsOf } from './room.ts';

/** Une connexion, réelle ou simulée. */
export interface Link {
  send(data: string | Uint8Array<ArrayBuffer>): void;
  /** Octets en attente d'envoi. */
  readonly backlog: number;
  close(): void;
}

/** Sans lettres ni chiffres qui se confondent (0 O, 1 I L, 2 Z, 5 S, 6 G, 8 B). */
export const CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY3479';
const CODE_LENGTH = 5;
const STEP_MS = DT * 1000;
const QUICK_WAIT_MS = 12_000;
const IDLE_LINK_MS = 60_000;
const IDLE_ROOM_MS = 10 * 60_000;
const REMATCH_MS = 6_000;
const MAX_BACKLOG = 64 * 1024;

export interface HubOptions {
  maxRooms?: number;
  botLevel?: BotLevel;
  /** Points pour gagner, pour raccourcir les tests. */
  pointsToWin?: number;
  resumeMs?: number;
  quickWaitMs?: number;
  seed?: () => number;
}

interface Seat {
  name: string; client: Client | null; token: string; human: boolean; ready: boolean; lostAt: number;
}

class Bucket {
  #left: number; #at: number;
  readonly #rate: number; readonly #burst: number;
  constructor(rate: number, burst: number, now: number) { this.#rate = rate; this.#burst = burst; this.#left = burst; this.#at = now; }
  take(now: number): boolean {
    this.#left = Math.min(this.#burst, this.#left + ((now - this.#at) / 1000) * this.#rate); this.#at = now;
    if (this.#left < 1) return false;
    this.#left--;
    return true;
  }
}

export class Client {
  readonly link: Link;
  readonly #hub: Hub;
  room: Room | null = null;
  seat = -1;
  since: number;
  closed = false;
  readonly #all: Bucket;
  readonly #control: Bucket;
  readonly #chat: Bucket;
  readonly #input = newInput();
  #strikes = 0;

  constructor(hub: Hub, link: Link, now: number) {
    this.#hub = hub; this.link = link; this.since = now;
    // 60 commandes par seconde, plus un rattrapage après un blocage du réseau.
    this.#all = new Bucket(150, 240, now); this.#control = new Bucket(4, 12, now); this.#chat = new Bucket(0.7, 3, now);
  }

  send(m: ServerMessage): void { if (!this.closed) this.link.send(JSON.stringify(m)); }

  fail(code: ErrorCode): void { this.send({ t: 'err', code }); this.kick(); }
  kick(): void { if (!this.closed) { this.link.close(); this.disconnected(); } }

  /** À appeler quand la connexion se ferme. */
  disconnected(): void {
    if (this.closed) return;
    this.closed = true; this.#hub.clients.delete(this);
    this.room?.lost(this);
  }

  #bad(): void { if (++this.#strikes >= 5) this.fail('badMessage'); }

  receive(data: string | Uint8Array): void {
    if (this.closed) return;
    const now = this.#hub.now;
    if (!this.#all.take(now)) { this.fail('rateLimited'); return; }
    if (typeof data !== 'string') { this.#binary(data); return; }
    if (data.length > 256) { this.#bad(); return; }
    let m: ClientMessage | null = null;
    try { m = parse(JSON.parse(data)); } catch { /* message illisible */ }
    if (!m) { this.#bad(); return; }
    // Les messages rapides ont leur propre quota : une touche maintenue ne doit pas coûter la partie.
    if (m.t !== 'msg' && !this.#control.take(now)) { this.fail('rateLimited'); return; }
    this.#handle(m, now);
  }

  #binary(data: Uint8Array): void {
    if (data.byteLength === 0) { this.#bad(); return; }
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const type = v.getUint8(0);
    if (type === BIN_PING && data.byteLength === 9) { this.link.send(new Uint8Array(data)); return; }
    if (type !== BIN_INPUT) { this.#bad(); return; }
    const game = this.room?.game;
    if (!readInputs(v, this.#input, (i) => game?.input(this.seat, i))) this.#bad();
  }

  #handle(m: ClientMessage, now: number): void {
    const hub = this.#hub;
    if (m.t === 'host' || m.t === 'join' || m.t === 'quick' || m.t === 'resume') {
      if (m.v !== PROTOCOL) { this.fail('version'); return; }
      if (this.room) { this.#bad(); return; }
      if (m.t === 'resume') {
        if (!hub.resume(this, m.token)) this.fail('expired');
        return;
      }
      const name = cleanName(m.name);
      if (name === null) { this.fail('badName'); return; }
      const room = m.t === 'join' ? hub.find(m.code) : m.t === 'host' ? hub.open(m.mode, false) : hub.publicRoom();
      if (!room) { this.fail(m.t === 'join' ? 'roomNotFound' : 'serverFull'); return; }
      if (!room.enter(this, name)) this.fail(room.game && room.humans < room.seats.length ? 'matchRunning' : 'roomFull');
      return;
    }
    const room = this.room;
    if (!room) { this.#bad(); return; }
    if (m.t === 'ready') room.ready(this, m.value);
    else if (m.t === 'team') room.move(this, m.team);
    else if (m.t === 'leave') { room.leave(this); this.since = now; }
    else if (this.#chat.take(now)) room.say(this, m.m);
  }
}

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** Vérifie la forme exacte d'un message. Rien d'autre n'entre dans le serveur. */
function parse(x: unknown): ClientMessage | null {
  if (typeof x !== 'object' || x === null) return null;
  const m = x as Record<string, unknown>; const v = m.v;
  switch (m.t) {
    case 'host': return typeof v === 'number' && text(m.name, 64) && MODES.includes(m.mode as ModeName) ? { t: 'host', v, name: m.name, mode: m.mode as ModeName } : null;
    case 'join': return typeof v === 'number' && text(m.name, 64) && text(m.code, 16) ? { t: 'join', v, name: m.name, code: m.code } : null;
    case 'quick': return typeof v === 'number' && text(m.name, 64) ? { t: 'quick', v, name: m.name } : null;
    case 'resume': return typeof v === 'number' && text(m.token, 64) ? { t: 'resume', v, token: m.token } : null;
    case 'ready': return typeof m.value === 'boolean' ? { t: 'ready', value: m.value } : null;
    case 'team': return m.team === 0 || m.team === 1 ? { t: 'team', team: m.team } : null;
    case 'msg': { const q = QUICK_MESSAGES.find((k) => k === m.m); return q ? { t: 'msg', m: q } : null; }
    case 'leave': return { t: 'leave' };
    default: return null;
  }
}

export class Room {
  readonly code: string;
  readonly mode: ModeName;
  readonly open: boolean;
  readonly seats: Seat[];
  game: Arbiter | null = null;
  readonly #hub: Hub;
  /** Ordre d'arrivée : une équipe puis l'autre. */
  readonly #order: number[];
  readonly #out: MatchEvent[] = [];
  #next = 0;
  #changed: number;
  #overAt = 0;
  #games = 0;
  /** Fin de la dernière partie, pour un joueur coupé à ce moment-là. */
  #end: { event: string; image: Uint8Array<ArrayBuffer> } | null = null;
  /** Octets d'état envoyés à chaque joueur, pour la mesure. */
  sent = 0;

  constructor(hub: Hub, code: string, mode: ModeName, open: boolean) {
    this.#hub = hub; this.code = code; this.mode = mode; this.open = open; this.#changed = hub.now;
    const n = seatsOf(mode); const half = n / 2;
    this.seats = Array.from({ length: n }, () => ({ name: '', client: null, token: '', human: false, ready: false, lostAt: 0 }));
    this.#order = Array.from({ length: n }, (_, i) => (i % 2) * half + (i >> 1));
  }

  get humans(): number { return this.seats.reduce((n, s) => n + (s.human ? 1 : 0), 0); }
  get joinable(): boolean { return !this.game && this.humans < this.seats.length; }

  enter(c: Client, name: string): boolean {
    if (!this.joinable) return false;
    const i = this.#order.find((k) => !this.seats[k].human)!;
    let unique = name;
    for (let n = 2; this.seats.some((s) => s.human && s.name === unique); n++) unique = `${name} ${n}`;
    this.seats[i] = { name: unique, client: c, token: randomBytes(16).toString('hex'), human: true, ready: false, lostAt: 0 };
    c.room = this; c.seat = i;
    c.send({ t: 'seat', token: this.seats[i].token });
    this.#changed = this.#hub.now;
    this.#announce();
    if (this.open && !this.joinable) this.#start();
    return true;
  }

  resume(c: Client, seat: number): void {
    const s = this.seats[seat]; const old = s.client;
    s.client = c; s.lostAt = 0; c.room = this; c.seat = seat;
    if (old) { old.room = null; old.fail('replaced'); }
    if (this.game) this.#startFor(seat);
    if (this.#end) { c.link.send(this.#end.event); c.link.send(this.#end.image); }
    this.#announce();
  }

  ready(c: Client, value: boolean): void {
    if (this.game) return;
    this.seats[c.seat].ready = value; this.#changed = this.#hub.now;
    this.#announce(); this.#startIfReady();
  }

  /** Aussi après un départ : ceux qui restent n'attendent plus personne. */
  #startIfReady(): void {
    if (!this.game && this.seats.every((s) => !s.human || s.ready || !s.client) && this.seats.some((s) => s.ready && s.client)) this.#start();
  }

  /** Change de camp si une place y est libre. Sans effet pendant une partie ou dans un salon public. */
  move(c: Client, team: Team): void {
    if (this.game || this.open) return;
    const half = this.seats.length / 2; if ((c.seat < half ? 0 : 1) === team) return;
    for (let i = team * half; i < (team + 1) * half; i++) {
      const free = this.seats[i]; if (free.human) continue;
      this.seats[i] = this.seats[c.seat]; this.seats[c.seat] = free; this.seats[i].ready = false; c.seat = i; this.#changed = this.#hub.now;
      this.#announce(); return;
    }
  }

  say(c: Client, m: (typeof QUICK_MESSAGES)[number]): void { this.#all({ t: 'msg', from: this.seats[c.seat].name, m }); }

  /** Départ volontaire : la place est rendue tout de suite. */
  leave(c: Client): void { this.#vacate(c.seat); c.room = null; c.seat = -1; this.#announce(); this.#startIfReady(); }

  lost(c: Client): void {
    const s = this.seats[c.seat];
    if (s.client !== c) return;
    s.client = null; s.lostAt = this.#hub.now;
    this.game?.release(c.seat, false);
    this.#announce();
  }

  #vacate(i: number): void {
    const s = this.seats[i];
    s.human = false; s.client = null; s.token = ''; s.ready = false; s.name = '';
    this.game?.release(i, true);
  }

  #names(): string[] { return this.seats.map((s, i) => s.name || `Bot ${i + 1}`); }

  #all(m: ServerMessage): void { for (const s of this.seats) s.client?.send(m); }

  #announce(): void {
    const half = this.seats.length / 2; const names = this.#names();
    const players = this.seats.map((s, i) => ({ name: names[i], team: (i < half ? 0 : 1) as Team, bot: !s.human || !s.client, ready: s.ready || !s.human }));
    this.seats.forEach((s, you) => s.client?.send({ t: 'room', code: this.open ? null : this.code, you, playing: this.game !== null, players }));
  }

  #start(): void {
    const o = this.#hub.options;
    this.game = new Arbiter(
      { mode: this.mode, ...(o.pointsToWin ? { pointsToWin: o.pointsToWin } : {}) },
      this.seats.map((s) => s.human), o.botLevel ?? 'warrior', o.seed?.() ?? randomInt(2 ** 31),
    );
    this.seats.forEach((s, i) => { s.ready = false; if (s.human && !s.client) this.game!.release(i, false); });
    this.#next = this.#hub.now; this.#overAt = 0; this.#games++; this.#end = null;
    for (let i = 0; i < this.seats.length; i++) this.#startFor(i);
    this.#announce();
  }

  #startFor(i: number): void {
    const c = this.seats[i].client; const g = this.game!;
    c?.send({ t: 'start', game: this.#games, seat: i, config: g.match.config, names: this.#names() });
    c?.link.send(g.snapshot());
  }

  /** Renvoie faux quand le salon doit disparaître. */
  update(now: number): boolean {
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      if (s.human && !s.client && now - s.lostAt > (this.#hub.options.resumeMs ?? RESUME_MS)) { this.#vacate(i); this.#announce(); this.#startIfReady(); }
    }
    if (this.humans === 0) return false;
    const g = this.game;
    if (!g) {
      if (now - this.#changed > IDLE_ROOM_MS) { for (const s of this.seats) { const c = s.client; if (c) { c.room = null; c.fail('idle'); } } return false; }
      if (this.open && now - this.#changed > (this.#hub.options.quickWaitMs ?? QUICK_WAIT_MS) && this.seats.some((s) => s.client)) this.#start();
      return true;
    }
    // Processus endormi : on ne rattrape pas plus d'un quart de seconde.
    if (now - this.#next > 250) this.#next = now - 250;
    while (this.#next <= now) {
      this.#next += STEP_MS;
      g.step(this.#out);
      if (g.snapshotDue) this.#broadcast(g);
    }
    if (g.confirmed.over && !this.#overAt) {
      this.#overAt = now;
      const over: MatchEvent = { type: 'over', tick: g.final, winner: g.confirmed.winner! };
      this.#end = { event: JSON.stringify({ t: 'ev', e: [over] } satisfies ServerMessage), image: g.snapshot() };
    }
    if (this.#overAt && now - this.#overAt > REMATCH_MS) {
      this.#broadcast(g); g.dispose(); this.game = null; this.#changed = now; this.#announce();
    }
    return true;
  }

  #broadcast(g: Arbiter): void {
    const image = g.snapshot(); this.sent += image.byteLength;
    const events = this.#out.length > 0 ? JSON.stringify({ t: 'ev', e: this.#out } satisfies ServerMessage, short) : null;
    this.#out.length = 0;
    if (events) this.sent += events.length;
    for (const s of this.seats) {
      const l = s.client?.link;
      if (!l) continue;
      if (events) l.send(events);
      if (l.backlog < MAX_BACKLOG) l.send(image);
    }
  }

  dispose(): void { this.game?.dispose(); this.game = null; }
}

const short = (_: string, v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);

/** Tous les salons. Ne connaît ni sockets ni horloge : `update` donne l'heure. */
export class Hub {
  readonly options: HubOptions;
  readonly rooms = new Map<string, Room>();
  readonly clients = new Set<Client>();
  now = 0;

  constructor(options: HubOptions = {}, now = 0) { this.options = options; this.now = now; }

  connect(link: Link): Client { const c = new Client(this, link, this.now); this.clients.add(c); return c; }

  get playing(): boolean { for (const r of this.rooms.values()) if (r.game) return true; return false; }

  update(now: number): void {
    this.now = now;
    for (const [code, r] of this.rooms) if (!r.update(now)) { r.dispose(); this.rooms.delete(code); }
    for (const c of this.clients) if (!c.room && now - c.since > IDLE_LINK_MS) c.fail('idle');
  }

  open(mode: ModeName, isPublic: boolean): Room | null {
    if (this.rooms.size >= (this.options.maxRooms ?? 100)) return null;
    let code = '';
    do { code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(''); } while (this.rooms.has(code));
    const r = new Room(this, code, mode, isPublic);
    this.rooms.set(code, r);
    return r;
  }

  find(code: string): Room | null {
    const r = this.rooms.get(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
    return r && !r.open ? r : null;
  }

  publicRoom(): Room | null {
    for (const r of this.rooms.values()) if (r.open && r.joinable) return r;
    return this.open('quick', true);
  }

  resume(c: Client, token: string): boolean {
    if (token.length !== 32) return false;
    for (const r of this.rooms.values()) {
      const i = r.seats.findIndex((s) => s.human && s.token === token);
      if (i >= 0) { r.resume(c, i); return true; }
    }
    return false;
  }
}
