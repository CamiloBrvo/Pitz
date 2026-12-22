/**
 * Réseau simulé en temps virtuel : vrai serveur (Hub), vrais clients (NetLobby), commandés par des bots.
 * node tests/net-sim.ts [parties par cas] [noble|champion] [sans] (« sans » coupe l'anticipation des frappes adverses)
 * La latence est l'aller-retour. WebSocket passe par TCP : une perte retarde le message, et tous ceux qui le suivent.
 */
import { Bot, Match, initPhysics, random, gauss, type BotLevel, type MatchEvent } from '@pitz/game-core';
import { NetLobby, type Env, type Socket } from '../packages/client/src/net/lobby.ts';
import { NetSession } from '../packages/client/src/net/session.ts';
import { Hub, type Client } from '../packages/server/src/hub.ts';

export interface Net { rtt: number; jitter: number; loss: number }
type Strike = Extract<MatchEvent, { type: 'strike' }>;

/** File d'événements en temps virtuel. */
export class Clock {
  now = 1000;
  #n = 0;
  #heap: { at: number; n: number; run: () => void }[] = [];
  at(at: number, run: () => void): () => void {
    const item = { at: Math.max(at, this.now), n: this.#n++, run }; const h = this.#heap;
    let i = h.push(item) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!before(h[i], h[p])) break; [h[i], h[p]] = [h[p], h[i]]; i = p; }
    return () => { item.run = () => {}; };
  }
  run(until: number): void {
    const h = this.#heap;
    while (h.length > 0 && h[0].at <= until) {
      const top = h[0]; const last = h.pop()!;
      if (h.length > 0) {
        h[0] = last; let i = 0;
        for (;;) {
          let c = i * 2 + 1; if (c >= h.length) break;
          if (c + 1 < h.length && before(h[c + 1], h[c])) c++;
          if (!before(h[c], h[i])) break;
          [h[i], h[c]] = [h[c], h[i]]; i = c;
        }
      }
      this.now = top.at; top.run();
    }
    this.now = until;
  }
}
const before = (a: { at: number; n: number }, b: { at: number; n: number }): boolean => a.at < b.at || (a.at === b.at && a.n < b.n);

export class World {
  readonly clock = new Clock();
  readonly hub: Hub;
  readonly #rng: { s: number };
  readonly #sockets = new Set<{ cut: () => void }>();
  /** Vrai : plus aucune nouvelle connexion n'aboutit. */
  blocked = false;
  up = 0; down = 0; upCount = 0; downCount = 0;

  constructor(net: Net, seed: number, pointsToWin?: number) {
    this.#rng = { s: seed };
    let next = seed;
    this.hub = new Hub({ botLevel: 'noble', seed: () => next++, ...(pointsToWin ? { pointsToWin } : {}) }, this.clock.now);
    const beat = (): void => { this.hub.update(this.clock.now); this.clock.at(this.clock.now + 4, beat); };
    beat();
    this.env = {
      now: () => this.clock.now,
      after: (ms, run) => this.clock.at(this.clock.now + ms, run),
      open: () => this.#open(net),
    };
  }
  readonly env: Env;

