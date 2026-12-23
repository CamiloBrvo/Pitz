/** Protocole partagé par le serveur et le client. Aucune dépendance à Node ni au DOM. */
import type { Action, MatchConfig, MatchEvent, MatchState, ModeName, Phase, PlayerInput, Shot, StrikeKind, Team } from '@pitz/game-core';

export const PROTOCOL = 4;
export const PORT = 5185;
/** Une image d'état tous les deux pas : 30 Hz. */
export const SNAPSHOT_EVERY = 2;
/** Commandes acceptées en avance sur le serveur, en pas. */
export const MAX_AHEAD = 45;
/** Une commande arrivée en retard est rejugée à son propre pas dans cette limite (250 ms). */
export const REWIND_TICKS = 15;
export const MAX_BATCH = 20;
export const RESUME_MS = 30_000;
const SHOTS: readonly Shot[] = ['flat', 'high', 'soft'];
/** Commandes déjà reçues pour les pas à venir, relayées aux autres joueurs. */
const RELAY = 6;

export const MODES: readonly ModeName[] = ['normal', 'quick', 'duel'];
export const QUICK_MESSAGES = ['hello', 'wellPlayed', 'thanks', 'sorry', 'mine', 'yours'] as const;
export type QuickMessage = (typeof QUICK_MESSAGES)[number];

export type ErrorCode =
  | 'badName' | 'roomNotFound' | 'roomFull' | 'matchRunning' | 'serverFull' | 'tooManyConnections' | 'version' | 'badMessage'
  | 'rateLimited' | 'expired' | 'idle' | 'replaced' | 'unreachable' | 'connectionLost';

export interface SeatInfo { name: string; team: Team; bot: boolean; ready: boolean }

export type ClientMessage =
  | { t: 'host'; v: number; name: string; mode: ModeName }
  | { t: 'join'; v: number; name: string; code: string }
  | { t: 'quick'; v: number; name: string }
  | { t: 'resume'; v: number; token: string }
  | { t: 'ready'; value: boolean }
  | { t: 'team'; team: Team }
  | { t: 'msg'; m: QuickMessage }
  | { t: 'leave' };

export type ServerMessage =
  | { t: 'seat'; token: string }
  | { t: 'room'; code: string | null; you: number; playing: boolean; players: SeatInfo[] }
  /** `game` change à chaque partie : au retour d'une coupure, le client sait s'il reprend la même. */
  | { t: 'start'; game: number; seat: number; config: MatchConfig; names: string[] }
  | { t: 'ev'; e: MatchEvent[] }
  | { t: 'msg'; from: string; m: QuickMessage }
  | { t: 'err'; code: ErrorCode };

export const BIN_INPUT = 1;
export const BIN_PING = 2;
export const BIN_SNAPSHOT = 3;

// --- Commandes : 5 octets ------------------------------------------------

const TAU = Math.PI * 2;
export const INPUT_BYTES = 5;

export const newInput = (): PlayerInput =>
  ({ tick: 0, moveX: 0, moveZ: 0, aimYaw: 0, strike: false, dive: false, sprint: false, callBall: false, shot: 'flat' });

export function copyInput(d: PlayerInput, s: Readonly<PlayerInput>): void {
  d.tick = s.tick; d.moveX = s.moveX; d.moveZ = s.moveZ; d.aimYaw = s.aimYaw;
  d.strike = s.strike; d.dive = s.dive; d.sprint = s.sprint; d.callBall = s.callBall; d.shot = s.shot;
}

export const sameInput = (a: Readonly<PlayerInput>, b: Readonly<PlayerInput>): boolean =>
  a.moveX === b.moveX && a.moveZ === b.moveZ && a.aimYaw === b.aimYaw && a.strike === b.strike
  && a.dive === b.dive && a.sprint === b.sprint && a.callBall === b.callBall && a.shot === b.shot;

