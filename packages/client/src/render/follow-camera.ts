import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, END_X, PLAYERS, SLOPE_X, slopeHeight, wrap } from '@pitz/game-core';
import { landing } from './effects.ts';

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
/** Bornes arrondies : le maximum et le minimum sans cassure. `r` est la largeur de l'arrondi ; le résultat reste du bon côté. */
const over = (a: number, b: number, r: number): number => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + r * r));
const under = (a: number, b: number, r: number): number => 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + r * r));
const soft = (t: number): number => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
/** Cadrage de base, en mètres et en degrés. Proche du joueur : on est dans l'action, et la vitesse se sent. */
export const VIEW = { dist: 2.5, up: 1.72, side: 0.58, fov: 60, behind: 2.1, sprint: 8 };
/** Part de l'image où la balle doit rester. */
const SAFE = 0.7;
/** Largeur libre à une profondeur donnée : l'allée, ses pentes, puis la zone de fond, sans marche entre les deux. */
const roomX = (z: number): number => SLOPE_X - 0.7 + (END_X - 0.5 - SLOPE_X + 0.7) * soft((Math.abs(z) - ALLEY_Z + 1.6) / 1.8);

/**
 * Ressort critique : rejoint sa cible au plus vite sans la dépasser, avec une vitesse continue. Une cible qui saute est d'abord
 * arrondie (`#t`), l'accélération reste donc continue elle aussi. Solution exacte : le mouvement ne dépend pas de la cadence.
 */
class Spring {
  x: number; v = 0; #t: number; readonly #w: number; readonly #pre: number;
  constructor(x: number, w: number, pre = w * 2.2) { this.x = this.#t = x; this.#w = w; this.#pre = pre; }
  set(x: number): void { this.x = this.#t = x; this.v = 0; }
  /** `most` : vitesse à ne pas dépasser, approchée en douceur. */
  to(target: number, dt: number, most = 0): number {
    const w = this.#w; const p = this.#pre; const d0 = this.#t - target; const ep = Math.exp(-p * dt); this.#t = target + d0 * ep;
    // Moyenne de la cible arrondie pendant le pas : exacte à toute cadence usuelle.
    let goal = target + (d0 * (1 - ep)) / Math.max(1e-6, p * dt); if (most) { const e = (most * 2.72) / w; goal = this.x + e * Math.tanh((goal - this.x) / e); }
    const e = this.x - goal; const c = (this.v + w * e) * dt; const k = Math.exp(-w * dt); this.x = goal + (e + c) * k; this.v = (this.v - w * c) * k; return this.x;
  }
}

/** Avance sur la course du joueur (le ressort et son arrondi en retardent 0,19 s) et sur celle de la balle, en secondes. */
const LEAD = 0.15; const AHEAD = 0.18;
const RUN = PLAYERS.runSpeed * 1.04; const SPRINT = PLAYERS.sprintSpeed;
/** Part de `v` au-delà de ±`m`, sans cassure au seuil. */
const beyond = (v: number, m: number): number => over(0, v - m, 0.05) - over(0, -v - m, 0.05);

/**
 * Caméra à l'épaule : basse et proche. La visée de la souris est suivie sans retard ; tout le reste (place, recul, hauteur,
 * épaule, regard vers la balle, champ) passe par des ressorts critiques. Elle recule quand la balle passe derrière le joueur.
 */
export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.1, 2200);
  readonly #v = new THREE.Vector3(); readonly #last = new THREE.Vector3(); readonly #ball0 = new THREE.Vector3();
  #shake = 0; #fresh = true; #sideAim = VIEW.side; #lx = 0; #lz = 0;
  /** Joueur suivi, et sa vitesse lissée pour l'anticipation. */
  readonly #px = new Spring(0, 13); readonly #pz = new Spring(0, 13); readonly #vx = new Spring(0, 45); readonly #vz = new Spring(0, 45);
  readonly #bx = new Spring(0, 16); readonly #by = new Spring(0, 16); readonly #bz = new Spring(0, 16);
  readonly #dist = new Spring(VIEW.dist, 7.5); readonly #up = new Spring(VIEW.up, 7); readonly #side = new Spring(VIEW.side, 3); readonly #turn = new Spring(0, 11); readonly #tilt = new Spring(0, 11);
  readonly #near = new Spring(0, 9); readonly #wide = new Spring(0, 3.2); readonly #kick = new Spring(0, 16);

  /** Raccord depuis une autre vue : pose de départ, avancement de 0 à 1 et durée. */
  readonly #p0 = new THREE.Vector3(); readonly #q0 = new THREE.Quaternion(); readonly #q1 = new THREE.Quaternion(); #f0 = 60; #mix = 1; #span = 1; #far = false;

