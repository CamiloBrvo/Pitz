import RAPIER from '@dimforge/rapier3d-compat';
import { COURT, DT, PHYSICS } from './config.ts';
import { ALLEY_X, ALLEY_Z, BACK_Z, LIP_Y, MACAWS, SLOPE_X, TOP_Y, WALL_Y } from './court.ts';
import type { BallState } from './types.ts';

export type SurfaceKind = 'floor' | 'slope' | 'wall' | 'macaw';
export interface Hit { kind: SurfaceKind; index: number }

let ready: Promise<void> | null = null;
/** À attendre une fois avant de créer un match. */
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

const NO_TURN = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

/** Monde Rapier : une seule balle dynamique, le terrain en volumes simples. */
export class BallWorld {
  readonly #world: RAPIER.World;
  readonly #ball: RAPIER.RigidBody;
  readonly #ballDesc: RAPIER.ColliderDesc;
  #ballCollider: RAPIER.Collider;
  /** Surfaces, dans l'ordre des bits de `contacts` : les aras d'abord, pour qu'un ara touché en même temps que la pente compte. */
  readonly #kinds: Hit[] = [];
  readonly #bits = new Map<number, number>();
  readonly #queue = new RAPIER.EventQueue(true);
  readonly hits: Hit[] = [];
  readonly #v = { x: 0, y: 0, z: 0 };
  /** Contacts actifs dans Rapier : ils dépendent du passé du monde, pas de l'état du match. */
  #active = 0;
  readonly #onContact = (h1: number, h2: number, started: boolean): void => {
    const ball = this.#ballCollider.handle;
    const bit = h1 === ball ? this.#bits.get(h2) : h2 === ball ? this.#bits.get(h1) : undefined;
    if (bit === undefined) return;
    if (started) this.#active |= bit; else this.#active &= ~bit;
  };

  constructor() {
    const w = (this.#world = new RAPIER.World({ x: 0, y: -PHYSICS.gravity, z: 0 }));
    w.timestep = DT;
    const b = PHYSICS.ball;
    this.#ball = w.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false)
        .setLinearDamping(b.linearDamping).setAngularDamping(b.angularDamping),
    );
    // La balle porte la restitution et la friction ; Min évite que Rapier fasse la moyenne avec le sol.
    this.#ballDesc = RAPIER.ColliderDesc.ball(b.radius).setMass(b.mass)
        .setRestitution(b.restitution).setFriction(b.friction)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.#ballCollider = w.createCollider(this.#ballDesc, this.#ball);
    for (const m of MACAWS) {
      const c = COURT.macaw;
      this.#add(
        RAPIER.ColliderDesc.cuboid(c.depth / 2, c.height / 2, c.width / 2).setTranslation(m.x, m.y, m.z),
        'macaw', m.index, PHYSICS.macawRestitution,
      );
    }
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
    }
  }

  #add(desc: RAPIER.ColliderDesc, kind: SurfaceKind, index: number, restitution = 1): void {
    const c = this.#world.createCollider(desc.setRestitution(restitution).setFriction(1));
    this.#bits.set(c.handle, 1 << this.#kinds.length); this.#kinds.push({ kind, index });
  }

  /**
   * Avance la balle d'un pas et renvoie ses contacts. Tout part de `b` et de `contacts`, rien du passé du monde :
   * un match restauré rejoue ainsi exactement les mêmes pas, rebonds et aras compris.
   */
  step(b: BallState, contacts: number): number {
    const v = this.#v; const ball = this.#ball;
    v.x = b.x; v.y = b.y; v.z = b.z; ball.setTranslation(v, true); ball.setRotation(NO_TURN, true);
    v.x = b.vx; v.y = b.vy; v.z = b.vz; ball.setLinvel(v, true);
    v.x = b.wx; v.y = b.wy; v.z = b.wz; ball.setAngvel(v, true);
    if (this.#active !== 0) {
      // Après un contact, un collider neuf : Rapier n'offre pas d'autre moyen d'oublier les impulsions du pas d'avant.
      this.#world.removeCollider(this.#ballCollider, false); this.#active = 0;
      this.#ballCollider = this.#world.createCollider(this.#ballDesc, ball);
    }
    this.#world.step(this.#queue);
    this.#queue.drainCollisionEvents(this.#onContact);
    this.hits.length = 0;
    const fresh = this.#active & ~contacts;
    for (let i = 0; fresh >> i !== 0; i++) if ((fresh >> i) & 1) this.hits.push(this.#kinds[i]);
    ball.translation(v); b.x = v.x; b.y = v.y; b.z = v.z;
    ball.linvel(v); b.vx = v.x; b.vy = v.y; b.vz = v.z;
    ball.angvel(v); b.wx = v.x; b.wy = v.y; b.wz = v.z;
    return this.#active;
  }

  dispose(): void { this.#queue.free(); this.#world.free(); }
}
