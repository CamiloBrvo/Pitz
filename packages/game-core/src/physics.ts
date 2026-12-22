import RAPIER from '@dimforge/rapier3d-compat';
import { COURT, DT, PHYSICS } from './config.ts';
import { ALLEY_X, ALLEY_Z, BACK_Z, END_X, LIP_Y, MACAWS, SLOPE_X, TOP_Y, WALL_Y } from './court.ts';
import type { BallState } from './types.ts';

export type SurfaceKind = 'floor' | 'slope' | 'wall' | 'macaw';
export interface Hit { kind: SurfaceKind; index: number }

let ready: Promise<void> | null = null;
/** À attendre une fois avant de créer un match. */
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

/** Monde Rapier : une seule balle dynamique, le terrain en volumes simples. */
export class BallWorld {
  readonly #world: RAPIER.World;
  readonly #ball: RAPIER.RigidBody;
  readonly #ballCollider: RAPIER.Collider;
  readonly #kinds = new Map<number, Hit>();
  readonly #queue = new RAPIER.EventQueue(true);
  readonly hits: Hit[] = [];
  readonly #v = { x: 0, y: 0, z: 0 };

  constructor() {
    const w = (this.#world = new RAPIER.World({ x: 0, y: -PHYSICS.gravity, z: 0 }));
    w.timestep = DT;
    const b = PHYSICS.ball;
    this.#ball = w.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false)
        .setLinearDamping(b.linearDamping).setAngularDamping(b.angularDamping),
    );
    // La balle porte la restitution et la friction ; Min évite que Rapier fasse la moyenne avec le sol.
    this.#ballCollider = w.createCollider(
      RAPIER.ColliderDesc.ball(b.radius).setMass(b.mass)
        .setRestitution(b.restitution).setFriction(b.friction)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      this.#ball,
    );
    const len = BACK_Z + 8;
    this.#add(RAPIER.ColliderDesc.cuboid(30, 0.5, len).setTranslation(0, -0.5, 0), 'floor', 0);
    for (const s of [-1, 1]) {
      const i = s < 0 ? 0 : 1;
      const pts: number[] = [];
      for (const z of [-ALLEY_Z, ALLEY_Z]) {
        pts.push(s * ALLEY_X, -0.2, z, s * ALLEY_X, LIP_Y, z, s * SLOPE_X, TOP_Y, z, s * SLOPE_X, -0.2, z);
      }
      this.#add(RAPIER.ColliderDesc.convexHull(new Float32Array(pts))!, 'slope', i);
      const half = COURT.building.width / 2 + 1;
      this.#add(RAPIER.ColliderDesc.cuboid(half, WALL_Y / 2, ALLEY_Z).setTranslation(s * (SLOPE_X + half), WALL_Y / 2, 0), 'wall', i);
      void END_X;
    }
    for (const m of MACAWS) {
      const c = COURT.macaw;
      this.#add(
        RAPIER.ColliderDesc.cuboid(c.depth / 2, c.height / 2, c.width / 2).setTranslation(m.x, m.y, m.z),
        'macaw', m.index, PHYSICS.macawRestitution,
      );
    }
  }

  #add(desc: RAPIER.ColliderDesc, kind: SurfaceKind, index: number, restitution = 1): void {
    const c = this.#world.createCollider(desc.setRestitution(restitution).setFriction(1));
    this.#kinds.set(c.handle, { kind, index });
  }

  write(b: Readonly<BallState>): void {
    const v = this.#v;
    v.x = b.x; v.y = b.y; v.z = b.z; this.#ball.setTranslation(v, true);
    v.x = b.vx; v.y = b.vy; v.z = b.vz; this.#ball.setLinvel(v, true);
    v.x = b.wx; v.y = b.wy; v.z = b.wz; this.#ball.setAngvel(v, true);
  }

  /** Amène la balle à la vitesse voulue par une impulsion. */
  impulseTo(b: BallState, vx: number, vy: number, vz: number): void {
    const m = PHYSICS.ball.mass; const v = this.#v;
    v.x = (vx - b.vx) * m; v.y = (vy - b.vy) * m; v.z = (vz - b.vz) * m;
    this.#ball.applyImpulse(v, true);
    b.vx = vx; b.vy = vy; b.vz = vz;
  }

  step(b: BallState): void {
    this.hits.length = 0;
    this.#world.step(this.#queue);
    this.#queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const hit = this.#kinds.get(h1 === this.#ballCollider.handle ? h2 : h1);
      if (hit) this.hits.push(hit);
    });
    const p = this.#ball.translation(); const v = this.#ball.linvel(); const w = this.#ball.angvel();
    b.x = p.x; b.y = p.y; b.z = p.z;
    b.vx = v.x; b.vy = v.y; b.vz = v.z;
    b.wx = w.x; b.wy = w.y; b.wz = w.z;
  }

  dispose(): void { this.#queue.free(); this.#world.free(); }
}
