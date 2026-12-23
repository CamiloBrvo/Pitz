/**
 * Moteur des cinématiques : une scène est une suite de plans, un plan est une fonction qui remplit une vue.
 * Tout est préparé au lancement de la scène ; ensuite, aucune allocation par image.
 */
import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, SLOPE_X, slopeHeight } from '@pitz/game-core';
import type { CineView, StageLook } from '../app/contracts.ts';

/** Ce que voit la caméra à un instant donné. Les plans l'écrivent, le moteur l'applique. */
export interface View {
  x: number; y: number; z: number;
  /** Point visé. */
  tx: number; ty: number; tz: number;
  fov: number; roll: number;
  /** Mise au point en mètres et force du flou (0 = tout net). */
  focus: number; blur: number;
  exposure: number;
  /** Rapport largeur / hauteur de l'écran, pour composer. */
  aspect: number;
}
/** `u` va de 0 à 1 sur la durée du plan ; `t` est le temps écoulé en secondes et continue si le plan est tenu. */
export type Move = (v: View, u: number, t: number) => void;
export type Ease = 'soft' | 'line' | 'out' | 'in';

export interface Shot {
  time: number;
  move: Move;
  /** Appelé à l'ouverture du plan, avant sa première image : placer les personnages derrière la coupe. */
  start?: () => void;
  ease?: Ease;
  /** Secondes de raccord depuis la vue précédente ; 0 ou absent : coupe franche. */
  enter?: number;
  /** Secondes de geste déjà écoulées quand la coupe s'ouvre : personne ne démarre à l'image. */
  preroll?: number;
  /** Fondus au noir, en secondes. */
  fadeIn?: number; fadeOut?: number;
  /** Respiration de la caméra portée : 0 pour un plan sur pied, 1 par défaut. */
  sway?: number;
}
/** Action datée depuis le début de la scène. */
export interface Cue { at: number; run: () => void }
export interface Scene {
  kind: CineView['kind'];
  shots: readonly Shot[];
  cues?: readonly Cue[];
  /** Le dernier plan est tenu après la fin, jusqu'à `stop`. */
  hold?: boolean;
  skippable?: boolean;
  /** Fin de scène. `skipped` : le joueur l'a passée, chacun doit être à sa place finale. */
  end: (skipped: boolean) => void;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const smooth = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const EASE: Record<Ease, (u: number) => number> = {
  line: (u) => u,
  // Départ et arrivée adoucis, milieu régulier : le mouvement ne pompe pas.
  soft: (u) => u * 0.45 + smooth(u) * 0.55,
  out: (u) => 1 - (1 - u) ** 2.2,
  in: (u) => u ** 1.8,
};

export class Director {
  readonly camera: THREE.PerspectiveCamera;
  readonly look: StageLook = {};
  /** Mouvements réduits : chaque plan devient une image fixe, prise en son milieu. */
  calm = false;
  scene: Scene | null = null;
  /** Appelé après `start`, avant la première image du plan : poser les corps à leur nouvelle place. */
  opened: ((preroll: number) => void) | null = null;
  readonly #v: View = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 40, roll: 0, focus: 0, blur: 0, exposure: 1, aspect: 1.78 };
  readonly #from = new THREE.Vector3(); readonly #q0 = new THREE.Quaternion(); #fov0 = 60;
  readonly #up = new THREE.Vector3(0, 1, 0); readonly #m = new THREE.Matrix4(); readonly #eye = new THREE.Vector3(); readonly #at = new THREE.Vector3(); readonly #q = new THREE.Quaternion();
  #shot = -1; #t = 0; #total = 0; #cue = 0; #ended = false;

  constructor(camera: THREE.PerspectiveCamera) { this.camera = camera; }

