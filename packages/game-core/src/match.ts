import { COURT, DT, PHYSICS, PLAYERS, RULES, msToTicks } from './config.ts';
import {
  ALLEY_X, ALLEY_Z, BACK_Z, END_X, MACAWS, SLOPE_X, canScoreOn, dirX, dirZ, halfAt, other, sideOf, wrap, yawTo,
} from './court.ts';
import { BallWorld } from './physics.ts';
import { elevationFor, shotLaunch } from './predict.ts';
import { gauss, random } from './rng.ts';
import { NO_INPUT } from './types.ts';
import type {
  MatchConfig, MatchEvent, MatchState, PlayerInput, PlayerState, PointReason, Quality, StrikeKind, Team,
} from './types.ts';

const S = PLAYERS.strike;
const R = PHYSICS.ball.radius;
const PERFECT = msToTicks(S.windowsMs.perfect);
const GOOD = msToTicks(S.windowsMs.good);
const POOR = msToTicks(S.windowsMs.poor);
const SAME_ACTION = msToTicks(RULES.touches.sameActionWindowMs);
const PAUSE_TICKS = msToTicks(RULES.pauseAfterPointMs);
/** Charge minimale d'un service haut : en dessous, la balle retombe avant le milieu. */
const SERVE_LOB = 0.85;
const RETOUCH = msToTicks(RULES.touches.retouchDelayMs);
const BODY_AFTER = msToTicks(RULES.touches.bodyAfterTouchMs);
const ROLL = msToTicks(RULES.bounces.rollAsBounceMs);
const HOLD = msToTicks(RULES.serve.minHoldMs);
const RAD = Math.PI / 180;

const finite = (v: number, or: number): number => (Number.isFinite(v) ? v : or);
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** Un match complet. Toute la vérité est dans `state`, en données simples et copiables. */
export class Match {
  readonly config: MatchConfig;
  readonly state: MatchState;
  readonly events: MatchEvent[] = [];
  readonly playersPerTeam: number;
  readonly pointsToWin: number;
  readonly timeLimitTicks: number;
  readonly maxTouches: number;
  readonly bodyCounts: boolean;
  readonly #world = new BallWorld();
  /** Commandes du pas en cours, débarrassées des valeurs non finies. */
  readonly #inputs: PlayerInput[];

  constructor(config: MatchConfig, seed: number) {
    this.config = config;
    const mode = RULES.modes[config.mode];
    this.playersPerTeam = mode.playersPerTeam;
    this.pointsToWin = config.pointsToWin ?? mode.pointsToWin;
    this.timeLimitTicks = mode.timeLimitSec * PHYSICS.tickRate;
    this.maxTouches = 'touches' in mode ? mode.touches.maxPerTeam : RULES.touches.maxPerTeam;
    this.bodyCounts = 'touches' in mode ? mode.touches.bodyContactCounts : RULES.touches.bodyContactCounts;
    const rng = { s: seed | 0 };
    const serving: Team = config.firstServe ?? (random(rng) < 0.5 ? 0 : 1);
    this.state = {
      tick: 0, phase: 'serve', phaseTick: 0, score: [0, 0], clockTicks: 0, golden: false, winner: null,
      serving, server: 0, serveCount: [0, 0], tossed: false, tossHeld: false,
      players: Array.from({ length: this.playersPerTeam * 2 }, (_, id) => newPlayer(id, id < this.playersPerTeam ? 0 : 1)),
      ball: { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 },
      half: serving, touches: 0, bounces: 0, lastTouchTeam: null, lastTouchPlayer: -1, lastTouchTick: -999,
      lastTouchHip: false, setUp: false, direct: false, lastBounceTick: -999, contacts: 0, stillTicks: 0, rallyTouches: 0, rng,
    };
    this.#inputs = this.state.players.map(() => ({ ...NO_INPUT }));
    this.#setupServe();
  }

