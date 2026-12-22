import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, DT, PHYSICS, PLAYERS, wrap, type BallState, type Match, type PlayerState, type Quality, type StrikeKind } from '@pitz/game-core';
import { SERVE_SIDE, animate, legYawFor, restInput, type Mood } from './animate.ts';
import { Gait } from './gait.ts';
import { Pose, Rig, mannequin } from './rig.ts';

/** Fournit le corps d'un joueur : modèle 3D si disponible, sinon mannequin. */
export type BodyFactory = (team: 0 | 1, index: number) => THREE.Object3D;
export const greyBodies: BodyFactory = (team) => mannequin(team === 0 ? 0xa3271c : 0x1f7f8c);

const S = PLAYERS.strike; const R = PHYSICS.ball.radius;
/** Anticipation du contact, en pas de simulation. */
const AHEAD = 13;
/** Le corps glisse au plus de cette distance vers la balle, bien moins que l'allonge de la règle ; le reste revient à la balle. */
const MAX_SHIFT = 0.5;
/** Recalage maximal de la balle affichée : au-delà, un saut se verrait plus que l'écart. */
const MAX_FIX = 0.6;
/** Durée du recalage de la balle après la frappe, en secondes. */
const STICK = 0.1;

/** Frappes et pas récents, lus par les effets. Anneau fixe : aucune allocation en jeu. */
export interface Hit { n: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; quality: Quality; kind: StrikeKind; speed: number; charge: number }
export const hits = { count: 0, ring: Array.from({ length: 8 }, (): Hit => ({ n: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, quality: 'poor', kind: 'normal', speed: 0, charge: 0 })) };
export const steps = { count: 0, ring: Array.from({ length: 16 }, () => ({ n: -1, x: 0, z: 0, speed: 0 })) };

class Actor {
  readonly root = new THREE.Group();
  readonly #rig: Rig;
  readonly #pose = new Pose(); readonly #target = new Pose(); readonly #gait = new Gait();
  readonly #a = restInput();
  readonly #pelvis: THREE.Object3D | null;
  px = 0; pz = 0; pyaw = 0; x = 0; z = 0; yaw = 0;
  mood: Mood = 'none'; moodAt = 0;
  #lift = 0; #vx = 0; #vz = 0; #loose = false;
  /** Décalage visuel du corps vers la balle, dans le monde. */
  #ox = 0; #oz = 0;
  /** Dernier contact : place de la balle, instant, décalage restant. */
  readonly #hit = new THREE.Vector3(); #hitTick = -999; readonly #fix = new THREE.Vector3(); #fixed = false;
  #near = 0; #side: 1 | -1 = 1; #toss = 0; #held = false;

