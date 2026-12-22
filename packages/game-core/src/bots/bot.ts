import { BOTS, DT, PHYSICS, PLAYERS, msToTicks } from '../config.ts';
import type { BotLevel } from '../config.ts';
import { ALLEY_X, ALLEY_Z, BACK_Z, END_X, MACAWS, canScoreOn, dirX, dirZ, halfAt, sideOf, yawTo } from '../court.ts';
import type { Match } from '../match.ts';
import { Path, elevationFor } from '../predict.ts';
import { gauss, random } from '../rng.ts';
import type { BallState, PlayerInput, PlayerState } from '../types.ts';

const S = PLAYERS.strike;
const HISTORY = 40;
const RAD = Math.PI / 180;

export type Style = 'balanced' | 'precise' | 'patient' | 'wild';

interface Shot { yaw: number; charge: number; score: number; macaw: boolean }

/**
 * Un bot ne lit que ce qu'un joueur voit, avec retard, et n'agit que par PlayerInput.
 * perception retardée -> trajectoire bruitée -> choix par utilité -> commandes
 */
export class Bot {
  readonly level: BotLevel;
  readonly id: number;
  readonly #rng: { s: number };
  readonly #seen: BallState[] = Array.from({ length: HISTORY }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }));
  readonly #delay: number;
  readonly #path = new Path(260);
  readonly #trial = new Path(200);
  readonly #out: PlayerInput = { tick: 0, moveX: 0, moveZ: 0, aimYaw: 0, strike: false, dive: false, sprint: false, callBall: false };
  readonly #trialBall: BallState = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
  #errX = 0; #errZ = 0; #errT = 0;
  #lastSeenTouch = -1;
  #meetTick = -1; #meetX = 0; #meetZ = 0; #meetY = 0;
  #shot: Shot | null = null;
  #releaseTick = -1;
  #serveAt = 0;
  #mine = true;
  style: Style = 'balanced';

  constructor(id: number, level: BotLevel, seed: number) {
    this.id = id; this.level = level; this.#rng = { s: (seed ^ (id * 7919 + 13)) | 0 };
    this.#delay = Math.min(HISTORY - 1, Math.round(msToTicks(BOTS[level].reactionMs)));
  }

