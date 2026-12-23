import { initPhysics, type ModeName, type Team } from '@pitz/game-core';
import {
  BIN_PING, BIN_SNAPSHOT, PORT, PROTOCOL, RESUME_MS, pingMessage,
  type ClientMessage, type ErrorCode, type QuickMessage, type ServerMessage,
} from '../../../server/src/protocol.ts';
import type { GameSession } from '../app/contracts.ts';
import { NetSession } from './session.ts';

export interface Lobby {
  readonly status: 'idle' | 'connecting' | 'waiting' | 'playing' | 'error';
  readonly code: string | null;
  readonly players: readonly { name: string; team: 0 | 1; you: boolean; bot: boolean; ready: boolean }[];
  /** Aller-retour en ms. */
  readonly ping: number;
  /** Code stable à traduire : voir `ErrorCode`. */
  readonly error: string | null;
  onChange: (() => void) | null;
  onMatch: ((session: GameSession) => void) | null;
  onMessage: ((from: string, message: QuickMessage) => void) | null;
  host(name: string, mode: ModeName): void;
  join(code: string, name: string): void;
  quick(name: string): void;
  ready(value: boolean): void;
  /** Demande à changer de camp ; sans effet s'il est plein. */
  team(team: 0 | 1): void;
  send(message: QuickMessage): void;
  leave(): void;
}

/** La partie de WebSocket utilisée ici. */
export interface Socket {
  binaryType: string;
  onopen: ((e: never) => void) | null;
  onclose: ((e: never) => void) | null;
  onerror: ((e: never) => void) | null;
  onmessage: ((e: MessageEvent) => void) | null;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(): void;
}
/** Horloge et réseau, remplaçables dans les tests. */
export interface Env {
  now(): number;
  open(url: string): Socket;
  /** Renvoie de quoi annuler. */
  after(ms: number, run: () => void): () => void;
}

const BROWSER: Env = {
  now: () => performance.now(),
  open: (url) => new WebSocket(url) as unknown as Socket,
  after: (ms, run) => { const id = setTimeout(run, ms); return () => clearTimeout(id); },
};
const PING_MS = 500;
const RETRY_MS = 1000;
const CONNECT_MS = 6000;
/** Refus passagers : la place est encore réservée, on la redemande. */
const TRANSIENT: readonly ErrorCode[] = ['rateLimited', 'tooManyConnections'];

export class NetLobby implements Lobby {
  status: Lobby['status'] = 'idle';
  code: string | null = null;
  players: Lobby['players'] = [];
  ping = 0;
  error: string | null = null;
  onChange: (() => void) | null = null;
  onMatch: ((session: GameSession) => void) | null = null;
  onMessage: ((from: string, message: QuickMessage) => void) | null = null;
  session: NetSession | null = null;

  readonly #url: string;
  readonly #env: Env;
  #socket: Socket | null = null;
  #token: string | null = null;
  #lostAt = 0;
  readonly #rtts: number[] = [];
  #cancelPing: (() => void) | null = null;
  #cancelRetry: (() => void) | null = null;
  #physics = false;
  #waiting: (() => void)[] = [];
  /** Numéro de la partie en cours dans ce salon. */
  #game = -1;
  /** Session créée, en attente de sa première image. */
  #fresh = false;