  constructor(body: THREE.Object3D) { this.root.add(body); this.#rig = new Rig(body); this.#pelvis = this.#rig.bone('pelvis'); this.#a.hip = this.#rig.pelvisHeight; }

  capture(p: Readonly<PlayerState>, tick: number, bx: number, by: number, bz: number, first: boolean): void {
    const jump = first || Math.hypot(p.x - this.x, p.z - this.z) > 1.5;
    this.px = jump ? p.x : this.x; this.pz = jump ? p.z : this.z; this.pyaw = jump ? p.yaw : this.yaw;
    if (jump) { this.#ox = this.#oz = 0; this.#hitTick = -999; }
    if (!jump && this.#dug && this.#hitTick !== tick) {
      this.#hitTick = tick; this.#hit.set(bx, by, bz); this.#fixed = false;
      // L'aide au placement déplace le joueur d'un coup : le corps affiché, lui, garde sa continuité.
      const ex = p.x - (this.x + p.vx * DT); const ez = p.z - (this.z + p.vz * DT);
      if (Math.hypot(ex, ez) < 0.6) { this.px += ex; this.pz += ez; this.#ox -= ex; this.#oz -= ez; }
    }
    this.#dug = false; this.x = p.x; this.z = p.z; this.yaw = p.yaw;
  }
  #hitId = -1; #dug = false; #after = false; #since = 0;
  /** Une frappe de ce joueur vient d'être simulée : le prochain `capture` en garde le point de contact. */
  struck(id: number): void { this.#dug = true; this.#hitId = id; }

  /** `ball` est la balle affichée : elle est recalée contre la hanche autour de la frappe, puis rendue à sa trajectoire. */
  update(p: Readonly<PlayerState>, m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3): void {
    const a = this.#a; const s = m.state; const live = s.phase === 'rally' || s.phase === 'serve';
    const yaw = this.pyaw + wrap(this.yaw - this.pyaw) * alpha; const fx = Math.sin(yaw); const fz = -Math.cos(yaw);
    const x = this.px + (this.x - this.px) * alpha; const z = this.pz + (this.z - this.pz) * alpha;
    a.t = (s.tick - p.actionTick + alpha) * DT; a.time = time;
    // Vitesse affichée et accélération lissée.
    a.speed = Math.hypot(p.vx, p.vz); const inv = a.speed > 0.05 ? 1 / a.speed : 0;
    const f = (p.vx * fx + p.vz * fz) * inv; const r = (p.vx * -fz + p.vz * fx) * inv;
    const k = 1 - Math.exp(-13 * dt); a.fwd += (f - a.fwd) * k; a.strafe += (-r - a.strafe) * k;
    if (dt > 0) {
      const q = 1 - Math.exp(-9 * dt); const ax = (p.vx - this.#vx) / 0.11; const az = (p.vz - this.#vz) / 0.11; this.#vx += (p.vx - this.#vx) * q; this.#vz += (p.vz - this.#vz) * q;
      a.accF = ax * fx + az * fz; a.accS = -(ax * -fz + az * fx);
    }
    a.legYaw += (legYawFor(a.fwd, a.strafe, a.speed, a.legYaw) - a.legYaw) * (1 - Math.exp(-11 * dt));
    a.lead = this.#gait.lead; a.bob = this.#gait.bob;

    // Contact : prévu pendant la frappe armée, connu ensuite.
    const since = (s.tick - this.#hitTick + alpha) * DT; const after = this.#hitTick > 0 && since < 0.45 && since > -0.05;
    let near = 0;
    if (after) near = since < 0.05 ? 1 : Math.exp(-(since - 0.05) * 9);
    else if (live && (p.action === 'swing' || p.action === 'charge' || p.action === 'dive') && !(s.phase === 'serve' && !s.tossed)) {
      const n = predict(p, s.ball); if (n >= 0) { near = Math.max(0, 1 - Math.max(0, n - alpha) / (AHEAD - 2)); this.#hit.set(hx, hy, hz); if (p.action === 'charge') near *= 0.35; }
    }
    // L'anticipation monte vite mais jamais d'un coup ; au contact, elle est entière.
    this.#near = after ? near : this.#near + (near - this.#near) * (1 - Math.exp(-(near > this.#near ? 30 : 12) * dt)); a.near = this.#near;
    const cx = this.#hit.x - x - this.#ox; const cz = this.#hit.z - z - this.#oz;
    if (after) this.#side = p.side; else if (this.#near < 0.25) { const q = near > 0 ? this.#hit : ball; const v = (q.x - x) * -fz + (q.z - z) * fx; if (Math.abs(v) > 0.06) this.#side = v >= 0 ? 1 : -1; }
    a.ballSide = this.#side; a.hitY = this.#hit.y;
    if (this.#near > 0.02 && since < 0.03) { const right = (cx * -fz + cz * fx) * this.#side; const front = cx * fx + cz * fz; a.bearing = Math.atan2(front, Math.max(0.12, right)); }

    // Glissement du corps vers la balle. Les pieds restent plantés : c'est le bassin qui va la chercher.
    const pel = this.#pelvis;
    if (pel && dt > 0) {
      const w = near > 0 ? ease(near) : 0; let tx = 0; let tz = 0;
      if (w > 0) {
        const gx = pel.matrixWorld.elements[12]; const gz = pel.matrixWorld.elements[14]; let nx = this.#hit.x - gx; let nz = this.#hit.z - gz;
        // Balle sous le bassin : on la prend par le côté.
        const sx = -fz * this.#side; const sz = fx * this.#side; nx += sx * 0.1; nz += sz * 0.1; const nl = Math.hypot(nx, nz) || 1; const gap = this.#rig.hipRadius + R;
        tx = this.#ox + this.#hit.x - (nx / nl) * gap - gx; tz = this.#oz + this.#hit.z - (nz / nl) * gap - gz; const l = Math.hypot(tx, tz); const most = p.action === 'dive' ? MAX_SHIFT * 1.6 : MAX_SHIFT; if (l > most) { tx *= most / l; tz *= most / l; }
        tx *= w; tz *= w;
      }
      if (s.phase === 'serve' && s.server === p.id) { tx += fz * SERVE_SIDE * (1 - w); tz -= fx * SERVE_SIDE * (1 - w); }
      const q = 1 - Math.exp(-(after ? (since < 0.05 ? 40 : 9) : w > 0 ? 24 : 8) * dt); this.#ox += (tx - this.#ox) * q; this.#oz += (tz - this.#oz) * q;
    }

    if (Math.abs(z) < ALLEY_Z && Math.abs(x) < ALLEY_X) this.#ox = clamp(x + this.#ox, 0.24 - ALLEY_X, ALLEY_X - 0.24) - x;
    this.root.position.set(x + this.#ox, 0, z + this.#oz); this.root.rotation.y = Math.PI - yaw;
    const bx = ball.x - x; const bz = ball.z - z; const bd = Math.hypot(bx, bz);
    a.lookYaw = clamp(-wrap(Math.atan2(bx, -bz) - yaw), -1.25, 1.25);
    a.lookPitch = clamp(-Math.atan2(ball.y - 1.45, Math.max(0.6, bd)), -0.9, 0.7);
    a.holding = s.phase === 'serve' && !s.tossed && s.server === p.id;
    if (this.#held && !a.holding && s.tossed && s.phase === 'serve') this.#toss = 1; this.#held = a.holding; this.#toss = Math.max(0, this.#toss - dt / 0.38); a.toss = this.#toss;
    a.tired = clamp(1 - p.stamina / (PLAYERS.stamina.tiredBelow * 1.5), 0, 1);
    a.mood = s.phase === 'pause' || s.phase === 'over' ? (time >= this.moodAt ? this.mood : 'none') : 'none'; a.moodT = time - this.moodAt;

    const { rate, lift } = animate(this.#target, p, a);
    const kk = 1 - Math.exp(-rate * dt);
    this.#pose.damp(this.#target, kk); this.#lift += (lift - this.#lift) * (1 - Math.exp(-Math.max(rate, after && since < 0.06 ? 85 : 24) * dt));
    this.#feet(dt, p);
    this.root.updateMatrixWorld(true);
    this.#rig.apply(this.#pose, this.#lift);
    this.#after = after; this.#since = since;
  }

  #feet(dt: number, p: Readonly<PlayerState>): void {
    const th = this.root.rotation.y; const g = this.#gait;
    // Au sol, les jambes suivent le corps ; en se relevant, les appuis repartent de là où sont vraiment les pieds.
    if (this.#target.ik < 0.02) { this.#loose = true; return; }
    if (this.#loose) { this.#loose = false; for (let i = 0; i < 2; i++) { const b = this.#rig.bone(i ? 'foot_r' : 'foot_l'); if (b) g.plant(i as 0 | 1, b.matrixWorld.elements[12], b.matrixWorld.elements[14], th); } }
    if (dt <= 0) return;
    g.wall = Math.abs(p.z) < ALLEY_Z + 0.35 && Math.abs(p.x) < ALLEY_X ? ALLEY_X - 0.1 : Infinity;
    g.update(this.#target, this.#pose, this.root.position.x, this.root.position.z, th, p.vx, p.vz, dt);
    if (g.landed) { const q = steps.ring[steps.count % 16]; const f = g.at((g.landed - 1) as 0 | 1); q.n = steps.count++; q.x = f.x; q.z = f.z; q.speed = this.#a.speed + Math.hypot(this.#a.accF, this.#a.accS) * 0.12; }
  }

  /** Priorité sur la balle affichée : une frappe faite passe avant toute frappe attendue. */
  get claim(): number { return this.#after ? (this.#since < STICK ? 3 - this.#since : 0) : this.#near > 0.72 ? this.#near : 0; }

  /** Amène la balle au bord de la ceinture dans les dernières images avant la frappe, l'y retient un instant, puis la libère. */
  stick(ball: THREE.Vector3): void {
    const pel = this.#pelvis; if (!pel) return; const after = this.#after; const since = this.#since; const e = pel.matrixWorld.elements; const pre = !after && this.#near > 0.72 ? ease((this.#near - 0.72) / 0.28) : 0;
    if (!after && pre <= 0) return; if (after && since >= STICK) return;
    if (!this.#fixed || !after) {
      let nx = this.#hit.x - e[12]; let nz = this.#hit.z - e[14]; const l = Math.hypot(nx, nz); if (l > 0.02) { nx /= l; nz /= l; } else { nx = this.#side; nz = 0; }
      const g = this.#rig.hipRadius + R; this.#fix.set(e[12] + nx * g, clamp(this.#hit.y, e[13] - 0.08, e[13] + 0.14), e[14] + nz * g); v.subVectors(this.#fix, this.#hit); const far = v.length(); if (far > MAX_FIX) this.#fix.copy(this.#hit).addScaledVector(v, MAX_FIX / far); if (after) { this.#fixed = true; const h = hits.ring[this.#hitId % 8]; if (h.n === this.#hitId) { h.x = this.#fix.x; h.y = this.#fix.y; h.z = this.#fix.z; } }
    }
    if (after) { const h = (1 - Math.max(0, since) / STICK) ** 2; ball.lerp(this.#fix, h); }
    else { v.subVectors(this.#fix, this.#hit).multiplyScalar(pre); ball.add(v); }
  }
}
const v = new THREE.Vector3();

let hx = 0; let hy = 0; let hz = 0;
/** Pas restants avant le contact probable, ou -1. Même critère que la règle : la balle est à portée et ne s'approche plus. */
function predict(p: Readonly<PlayerState>, b: Readonly<BallState>): number {
  const dive = p.action === 'dive'; const reach = S.reach + S.assist; let last = 99; let y = b.y; let vy = b.vy;
  for (let n = 0; n <= AHEAD; n++) {
    const t = n * DT; const x = b.x + b.vx * t; const z = b.z + b.vz * t; const dx = x - p.x - p.vx * t; const dz = z - p.z - p.vz * t;
    if (dive) { if (Math.hypot(dx - p.diveX * 0.5, dz - p.diveZ * 0.5) < PLAYERS.dive.reach && y < PLAYERS.dive.maxBallHeight) { hx = x; hy = y; hz = z; return n; } }
    else {
      const d = Math.hypot(dx, dz, (y - S.hipHeight) * S.verticalWeight);
      if (d >= last && last <= reach && hy > S.minBallHeight && hy < S.maxBallHeight) return n - 1;
      last = d; hx = x; hy = y; hz = z; if (d < 0.2) return n;
    }
    vy -= PHYSICS.gravity * DT; y += vy * DT; if (y < R) { y = R; vy = -vy * PHYSICS.ball.restitution; }
  }
  return -1;
}

export class Actors {
  readonly group = new THREE.Group();
  readonly list: Actor[] = [];
  #fresh = true; #bx = 0; #by = 0; #bz = 0;

  constructor(m: Match, make: BodyFactory) {
    for (const p of m.state.players) { const a = new Actor(make(p.team, p.id % m.playersPerTeam)); this.list.push(a); this.group.add(a.root); }
    this.capture(m);
  }
  /** À appeler après chaque pas simulé, une seule fois. */
  /** Libère les squelettes : sans cela, chaque match laisse des textures d'os sur la carte graphique. */
  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) { s.skeleton.dispose(); (s as unknown as THREE.EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); } });
  }
  capture(m: Match): void {
    const s = m.state; const b = s.ball;
    if (!this.#fresh) for (const e of m.events) if (e.type === 'serve') this.#fresh = true; else if (e.type === 'strike') {
      this.list[e.player].struck(hits.count); const h = hits.ring[hits.count % 8]; h.n = hits.count++; h.x = this.#bx; h.y = this.#by; h.z = this.#bz; h.vx = b.vx; h.vy = b.vy; h.vz = b.vz; h.quality = e.quality; h.kind = e.kind; h.speed = e.speed; h.charge = e.charge;
    }
    for (const p of s.players) this.list[p.id].capture(p, s.tick, this.#bx, this.#by, this.#bz, this.#fresh);
    this.#fresh = false; this.#bx = b.x; this.#by = b.y; this.#bz = b.z;
  }
  pointScored(team: 0 | 1, m: Match, time: number): void {
    for (const p of m.state.players) { const a = this.list[p.id]; a.mood = p.team === team ? 'joy' : 'grief'; a.moodAt = time + (p.id % 2) * 0.12; }
  }
  /** Déplace aussi `ball`, la balle affichée, pour qu'elle touche la hanche au moment de la frappe. */
  update(m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3): void {
    for (const p of m.state.players) this.list[p.id].update(p, m, alpha, dt, time, ball);
    let best: Actor | null = null; for (const a of this.list) if (a.claim > (best?.claim ?? 0)) best = a; best?.stick(ball);
  }
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
