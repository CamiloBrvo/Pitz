import { DT, Match, PHYSICS, PLAYERS, type MatchConfig, type MatchEvent, type MatchState, type PlayerInput, type PlayerState } from '@pitz/game-core';
import { InputBatch, SnapshotReader, copyInput, copyState, newInput, quantize } from '../../../server/src/protocol.ts';
import type { GameSession } from '../app/contracts.ts';

const RING = 256;
const S = PLAYERS.strike;
/** Part d'une correction qui reste après un pas : 7 % au bout de 120 ms. */
const EASE = Math.exp(-DT / 0.045);
const BALL_SNAP = 3;
const PLAYER_SNAP = 1.5;
/** Au-delà, l'heure est corrigée d'un coup. */
const JUMP_TICKS = 20;
/** Sans nouvelle du serveur, la simulation s'arrête après une seconde. */
const MAX_BLIND = 60;

interface Emitted { type: string; who: number; tick: number; sure: boolean }
interface Shift { x: number; z: number; yaw: number }

/** Ce que la session demande à la connexion. */
export interface Wire {
  now(): number;
  /** Aller-retour le plus court mesuré récemment, en ms. */
  readonly rtt: number;
  send(data: Uint8Array<ArrayBuffer>): void;
}

const who = (e: MatchEvent): number => (e.type === 'surface' ? e.index : 'player' in e ? e.player : -1);
const near = (e: MatchEvent): number => (e.type === 'bounce' || e.type === 'surface' ? 10 : 20);
type Official = Extract<MatchEvent, { type: 'point' | 'over' | 'replay' }>;
const official = (e: MatchEvent): e is Official => e.type === 'point' || e.type === 'over' || e.type === 'replay';
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Partie en ligne. Le client simule en avance sur le serveur, pour que ses commandes y arrivent avant leur pas.
 * À chaque image reçue, il repart de l'état du serveur et rejoue jusqu'au présent.
 * `#sim` est la simulation ; `match` en est la copie affichée, où score et fin viennent du serveur.
 */