const axis = (v: number): number => (Number.isFinite(v) ? Math.round(Math.max(-1, Math.min(1, v)) * 127) : 0);
const angle = (a: number): number => (Number.isFinite(a) ? Math.round((Math.atan2(Math.sin(a), Math.cos(a)) / TAU) * 65535) : 0);

function putInput(v: DataView, o: number, i: Readonly<PlayerInput>): number {
  v.setUint8(o, (i.strike ? 1 : 0) | (i.dive ? 2 : 0) | (i.sprint ? 4 : 0) | (i.callBall ? 8 : 0) | (SHOTS.indexOf(i.shot) << 4));
  v.setInt8(o + 1, axis(i.moveX)); v.setInt8(o + 2, axis(i.moveZ)); v.setInt16(o + 3, angle(i.aimYaw));
  return o + INPUT_BYTES;
}

function getInput(v: DataView, o: number, i: PlayerInput): number {
  const f = v.getUint8(o);
  i.strike = (f & 1) !== 0; i.dive = (f & 2) !== 0; i.sprint = (f & 4) !== 0; i.callBall = (f & 8) !== 0; i.shot = SHOTS[(f >> 4) & 3] ?? 'flat';
  i.moveX = Math.max(-127, v.getInt8(o + 1)) / 127; i.moveZ = Math.max(-127, v.getInt8(o + 2)) / 127;
  i.aimYaw = (v.getInt16(o + 3) / 65535) * TAU;
  return o + INPUT_BYTES;
}

const scratch = new DataView(new ArrayBuffer(INPUT_BYTES));
/** Arrondit la commande comme le fera le réseau : client et serveur simulent la même. */
export function quantize(i: PlayerInput): void { putInput(scratch, 0, i); getInput(scratch, 0, i); }

