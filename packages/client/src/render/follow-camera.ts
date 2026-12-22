import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, END_X, SLOPE_X, slopeHeight, wrap } from '@pitz/game-core';

/** Caméra à l'épaule : basse, proche, elle garde la balle dans le cadre et ne traverse pas les pentes. */
export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2200);
  readonly #pos = new THREE.Vector3(); readonly #look = new THREE.Vector3(); readonly #v = new THREE.Vector3();
  #shake = 0; #pull = 0; #lookY = 1.2; #fresh = true;
  #sx = 0.55;

  shake(k: number): void { this.#shake = Math.min(1, this.#shake + k); }
  reset(): void { this.#fresh = true; }

  update(dt: number, time: number, player: THREE.Vector3, yaw: number, ball: THREE.Vector3, wide: boolean, shakeScale: number): void {
    const fx = Math.sin(yaw); const fz = -Math.cos(yaw); const k = (r: number): number => (this.#fresh ? 1 : 1 - Math.exp(-r * dt));
    const bx = ball.x - player.x; const bz = ball.z - player.z; const bd = Math.hypot(bx, bz);
    const high = Math.max(0, ball.y - 2.2);
    this.#pull += (Math.min(2.2, high * 0.38) - this.#pull) * k(3.5);
    const dist = (wide ? 5.6 : 3.5) + this.#pull; const up = (wide ? 3.1 : 2.05) + this.#pull * 0.22;
    const side = bx * -fz + bz * fx;
    this.#sx += ((side > 0.4 ? -0.62 : side < -0.4 ? 0.62 : this.#sx) - this.#sx) * k(1.6);
    const p = this.#v.set(player.x - fx * dist + -fz * this.#sx, up, player.z - fz * dist + fx * this.#sx);
    // Rester au-dessus des pentes et dans le terrain.
    const lim = Math.abs(p.z) > ALLEY_Z + 0.4 ? END_X - 0.3 : SLOPE_X - 0.6;
    p.x = Math.max(-lim, Math.min(lim, p.x));
    if (Math.abs(p.z) < ALLEY_Z + 0.4 && Math.abs(p.x) > ALLEY_X - 0.35) p.y = Math.max(p.y, slopeHeight(Math.max(ALLEY_X, Math.abs(p.x))) + 0.55);
    p.z = Math.max(-19.6, Math.min(23.5, p.z));
    this.#pos.lerp(p, k(11));
    // Le regard suit surtout la visée ; il monte et glisse vers la balle.
    const ang = Math.abs(wrap(Math.atan2(bx, -bz) - yaw));
    const w = bd > 0.5 && ang < 1.1 ? 0.22 : 0;
    const ahead = 9;
    const tx = player.x + fx * ahead + (ball.x - player.x - fx * ahead) * w; const tz = player.z + fz * ahead + (ball.z - player.z - fz * ahead) * w;
    const want = 1.0 + Math.min(5.5, high * (bd < 7 ? 1.25 : 0.65));
    this.#lookY += (want - this.#lookY) * k(5);
    this.#look.lerp(this.#v.set(tx, this.#lookY, tz), k(14));
    this.camera.position.copy(this.#pos);
    this.#shake = Math.max(0, this.#shake - dt * 4.5);
    const s = this.#shake * this.#shake * 0.055 * shakeScale;
    this.camera.position.x += Math.sin(time * 71) * s; this.camera.position.y += Math.sin(time * 93 + 1) * s;
    this.camera.lookAt(this.#look);
    this.#fresh = false;
  }

  /** Écart horizontal de la balle si elle sort du champ, sinon null. */
  offscreen(ball: THREE.Vector3): number | null {
    const v = this.#v.copy(ball).project(this.camera);
    if (v.z < 1 && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.97) return null;
    this.camera.getWorldDirection(v);
    return wrap(Math.atan2(ball.x - this.camera.position.x, -(ball.z - this.camera.position.z)) - Math.atan2(v.x, -v.z));
  }
}
