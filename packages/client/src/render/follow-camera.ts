import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, END_X, SLOPE_X, slopeHeight, wrap } from '@pitz/game-core';
import { landing } from './effects.ts';

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
/** Part de l'image où la balle doit rester. */
const SAFE = 0.8;
/** Largeur libre à une profondeur donnée : l'allée, ses pentes, puis la zone de fond, sans marche entre les deux. */
const roomX = (z: number): number => { const k = clamp((Math.abs(z) - ALLEY_Z + 1.4) / 1.6, 0, 1); return SLOPE_X - 0.7 + (END_X - 0.5 - SLOPE_X + 0.7) * k; };

/**
 * Caméra à l'épaule : basse et proche. La visée de la souris est suivie sans retard ; seuls la distance,
 * la hauteur et le léger regard vers la balle sont amortis. Elle recule quand la balle passe derrière le joueur.
 */
export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2200);
  readonly #pivot = new THREE.Vector3(); readonly #v = new THREE.Vector3();
  #shake = 0; #kick = 0; #fresh = true;
  #dist = 3.6; #up = 2.1; #sx = 0.62; #turn = 0; #tilt = 0; #floor = 0; #sideAim = 0.62;

  shake(k: number): void { this.#shake = Math.min(1, this.#shake + k); this.#kick = Math.min(1, this.#kick + k * 0.8); }
  reset(): void { this.#fresh = true; }

  update(dt: number, time: number, player: THREE.Vector3, yaw: number, ball: THREE.Vector3, wide: boolean, shakeScale: number): void {
    const fx = Math.sin(yaw); const fz = -Math.cos(yaw); const fresh = this.#fresh || Math.hypot(player.x - this.#pivot.x, player.z - this.#pivot.z) > 2.5; const k = (r: number): number => (fresh ? 1 : 1 - Math.exp(-r * dt));
    // Une remise en jeu replace tout le monde : la caméra y va d'un coup, sans traverser le terrain.
    this.#pivot.lerp(player, k(16));
    const P = this.#pivot; const bx = ball.x - P.x; const bz = ball.z - P.z;
    // Recul : balle haute, balle ou point de chute derrière le joueur.
    const base = wide ? 5.6 : 3.6; const high = Math.max(0, ball.y - 2.2); let need = 2.9 - (bx * fx + bz * fz); let near = false;
    if (landing.known && landing.t < 1.5) { const lx = landing.x - P.x; const lz = landing.z - P.z; near = Math.hypot(lx, lz) < 7; if (near) need = Math.max(need, Math.min(base + 2.4, 3.5 - (lx * fx + lz * fz))); }
    const want = Math.min(wide ? 11 : 10, Math.max(base + Math.min(1.6, high * 0.32), need));
    const go = (want - this.#dist) * k(want > this.#dist ? 5 : 2.8); this.#dist += fresh ? go : clamp(go, -6 * dt, 8 * dt);
    const over = this.#dist - base; const up = (wide ? 3.1 : 2.1) + over * 0.3; this.#up += (up - this.#up) * k(6);
    // Épaule opposée à la balle, avec un seuil pour ne pas hésiter quand elle est dans l'axe.
    const side = bx * -fz + bz * fx; if (side > 0.7) this.#sideAim = -0.62; else if (side < -0.7) this.#sideAim = 0.62; this.#sx += (this.#sideAim - this.#sx) * k(1.5);

    const p = this.camera.position; p.set(P.x - fx * this.#dist - fz * this.#sx, this.#up, P.z - fz * this.#dist + fx * this.#sx);
    p.z = clamp(p.z, -19.6, 23.5); const rx = roomX(p.z); p.x = clamp(p.x, -rx, rx);
    // Au-dessus des pentes, avec une montée progressive avant leur pied.
    const ax = Math.abs(p.x); const inAlley = clamp((ALLEY_Z + 0.9 - Math.abs(p.z)) / 0.9, 0, 1); const floor = ax > ALLEY_X - 0.8 ? (slopeHeight(Math.max(ALLEY_X, ax)) + 0.6) * clamp((ax - ALLEY_X + 0.8) / 0.8, 0, 1) * inAlley : 0;
    this.#floor = Math.max(floor, this.#floor + (floor - this.#floor) * k(5)); p.y = Math.max(p.y, this.#floor);

    // Le regard part de la visée et ne corrige que ce qu'il faut pour garder la balle dans l'image.
    const hv = (this.camera.fov * Math.PI) / 360; const hh = Math.atan(Math.tan(hv) * this.camera.aspect);
    const dx = ball.x - p.x; const dz = ball.z - p.z; const flat = Math.max(0.4, Math.hypot(dx, dz));
    const off = wrap(Math.atan2(dx, -dz) - yaw); const rest = -Math.atan2(p.y - 1.0, this.#dist + 9);
    const el = Math.atan2(ball.y - p.y, flat) - rest;
    const ahead = clamp((2.2 - Math.abs(off)) * 2, 0, 1); const turn = (clamp(off, -0.9, 0.9) * 0.12 + clamp(off - clamp(off, -hh * SAFE, hh * SAFE), -0.5, 0.5)) * ahead;
    let tilt = clamp(el * 0.12 + el - clamp(el, -hv * SAFE, hv * SAFE), -0.42, 0.62) * ahead;
    if (near) {
      // Le point de chute reste au bas de l'image tant que la balle garde sa place en haut.
      const low = Math.atan2(-p.y, Math.max(0.5, (landing.x - p.x) * fx + (landing.z - p.z) * fz)) - rest; tilt = Math.min(tilt, Math.max(low + hv * 0.86, el - hv * 0.88, -0.24));
    }
    const step = (turn - this.#turn) * k(8); this.#turn += fresh ? step : clamp(step, -2.4 * dt, 2.4 * dt); this.#tilt += (tilt - this.#tilt) * k(8);

    this.#shake = Math.max(0, this.#shake - dt * 4.5); this.#kick *= Math.exp(-11 * dt);
    const s = this.#shake * this.#shake * shakeScale; const a = yaw + this.#turn + Math.sin(time * 71) * s * 0.0045; const b = rest + this.#tilt - this.#kick * 0.016 * shakeScale + Math.sin(time * 93 + 1) * s * 0.0045;
    p.y += Math.sin(time * 83) * s * 0.018;
    this.camera.lookAt(this.#v.set(p.x + Math.sin(a) * Math.cos(b), p.y + Math.sin(b), p.z - Math.cos(a) * Math.cos(b)));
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