  constructor(url: string, env: Env = BROWSER) {
    this.#url = url; this.#env = env;
    void initPhysics().then(() => { this.#physics = true; for (const f of this.#waiting.splice(0)) f(); });
  }

  host(name: string, mode: ModeName): void { this.#enter({ t: 'host', v: PROTOCOL, name, mode }); }
  join(code: string, name: string): void { this.#enter({ t: 'join', v: PROTOCOL, name, code: code.trim().slice(0, 16) }); }
  quick(name: string): void { this.#enter({ t: 'quick', v: PROTOCOL, name }); }
  ready(value: boolean): void { this.#send({ t: 'ready', value }); }
  team(team: 0 | 1): void { this.#send({ t: 'team', team }); }
  send(message: QuickMessage): void { this.#send({ t: 'msg', m: message }); }

  leave(): void {
    this.#send({ t: 'leave' });
    this.#reset();
    this.status = 'idle'; this.error = null; this.onChange?.();
  }

  #enter(first: ClientMessage): void {
    this.#reset();
    this.status = 'connecting'; this.error = null;
    this.#connect(first);
    this.onChange?.();
  }

  #reset(): void {
    this.#token = null; this.code = null; this.players = []; this.session = null; this.#fresh = false; this.#waiting.length = 0;
    this.#cancelRetry?.(); this.#cancelRetry = null; this.#lostAt = 0;
    this.#drop();
  }

  #drop(): void {
    this.#cancelPing?.(); this.#cancelPing = null; this.#rtts.length = 0;
    const s = this.#socket; this.#socket = null;
    if (s) { s.onopen = s.onclose = s.onerror = s.onmessage = null; s.close(); }
  }

  #fail(code: ErrorCode): void {
    this.#reset();
    this.status = 'error'; this.error = code; this.onChange?.();
  }

  #connect(first: ClientMessage): void {
    this.#drop();
    let socket: Socket;
    try { socket = this.#env.open(this.#url); } catch { this.#fail('unreachable'); return; }
    this.#socket = socket; socket.binaryType = 'arraybuffer';
    const giveUp = this.#env.after(CONNECT_MS, () => { if (this.#socket === socket) this.#closed(); });
    socket.onopen = () => { giveUp(); socket.send(JSON.stringify(first)); this.#beat(); };
    socket.onmessage = (e) => this.#receive(e.data as string | ArrayBuffer);
    socket.onclose = () => { giveUp(); this.#closed(); };
  }

  #beat(): void {
    if (!this.#socket) return;
    this.#raw(pingMessage(this.#env.now()));
    // Les premières mesures arrivent vite, pour caler l'heure avant le service.
    this.#cancelPing = this.#env.after(this.#rtts.length < 6 ? 80 : PING_MS, () => this.#beat());
  }

  #closed(): void {
    this.#drop();
    if (!this.#token) { this.#fail('unreachable'); return; }
    const now = this.#env.now();
    this.#lostAt ||= now;
    if (now - this.#lostAt > RESUME_MS) { this.#fail('connectionLost'); return; }
    this.status = 'connecting';
    this.#cancelRetry?.();
    this.#cancelRetry = this.#env.after(RETRY_MS, () => { this.#cancelRetry = null; this.#connect({ t: 'resume', v: PROTOCOL, token: this.#token! }); });
    this.onChange?.();
  }

  #send(m: ClientMessage): void { this.#raw(JSON.stringify(m)); }
  #raw(data: string | Uint8Array<ArrayBuffer>): void {
    try { this.#socket?.send(data); } catch { /* pas encore ouverte, ou déjà fermée */ }
  }

  #receive(data: string | ArrayBuffer): void {
    if (typeof data === 'string') { this.#control(JSON.parse(data) as ServerMessage); return; }
    const v = new DataView(data); const type = v.getUint8(0);
    if (type === BIN_PING) {
      const rtts = this.#rtts; rtts.push(this.#env.now() - v.getFloat64(1));
      if (rtts.length > 10) rtts.shift();
      this.ping = Math.round(rtts[rtts.length - 1]);
    } else if (type === BIN_SNAPSHOT) this.#later(() => {
      const s = this.session;
      if (!s) return;
      s.receive(v);
      if (this.#fresh) { this.#fresh = false; this.onMatch?.(s); }
    });
  }

  /** L'ordre des messages est gardé même si la physique charge encore. */
  #later(run: () => void): void { if (this.#physics) run(); else this.#waiting.push(run); }

  #control(m: ServerMessage): void {
    switch (m.t) {
      case 'seat': this.#token = m.token; break;
      case 'room':
        this.#lostAt = 0; this.code = m.code; this.status = m.playing ? 'playing' : 'waiting';
        this.players = m.players.map((p, i) => ({ ...p, you: i === m.you }));
        if (!m.playing) this.session = null;
        this.onChange?.();
        break;
      case 'start': this.#later(() => {
        if (this.session && this.#game === m.game && this.session.localId === m.seat) { this.session.names = m.names; this.session.resync(); return; }
        // Partie relancée pendant la coupure : l'ancienne session ne sert plus.
        this.#game = m.game; const lobby = this;
        this.session = new NetSession({
          now: () => lobby.#env.now(),
          get rtt() { return lobby.#rtts.length > 0 ? Math.min(...lobby.#rtts) : 100; },
          send: (d) => lobby.#raw(d),
        }, m.config, m.seat, m.names);
        this.#fresh = true;
      }); break;
      case 'ev': this.#later(() => this.session?.confirm(m.e)); break;
      case 'msg': this.onMessage?.(m.from, m.m); break;
      case 'err': if (this.#token && TRANSIENT.includes(m.code)) this.#closed(); else this.#fail(m.code); break;
    }
  }
}

export type { QuickMessage, ErrorCode, Team };

export function defaultUrl(page: { protocol: string; hostname: string; host: string; port: string; search: string }): string {
  const chosen = new URLSearchParams(page.search).get('server');
  if (chosen && /^wss?:\/\//.test(chosen)) return chosen;
  const scheme = page.protocol === 'https:' ? 'wss' : 'ws';
  // 5180 et 5181 sont les ports de Vite : le serveur de jeu est à côté.
  return page.port === '5180' || page.port === '5181' ? `${scheme}://${page.hostname}:${PORT}` : `${scheme}://${page.host}`;
}
