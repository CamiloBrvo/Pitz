/** Mouvements de caméra réutilisables. Chacun est préparé une fois, puis lu à chaque image sans allocation. */
import * as THREE from 'three/webgpu';
import type { Move, View } from './director.ts';

export type P3 = readonly [number, number, number];
export type Range = number | readonly [number, number];
/** Point vivant : la tête d'un joueur, la balle, le roi. `yaw` est le cap du corps. */
export interface Subject { x: number; y: number; z: number; yaw: number }

const D = Math.PI / 180;
const at = (r: Range, u: number): number => (typeof r === 'number' ? r : r[0] + (r[1] - r[0]) * u);
const curve = (p: readonly P3[]): THREE.CatmullRomCurve3 | null => (p.length > 1 ? new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), false, 'centripetal') : null);
const tmp = new THREE.Vector3();

export interface Lens { fov?: Range; blur?: Range; focus?: Range; roll?: Range; exposure?: Range }
function lens(v: View, l: Lens, u: number): void {
  if (l.fov !== undefined) v.fov = at(l.fov, u); if (l.blur !== undefined) v.blur = at(l.blur, u); if (l.focus !== undefined) v.focus = at(l.focus, u);
  if (l.roll !== undefined) v.roll = at(l.roll, u) * D; if (l.exposure !== undefined) v.exposure = at(l.exposure, u);
}

/** Rail : la caméra et le point visé suivent chacun une courbe. */
export function rail(eye: readonly P3[], target: readonly P3[] | Subject, l: Lens = {}): Move {
  const a = curve(eye); const b = Array.isArray(target) ? curve(target as readonly P3[]) : null; const e0 = eye[0]; const t0 = Array.isArray(target) ? (target as readonly P3[])[0] : null; const s = target as Subject;
  return (v, u) => {
    if (a) { a.getPoint(u, tmp); v.x = tmp.x; v.y = tmp.y; v.z = tmp.z; } else { v.x = e0[0]; v.y = e0[1]; v.z = e0[2]; }
    if (b) { b.getPoint(u, tmp); v.tx = tmp.x; v.ty = tmp.y; v.tz = tmp.z; } else if (t0) { v.tx = t0[0]; v.ty = t0[1]; v.tz = t0[2]; } else { v.tx = s.x; v.ty = s.y; v.tz = s.z; }
    lens(v, l, u);
  };
}

export interface Around extends Lens {
  /** Distance au sujet, en mètres. */
  dist: Range;
  /** Angle en degrés autour du sujet, 0 = face à lui, positif vers sa gauche. */
  az: Range;
  /** Hauteur de la caméra par rapport au sujet. */
  up?: Range;
  /** Décalage vertical du point visé. */
  aim?: Range;
  /** Place du sujet dans l'image : -1 bord gauche, 0 centre, 1 bord droit. */
  shift?: Range;
  /** Cap de référence fixe ; sinon celui du sujet. */
  yaw?: number;
  /** Dérive lente en degrés par seconde quand le plan est tenu. */
  drift?: number;
  /** Autres personnes à ne pas mettre devant l'objectif : l'angle est choisi à l'ouverture du plan. */
  crew?: readonly Subject[];
}
/** Tourne autour d'un sujet vivant, en le gardant à sa place dans l'image. */
export function around(s: Subject, o: Around): Move {
  let turn = 0; let flip = 1; let last = Infinity;
  return (v, u, t) => {
    if (o.crew && t < last) { flip = 1; turn = 0; pick(s, o, (f, a) => { flip = f; turn = a; }); } last = t;
    lens(v, o, u);
    const d = at(o.dist, u); const a = (o.yaw ?? s.yaw) + (at(o.az, u) * flip + turn + (o.drift ? Math.sin(t * 0.22) * o.drift * 4.5 : 0)) * -D;
    const sx = Math.sin(a); const sz = -Math.cos(a);
    v.x = s.x + sx * d; v.z = s.z + sz * d; v.y = s.y + at(o.up ?? 0, u);
    // Le point visé glisse à l'opposé de la place voulue pour le sujet. Droite de l'image : (sz, -sx).
    const w = at(o.shift ?? 0, u) * d * Math.tan((v.fov * D) / 2) * v.aspect;
    v.tx = s.x - sz * w; v.tz = s.z + sx * w; v.ty = s.y + at(o.aim ?? 0, u);
    if (o.focus === undefined) v.focus = Math.hypot(d, v.y - s.y);
  };
}
const TRY: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [1, 28], [-1, -28], [1, -28], [-1, 28], [1, 60], [-1, -60], [1, 120], [1, 180]];
/** Premier angle libre : personne entre la caméra et le sujet, ni contre l'objectif. */
function pick(s: Subject, o: Around, take: (flip: number, turn: number) => void): void {
  const d = Math.max(at(o.dist, 0), at(o.dist, 1));
  for (const [f, turn] of TRY) {
    let ok = true;
    for (const u of [0, 0.5, 1]) {
      const a = (o.yaw ?? s.yaw) - (at(o.az, u) * f + turn) * D; const x = Math.sin(a); const z = -Math.cos(a);
      if (Math.abs(s.x + x * d) > 5.4) ok = false;
      for (const c of o.crew!) { if (c === s) continue; const cx = c.x - s.x; const cz = c.z - s.z; const k = cx * x + cz * z; if (k > 0.1 && k < d + 0.6 && Math.abs(cx * -z + cz * x) < 0.6) ok = false; }
    }
    if (ok) { take(f, turn); return; }
  }
}

/** Le peuple des gradins nord, à hauteur de visage. */
export const people = (exposure: number): Move => rail([[2.6, 1.75, -16.6], [1.5, 1.95, -17.2]], [[-1.2, 2.1, -23], [-0.4, 2.25, -23]], { fov: [30, 27], blur: 0.55, focus: 5, exposure });

/** Suit une frappe de face : `base` cadre le joueur, puis le regard monte avec la balle quand elle passe au-dessus de l'objectif. */
export function chase(base: Move, ball: Subject): Move {
  let low = 99; let pull = 0; let last = 0; let hit = false;
  return (v, u, t) => {
    base(v, u, t); if (t <= last) { low = 99; pull = 0; hit = false; } const dt = Math.max(0, t - last); last = t; if (ball.y < 1.3) hit = true; low = Math.min(low, ball.y); if (hit && ball.y > low + 0.25) pull = Math.min(1, pull + dt * 2);
    const k = pull * pull * (3 - 2 * pull) * 0.45; const d = Math.hypot(v.tx - v.x, v.tz - v.z); const up = Math.min(0.6, Math.atan2(ball.y - v.y, Math.max(0.3, Math.hypot(ball.x - v.x, ball.z - v.z)))); v.ty += (v.y + Math.tan(up) * d - v.ty) * k;
  };
}

/** Deux personnes dans le même cadre, vues de côté. */
export function pair(a: Subject, b: Subject, o: Lens & { dist: Range; az: Range; up?: Range; aim?: Range; shift?: Range }): Move {
  const mid: Subject = { x: 0, y: 0, z: 0, yaw: 0 }; const go = around(mid, o);
  return (v, u, t) => { mid.x = (a.x + b.x) / 2; mid.y = (a.y + b.y) / 2; mid.z = (a.z + b.z) / 2; mid.yaw = Math.atan2(b.x - a.x, -(b.z - a.z)); go(v, u, t); };
}
