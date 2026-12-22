import * as THREE from 'three/webgpu';
import { DT, PLAYERS, wrap, type Match, type PlayerState } from '@pitz/game-core';
import { animate, type AnimInput, type Mood } from './animate.ts';
import { Pose, Rig, mannequin } from './rig.ts';

/** Fournit le corps d'un joueur : modèle 3D si disponible, sinon mannequin. */
export type BodyFactory = (team: 0 | 1, index: number) => THREE.Object3D;
export const greyBodies: BodyFactory = (team) => mannequin(team === 0 ? 0xa3271c : 0x1f7f8c);

class Actor {
  readonly root = new THREE.Group();
  readonly #rig: Rig;
  readonly #pose = new Pose(); readonly #target = new Pose();
  readonly #a: AnimInput = { t: 0, fwd: 0, strafe: 0, phase: 0, speed: 0, ballSide: 1, lookYaw: 0, lookPitch: 0, holding: false, tired: 0, mood: 'none', moodT: 0, time: 0 };
  px = 0; pz = 0; pyaw = 0; x = 0; z = 0; yaw = 0;
  mood: Mood = 'none'; moodAt = 0;
  #lift = 0;

  constructor(body: THREE.Object3D) { this.root.add(body); this.#rig = new Rig(body); }

  capture(p: Readonly<PlayerState>, first: boolean): void {
    const jump = first || Math.hypot(p.x - this.x, p.z - this.z) > 1.5;
    this.px = jump ? p.x : this.x; this.pz = jump ? p.z : this.z; this.pyaw = jump ? p.yaw : this.yaw;
    this.x = p.x; this.z = p.z; this.yaw = p.yaw;
  }

  update(p: Readonly<PlayerState>, m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3): void {
    const x = this.px + (this.x - this.px) * alpha; const z = this.pz + (this.z - this.pz) * alpha;
    const yaw = this.pyaw + wrap(this.yaw - this.pyaw) * alpha;
    this.root.position.set(x, 0, z); this.root.rotation.y = Math.PI - yaw;
    const a = this.#a; const s = m.state; const fx = Math.sin(yaw); const fz = -Math.cos(yaw);
    a.t = (s.tick - p.actionTick + alpha) * DT; a.time = time;
    a.speed = Math.hypot(p.vx, p.vz);
    const inv = a.speed > 0.05 ? 1 / a.speed : 0;
    const f = (p.vx * fx + p.vz * fz) * inv; const r = (p.vx * -fz + p.vz * fx) * inv;
    const k = Math.min(1, dt * 12); a.fwd += (f - a.fwd) * k; a.strafe += (-r - a.strafe) * k;
    a.phase += a.speed * dt * (2.5 - 0.09 * a.speed);
    const bx = ball.x - x; const bz = ball.z - z; const bd = Math.hypot(bx, bz);
    a.ballSide = bx * -fz + bz * fx >= 0 ? 1 : -1;
    a.lookYaw = clamp(-wrap(Math.atan2(bx, -bz) - yaw), -1.25, 1.25);
    a.lookPitch = clamp(-Math.atan2(ball.y - 1.45, Math.max(0.6, bd)), -0.9, 0.7);
    a.holding = s.phase === 'serve' && !s.tossed && s.server === p.id;
    a.tired = clamp(1 - p.stamina / (PLAYERS.stamina.tiredBelow * 1.5), 0, 1);
    a.mood = s.phase === 'pause' || s.phase === 'over' ? this.mood : 'none'; a.moodT = time - this.moodAt;
    const { rate, lift } = animate(this.#target, p, a);
    const kk = 1 - Math.exp(-rate * dt);
    this.#pose.damp(this.#target, kk); this.#lift += (lift - this.#lift) * Math.min(1, kk * 1.5);
    this.root.updateMatrixWorld(true);
    this.#rig.apply(this.#pose, this.#lift);
  }
}

export class Actors {
  readonly group = new THREE.Group();
  readonly list: Actor[] = [];
  #fresh = true;

  constructor(m: Match, make: BodyFactory) {
    for (const p of m.state.players) { const a = new Actor(make(p.team, p.id % m.playersPerTeam)); this.list.push(a); this.group.add(a.root); }
    this.capture(m);
  }
  capture(m: Match): void { for (const p of m.state.players) this.list[p.id].capture(p, this.#fresh); this.#fresh = false; }
  pointScored(team: 0 | 1, m: Match, time: number): void {
    for (const p of m.state.players) { const a = this.list[p.id]; a.mood = p.team === team ? 'joy' : 'grief'; a.moodAt = time + (p.id % 2) * 0.12; }
  }
  update(m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3): void {
    for (const p of m.state.players) this.list[p.id].update(p, m, alpha, dt, time, ball);
  }
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