/** Message de commandes consécutives : type, premier pas, puis 5 octets par pas. */
export class InputBatch {
  readonly #bytes = new Uint8Array(5 + MAX_BATCH * INPUT_BYTES);
  readonly #view = new DataView(this.#bytes.buffer);
  count = 0;
  add(i: Readonly<PlayerInput>): void {
    if (this.count === 0) { this.#view.setUint8(0, BIN_INPUT); this.#view.setUint32(1, i.tick); }
    putInput(this.#view, 5 + this.count++ * INPUT_BYTES, i);
  }
  get full(): boolean { return this.count >= MAX_BATCH; }
  take(): Uint8Array<ArrayBuffer> { const b = this.#bytes.slice(0, 5 + this.count * INPUT_BYTES); this.count = 0; return b; }
}

/** Appelle `use` pour chaque commande. Renvoie faux si le message est mal formé. */
export function readInputs(v: DataView, out: PlayerInput, use: (i: PlayerInput) => void): boolean {
  const n = (v.byteLength - 5) / INPUT_BYTES;
  if (!Number.isInteger(n) || n < 1 || n > MAX_BATCH) return false;
  const first = v.getUint32(1);
  for (let k = 0; k < n; k++) {
    if (v.getUint8(5 + k * INPUT_BYTES) > 47) return false;
  }
  for (let k = 0; k < n; k++) { getInput(v, 5 + k * INPUT_BYTES, out); out.tick = first + k; use(out); }
  return true;
}

export function pingMessage(time: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(9); const v = new DataView(b.buffer);
  v.setUint8(0, BIN_PING); v.setFloat64(1, time);
  return b;
}

// --- État ----------------------------------------------------------------

/** Copie en place, sans allocation, d'un état de même forme. */
export function copyState<T extends object>(d: T, s: Readonly<T>): void {
  for (const k in s) {
    const v = s[k];
    if (typeof v === 'object' && v !== null) copyState(d[k] as object, v);
    else d[k] = v;
  }
}

const PHASES: readonly Phase[] = ['serve', 'rally', 'pause', 'over'];
const ACTIONS: readonly Action[] = ['idle', 'charge', 'swing', 'strike', 'whiff', 'dive', 'getUp', 'body'];
const KINDS: readonly StrikeKind[] = ['normal', 'low', 'jump', 'dive', 'elbow', 'shoulder'];
const NEVER = 0xffff;

/** Ce que le serveur garantit définitif, même si une commande en retard fait rejuger les derniers pas. */
export interface Confirmed { score: [number, number]; over: boolean; winner: Team | null }

const team3 = (t: Team | null): number => (t === null ? 2 : t);
const untrio = (n: number): Team | null => (n === 2 ? null : (n as Team));

export class SnapshotWriter {
  readonly #bytes = new Uint8Array(640);
  readonly #v = new DataView(this.#bytes.buffer);
  #o = 0;
  #tick = 0;

  #u8(n: number): void { this.#v.setUint8(this.#o++, Math.max(0, Math.min(255, n))); }
  #u16(n: number): void { this.#v.setUint16(this.#o, Math.max(0, Math.min(NEVER, n))); this.#o += 2; }
  #u32(n: number): void { this.#v.setUint32(this.#o, n); this.#o += 4; }
  #f(n: number): void { this.#v.setFloat32(this.#o, n); this.#o += 4; }
  #ago(t: number): void { this.#u16(this.#tick - t); }

  /** `input(p, t)` : commande du joueur p au pas t, ou null si elle n'est pas encore connue. */
  write(s: Readonly<MatchState>, c: Readonly<Confirmed>, input: (p: number, t: number) => Readonly<PlayerInput> | null): Uint8Array<ArrayBuffer> {
    this.#o = 0; this.#tick = s.tick;
    this.#u8(BIN_SNAPSHOT); this.#u32(s.tick);
    this.#u8(PHASES.indexOf(s.phase) | (s.golden ? 4 : 0) | (s.tossed ? 8 : 0) | (s.lastTouchHip ? 16 : 0) | (s.direct ? 32 : 0) | (s.half << 6) | (s.serving << 7));
    this.#u8(team3(s.winner) | (team3(s.lastTouchTeam) << 2) | (team3(c.winner) << 4) | (c.over ? 64 : 0) | (s.tossHeld ? 128 : 0));
    this.#ago(s.phaseTick); this.#u8(s.score[0]); this.#u8(s.score[1]); this.#u8(c.score[0]); this.#u8(c.score[1]);
    this.#u32(s.clockTicks); this.#u8(s.server); this.#u8(s.serveCount[0]); this.#u8(s.serveCount[1]);
    this.#u8((s.touches & 127) | (s.setUp ? 128 : 0)); this.#u8(s.bounces); this.#u8(s.lastTouchPlayer + 1); this.#ago(s.lastTouchTick); this.#ago(s.lastBounceTick);
    this.#u8(s.stillTicks); this.#u16(s.contacts); this.#u16(s.rallyTouches); this.#u32(s.rng.s >>> 0);
    const b = s.ball;
    this.#f(b.x); this.#f(b.y); this.#f(b.z); this.#f(b.vx); this.#f(b.vy); this.#f(b.vz); this.#f(b.wx); this.#f(b.wy); this.#f(b.wz);
    this.#u8(s.players.length);
    for (const p of s.players) {
      const dive = p.action === 'dive';
      this.#u8(ACTIONS.indexOf(p.action) | (p.side > 0 ? 32 : 0) | (p.strikeHeld ? 64 : 0) | (p.diveHeld ? 128 : 0));
      this.#u8((p.charge !== 0 ? 1 : 0) | (SHOTS.indexOf(p.shot) << 1) | (KINDS.indexOf(p.kind) << 3));
      this.#u8(p.lock); this.#u8(p.calling);
      this.#f(p.x); this.#f(p.z); this.#f(p.vx); this.#f(p.vz); this.#f(p.yaw); this.#f(p.stamina);
      this.#f(p.prevDist); this.#f(p.closestDist);
      this.#ago(p.actionTick); this.#ago(p.swingTick); this.#ago(p.closestTick);
      if (dive) { this.#f(p.diveX); this.#f(p.diveZ); }
      if (p.charge !== 0) this.#f(p.charge);
      const at = this.#o++; let n = 0;
      for (; n < RELAY; n++) {
        const i = input(p.id, s.tick + n);
        if (!i) break;
        this.#o = putInput(this.#v, this.#o, i);
      }
      this.#v.setUint8(at, n);
    }
    return this.#bytes.slice(0, this.#o);
  }
}

/** Dernière image reçue. Les objets sont réutilisés d'une image à l'autre. */
export class SnapshotReader {
  readonly state: MatchState;
  readonly confirmed: Confirmed = { score: [0, 0], over: false, winner: null };
  /** relay[p][n] : commande du joueur p au pas state.tick + n. */
  readonly relay: PlayerInput[][];
  readonly relayCount: number[];

  constructor(shape: MatchState) {
    this.state = structuredClone(shape);
    this.relay = shape.players.map(() => Array.from({ length: RELAY }, newInput));
    this.relayCount = shape.players.map(() => 0);
  }

  read(v: DataView): void {
    const s = this.state; let o = 1;
    const u8 = (): number => v.getUint8(o++);
    const u16 = (): number => { o += 2; return v.getUint16(o - 2); };
    const f = (): number => { o += 4; return v.getFloat32(o - 4); };
    const tick = v.getUint32(o); o += 4; s.tick = tick;
    const ago = (): number => { const n = u16(); return n === NEVER ? -999 : tick - n; };
    let k = u8();
    s.phase = PHASES[k & 3]; s.golden = (k & 4) !== 0; s.tossed = (k & 8) !== 0; s.lastTouchHip = (k & 16) !== 0;
    s.direct = (k & 32) !== 0; s.half = ((k >> 6) & 1) as Team; s.serving = (k >> 7) as Team;
    k = u8();
    const c = this.confirmed;
    s.winner = untrio(k & 3); s.lastTouchTeam = untrio((k >> 2) & 3); c.winner = untrio((k >> 4) & 3); c.over = (k & 64) !== 0; s.tossHeld = (k & 128) !== 0;
    s.phaseTick = ago(); s.score[0] = u8(); s.score[1] = u8(); c.score[0] = u8(); c.score[1] = u8();
    s.clockTicks = v.getUint32(o); o += 4;
    s.server = u8(); s.serveCount[0] = u8(); s.serveCount[1] = u8();
    k = u8(); s.touches = k & 127; s.setUp = k > 127; s.bounces = u8(); s.lastTouchPlayer = u8() - 1; s.lastTouchTick = ago(); s.lastBounceTick = ago();
    s.stillTicks = u8(); s.contacts = u16(); s.rallyTouches = u16(); s.rng.s = v.getInt32(o); o += 4;
    const b = s.ball;
    b.x = f(); b.y = f(); b.z = f(); b.vx = f(); b.vy = f(); b.vz = f(); b.wx = f(); b.wy = f(); b.wz = f();
    if (u8() !== s.players.length) throw new Error('image illisible');
    for (const p of s.players) {
      k = u8();
      p.action = ACTIONS[k & 7]; p.side = k & 32 ? 1 : -1; p.strikeHeld = (k & 64) !== 0; p.diveHeld = (k & 128) !== 0;
      k = u8(); const charged = (k & 1) !== 0; p.shot = SHOTS[(k >> 1) & 3]; p.kind = KINDS[k >> 3];
      p.lock = u8(); p.calling = u8();
      p.x = f(); p.z = f(); p.vx = f(); p.vz = f(); p.yaw = f(); p.stamina = f(); p.prevDist = f(); p.closestDist = f();
      p.actionTick = ago(); p.swingTick = ago(); p.closestTick = ago();
      if (p.action === 'dive') { p.diveX = f(); p.diveZ = f(); }
      p.charge = charged ? f() : 0;
      const n = u8(); this.relayCount[p.id] = n;
      for (let i = 0; i < n; i++) { const r = this.relay[p.id][i]; o = getInput(v, o, r); r.tick = tick + i; }
    }
  }
}