  get active(): boolean { return this.scene !== null; }
  /** La scène est finie mais son dernier plan reste à l'écran. */
  get holding(): boolean { return this.scene !== null && this.#ended; }
  get time(): number { return this.#total; }
  get shot(): number { return this.#shot; }

  play(scene: Scene): void { this.scene = scene; this.#shot = -1; this.#t = 0; this.#total = 0; this.#cue = 0; this.#ended = false; }

  /** Coupe la scène sans appeler sa fin. */
  stop(): void { this.scene = null; this.look.focus = this.look.blur = this.look.exposure = this.look.fade = undefined; }

  /** Passe la scène : sa fin est appelée tout de suite. */
  skip(): void {
    const s = this.scene; if (!s || this.#ended || s.skippable === false) return;
    this.#ended = true;
    if (s.hold) { this.#shot = s.shots.length - 1; this.#t = s.shots[this.#shot].time; const last = s.shots[this.#shot]; if (last.start) { last.start(); this.opened?.(last.preroll ?? 0.3); } } else this.stop();
    s.end(true);
  }

  /** Le plan qui s'ouvrira en coupe franche à cette image, ou null. À lire avant `update`. */
  cut(dt: number): Shot | null {
    const s = this.scene; if (!s || this.#ended) return null; const next = this.#shot < 0 ? s.shots[0] : this.#t + dt >= s.shots[this.#shot].time ? s.shots[this.#shot + 1] : undefined;
    return next && !next.enter ? next : null;
  }

  /** Avance et place la caméra. Renvoie faux si aucune scène ne la tient. */
  update(dt: number): boolean {
    let s = this.scene; if (!s) return false;
    this.#total += dt;
    if ((!this.#ended || s.hold) && s.cues) while (this.#cue < s.cues.length && s.cues[this.#cue].at <= this.#total) { s.cues[this.#cue++].run(); if (this.scene !== s) { s = this.scene; if (!s) return false; break; } }
    if (this.#shot < 0) this.#open(0, 0); else this.#t += dt;
    while (!this.#ended && this.#t >= s.shots[this.#shot].time) {
      if (this.#shot + 1 < s.shots.length) this.#open(this.#shot + 1, this.#t - s.shots[this.#shot].time);
      else {
        this.#ended = true; if (!s.hold) this.stop(); s.end(false);
        if (this.scene === null) return false;
        if (this.scene !== s) { s = this.scene; this.#open(0, 0); }
        break;
      }
    }
    this.#apply(s.shots[this.#shot], dt); return true;
  }

  #open(i: number, t: number): void {
    const c = this.camera; this.#from.copy(c.position); this.#q0.copy(c.quaternion); this.#fov0 = c.fov;
    this.#shot = i; this.#t = t; const s = this.scene!.shots[i]; if (s.start) { s.start(); this.opened?.(s.preroll ?? 0.3); }
  }

  #apply(s: Shot, dt: number): void {
    const v = this.#v; const c = this.camera; const t = this.#t; void dt;
    v.aspect = c.aspect; v.roll = 0; v.focus = 0; v.blur = 0; v.exposure = 1; v.fov = 40;
    const u = clamp(t / s.time, 0, 1);
    s.move(v, this.calm ? 0.5 : EASE[s.ease ?? 'soft'](u), this.calm ? 0 : t);
    keepClear(v);
    const sway = this.calm ? 0 : (s.sway ?? 1); const d = Math.hypot(v.tx - v.x, v.ty - v.y, v.tz - v.z);
    const T = this.#total;
    // Souffle de l'opérateur : lent, minuscule, jamais périodique à l'œil.
    this.#eye.set(v.x, v.y, v.z);
    this.#at.set(v.tx + sway * d * 0.0032 * (Math.sin(T * 0.83) + 0.6 * Math.sin(T * 1.71 + 2)), v.ty + sway * d * 0.0028 * (Math.sin(T * 0.97 + 1) + 0.5 * Math.sin(T * 2.13)), v.tz + sway * d * 0.0032 * Math.sin(T * 0.71 + 4));
    this.#q.setFromRotationMatrix(this.#m.lookAt(this.#eye, this.#at, this.#up));
    if (v.roll) this.#q.multiply(ROLL.setFromAxisAngle(AXIS, v.roll));
    let fov = v.fov; const k = s.enter && !this.calm ? smooth(t / s.enter) : 1;
    if (k < 1) { this.#eye.lerpVectors(this.#from, this.#eye, k); this.#q.slerpQuaternions(this.#q0, this.#q, k); fov = this.#fov0 + (fov - this.#fov0) * k; }
    c.position.copy(this.#eye); c.quaternion.copy(this.#q);
    if (Math.abs(c.fov - fov) > 1e-3) { c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
    const l = this.look; l.focus = v.focus > 0 ? v.focus : d; l.blur = v.blur * k; l.exposure = v.exposure;
    l.fade = Math.max(s.fadeIn ? 1 - smooth(t / s.fadeIn) : 0, s.fadeOut && !this.#ended ? smooth((t - s.time + s.fadeOut) / s.fadeOut) : 0);
  }
}
const AXIS = new THREE.Vector3(0, 0, 1); const ROLL = new THREE.Quaternion();

/** La caméra ne traverse ni le sol ni les banquettes. */
function keepClear(v: View): void {
  const ax = Math.abs(v.x); let floor = 0.18;
  if (Math.abs(v.z) < ALLEY_Z + 0.3 && ax > ALLEY_X - 0.25 && ax < SLOPE_X + 0.3) floor = slopeHeight(clamp(ax + 0.25, ALLEY_X, SLOPE_X)) + 0.3;
  if (v.y < floor) v.y = floor;
}
