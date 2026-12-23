import { COURT, DT, PHYSICS, PLAYERS } from './config.ts';
import { ALLEY_X, ALLEY_Z, BACK_Z, END_X, LIP_Y, SLOPE_ANGLE, SLOPE_X, WALL_Y, slopeHeight } from './court.ts';
import type { BallState, Shot } from './types.ts';

const R = PHYSICS.ball.radius;
const E = PHYSICS.ball.restitution;
const DAMP = 1 / (1 + DT * PHYSICS.ball.linearDamping);
/** Part de vitesse tangentielle gardée après un contact avec frottement (sphère pleine). */
const GRIP = 1 - 2 / 7;
const SIN = Math.sin(SLOPE_ANGLE);
const COS = Math.cos(SLOPE_ANGLE);

/** Vitesse et hauteur (radians) d'une frappe de qualité ordinaire. Le tir et les bots lisent la même table. */
export function shotLaunch(shot: Shot, charge: number): { speed: number; elev: number } {
  const { speed: [v0, v1], elevationDeg: [e0, e1] } = PLAYERS.strike.shots[shot];
  return { speed: v0 + (v1 - v0) * charge, elev: ((e0 + (e1 - e0) * charge) * Math.PI) / 180 };
}
/** Charge qui ramène la balle à sa hauteur de départ à `dist` mètres, bornée à ce que la frappe permet. */
export function chargeFor(shot: Shot, dist: number): number {
  let lo = 0; let hi = 1;
  for (let i = 0; i < 12; i++) { const c = (lo + hi) / 2; const { speed, elev } = shotLaunch(shot, c); if ((speed * speed * Math.sin(2 * elev)) / PHYSICS.gravity < dist) lo = c; else hi = c; }
  return (lo + hi) / 2;
}

/**
 * Trajectoire approchée, sans moteur physique. Sert au marqueur de chute et aux bots.
 * Le match, lui, n'utilise que Rapier.
 */
export class Path {
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  readonly bounces: Uint8Array;
  readonly capacity: number;
  length = 0;
  firstBounce = -1;
  constructor(capacity = 240) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity); this.y = new Float32Array(capacity);
    this.z = new Float32Array(capacity); this.bounces = new Uint8Array(capacity);
  }

  run(b: Readonly<BallState>, maxBounces = 2): this {
    let { x, y, z, vx, vy, vz } = b;
    let n = 0; let count = 0;
    this.firstBounce = -1;
    while (n < this.capacity) {
      vy -= PHYSICS.gravity * DT;
      vx *= DAMP; vy *= DAMP; vz *= DAMP;
      const pz = z;
      x += vx * DT; y += vy * DT; z += vz * DT;
      const ax = Math.abs(x); const az = Math.abs(z);
      if (az < ALLEY_Z && ax > ALLEY_X - R) {
        const s = Math.sign(x);
        if (Math.abs(pz) >= ALLEY_Z && y < slopeHeight(Math.min(Math.max(ax, ALLEY_X), SLOPE_X))) {
          z = Math.sign(pz) * (ALLEY_Z + R); vz = -vz * E;
        } else if (ax < ALLEY_X && y < LIP_Y) {
          x = s * (ALLEY_X - R); if (vx * s > 0) vx = -vx * E;
        } else if (ax >= SLOPE_X - R && y < WALL_Y) {
          x = s * (SLOPE_X - R); if (vx * s > 0) vx = -vx * E;
        } else if (ax >= ALLEY_X && ax < SLOPE_X) {
          const gap = (y - slopeHeight(ax)) * COS;
          if (gap < R) {
            const nx = -s * SIN; const ny = COS;
            x += nx * (R - gap); y += ny * (R - gap);
            const vn = vx * nx + vy * ny;
            if (vn < 0) {
              const tx = vx - vn * nx; const ty = vy - vn * ny;
              vx = tx * GRIP - vn * E * nx; vy = ty * GRIP - vn * E * ny; vz *= GRIP;
            }
          }
        }
      }
      if (y < R && (Math.abs(x) < ALLEY_X || Math.abs(z) >= ALLEY_Z)) {
        y = R;
        if (vy < 0) {
          vy = -vy * E; vx *= GRIP; vz *= GRIP; count++;
          if (this.firstBounce < 0) this.firstBounce = n;
        }
      }
      this.x[n] = x; this.y[n] = y; this.z[n] = z; this.bounces[n] = count;
      n++;
      if (count >= maxBounces || Math.abs(z) > BACK_Z || Math.abs(x) > SLOPE_X + 0.3
        || (Math.abs(z) > ALLEY_Z && Math.abs(x) > END_X)) break;
    }
    this.length = n;
    return this;
  }
}

/** Angle de tir (radians) pour atteindre un point à vitesse donnée, ou null. Prend l'arc le plus tendu. */
export function elevationFor(dist: number, height: number, speed: number): number | null {
  const g = PHYSICS.gravity; const v2 = speed * speed;
  const disc = v2 * v2 - g * (g * dist * dist + 2 * height * v2);
  if (disc < 0) return null;
  return Math.atan2(v2 - Math.sqrt(disc), g * dist);
}

export const MACAW_HALF = COURT.macaw.height / 2;