export class NetSession implements GameSession {
  readonly match: Match;
  readonly localId: number;
  readonly online = true;
  /** Toujours nul : le décalage est déjà dans la balle affichée, sinon l'interpolation de l'affichage sauterait d'un pas. */
  readonly ballOffset = { x: 0, y: 0, z: 0 };
  names: readonly string[];
  paused = false;
  timeScale = 1;
  /** Suppose que les autres relâchent au bon moment. Coupé seulement pour mesurer ce que cela apporte. */
  static anticipate = true;
  /** Mesure : écart de la balle à chaque image reçue, en mètres. */
  onCorrection: ((meters: number) => void) | null = null;
  /** Pas simulés en avance sur la dernière image. */
  get ahead(): number { return this.#sim.state.tick - this.#lastTick; }

  readonly #sim: Match;
  readonly #wire: Wire;
  readonly #reader: SnapshotReader;
  readonly #batch = new InputBatch();
  readonly #pending: PlayerInput[] = Array.from({ length: RING }, newInput);
  readonly #inputs: PlayerInput[];
  readonly #shifts: Shift[];
  /** Écart entre la balle affichée et la balle simulée, qui se résorbe. */
  readonly #ballShift = { x: 0, y: 0, z: 0 };
  readonly #emitted: Emitted[] = Array.from({ length: 64 }, () => ({ type: '', who: -1, tick: -999, sure: true }));
  readonly #out: MatchEvent[] = [];
  /** Événements découverts en rejouant ou confirmés : livrés avec le prochain pas. */
  readonly #late: MatchEvent[] = [];
  readonly #sure: MatchEvent[] = [];
  readonly #read = newInput();
  #slot = 0;
  #image: DataView | null = null;
  #lastTick = 0;
  #acc = 0;
  /** Meilleur « pas du serveur moins heure locale » observé : celui des images les moins retardées. */
  #clock = NaN;
  #jitter = 1;
  #started = false;
  #gone = false;
  /** La fin n'est annoncée qu'une fois, même si le serveur la répète après une coupure. */
  #ended = false;

  constructor(wire: Wire, config: MatchConfig, localId: number, names: readonly string[]) {
    this.#wire = wire; this.localId = localId; this.names = names;
    this.#sim = new Match(config, 1); this.match = new Match(config, 1);
    this.#reader = new SnapshotReader(this.#sim.state);
    this.#inputs = this.#sim.state.players.map(newInput);
    this.#shifts = this.#sim.state.players.map(() => ({ x: 0, z: 0, yaw: 0 }));
  }

  get alpha(): number { return Math.min(1, this.#acc); }

  dispose(): void {
    if (this.#gone) return;
    this.#gone = true; this.#sim.dispose(); this.match.dispose();
  }

  // --- Réception : rien n'est appliqué avant le prochain `advance` -------

  receive(image: DataView): void {
    const tick = image.getUint32(1);
    const sample = tick - this.#wire.now() / 1000 / DT;
    if (Number.isNaN(this.#clock) || Math.abs(sample - this.#clock) > 120) this.#clock = sample;
    else {
      this.#jitter += (Math.min(12, Math.max(0, this.#clock - sample)) - this.#jitter) * 0.03;
      this.#clock = sample > this.#clock ? sample : this.#clock + (sample - this.#clock) * 0.004;
    }
    this.#image = image;
    if (!this.#started) this.#begin();
  }

  confirm(events: readonly MatchEvent[]): void {
    this.#sure.push(...events);
    if (this.#sure.length > 64) this.#sure.splice(0, this.#sure.length - 64);
  }

  /** Reprise après une coupure : l'heure est réapprise. */
  resync(): void { this.#clock = NaN; this.#jitter = 1; this.#batch.count = 0; }

  #begin(): void {
    this.#started = true;
    this.#reader.read(this.#image!); this.#image = null;
    this.#sim.restore(this.#reader.state); this.#lastTick = this.#reader.state.tick;
    this.#show();
  }

  // --- Temps -------------------------------------------------------------

  /** Pas à simuler maintenant pour que la commande atteigne le serveur juste avant son pas. */
  #target(): number {
    const margin = Math.min(5, 1.5 + this.#jitter);
    return this.#clock + (this.#wire.now() + this.#wire.rtt) / 1000 / DT + margin;
  }

  advance(dt: number, read: (out: PlayerInput) => void, onEvents: (events: readonly MatchEvent[]) => void): void {
    // Au retour d'une coupure, l'heure du serveur est inconnue jusqu'à la première image : calculer sans elle bloquerait tout.
    if (this.#gone || !this.#started || Number.isNaN(this.#clock) || !Number.isFinite(dt)) return;
    const sim = this.#sim;
    let gap = this.#target() - (sim.state.tick + this.#acc);
    if (Math.abs(gap) > JUMP_TICKS && this.#image) { this.#reconcile(Math.floor(this.#target())); this.#acc = 0; gap = 0; }
    else if (this.#image) this.#reconcile(sim.state.tick);
    for (const e of this.#sure) if (this.#fresh(e, true)) this.#late.push(e);
    this.#sure.length = 0;

    // L'heure est rattrapée en douceur : 5 % plus vite ou plus lentement au plus.
    this.#acc += (dt / DT) * (1 + Math.max(-0.05, Math.min(0.05, gap * 0.03)));
    if (this.#acc > 12) this.#acc = 12;
    while (this.#acc >= 1) {
      if (this.ahead >= MAX_BLIND) { this.#acc = 0; break; }
      this.#acc--;
      this.#step(read);
      onEvents(this.#out);
      // La fin du match peut faire fermer la partie par l'application.
      if (this.#gone) return;
    }
    if (this.#batch.count > 0) this.#wire.send(this.#batch.take());
  }

  #step(read: (out: PlayerInput) => void): void {
    const tick = this.#sim.state.tick + 1; const i = this.#read;
    i.tick = tick; i.moveX = i.moveZ = 0; i.strike = i.dive = i.sprint = i.callBall = false;
    i.aimYaw = this.#pending[(tick - 1) % RING].aimYaw;
    if (!this.paused) read(i);
    i.tick = tick; quantize(i);
    copyInput(this.#pending[tick % RING], i);
    this.#batch.add(i);
    if (this.#batch.full) this.#wire.send(this.#batch.take());
    this.#out.length = 0;
    this.#out.push(...this.#late); this.#late.length = 0;
    this.#simulate(tick, this.#out);
    this.#ease();
    this.#show();
  }

  // --- Prédiction --------------------------------------------------------

  #simulate(tick: number, out: MatchEvent[]): void {
    const r = this.#reader; const ago = tick - r.state.tick;
    for (let p = 0; p < this.#inputs.length; p++) {
      const o = this.#inputs[p];
      if (p === this.localId) { copyInput(o, this.#pending[tick % RING]); continue; }
      const n = r.relayCount[p];
      if (n === 0) continue;
      copyInput(o, r.relay[p][Math.min(ago, n - 1)]);
      if (ago >= n) this.#guess(this.#sim.state.players[p], o);
      o.tick = tick;
    }
    this.#sim.step(this.#inputs);
    for (const e of this.#sim.events) if (this.#mayPredict(e) && this.#fresh(e, false)) out.push(e);
  }

  /** Un joueur qui charge relâchera sans doute au bon moment : on le suppose, plutôt que de voir la balle le traverser. */
  #guess(p: Readonly<PlayerState>, o: PlayerInput): void {
    if (!o.strike || !NetSession.anticipate) return;
    if (p.action === 'swing' || p.action === 'strike') { o.strike = false; return; }
    // Pas au lancer du service : la balle monte d'abord, l'appui est souvent celui du lancer.
    if (p.action !== 'charge' || p.charge < 0.2 || (this.#sim.state.phase === 'serve' && this.#sim.state.ball.vy > 0)) return;
    const d = this.#hipDistance(p, 0);
    if (d < S.reach + S.assist && this.#hipDistance(p, DT) >= d) o.strike = false;
  }

  #hipDistance(p: Readonly<PlayerState>, t: number): number {
    const b = this.#sim.state.ball;
    const y = b.y + b.vy * t - PHYSICS.gravity * t * t * 0.5;
    return Math.hypot(b.x + (b.vx - p.vx) * t - p.x, b.z + (b.vz - p.vz) * t - p.z, (y - S.hipHeight) * S.verticalWeight);
  }

  #reconcile(present: number): void {
    const s = this.#sim.state; const b = s.ball; const o = this.#ballShift;
    const bx = b.x + o.x; const by = b.y + o.y; const bz = b.z + o.z; const rawX = b.x; const rawY = b.y; const rawZ = b.z;
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i]; const k = this.#shifts[i];
      k.x += p.x; k.z += p.z; k.yaw += p.yaw;
    }
    const was = s.tick;
    this.#reader.read(this.#image!); this.#image = null;
    const from = this.#reader.state.tick; this.#lastTick = from;
    this.#sim.restore(this.#reader.state);
    // Saut en avant : les pas jamais joués reprennent la dernière commande, sans nouvel appui.
    for (let t = Math.max(from, was) + 1; t <= present; t++) {
      const i = this.#pending[t % RING]; copyInput(i, this.#pending[was % RING]); i.tick = t; i.strike = i.dive = i.callBall = false;
    }
    for (let t = from + 1; t <= Math.min(present, from + MAX_BLIND); t++) this.#simulate(t, this.#late);

    const n = this.#sim.state;
    if (present === was) this.onCorrection?.(Math.hypot(n.ball.x - rawX, n.ball.y - rawY, n.ball.z - rawZ));
    o.x = bx - n.ball.x; o.y = by - n.ball.y; o.z = bz - n.ball.z;
    if (Math.hypot(o.x, o.y, o.z) > BALL_SNAP) o.x = o.y = o.z = 0;
    for (let i = 0; i < n.players.length; i++) {
      const p = n.players[i]; const k = this.#shifts[i];
      k.x -= p.x; k.z -= p.z; k.yaw = wrap(k.yaw - p.yaw);
      if (Math.hypot(k.x, k.z) > PLAYER_SNAP) k.x = k.z = k.yaw = 0;
    }
    this.#show();
  }

  #ease(): void {
    const o = this.#ballShift; const k = EASE;
    o.x *= k; o.y *= k; o.z *= k;
    for (const s of this.#shifts) { s.x *= k; s.z *= k; s.yaw *= k; }
  }

  /** Copie la simulation vers l'état affiché. Le score et la fin ne viennent que du serveur. */
  #show(): void {
    const d: MatchState = this.match.state; const c = this.#reader.confirmed;
    copyState(d, this.#sim.state);
    d.score[0] = c.score[0]; d.score[1] = c.score[1];
    if (d.phase === 'over' && !c.over) d.phase = 'pause';
    d.winner = c.over ? c.winner : null;
    d.ball.x += this.#ballShift.x; d.ball.y += this.#ballShift.y; d.ball.z += this.#ballShift.z;
    for (let i = 0; i < d.players.length; i++) {
      const p = d.players[i]; const k = this.#shifts[i];
      p.x += k.x; p.z += k.z; p.yaw = wrap(p.yaw + k.yaw);
    }
  }

  // --- Événements : une seule fois chacun --------------------------------

  /** Les actions des autres et les points attendent le serveur ; le reste s'entend tout de suite. */
  #mayPredict(e: MatchEvent): boolean {
    if (official(e)) return false;
    if (e.type === 'serve') return this.#reader.state.phase === 'pause';
    if (e.type === 'bounce' || e.type === 'surface') return true;
    return e.player === this.localId || e.type === 'strike' || e.type === 'body';
  }

  #fresh(e: MatchEvent, sure: boolean): boolean {
    if (e.type === 'over') { if (this.#ended) return false; this.#ended = true; }
    if (official(e)) return true;
    const id = who(e); const width = near(e);
    for (const m of this.#emitted) {
      if (m.type !== e.type || m.who !== id || Math.abs(m.tick - e.tick) > width || (sure && m.sure)) continue;
      if (sure) m.sure = true;
      return false;
    }
    const m = this.#emitted[this.#slot++ % this.#emitted.length];
    m.type = e.type; m.who = id; m.tick = e.tick; m.sure = sure;
    return true;
  }
}