  dispose(): void { this.#world.dispose(); }

  snapshot(): MatchState { return structuredClone(this.state); }

  restore(s: Readonly<MatchState>): void {
    if (s.players.length === this.state.players.length) copyInto(this.state, s);
    else Object.assign(this.state, structuredClone(s));
  }

  /** Remet la balle et les joueurs en jeu depuis une situation choisie (didacticiel, tests). */
  setRally(ball: Partial<MatchState['ball']>, lastTouch: Team | null): void {
    const s = this.state;
    Object.assign(s.ball, { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, ball);
    s.phase = 'rally'; s.phaseTick = s.tick; s.tossed = true; s.tossHeld = false;
    s.half = halfAt(s.ball.z); s.touches = 0; s.bounces = 0; s.lastTouchTeam = lastTouch;
    s.lastTouchPlayer = -1; s.lastTouchTick = -999; s.lastTouchHip = false; s.setUp = false; s.direct = false; s.stillTicks = 0; s.rallyTouches = 0;
    s.lastBounceTick = -999; s.contacts = 0;
    for (const p of s.players) { p.closestTick = -999; p.prevDist = 99; p.closestDist = 99; }
  }

  /** Avance d'un pas de 1/60 s. inputs[i] commande le joueur i. */
  step(raw: readonly Readonly<PlayerInput>[]): void {
    const s = this.state; const inputs = this.#inputs;
    this.events.length = 0;
    s.tick++;
    // Partie finie : plus de règles ni de joueurs, mais la balle achève sa course au lieu de rester suspendue.
    if (s.phase === 'over') { s.contacts = this.#world.step(s.ball, s.contacts); this.events.length = 0; return; }
    for (let i = 0; i < inputs.length; i++) {
      const a = inputs[i]; const b = raw[i] ?? NO_INPUT;
      a.moveX = finite(b.moveX, 0); a.moveZ = finite(b.moveZ, 0); a.aimYaw = finite(b.aimYaw, s.players[i].yaw);
      a.strike = b.strike; a.dive = b.dive; a.sprint = b.sprint; a.callBall = b.callBall; a.shot = b.shot;
    }
    if (s.phase === 'pause' && s.tick - s.phaseTick > PAUSE_TICKS) this.#setupServe();
    if (this.#live()) { this.#clock(); if (!this.#live()) return; }

    for (let i = 0; i < s.players.length; i++) this.#movePlayer(s.players[i], inputs[i]);

    if (s.phase === 'serve' && !s.tossed) {
      this.#holdBall(inputs[s.server]);
    } else {
      if (s.phase !== 'pause') {
        // Une faute arrête l'échange : le joueur suivant ne peut plus en commettre une autre au même pas.
        for (let i = 0; i < s.players.length && this.#live(); i++) this.#tryStrike(s.players[i], inputs[i]);
      }
      s.contacts = this.#world.step(s.ball, s.contacts);
      if (this.#live()) {
        this.#surfaces();
        if (this.#live()) this.#bodies();
        if (this.#live()) this.#bounds();
      }
    }
    for (let i = 0; i < s.players.length; i++) {
      s.players[i].strikeHeld = inputs[i].strike;
      // Un plongeon demandé juste avant la fin d'un geste part dès que le joueur est libre.
      const p = s.players[i]; p.diveHeld = inputs[i].dive && (p.diveHeld || p.lock === 0 || p.lock > 12);
    }
  }

  #live(): boolean { return this.state.phase === 'serve' || this.state.phase === 'rally'; }

  // --- Déroulement -------------------------------------------------------

  #clock(): void {
    const s = this.state;
    if (this.config.endless) return;
    s.clockTicks++;
    if (s.clockTicks < this.timeLimitTicks || s.golden) return;
    if (s.score[0] === s.score[1]) s.golden = true;
    else if (s.phase === 'serve' && !s.tossed) this.#finish(s.score[0] > s.score[1] ? 0 : 1);
  }

  #setupServe(): void {
    const s = this.state; const n = this.playersPerTeam;
    s.phase = 'serve'; s.phaseTick = s.tick; s.tossed = false; s.tossHeld = false;
    s.server = s.serving * n + (s.serveCount[s.serving] % n);
    s.half = s.serving; s.touches = 0; s.bounces = 0; s.lastTouchTeam = null; s.lastTouchPlayer = -1;
    s.lastTouchTick = -999; s.lastTouchHip = false; s.setUp = false; s.direct = false; s.stillTicks = 0; s.rallyTouches = 0; s.contacts = 0;
    for (const p of s.players) {
      const d = sideOf(p.team); const slot = p.id % n;
      const serving = p.id === s.server;
      p.x = n === 1 ? 0 : serving ? 0 : slot === 0 ? -1.6 : 1.6;
      p.z = d * (serving ? COURT.serveZ : n === 1 ? 9 : p.team === s.serving ? 5 : slot === 0 ? 6 : 12);
      p.vx = p.vz = 0; p.yaw = p.team === 0 ? 0 : Math.PI;
      p.stamina = Math.min(PLAYERS.stamina.max, p.stamina + PLAYERS.stamina.recoverPerPoint);
      p.action = 'idle'; p.actionTick = s.tick; p.lock = 0; p.charge = 0; p.swingTick = -999;
      p.prevDist = 99; p.closestDist = 99; p.closestTick = -999;
    }
    this.#placeInHand();
    this.events.push({ type: 'serve', tick: s.tick, player: s.server });
  }

  #placeInHand(): void {
    const s = this.state; const p = s.players[s.server]; const b = s.ball;
    b.x = p.x + dirX(p.yaw) * 0.42; b.z = p.z + dirZ(p.yaw) * 0.42; b.y = 1.15;
    b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
  }

  #holdBall(input: Readonly<PlayerInput>): void {
    const s = this.state; const p = s.players[s.server];
    this.#placeInHand();
    const waited = s.tick - s.phaseTick;
    if (waited > HOLD && input.strike && !p.strikeHeld) {
      s.tossed = true; s.tossHeld = true; p.shot = input.shot;
      s.ball.vy = 4.3; s.ball.vx = p.vx * 0.5; s.ball.vz = p.vz * 0.5;
      p.prevDist = 99; p.closestTick = -999; p.action = 'idle';
      this.events.push({ type: 'toss', tick: s.tick, player: p.id });
    } else if (!this.config.endless && waited > RULES.serve.maxServeTimeSec * PHYSICS.tickRate) {
      this.#point(other(p.team), RULES.points.fault, 'serveTimeout', p.id);
    }
  }

  #point(team: Team, points: number, reason: PointReason, player = -1, macaw = -1): void {
    const s = this.state;
    s.score[team] += points;
    // L'équipe qui perd le point sert, chacun son tour. Un point rejoué garde donc le même serveur.
    s.serving = other(team); s.serveCount[s.serving]++;
    s.phase = 'pause'; s.phaseTick = s.tick;
    this.events.push({ type: 'point', tick: s.tick, team, points, reason, player, macaw });
    if (!this.config.endless && (s.score[team] >= this.pointsToWin || s.golden)) this.#finish(team);
  }

  #finish(team: Team): void {
    const s = this.state;
    s.phase = 'over'; s.phaseTick = s.tick; s.winner = team;
    this.events.push({ type: 'over', tick: s.tick, winner: team });
  }

  // --- Joueurs -----------------------------------------------------------

  #movePlayer(p: PlayerState, inp: Readonly<PlayerInput>): void {
    const s = this.state; const st = PLAYERS.stamina;
    if (p.lock > 0) p.lock--;
    if (p.calling > 0) p.calling--;
    if (inp.callBall && p.calling === 0) {
      p.calling = 60; this.events.push({ type: 'call', tick: s.tick, player: p.id });
    }
    if (p.action === 'dive' && p.lock === 0) { set(p, 'getUp', s.tick); p.lock = PLAYERS.dive.recoverTicks; }
    else if (p.lock === 0 && (p.action === 'getUp' || p.action === 'strike' || p.action === 'whiff' || p.action === 'body')) set(p, 'idle', s.tick);

    let mx = clamp(inp.moveX, -1, 1); let mz = clamp(inp.moveZ, -1, 1);
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const holding = s.phase === 'serve' && !s.tossed && p.id === s.server;
    const canAct = p.lock === 0;

    if (canAct && inp.dive && !p.diveHeld && !holding && p.stamina > st.dive * 0.5 && s.phase !== 'pause') {
      const a = ml > 0.2 ? yawTo(mx, mz) : p.yaw;
      p.diveX = dirX(a); p.diveZ = dirZ(a); p.yaw = a;
      set(p, 'dive', s.tick); p.lock = PLAYERS.dive.durationTicks; p.charge = 0; p.swingTick = -999;
      p.stamina = Math.max(0, p.stamina - st.dive);
      this.events.push({ type: 'dive', tick: s.tick, player: p.id });
    }

    const mv = PLAYERS.move; let tx = 0; let tz = 0; let acc = 0;
    if (p.action === 'dive') {
      const k = p.lock / PLAYERS.dive.durationTicks;
      tx = p.diveX * PLAYERS.dive.speed * k; tz = p.diveZ * PLAYERS.dive.speed * k; acc = 90;
    } else {
      const tired = p.stamina < st.tiredBelow;
      const sprint = inp.sprint && ml > 0.5 && p.stamina > 1 && p.action !== 'charge';
      let speed = sprint ? PLAYERS.sprintSpeed : PLAYERS.runSpeed;
      if (sprint) p.stamina = Math.max(0, p.stamina - st.sprintPerSec * DT);
      if (tired) speed *= st.tiredSpeedFactor;
      if (p.action === 'charge') speed *= PLAYERS.chargeSpeedFactor;
      // Après un geste, l'élan revient peu à peu : le joueur n'est jamais figé puis relâché d'un coup.
      if (p.action === 'strike' || p.action === 'whiff' || p.action === 'body') speed *= 1 - mv.strikeSlow * Math.min(1, p.lock / S.recoverTicks);
      if (p.action === 'getUp') speed *= mv.getUpSpeed * (1 - p.lock / PLAYERS.dive.recoverTicks) ** 2;
      if (holding) speed *= 0.5;
      tx = mx * speed; tz = mz * speed;
      if (!sprint) p.stamina = Math.min(st.max, p.stamina + st.recoverPerSec * DT * (ml > 0.2 ? 0.6 : 1));
    }
    const dx = tx - p.vx; const dz = tz - p.vz; const d = Math.hypot(dx, dz);
    if (acc > 0) {
      const k = d > acc * DT ? (acc * DT) / d : 1; p.vx += dx * k; p.vz += dz * k;
    } else if (d > 0) {
      // Départ franc, puis arrivée en douceur à la vitesse voulue. L'élan de l'aide au placement s'éteint sans borne.
      const soft = 1 - Math.exp(-(p.action === 'strike' ? mv.assistEase : mv.ease) * DT);
      const cap = p.action === 'strike' ? Infinity : (p.vx * tx + p.vz * tz < p.vx * p.vx + p.vz * p.vz ? mv.brake : mv.accel) * DT;
      const k = Math.min(soft, cap / d); p.vx += dx * k; p.vz += dz * k;
      if (d * (1 - k) < 0.01) { p.vx = tx; p.vz = tz; }
    }
    const nx = p.x + p.vx * DT; const nz = p.z + p.vz * DT; p.x = nx; p.z = nz;
    this.#keepIn(p);
    // Contre un bord, l'élan s'arrête aussi : on longe le mur, et on en repart sans retard.
    if (Math.abs(p.x - nx) > 1e-6) p.vx = 0;
    if (Math.abs(p.z - nz) > 1e-6) p.vz = 0;

    if (p.action !== 'dive' && p.action !== 'getUp') {
      const turn = wrap(inp.aimYaw - p.yaw);
      p.yaw = wrap(p.yaw + clamp(turn * (1 - Math.exp(-mv.turn * DT)), -mv.turnMax * DT, mv.turnMax * DT));
    }
    for (const q of s.players) {
      if (q.id <= p.id) continue;
      const ox = q.x - p.x; const oz = q.z - p.z; const od = Math.hypot(ox, oz); const min = PLAYERS.radius * 2;
      if (od > 1e-4 && od < min) {
        const k = (min - od) / 2 / od;
        p.x -= ox * k; p.z -= oz * k; q.x += ox * k; q.z += oz * k; this.#keepIn(p); this.#keepIn(q);
      }
    }
  }