  think(match: Match): PlayerInput {
    const s = match.state; const me = s.players[this.id]; const o = this.#out; const cfg = BOTS[this.level];
    Object.assign(this.#seen[s.tick % HISTORY], s.ball);
    o.tick = s.tick; o.moveX = o.moveZ = 0; o.dive = false; o.sprint = false; o.callBall = false; o.strike = false;
    o.aimYaw = me.team === 0 ? 0 : Math.PI;
    if (s.phase === 'over' || s.phase === 'pause') { this.#meetTick = -1; this.#shot = null; return o; }

    if (s.phase === 'serve' && !s.tossed) {
      this.#meetTick = -1; this.#shot = null;
      if (s.server === this.id) {
        if (s.tick - s.phaseTick === 1) this.#serveAt = s.tick + 55 + Math.floor(random(this.#rng) * 50);
        o.strike = s.tick === this.#serveAt || (s.tick > this.#serveAt + 20 && s.tick % 40 === 0);
      } else this.#cover(match, me);
      return o;
    }

    const serving = s.phase === 'serve' && s.server === this.id;
    // Il connaît sa propre balle au service ; sinon il voit avec retard.
    const delay = serving ? 0 : Math.min(this.#delay, s.tick - 1);
    const touch = s.lastTouchTick;
    if (touch !== this.#lastSeenTouch && s.tick - touch >= delay) {
      this.#lastSeenTouch = touch; this.#shot = null; this.#releaseTick = -1;
      this.#errX = gauss(this.#rng) * cfg.positionError; this.#errZ = gauss(this.#rng) * cfg.positionError;
      this.#errT = gauss(this.#rng) * msToTicks(cfg.timingSigmaMs);
    }
    if (this.#releaseTick < 0 && (s.tick + this.id * 2) % 5 === 0) this.#plan(match, me, delay);

    const comingToUs = this.#meetTick > 0;
    this.#mine = comingToUs && this.#amClosest(match, me);
    if (!this.#mine) { this.#cover(match, me); return o; }

    const left = this.#meetTick - s.tick;
    // Se placer légèrement derrière la balle, hanche décalée.
    const d = sideOf(me.team);
    this.#goTo(me, this.#meetX + (me.x < this.#meetX ? -0.45 : 0.45) + this.#errX, this.#meetZ + d * 0.22 + this.#errZ, left);

    const gap = Math.hypot(this.#meetX - me.x, this.#meetZ - me.z);
    if (!this.#shot && left < 45) this.#shot = this.#choose(match, me);
    if (this.#shot) o.aimYaw = this.#shot.yaw;
    const chargeTicks = Math.max(2, (this.#shot?.charge ?? 0.6) * S.chargeTimeSec * PHYSICS.tickRate);
    if (this.#releaseTick < 0 && left <= chargeTicks + 2 && gap < 2.2) {
      this.#releaseTick = Math.round(this.#meetTick + this.#errT);
    }
    if (this.#releaseTick >= 0) {
      if (s.tick < this.#releaseTick) o.strike = this.#releaseTick - s.tick <= chargeTicks;
      else if (s.tick > this.#releaseTick + 14) { this.#releaseTick = -1; this.#meetTick = -1; this.#errT *= 0.6; }
    }
    // Balle trop loin et basse : plongeon.
    const b = this.#seen[(s.tick - delay + HISTORY * 4) % HISTORY];
    if (left > 4 && left < 22 && gap > 1.5 && gap < 3.2 && this.#meetY < 1.1 && me.stamina > 20 && b.y < 2.4) {
      o.dive = true; o.strike = false; this.#releaseTick = -1;
      o.moveX = (this.#meetX - me.x) / gap; o.moveZ = (this.#meetZ - me.z) / gap;
    }
    return o;
  }

  /** Premier point jouable de la trajectoire perçue. */
  #plan(match: Match, me: PlayerState, delay: number): void {
    const s = match.state; const d = sideOf(me.team);
    const seen = this.#seen[(s.tick - delay + HISTORY * 4) % HISTORY];
    const path = this.#path.run(seen, 3);
    const already = halfAt(seen.z) === me.team ? s.bounces : 0;
    const cannot = s.lastTouchPlayer === me.id && s.lastTouchTeam === me.team && s.touches > 0 && match.playersPerTeam > 1;
    this.#meetTick = -1;
    if (cannot) return;
    let best = -1; let bestCost = 1e9;
    for (let i = delay + 1; i < path.length; i++) {
      const z = path.z[i]; const y = path.y[i];
      if (z * d < 0.3 || Math.abs(z) > BACK_Z - 0.3) continue;
      if (path.bounces[i] + already > 1) break;
      if (y < 0.45 || y > 1.5) continue;
      const x = path.x[i];
      if (Math.abs(x) > (Math.abs(z) > ALLEY_Z ? END_X : ALLEY_X) - 0.1) continue;
      const need = Math.hypot(x - me.x, z - me.z) / PLAYERS.runSpeed / DT;
      const have = i - delay;
      const lateness = Math.max(0, need - have - 8);
      const cost = lateness * 3 + Math.abs(y - S.hipHeight) * 60 + have * 0.12;
      if (cost < bestCost) { bestCost = cost; best = i; }
    }
    if (best < 0) return;
    this.#meetTick = s.tick + best - delay;
    this.#meetX = path.x[best]; this.#meetZ = path.z[best]; this.#meetY = path.y[best];
  }

  /** Un seul joueur va sur la balle : celui qui peut la jouer et en est le plus près. */
  #amClosest(match: Match, me: PlayerState): boolean {
    const s = match.state;
    if (s.phase === 'serve') return s.server === this.id;
    for (const p of s.players) {
      if (p.team !== me.team || p.id === me.id) continue;
      if (s.lastTouchPlayer === p.id && s.touches > 0) continue;
      if (p.calling > 0) return false;
      const mine = Math.hypot(this.#meetX - me.x, this.#meetZ - me.z) - (this.#mine ? 0.7 : 0);
      const his = Math.hypot(this.#meetX - p.x, this.#meetZ - p.z);
      if (his < mine || (his === mine && p.id < me.id)) return false;
    }
    return true;
  }

  #cover(match: Match, me: PlayerState): void {
    const s = match.state; const d = sideOf(me.team);
    const mate = s.players.find((p) => p.team === me.team && p.id !== me.id);
    const ours = halfAt(s.ball.z) === me.team;
    let x = Math.max(-2, Math.min(2, s.ball.x * 0.35)); let z = 9.5;
    if (mate) {
      const near = Math.abs(mate.z);
      z = near > 8 ? 5 : 12;
      x = mate.x > 0 ? -1.3 : 1.3;
      if (ours && s.lastTouchTeam === me.team) z = near > 8 ? near - 4.5 : near + 4;
    }
    this.#goTo(me, x, d * z, 60);
  }

  #goTo(me: PlayerState, x: number, z: number, ticks: number): void {
    const o = this.#out; const dx = x - me.x; const dz = z - me.z; const dist = Math.hypot(dx, dz);
    if (dist < 0.06) return;
    const k = Math.min(1, dist / 0.35);
    o.moveX = (dx / dist) * k; o.moveZ = (dz / dist) * k;
    const speed = dist / Math.max(1, ticks) / DT;
    o.sprint = speed > PLAYERS.runSpeed * 0.92 && me.stamina > 12 && random(this.#rng) < BOTS[this.level].sprint + 0.3;
  }

  // --- Choix du coup -----------------------------------------------------

  #choose(match: Match, me: PlayerState): Shot {
    const s = match.state; const cfg = BOTS[this.level]; const r = this.#rng;
    const forward = me.team === 0 ? 0 : Math.PI;
    const touchesLeft = match.maxTouches - (s.lastTouchTeam === me.team ? s.touches : 0);
    const mate = s.players.find((p) => p.team === me.team && p.id !== me.id);
    const noisy = (yaw: number): number => yaw + gauss(r) * cfg.aimErrorDeg * RAD;

    // L'ara : rare, seulement avec une balle confortable.
    const wild = this.style === 'wild' ? 2 : this.style === 'patient' ? 0.3 : 1;
    if (this.#meetY > 0.6 && random(r) < cfg.macawChance * wild) {
      for (const m of MACAWS) {
        if (!canScoreOn(m, me.team)) continue;
        const dx = m.x - this.#meetX; const dz = m.z - this.#meetZ; const dist = Math.hypot(dx, dz);
        if (dist < 15 && elevationFor(dist, m.y - 1, S.speed.max) !== null) return { yaw: noisy(yawTo(dx, dz)), charge: 1, score: 9, macaw: true };
      }
    }
    // Loin du milieu, avec un partenaire devant : passe utile.
    if (mate && touchesLeft > 1) {
      const deep = Math.abs(this.#meetZ);
      const called = mate.calling > 0;
      const ahead = Math.abs(mate.z) < deep - 2;
      if (called || (ahead && deep > 9.5 && random(r) < 0.55)) {
        const dx = mate.x - this.#meetX; const dz = mate.z - this.#meetZ; const dist = Math.hypot(dx, dz);
        if (dist > 2.5 && dist < 9) return { yaw: noisy(yawTo(dx, dz)), charge: Math.min(0.35, Math.max(0.05, (dist - 4.5) / 10)), score: 5, macaw: false };
      }
    }
    // Sinon, plusieurs tirs candidats comparés par leur utilité.
    let best: Shot = { yaw: forward, charge: 0.7, score: -1e9, macaw: false };
    const b = this.#trialBall;
    const n = this.level === 'villager' ? 3 : 14;
    for (let i = 0; i < n; i++) {
      const slope = random(r) < cfg.slopeUse;
      const yaw = forward + (this.level === 'villager' ? gauss(r) * 0.06 : (random(r) - 0.5) * (slope ? 1.5 : 0.7));
      const charge = 0.45 + random(r) * 0.55;
      const speed = (S.speed.min + (S.speed.max - S.speed.min) * charge) * (this.level === 'champion' ? S.quality.perfect.speed : 1);
      const el = (S.elevationDeg.max + (S.elevationDeg.min - S.elevationDeg.max) * charge) * RAD;
      b.x = this.#meetX; b.y = Math.max(0.5, this.#meetY); b.z = this.#meetZ;
      b.vx = dirX(yaw) * Math.cos(el) * speed; b.vz = dirZ(yaw) * Math.cos(el) * speed; b.vy = Math.sin(el) * speed;
      const score = this.#rate(match, me, this.#trial.run(b, 2));
      if (score > best.score) best = { yaw, charge, score, macaw: false };
    }
    if (random(r) < cfg.feint && best.charge > 0.6) best.charge = 0.42;
    best.yaw = noisy(best.yaw);
    return best;
  }

  #rate(match: Match, me: PlayerState, path: Path): number {
    const d = sideOf(me.team); const cfg = BOTS[this.level];
    const f = path.firstBounce; const last = path.length - 1;
    const endX = path.x[last]; const endY = path.y[last]; const endZ = path.z[last] * -d;
    const seek = cfg.seekSpace * (this.style === 'precise' ? 1.3 : 1);
    if (f < 0) return endZ >= BACK_Z && endY < 2 ? 3 : -20;
    const z = path.z[f] * -d;
    if (z < 0.8) return -15 + z;
    if (Math.abs(endX) > END_X && endZ > ALLEY_Z) return -4;
    // Distance entre l'adversaire le mieux placé et la balle jouable après rebond.
    let hardest = 1e9;
    for (const p of match.state.players) {
      if (p.team === me.team) continue;
      let easiest = 1e9;
      for (let i = Math.max(0, f - 10); i <= last; i += 4) {
        if (path.y[i] > 1.6) continue;
        const need = Math.hypot(path.x[i] - p.x, path.z[i] - p.z) / PLAYERS.runSpeed - i * DT;
        if (need < easiest) easiest = need;
      }
      const tired = p.stamina < PLAYERS.stamina.tiredBelow && this.level === 'champion' ? 0.3 : 0;
      hardest = Math.min(hardest, easiest + tired);
    }
    const safe = this.style === 'patient' ? 1.5 : 0.5;
    return hardest * 6 * seek + (z > 3 && z < 17 ? safe : 0) - Math.abs(z - 9) * 0.12 * (1 - seek);
  }
}