  #open(net: Net): Socket {
    const { clock, hub } = this; let client: Client | null = null; let open = true;
    const lane = (): ((run: () => void) => void) => {
      let last = 0;
      return (run) => {
        const lost = random(this.#rng) < net.loss;
        // Retransmission rapide : trois messages suivants, puis un aller-retour.
        last = Math.max(last, clock.now + net.rtt / 2 + Math.abs(gauss(this.#rng)) * net.jitter + (lost ? net.rtt + 50 : 0));
        clock.at(last, run);
      };
    };
    const up = lane(); const down = lane();
    const close = (): void => {
      if (!open) return;
      open = false; this.#sockets.delete(handle);
      client?.disconnected(); socket.onclose?.(undefined as never);
    };
    const handle = { cut: close };
    this.#sockets.add(handle);
    const socket: Socket = {
      binaryType: '', onopen: null, onclose: null, onerror: null, onmessage: null,
      send: (data) => {
        this.up += data.length; this.upCount++;
        up(() => { if (open) client!.receive(data); });
      },
      // Comme un vrai socket : ce qui est déjà envoyé part avant la fermeture.
      close: () => up(close),
    };
    if (this.blocked) { clock.at(clock.now + 5, close); return socket; }
    up(() => {
      client = hub.connect({
        backlog: 0, close: () => down(close),
        send: (d) => {
          this.down += d.length; this.downCount++;
          down(() => { if (open) socket.onmessage?.({ data: typeof d === 'string' ? d : d.buffer } as MessageEvent); });
        },
      });
      down(() => socket.onopen?.(undefined as never));
    });
    return socket;
  }

  /** Coupe toutes les connexions ouvertes depuis moins longtemps que les autres : la dernière. */
  cutLast(): void { [...this.#sockets].at(-1)?.cut(); }
}

/** Un client complet : salon, session, et un bot à la place des mains. */
export class Player {
  readonly lobby: NetLobby;
  session: NetSession | null = null;
  readonly events: MatchEvent[] = [];
  readonly official: MatchEvent[] = [];
  readonly corrections: number[] = [];
  readonly at: number[] = [];
  readonly ahead: number[] = [];
  readonly steps: number[] = [];
  readonly glitches: number[] = [];
  mute = false;
  /** Session que l'application affiche encore, même si le salon l'a lâchée. */
  keep: NetSession | null = null;
  #bot: Bot | null = null;

  constructor(world: World, level: BotLevel, seed: number, fps = 60) {
    this.lobby = new NetLobby('ws://simulation', world.env);
    this.lobby.onMatch = (s) => {
      const session = (this.session = s as NetSession);
      this.#bot = new Bot(session.localId, level, seed * 31 + 7);
      session.onCorrection = (m) => { this.corrections.push(m); this.at.push(session.match.state.tick); };
      const confirm = session.confirm.bind(session);
      session.confirm = (e) => { this.official.push(...e); confirm(e); };
    };
    const rng = { s: seed ^ 0x5bd1 };
    let last = world.clock.now;
    const frame = (): void => {
      const now = world.clock.now; const s = this.keep ?? this.session;
      if (s && !this.mute) {
        const b = s.match.state.ball; const o = s.ballOffset;
        const x = b.x + o.x; const y = b.y + o.y; const z = b.z + o.z; const v = Math.hypot(b.vx, b.vy, b.vz); const phase = s.match.state.phase;
        const t0 = performance.now();
        s.advance((now - last) / 1000, (out) => Object.assign(out, this.#bot!.think(s.match)), (e) => this.events.push(...e));
        this.steps.push(performance.now() - t0);
        this.ahead.push(s.ahead);
        // Déplacement affiché au-delà de ce que la vitesse explique.
        if (phase === 'rally' && s.match.state.phase === 'rally') {
          const n = Math.hypot(b.x + o.x - x, b.y + o.y - y, b.z + o.z - z);
          this.glitches.push(Math.max(0, n - (Math.max(v, Math.hypot(b.vx, b.vy, b.vz)) * 2.2) / 60));
        }
      }
      last = now;
      world.clock.at(now + 1000 / fps + gauss(rng) * 1.2, frame);
    };
    world.clock.at(world.clock.now + random(rng) * 16, frame);
  }
}

export const quantile = (a: readonly number[], q: number): number => {
  if (a.length === 0) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

export const tally = (strikes: readonly Strike[]): Record<string, number> => {
  const r: Record<string, number> = { perfect: 0, good: 0, poor: 0 };
  for (const s of strikes) if (s.quality !== 'dig') r[s.quality]++;
  return r;
};

/** Frappes montrées, comparées à celles du serveur : les siennes, ou celles des autres. */
export function judge(p: Player, others = false): { total: number; missing: number; quality: number; extra: number } {
  const id = p.session!.localId; let missing = 0; let quality = 0;
  const own = (e: MatchEvent): e is Strike => e.type === 'strike' && (e.player === id) !== others;
  const real = p.official.filter(own); const shown = p.events.filter(own); const used = new Set<Strike>();
  for (const r of real) {
    const m = shown.find((s) => !used.has(s) && Math.abs(s.tick - r.tick) <= 20);
    if (!m) missing++;
    else { used.add(m); if (m.quality !== r.quality) quality++; }
  }
  return { total: real.length, missing, quality, extra: shown.filter((s) => !used.has(s)).length };
}

/** Plus grande correction de la balle causée par chaque frappe d'un autre joueur. */
export function surprises(p: Player): number[] {
  const out: number[] = []; const id = p.session!.localId; let k = 0;
  for (const e of p.official) {
    if (e.type !== 'strike' || e.player === id) continue;
    while (k < p.at.length && p.at[k] < e.tick) k++;
    let m = 0;
    for (let i = k; i < p.at.length && p.at[i] <= e.tick + 25; i++) m = Math.max(m, p.corrections[i]);
    out.push(m);
  }
  return out;
}

export interface GameResult {
  players: Player[]; world: World; seconds: number; score: [number, number]; rewinds: number; agreed: boolean; finished: boolean; strikes: Strike[]; humans: Set<number>;
}

/** Un duel ou un double entre `clients` joueurs, jusqu'au bout. */
export async function playNet(net: Net, clients: number, level: BotLevel, seed: number, points: number, fps = 60): Promise<GameResult> {
  await initPhysics();
  const world = new World(net, seed, points); const { clock } = world;
  const players = Array.from({ length: clients }, (_, i) => new Player(world, level, seed * 10 + i, fps));
  await Promise.resolve(); await Promise.resolve();
  players[0].lobby.host('Un', clients === 4 ? 'quick' : 'duel');
  clock.run(clock.now + 1500);
  for (const p of players.slice(1)) { p.lobby.join(players[0].lobby.code!, 'Autre'); clock.run(clock.now + 1500); }
  for (const p of players) p.lobby.ready(true);
  clock.run(clock.now + 600);
  const start = clock.now; const game = [...world.hub.rooms.values()][0].game!;
  world.up = world.down = world.upCount = world.downCount = 0;
  while (!game.confirmed.over && clock.now - start < 15 * 60_000) clock.run(clock.now + 500);
  const seconds = (clock.now - start) / 1000;
  clock.run(clock.now + 1500);
  const score: [number, number] = [game.confirmed.score[0], game.confirmed.score[1]];
  const humans = new Set(players.map((p) => p.session!.localId));
  return {
    players, world, seconds, score, rewinds: game.rewinds, finished: game.confirmed.over, humans,
    agreed: players.every((p) => {
      const s = p.session!.match.state;
      return s.score[0] === score[0] && s.score[1] === score[1] && s.winner === game.confirmed.winner && s.phase === 'over';
    }),
    strikes: players[0].official.filter((e): e is Strike => e.type === 'strike' && humans.has(e.player)),
  };
}

/** Les mêmes bots, sans réseau. */
export async function playLocal(clients: number, level: BotLevel, seed: number, points: number): Promise<Strike[]> {
  await initPhysics();
  const m = new Match({ mode: clients === 4 ? 'quick' : 'duel', pointsToWin: points }, seed);
  const bots = m.state.players.map((p) => new Bot(p.id, level, (seed * 10 + p.id) * 31 + 7)); const out: Strike[] = [];
  while (m.state.phase !== 'over' && m.state.tick < 60 * 900) {
    m.step(bots.map((b) => b.think(m)));
    for (const e of m.events) if (e.type === 'strike') out.push(e);
  }
  m.dispose();
  return out;
}

export const CASES: readonly (Net & { name: string })[] = [
  { name: 'parfait', rtt: 2, jitter: 0, loss: 0 },
  { name: '50 ms', rtt: 50, jitter: 4, loss: 0.02 },
  { name: '100 ms', rtt: 100, jitter: 6, loss: 0.02 },
  { name: '150 ms', rtt: 150, jitter: 8, loss: 0.02 },
  { name: '300 ms', rtt: 300, jitter: 10, loss: 0.02 },
];

if (import.meta.main) {
  const games = Number(process.argv[2] ?? 1); const points = games > 1 ? 8 : 5;
  NetSession.anticipate = !process.argv.includes('sans');
  const pct = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(1)} %`;
  const level = process.argv.includes('champion') ? 'champion' : 'noble';
  for (const clients of [2, 4]) {
    console.log(`\n${clients === 2 ? 'Duel' : 'Double'}, bots « ${level} », ${games} parties en ${points} points par cas`);
    const row = (s: Strike[]): string => { const q = tally(s); const n = q.perfect + q.good + q.poor; return `parfait ${pct(q.perfect, n)}  bon ${pct(q.good, n)}  raté ${pct(q.poor, n)}  (${n})`; };
    const local: Strike[] = [];
    for (let g = 0; g < games * 3; g++) local.push(...await playLocal(clients, level, 500 + g, points));
    console.log(`  local      ${row(local)}`);
    for (const net of CASES) {
      const strikes: Strike[] = []; const cor: number[] = []; const ahead: number[] = []; const cpu: number[] = []; const glitch: number[] = []; const other: number[] = [];
      let agreed = 0; let rewinds = 0; let sec = 0; let up = 0; let down = 0; let ghosts = 0; let foreign = 0;
      const j = { total: 0, missing: 0, quality: 0, extra: 0 };
      for (let g = 0; g < games; g++) {
        const r = await playNet(net, clients, level, 100 + g, points);
        strikes.push(...r.strikes); if (r.agreed && r.finished) agreed++;
        rewinds += r.rewinds; sec += r.seconds; up += r.world.up; down += r.world.down;
        for (const p of r.players) {
          for (const c of p.corrections) cor.push(c); for (const a of p.ahead) ahead.push(a);
          for (const c of p.steps) cpu.push(c); for (const c of p.glitches) glitch.push(c);
          other.push(...surprises(p));
          const f = judge(p, true); ghosts += f.extra; foreign += f.total;
          const k = judge(p); j.total += k.total; j.missing += k.missing; j.quality += k.quality; j.extra += k.extra;
        }
      }
      const n = clients;
      console.log(`  ${net.name.padEnd(9)}  ${row(strikes)}`);
      console.log(`             correction balle : médiane ${quantile(cor, 0.5).toFixed(3)} m, 95 % ${quantile(cor, 0.95).toFixed(3)}, 99 % ${quantile(cor, 0.99).toFixed(2)} ; > 5 cm ${pct(cor.filter((c) => c > 0.05).length, cor.length)} ; saut affiché 99,9 % ${quantile(glitch, 0.999).toFixed(3)} m`);
      console.log(`             par frappe adverse : médiane ${quantile(other, 0.5).toFixed(2)} m, 75 % ${quantile(other, 0.75).toFixed(2)}, 95 % ${quantile(other, 0.95).toFixed(2)} ; > 1 m ${pct(other.filter((c) => c > 1).length, other.length)}`);
      console.log(`             frappes locales mal prédites : absentes ${pct(j.missing, j.total)}, fantômes ${pct(j.extra, j.total)}, autre qualité ${pct(j.quality, j.total)} ; adverses fantômes ${pct(ghosts, foreign)} ; scores d'accord ${agreed}/${games}`);
      console.log(`             avance ${quantile(ahead, 0.5)} pas ; retours ${(rewinds / sec).toFixed(2)}/s ; par joueur : reçu ${(down / sec / n / 1000).toFixed(1)} ko/s, envoyé ${(up / sec / n / 1000).toFixed(1)} ko/s ; image ${quantile(cpu, 0.5).toFixed(2)} ms, 99 % ${quantile(cpu, 0.99).toFixed(2)} ms`);
    }
  }
}