  #keepIn(p: PlayerState): void {
    const r = PLAYERS.radius; const d = sideOf(p.team);
    let az = clamp(p.z * d, PLAYERS.midlineGap, BACK_Z - r);
    let ax = Math.abs(p.x);
    // Près de la banquette, la marge dépasse le rayon du corps : une jambe en appui s'écarte de plus de 28 cm.
    const g = PLAYERS.wallGap;
    if (az < ALLEY_Z + g && ax > ALLEY_X - g) {
      // Coin entre l'allée et la zone de fond : on ressort par le côté le plus proche.
      if (az > ALLEY_Z && ALLEY_Z + g - az < ax - (ALLEY_X - g)) az = ALLEY_Z + g;
      else ax = ALLEY_X - g;
    }
    ax = Math.min(ax, END_X - r);
    p.x = p.x < 0 ? -ax : ax; p.z = az * d;
  }

  // --- Frappe ------------------------------------------------------------

  /** Distance hanche-balle, la hauteur comptant moins que l'écart au sol. */
  #hipDist(p: PlayerState, ahead: number): number {
    const b = this.state.ball;
    const dx = b.x + (b.vx - p.vx) * ahead - p.x; const dz = b.z + (b.vz - p.vz) * ahead - p.z;
    const y = b.y + b.vy * ahead - PHYSICS.gravity * ahead * ahead * 0.5;
    return Math.hypot(dx, dz, (y - S.hipHeight) * S.verticalWeight);
  }

  #tryStrike(p: PlayerState, inp: Readonly<PlayerInput>): void {
    const s = this.state; const b = s.ball;
    const assist = S.assist * (this.config.assistScale?.[p.team] ?? 1);
    const reach = S.reach + assist;
    const d = this.#hipDist(p, 0);
    const approaching = this.#hipDist(p, DT) < d;
    if (d > p.prevDist && p.prevDist < reach + 0.5 && s.tick - p.closestTick > 2 && !(p.closestTick === s.tick - 1)) {
      if (p.closestTick < 0 || p.prevDist <= p.closestDist || s.tick - p.closestTick > 20) {
        p.closestTick = s.tick - 1; p.closestDist = p.prevDist;
      }
    }
    p.prevDist = d;

    if (p.action === 'dive') {
      const k = Math.hypot(b.x - p.x - p.diveX * 0.5, b.z - p.z - p.diveZ * 0.5);
      if (k < PLAYERS.dive.reach && b.y < PLAYERS.dive.maxBallHeight && this.#mayTouch(p)) this.#dig(p, inp);
      return;
    }
    if (p.lock > 0) { p.charge = 0; return; }
    // Un appui lance la balle, un autre la frappe : sinon un simple clic ferait les deux d'un coup.
    // Changer de bouton compte comme un nouvel appui, même si le premier n'est pas encore relâché.
    if (s.tossHeld && p.id === s.server) { if (inp.strike && inp.shot === p.shot) return; s.tossHeld = false; }

    if (inp.strike && p.action !== 'swing') {
      if (p.action !== 'charge') { set(p, 'charge', s.tick); p.charge = 0; }
      p.charge = Math.min(1, p.charge + DT / S.chargeTimeSec);
      // Depuis la place du serveur, une amortie ne passerait jamais le milieu : elle devient une tendue.
      p.shot = s.phase === 'serve' && inp.shot === 'soft' ? 'flat' : inp.shot;
    }
    if (!inp.strike && p.action === 'charge') { set(p, 'swing', s.tick); p.swingTick = s.tick; }
    if (p.action !== 'swing') return;

    const scale = this.config.windowScale?.[p.team] ?? 1;
    const poor = POOR * Math.max(1, scale);
    const early = s.tick - p.swingTick;
    const inBand = b.y > S.minBallHeight && b.y < S.maxBallHeight;
    const own = halfAt(b.z) === p.team || Math.abs(b.z) < RULES.touches.midlineReachM;
    if (d <= reach && inBand && own && this.#mayTouch(p)) {
      if (!approaching || d < 0.2) {
        const late = early === 0 && p.closestTick > 0 && s.tick - p.closestTick <= poor ? s.tick - p.closestTick : 0;
        this.#hit(p, inp, Math.max(early, late) / scale, d);
        return;
      }
    }
    if (early > poor) {
      set(p, 'whiff', s.tick); p.lock = S.whiffTicks; p.charge = 0;
      this.events.push({ type: 'whiff', tick: s.tick, player: p.id });
    }
  }

  /** Au service, seul le serveur frappe. Ensuite, on ne retouche pas la balle juste après sa propre frappe. */
  #mayTouch(p: PlayerState): boolean {
    const s = this.state;
    if (s.phase === 'serve' && p.id !== s.server) return false;
    return !(s.lastTouchPlayer === p.id && s.tick - s.lastTouchTick < RETOUCH && s.lastTouchHip);
  }

  #hit(p: PlayerState, inp: Readonly<PlayerInput>, errTicks: number, dist: number): void {
    const s = this.state; const b = s.ball;
    // Placement et orientation des hanches dégradent le moment.
    const away = Math.abs(wrap(yawTo(b.x - p.x, b.z - p.z) - inp.aimYaw));
    const flat = Math.hypot(b.x - p.x, b.z - p.z);
    let err = errTicks;
    if (dist > S.reach) err += 2.5 * ((dist - S.reach) / S.assist);
    if (flat > 0.25 && away > 2.3) err += 3;
    const quality: Quality = err <= PERFECT ? 'perfect' : err <= GOOD ? 'good' : 'poor';
    const q = S.quality[quality as 'perfect' | 'good' | 'poor'];
    const kind: StrikeKind = b.y < 0.55 ? 'low' : b.y > S.upper.jumpFrom ? 'jump' : b.y > S.upper.shoulderFrom ? 'shoulder' : b.y > S.upper.elbowFrom ? 'elbow' : 'normal';
    // Coude et épaule dépannent sur une balle haute : moins de force, moins de précision, et jamais un point sur un ara.
    const upper = kind === 'elbow' || kind === 'shoulder';
    const boosted = s.setUp && s.lastTouchTeam === p.team && s.lastTouchPlayer !== p.id;

    const tired = p.stamina < PLAYERS.stamina.tiredBelow ? PLAYERS.stamina.tiredErrorFactor : 1;
    p.stamina = Math.max(0, p.stamina - PLAYERS.stamina.strike);
    // Aide au placement : un élan porte le corps vers la balle, sur plusieurs pas.
    if (dist > 0.35) {
      const k = Math.min(1, Math.min(S.assist, dist - 0.35) / Math.max(flat, 0.01)) * PLAYERS.move.assistEase;
      p.vx += (b.x - p.x) * k; p.vz += (b.z - p.z) * k;
    }
    const c = s.phase === 'serve' && p.shot === 'high' ? Math.max(SERVE_LOB, p.charge) : p.charge;
    const shot = S.shots[p.shot]; const base = shotLaunch(p.shot, c);
    // Haute et amortie sont des balles dosées : bien frappées, elles vont là où on les veut, pas plus loin.
    const pace = p.shot === 'flat' ? q.speed : Math.min(1, q.speed);
    let speed = base.speed * pace * (upper ? S.upper.speedFactor : 1) * (boosted && p.shot === 'flat' ? S.setUp.speedFactor : 1);
    let elev = base.elev;
    let yaw = inp.aimYaw;
    let macaw = false;
    if (c >= S.macawMinCharge && p.shot === 'flat' && kind !== 'low' && !upper) {
      const m = this.macawAimed(p, yaw);
      if (m >= 0) {
        const t = MACAWS[m]; const dx = t.x - b.x; const dz = t.z - b.z;
        const e = elevationFor(Math.hypot(dx, dz), t.y - b.y, speed);
        if (e !== null) { elev = e; yaw = yawTo(dx, dz); macaw = true; }
      }
    }
    const spread = q.errorDeg * RAD * tired * (kind === 'normal' ? 1 : upper ? S.upper.errorFactor : 1.25) * shot.errorFactor * (boosted ? S.setUp.errorFactor : 1) * (macaw ? S.macawErrorFactor : 1);
    yaw += gauss(s.rng) * spread;
    elev = clamp(elev + gauss(s.rng) * spread * 0.6, 8 * RAD, 80 * RAD);
    speed *= 1 + gauss(s.rng) * 0.012 * (quality === 'perfect' ? 1 : quality === 'good' ? 2.5 : 6);
    this.#launch(p, yaw, elev, speed, quality, kind, macaw, boosted);
    p.lock = S.recoverTicks;
  }

  #dig(p: PlayerState, inp: Readonly<PlayerInput>): void {
    const s = this.state;
    const last = s.touches + 1 >= this.maxTouches;
    const speed = last ? 11 : S.digSpeed;
    const elev = (last ? 48 : S.digElevationDeg) * RAD;
    p.shot = 'flat';
    this.#launch(p, inp.aimYaw + gauss(s.rng) * 5 * RAD, elev, speed, 'dig', 'dive', false);
  }

  #launch(p: PlayerState, yaw: number, elev: number, speed: number, quality: Quality, kind: StrikeKind, atMacaw: boolean, boosted = false): void {
    const s = this.state; const b = s.ball; const h = Math.cos(elev) * speed;
    const right = (b.x - p.x) * -dirZ(p.yaw) + (b.z - p.z) * dirX(p.yaw);
    p.side = right >= 0 ? 1 : -1;
    b.vx = dirX(yaw) * h; b.vy = Math.sin(elev) * speed; b.vz = dirZ(yaw) * h;
    const charge = p.charge;
    if (p.action !== 'dive') { set(p, 'strike', s.tick); }
    p.kind = kind; p.charge = 0; p.swingTick = -999; p.closestTick = -999; p.closestDist = 99;
    this.events.push({ type: 'strike', tick: s.tick, player: p.id, quality, kind, charge, speed, atMacaw, shot: p.shot, boosted });
    this.#touch(p, true);
    s.setUp = quality !== 'poor'; s.direct = kind !== 'elbow' && kind !== 'shoulder';
    if (s.phase === 'serve') { s.phase = 'rally'; s.phaseTick = s.tick; }
  }

  /** Tête d'ara valable la plus proche de la visée, ou -1. */
  macawAimed(p: Readonly<PlayerState>, yaw: number): number {
    let best = -1; let bestA = S.macawAimDeg * RAD;
    for (const m of MACAWS) {
      if (!canScoreOn(m, p.team)) continue;
      const a = Math.abs(wrap(yawTo(m.x - p.x, m.z - p.z) - yaw));
      if (a < bestA) { bestA = a; best = m.index; }
    }
    return best;
  }

  // --- Règles ------------------------------------------------------------

  #touch(p: PlayerState, hip: boolean): void {
    const s = this.state;
    // Balle prise au-dessus de la ligne médiane, dans l'autre camp : la possession change sans que la balle traverse.
    if (s.lastTouchTeam !== p.team && s.half !== p.team) s.bounces = 0;
    const same = s.touches > 0 && s.lastTouchPlayer === p.id && s.tick - s.lastTouchTick <= SAME_ACTION && !s.lastTouchHip;
    if (!same) {
      if (s.lastTouchTeam !== p.team) s.touches = 0;
      const twice = !RULES.touches.allowConsecutiveBySamePlayer && s.lastTouchPlayer === p.id && s.touches > 0;
      s.touches++; s.rallyTouches++;
      if (s.touches > this.maxTouches) this.#point(other(p.team), RULES.points.fault, 'tooManyTouches', p.id);
      else if (twice) this.#point(other(p.team), RULES.points.fault, 'doubleTouch', p.id);
    }
    s.lastTouchTeam = p.team; s.lastTouchPlayer = p.id; s.lastTouchTick = s.tick; s.lastTouchHip = hip;
    s.direct = false; s.setUp = false; s.stillTicks = 0;
  }

  #surfaces(): void {
    const s = this.state; const b = s.ball;
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    for (const h of this.#world.hits) {
      if (!this.#live()) return;
      if (h.kind === 'floor') { this.#bounce(speed); continue; }
      this.events.push({ type: 'surface', tick: s.tick, what: h.kind, index: h.index, speed });
      if (h.kind === 'macaw' && s.direct && s.lastTouchTeam !== null && canScoreOn(MACAWS[h.index], s.lastTouchTeam)) {
        this.#point(s.lastTouchTeam, RULES.points.macaw, 'macaw', s.lastTouchPlayer, h.index);
        return;
      }
      s.direct = false;
    }
    // Balle qui roule : au bout d'un quart de seconde au sol, c'est un nouveau rebond.
    if (this.#live() && b.y < R + 0.02 && s.tick - s.lastBounceTick > ROLL) this.#bounce(speed);
    s.stillTicks = speed < 0.12 ? s.stillTicks + 1 : 0;
    if (this.#live() && s.stillTicks > RULES.deadBall.maxStillTimeSec * PHYSICS.tickRate) {
      s.phase = 'pause'; s.phaseTick = s.tick; this.events.push({ type: 'replay', tick: s.tick });
    }
  }

  #bounce(speed: number): void {
    const s = this.state; const b = s.ball;
    if (s.tick - s.lastBounceTick < 5) return;
    this.#crossed();
    s.lastBounceTick = s.tick; s.direct = false; s.bounces++;
    this.events.push({ type: 'bounce', tick: s.tick, x: b.x, z: b.z, speed, count: s.bounces });
    if (s.bounces > RULES.bounces.maxInOwnHalf) this.#point(other(s.half), RULES.points.secondBounce, 'secondBounce', s.lastTouchPlayer);
  }

  #crossed(): void {
    const s = this.state; const h = halfAt(s.ball.z);
    if (h === s.half) return;
    s.half = h; s.bounces = 0;
    if (s.lastTouchTeam !== h) s.touches = 0;
  }

  #bounds(): void {
    const s = this.state; const b = s.ball;
    this.#crossed();
    const ax = Math.abs(b.x); const az = Math.abs(b.z);
    const attacker = s.lastTouchTeam ?? s.serving;
    if (az >= BACK_Z) {
      const defender = halfAt(b.z);
      const valid = b.y <= RULES.backLine.maxHeightM
        && (!RULES.backLine.requiresBounceInOpponentHalf || s.bounces > 0);
      if (defender === attacker) this.#point(other(attacker), RULES.points.fault, 'out', s.lastTouchPlayer);
      else if (valid) this.#point(attacker, RULES.points.backLine, 'backLine', s.lastTouchPlayer);
      else this.#point(defender, RULES.points.fault, 'out', s.lastTouchPlayer);
    } else if (ax > SLOPE_X + RULES.sideOut.pastWallM || (az > ALLEY_Z + RULES.sideOut.pastAlleyEndM && ax > END_X)) {
      // Sortie après un rebond valable dans le camp adverse : le défenseur n'a pas su renvoyer.
      if (s.bounces > 0 && s.half !== attacker) this.#point(attacker, RULES.points.secondBounce, 'secondBounce', s.lastTouchPlayer);
      else this.#point(other(attacker), RULES.points.fault, 'out', s.lastTouchPlayer);
    }
  }

  #bodies(): void {
    const s = this.state; const b = s.ball;
    // Le lancer du service monte devant le serveur : tant qu'il monte, il ne compte pas comme un contact.
    if (b.y > 1.75 || (s.phase === 'serve' && b.vy > 0) || s.tick - s.lastTouchTick < BODY_AFTER) return;
    for (const p of s.players) {
      if (p.action === 'dive' || p.action === 'swing' || (s.phase === 'serve' && p.id !== s.server)) continue;
      const dx = b.x - p.x; const dz = b.z - p.z; const d = Math.hypot(dx, dz);
      const rad = b.y > 1.4 ? 0.12 : 0.2;
      if (d > rad + R || d < 1e-4) continue;
      const nx = dx / d; const nz = dz / d; const vn = (b.vx - p.vx) * nx + (b.vz - p.vz) * nz;
      if (vn > -0.4) continue;
      const part = partAt(b.y);
      const e = PHYSICS.bodyRestitution;
      b.vx -= vn * (1 + e) * nx; b.vy = Math.max(b.vy * 0.5, 2.2); b.vz -= vn * (1 + e) * nz;
      this.events.push({ type: 'body', tick: s.tick, player: p.id, part });
      if (p.lock === 0 && p.action !== 'charge') { set(p, 'body', s.tick); p.lock = 10; }
      if (RULES.faultParts.includes(part)) this.#point(other(p.team), RULES.points.fault, 'bodyFault', p.id);
      else if (this.bodyCounts) this.#touch(p, false);
      else {
        // En duel, le corps n'use pas la touche, mais la balle vient bien de ce joueur : c'est lui qui la sort.
        if (s.lastTouchTeam !== p.team) { s.lastTouchTeam = p.team; s.lastTouchPlayer = p.id; s.lastTouchHip = false; s.touches = 0; }
        s.direct = false; s.setUp = false; s.lastTouchTick = s.tick; s.stillTicks = 0;
      }
      return;
    }
  }
}