  /** Champ du jeu, indépendant d'un plan de cinématique encore à l'écran. */
  get fov(): number { return VIEW.fov + this.#wide.x; }
  /** Glisse de la vue actuelle vers celle du jeu. Trop loin, la caméra traverserait le décor : la coupe est alors franche. */
  blend(seconds: number): void { const c = this.camera; this.#p0.copy(c.position); this.#q0.copy(c.quaternion); this.#f0 = c.fov; this.#span = Math.max(0.01, seconds); this.#mix = seconds > 0 ? 0 : 1; this.#far = false; }
  /** Coupe, puis descente derrière le joueur : la partie commence dans le même mouvement. */
  arrive(seconds: number): void { this.reset(); this.#span = Math.max(0.01, seconds); this.#mix = seconds > 0 ? 0 : 1; this.#far = true; }

  /** Tremblement, réservé aux grands chocs (la pierre d'un ara). */
  shake(k: number): void { this.#shake = Math.min(1, this.#shake + k); }
  /** Poids d'une frappe : le regard plonge à peine et revient, sans trembler. */
  push(k: number): void { this.#kick.v = Math.min(0.5, this.#kick.v + k * 0.34); }
  reset(): void { this.#fresh = true; this.#mix = 1; }

  update(dt: number, time: number, player: THREE.Vector3, yaw: number, ball: THREE.Vector3, wide: boolean, shakeScale: number): void {
    const fx = Math.sin(yaw); const fz = -Math.cos(yaw);
    // Une remise en jeu replace tout le monde : la caméra y va d'un coup, sans traverser le terrain.
    const fresh = this.#fresh || Math.hypot(player.x - this.#last.x, player.z - this.#last.z) > 1.2; const cut = Math.hypot(ball.x - this.#ball0.x, ball.y - this.#ball0.y, ball.z - this.#ball0.z) > 2.5;
    if (fresh) { this.#last.copy(player); this.#px.set(player.x); this.#pz.set(player.z); this.#vx.set(0); this.#vz.set(0); this.#kick.set(0); } if (fresh || cut) { this.#ball0.copy(ball); this.#bx.set(0); this.#by.set(0); this.#bz.set(0); }
    const vx = this.#vx.to((player.x - this.#last.x) / dt, dt); const vz = this.#vz.to((player.z - this.#last.z) / dt, dt); this.#last.copy(player);
    // L'avance compense le retard du ressort et regarde un peu où l'on court.
    const Px = this.#px.to(player.x + vx * LEAD, dt); const Pz = this.#pz.to(player.z + vz * LEAD, dt);
    // La balle est lue un instant plus loin sur sa course : le regard part à temps sans avoir à se presser.
    const qx = ball.x + this.#bx.to((ball.x - this.#ball0.x) / dt, dt) * AHEAD; const qy = Math.max(0.1, ball.y + this.#by.to((ball.y - this.#ball0.y) / dt, dt) * AHEAD * 0.6); const qz = ball.z + this.#bz.to((ball.z - this.#ball0.z) / dt, dt) * AHEAD; this.#ball0.copy(ball);

    // Recul : balle haute, balle ou point de chute derrière le joueur.
    const bx = qx - Px; const bz = qz - Pz; const base = wide ? 4.6 : VIEW.dist; const known = landing.known && landing.t < 1.5; if (known) { this.#lx = landing.x; this.#lz = landing.z; } const lx = this.#lx - Px; const lz = this.#lz - Pz;
    const seen = known && Math.hypot(lx, lz) < 7 ? 1 : 0; if (fresh) this.#near.set(seen); const near = clamp(this.#near.to(seen, dt), 0, 1);
    const need = VIEW.behind - (bx * fx + bz * fz); const drop = under(base + 2.4, 3.5 - (lx * fx + lz * fz), 0.5); const high = over(0, qy - 2.2, 0.8) * 0.5;
    const back = under(wide ? 11 : 10, over(base + under(2.2, high, 0.3) - 0.06, over(need, need + (drop - need) * near, 0.3), 0.7), 0.6);
    if (fresh) this.#dist.set(back); const dist = this.#dist.to(back, dt, 14);
    const height = (wide ? 2.7 : VIEW.up) + (dist - base) * 0.3; if (fresh) this.#up.set(height); const up = this.#up.to(height, dt);
    // Épaule opposée à la balle, avec un seuil pour ne pas hésiter quand elle est dans l'axe.
    const side = bx * -fz + bz * fx; if (side > 0.9) this.#sideAim = -VIEW.side; else if (side < -0.9) this.#sideAim = VIEW.side; if (fresh) this.#side.set(this.#sideAim); const sx = this.#side.to(this.#sideAim, dt);

    const p = this.camera.position; p.set(Px - fx * dist - fz * sx, up, Pz - fz * dist + fx * sx);
    p.z = over(-19.6, under(23.5, p.z, 0.8), 0.8); const rx = roomX(p.z); p.x = over(-rx, under(rx, p.x, 0.8), 0.8);
    // Au-dessus des pentes, avec une montée progressive avant leur pied. La pente est une fonction lisse de la place : aucun rattrapage.
    const ax = Math.abs(p.x); const inAlley = soft((ALLEY_Z + 1.9 - Math.abs(p.z)) / 1.8);
    p.y = over(p.y, (slopeHeight(over(ALLEY_X, ax, 0.5)) + 0.6) * soft((ax - ALLEY_X + 1.5) / 1.5) * inAlley, 0.3);

    // Le regard part de la visée et ne corrige que ce qu'il faut pour garder la balle dans l'image.
    const run = soft((Math.hypot(vx, vz) - RUN) / (SPRINT - RUN)) * VIEW.sprint; if (fresh) this.#wide.set(0); this.#wide.to(run * Math.min(1, shakeScale + 0.4), dt);
    const hv = (this.fov * Math.PI) / 360; const hh = Math.atan(Math.tan(hv) * this.camera.aspect);
    const dx = qx - p.x; const dz = qz - p.z; const flat = over(0.4, Math.hypot(dx, dz), 0.3);
    const off = wrap(Math.atan2(dx, -dz) - yaw); const rest = -Math.atan2(p.y - 1.0, dist + 9);
    const el = Math.atan2(qy - p.y, flat) - rest;
    const ahead = soft((2.3 - Math.abs(off)) * 1.4); const turn = (0.9 * Math.tanh(off / 0.9) * 0.12 + 0.55 * Math.tanh(beyond(off, hh * SAFE) / 0.55)) * ahead;
    let tilt = over(-0.42, under(0.62, el * 0.12 + beyond(el, hv * SAFE), 0.08), 0.08) * ahead;
    // Le point de chute reste au bas de l'image tant que la balle garde sa place en haut.
    const low = Math.atan2(-p.y, over(0.5, (this.#lx - p.x) * fx + (this.#lz - p.z) * fz, 0.4)) - rest; tilt += (under(tilt, over(over(low + hv * 0.86, el - hv * 0.88, 0.05), -0.24, 0.05), 0.05) - tilt) * near;
    // Le joueur ne quitte jamais l'image, même sous une balle très haute ou près d'un mur.
    const pd = Math.max(1, Math.hypot(player.x - p.x, player.z - p.z)); const pa = wrap(Math.atan2(player.x - p.x, -(player.z - p.z)) - yaw);
    tilt = under(tilt, Math.atan2(1.3 - p.y, pd) - rest + hv * 0.82, 0.06); const held = over(pa - hh * 0.8, under(pa + hh * 0.8, turn, 0.06), 0.06);
    if (fresh) { this.#turn.set(held); this.#tilt.set(tilt); } const a0 = yaw + this.#turn.to(held, dt, 2.6); const b0 = rest + this.#tilt.to(tilt, dt, 2.6);

    this.#shake = Math.max(0, this.#shake - dt * 4.5); const kick = this.#kick.to(0, dt);
    const s = this.#shake * this.#shake * shakeScale; const a = a0 + Math.sin(time * 71) * s * 0.0045; const b = b0 - kick * shakeScale + Math.sin(time * 93 + 1) * s * 0.0045;
    p.y += Math.sin(time * 83) * s * 0.018;
    this.camera.lookAt(this.#v.set(p.x + Math.sin(a) * Math.cos(b), p.y + Math.sin(b), p.z - Math.cos(a) * Math.cos(b)));
    this.#fresh = false; this.#join(dt, fx, fz);
  }

  /** Mélange la vue du jeu, déjà calculée, avec celle du raccord. La balle garde ses droits dès la moitié du trajet. */
  #join(dt: number, fx: number, fz: number): void {
    const c = this.camera; let fov = this.fov;
    if (this.#mix < 1) {
      if (this.#far) { this.#p0.set(clamp(c.position.x - fx * 3.4, -2.6, 2.6), c.position.y + 1.7, clamp(c.position.z - fz * 3.4, -23, 26)); this.#q0.copy(c.quaternion); this.#f0 = 52; }
      else if (this.#mix === 0 && this.#p0.distanceTo(c.position) > 9) { this.#mix = 1; this.#set(fov); return; }
      this.#mix = Math.min(1, this.#mix + dt / this.#span); const m = this.#mix; const k = this.#far ? 1 - (1 - m) ** 3 : m * m * (3 - 2 * m);
      this.#q1.copy(c.quaternion); c.position.lerpVectors(this.#p0, c.position, k); c.quaternion.slerpQuaternions(this.#q0, this.#q1, k); fov = this.#f0 + (fov - this.#f0) * k;
      const ax = Math.abs(c.position.x); if (Math.abs(c.position.z) < ALLEY_Z && ax > ALLEY_X - 0.4) c.position.y = Math.max(c.position.y, slopeHeight(Math.min(SLOPE_X, Math.max(ALLEY_X, ax))) + 0.5);
    }
    this.#set(fov);
  }
  #set(fov: number): void { const c = this.camera; if (Math.abs(c.fov - fov) > 1e-3) { c.fov = fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }

  /** Écart horizontal de la balle si elle sort du champ, sinon null. */
  offscreen(ball: THREE.Vector3): number | null {
    const v = this.#v.copy(ball).project(this.camera);
    if (v.z < 1 && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.97) return null;
    this.camera.getWorldDirection(v);
    return wrap(Math.atan2(ball.x - this.camera.position.x, -(ball.z - this.camera.position.z)) - Math.atan2(v.x, -v.z));
  }
}