/** Copie en place de données de même forme : `restore` sert à chaque retour en arrière du jeu en ligne. */
function copyInto<T extends object>(d: T, s: Readonly<T>): void {
  for (const k in s) {
    const v = s[k];
    if (typeof v === 'object' && v !== null) copyInto(d[k] as object, v); else d[k] = v;
  }
}

function partAt(y: number): string {
  if (y < 0.13) return 'foot';
  if (y < 0.45) return 'shin';
  if (y < 0.55) return 'knee';
  if (y < 0.85) return 'thigh';
  if (y < 1.05) return 'buttocks';
  if (y < 1.35) return 'torso';
  if (y < 1.45) return 'shoulder';
  return 'head';
}

function set(p: PlayerState, a: PlayerState['action'], tick: number): void { p.action = a; p.actionTick = tick; }

function newPlayer(id: number, team: Team): PlayerState {
  return {
    id, team, x: 0, z: 0, vx: 0, vz: 0, yaw: team === 0 ? 0 : Math.PI, stamina: PLAYERS.stamina.max,
    action: 'idle', actionTick: 0, lock: 0, charge: 0, shot: 'flat', swingTick: -999, side: 1, kind: 'normal',
    prevDist: 99, closestDist: 99, closestTick: -999, strikeHeld: false, diveHeld: false, diveX: 0, diveZ: 0, calling: 0,
  };
}
