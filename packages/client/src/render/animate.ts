import type { PlayerState } from '@pitz/game-core';
import { B, Pose } from './rig.ts';

const { sin, max, min, exp, abs, PI } = Math;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Au service, le corps se tient à gauche de la balle : elle reste visible depuis la caméra, puis tombe sur la hanche droite. */
export const SERVE_SIDE = 0.27;

export type Mood = 'none' | 'joy' | 'grief';

/** Contexte lu par la posture, dans le repère du joueur. */
export interface AnimInput {
  /** Secondes depuis le début de l'action. */
  t: number;
  /** Direction de déplacement (avant, gauche) et vitesse. */
  fwd: number; strafe: number; speed: number;
  /** Accélération lissée, avant et gauche (m/s²). */
  accF: number; accS: number;
  /** Orientation des jambes par rapport au buste, avance du pied gauche (-1 à 1) et oscillation du bassin. */
  legYaw: number; lead: number; bob: number;
  ballSide: 1 | -1; lookYaw: number; lookPitch: number;
  /** Approche du contact, de 0 à 1 à l'instant de la frappe ; hauteur de la balle ; écart de la balle vers l'avant du côté qui frappe (radians). */
  near: number; hitY: number; bearing: number;
  /** Hauteur du bassin debout, pour amener la hanche à la balle. */
  hip: number;
  /** Lancer de service : 1 au lâcher, puis retombe. */
  toss: number;
  holding: boolean; tired: number; mood: Mood; moodT: number; time: number;
}
export const restInput = (): AnimInput => ({
  t: 0, fwd: 0, strafe: 0, speed: 0, accF: 0, accS: 0, legYaw: 0, lead: 0, bob: 0, ballSide: 1, lookYaw: 0, lookPitch: 0, near: 0, hitY: 0.95, bearing: 0.6, hip: 0.93, toss: 0,
  holding: false, tired: 0, mood: 'none', moodT: 0, time: 0,
});

/** Orientation des jambes : elles tournent vers la course, ou à l'opposé si le joueur recule. */
export function legYawFor(fwd: number, strafe: number, speed: number, last: number): number {
  if (speed < 0.5) return 0;
  const a = Math.atan2(strafe, fwd); const back = abs(a) > (abs(last) > 0.1 && last * a < 0 ? 1.45 : 1.85);
  const k = back ? a - Math.sign(a) * PI : a; return clamp(k, -1.6, 1.6) * (0.3 + 0.32 * clamp((speed - 1) / 3, 0, 1));
}

/** Calcule la posture cible. Renvoie la vitesse d'amortissement voulue (1/s). `lift` : hauteur au-dessus du sol. */
export function animate(o: Pose, p: Readonly<PlayerState>, a: AnimInput): { rate: number; lift: number } {
  o.clear(); o.ik = 1; out.rate = 15; out.lift = 0;
  const run = clamp(a.speed / 4.6, 0, 1.4); const still = 1 - min(1, run * 2.5); const f = a.fwd * run; const l = a.strafe * run;
  // Garde basse : genoux fléchis, appuis larges, poids sur l'avant du pied.
  o.width = 0.18 - 0.09 * min(1, run); o.zl = 0.05 * still; o.zr = -0.05 * still; o.legYaw = a.legYaw;
  o.y = -0.075 - 0.02 * min(1, run) + a.bob; o.z = 0.02 + clamp(a.accF, -20, 20) * 0.004; o.x = clamp(a.accS, -20, 20) * 0.007;
  o.add(B.pelvis, 0.12, a.legYaw * 0.55); twist(o, -a.legYaw * 0.5);
  o.add(B.spine_01, 0.1); o.add(B.spine_02, 0.07);
  arms(o, -0.2, 0.2, 0.75);
  // Respiration et transfert de poids au repos.
  const br = sin(a.time * (1.6 + a.tired * 3.4) + p.id) * (0.012 + a.tired * 0.035);
  o.add(B.spine_02, -br * 1.6); o.add(B.spine_03, -br); o.add(B.clavicle_l, 0, 0, br); o.add(B.clavicle_r, 0, 0, -br);
  const sway = sin(a.time * 0.9 + p.id * 2) * still; o.x += sway * 0.022; o.add(B.pelvis, 0, 0, sway * 0.025); o.add(B.spine_01, 0, 0, -sway * 0.03);

  const push = Math.hypot(a.accF, a.accS);
  if (push > 2) {
    // Freinage : bassin bas et en arrière, bras qui s'ouvrent, tant que l'élan n'est pas absorbé.
    const b = clamp(-(a.accF * a.fwd + a.accS * a.strafe) / 22, 0, 1); const stop = max(b, still * clamp(push / 22, 0, 1)); o.y -= 0.11 * stop; o.z -= 0.05 * stop * (a.accF < 0 ? 1 : -1); spread(o, 0.4 * stop); o.width += 0.05 * stop;
    const lf = clamp(a.accF, -22, 22) * 0.014; const ls = clamp(a.accS, -22, 22) * 0.014; o.add(B.pelvis, lf * 0.45, 0, -ls * 0.4); o.add(B.spine_01, lf * 0.5, 0, -ls * 0.4); o.add(B.spine_02, lf * 0.25, 0, -ls * 0.2); o.add(B.neck_01, -lf * 0.5); o.add(B.head, -lf * 0.3, 0, ls * 0.4);
  }
  if (run > 0.02) {
    // Le buste mène au départ, retient à l'arrêt et penche vers l'intérieur des virages.
    const s = a.lead * min(1.2, run); const lean = 0.05 * f + 0.05 * max(0, f - 1); const side = 0.05 * l;
    o.add(B.pelvis, lean * 0.45, -0.13 * s, -side * 0.4 - 0.04 * s); o.add(B.spine_01, lean * 0.5, 0.1 * s, -side * 0.4 + 0.03 * s); o.add(B.spine_02, lean * 0.25, 0.14 * s, -side * 0.2); o.add(B.spine_03, 0, 0.1 * s);
    o.add(B.neck_01, -lean * 0.5, -0.12 * s); o.add(B.head, -lean * 0.3, -0.08 * s, side * 0.4);
    const w = 0.72 * (0.45 + 0.55 * abs(a.fwd)); o.add(B.upperarm_l, s * w + 0.1 * run, 0, -0.02); o.add(B.upperarm_r, -s * w + 0.1 * run, 0, 0.02);
    // Coudes ouverts derrière, fermés devant.
    o.add(B.lowerarm_l, -0.65 * run + 0.25 * s); o.add(B.lowerarm_r, -0.65 * run - 0.25 * s);
  }
  if (a.tired > 0 && still > 0.3) {
    // À bout de souffle : penché, mains sur les cuisses.
    const k = a.tired * still; o.y -= 0.07 * k; o.z -= 0.09 * k; o.add(B.pelvis, 0.22 * k); o.add(B.spine_01, 0.3 * k); o.add(B.spine_02, 0.22 * k); o.add(B.neck_01, -0.25 * k);
    if (p.action === 'idle' && !a.holding) { o.hand(true, 0.2, a.hip * 0.66, 0.22, 0.95 * k); o.hand(false, -0.2, a.hip * 0.66, 0.22, 0.95 * k); }
  }

  const sd = p.action === 'strike' ? p.side : a.ballSide;
  switch (p.action) {
    case 'charge': case 'swing': {
      // Armé : la hanche se dérobe, le poids passe sur la jambe opposée, puis tout part ensemble vers la balle.
      const k = p.action === 'swing' ? 0.9 : 0.35 + 0.65 * p.charge; const n = ease(a.near); load(o, sd, k * (1 - n)); if (n > 0) contact(o, a, sd, n, a.hitY < 0.55 ? 'low' : a.hitY > 1.45 ? 'jump' : 'normal');
      out.rate = n > 0 ? 34 : 15; break;
    }
    case 'strike': {
      // t = 0 est l'image de contact, la même pour toutes les frappes ; la hanche traverse la balle, puis le corps se rétablit.
      const thru = ease(a.t / 0.09); const back = ease((a.t - 0.11) / 0.26); contact(o, a, sd, 1 - back, p.kind);
      const go = thru * (1 - back); o.z += 0.12 * go; o.x -= sd * 0.05 * go; coil(o, sd, 0.42 * go); o.add(B.spine_02, 0, sd * 0.2 * go); o.add(B.spine_03, 0, sd * 0.22 * go);
      // La jambe du côté de la balle passe devant et reçoit le poids.
      if (p.kind === 'normal') { if (sd > 0) o.zr += 0.34 * thru * (1 - 0.7 * back); else o.zl += 0.34 * thru * (1 - 0.7 * back); }
      if (p.kind === 'jump') { const u = max(0, 1 - (a.t / 0.3) ** 2); out.lift *= u; o.tl *= u; o.tr *= u; } else if (back > 0) o.y -= 0.05 * sin(back * PI);
      out.rate = a.t < 0.06 ? 85 : 22; break;
    }
    case 'whiff': {
      // Dans le vide : la rotation n'est arrêtée par rien, le corps part en vrille et se rattrape d'un pas.
      const spin = ease(a.t / 0.12) * (1 - ease((a.t - 0.16) / 0.24)); const fall = sin(clamp(a.t / 0.4, 0, 1) * PI);
      coil(o, sd, 1.15 * spin); o.x -= sd * 0.17 * spin; o.y -= 0.09 * fall; o.quick = 1; o.width = 0.2; if (sd > 0) o.zr = 0.26 * fall; else o.zl = 0.26 * fall;
      o.add(B.spine_01, 0.3 * fall, 0, sd * 0.2 * spin); o.add(B.spine_02, 0.16 * fall); spread(o, 0.95 * fall); o.add(sd > 0 ? B.upperarm_l : B.upperarm_r, -0.7 * fall); out.rate = 24; break;
    }
    case 'body': {
      // Choc au torse : le ventre se creuse autour de la balle, la tête et les bras suivent en retard.
      const k = min(1, a.t / 0.025) * exp(-a.t * 7); const late = sin(clamp(a.t / 0.26, 0, 1) * PI);
      o.z -= 0.13 * k; o.y -= 0.06 * k; o.add(B.pelvis, 0.2 * k); o.add(B.spine_01, 0.36 * k); o.add(B.spine_02, 0.26 * k); o.add(B.neck_01, 0.22 * late - 0.2 * k); o.add(B.upperarm_l, -0.7 * k, 0, 0.35 * k); o.add(B.upperarm_r, -0.7 * k, 0, -0.35 * k);
      o.quick = 1; o.zl -= 0.12 * k; o.zr -= 0.2 * k; out.rate = 40; break;
    }
    case 'dive': {
      // Le corps se jette, hanche en avant, puis glisse sur la cuisse : main au sol derrière, l'autre bras ouvre la voie.
      const k = ease(a.t / 0.13); const down = ease((a.t - 0.05) / 0.19); slide(o, sd, k, down);
      out.lift = 0.12 * sin(clamp(a.t / 0.2, 0, 1) * PI); out.rate = 28; look(o, a, 0.6); return out;
    }
    case 'getUp': {
      // Du flanc au genou, du genou à la garde, en poussant sur la main.
      const k = a.t / 0.56; const r = 1 - ease(k / 0.5); slide(o, sd, r, r); o.ik = ease((k - 0.12) / 0.3);
      const c = sin(clamp((k - 0.1) / 0.9, 0, 1) * PI); o.y = -0.075 - 0.42 * c; o.z += 0.05 * c; o.width = 0.18; if (sd > 0) { o.zr = -0.26 * c; o.zl = 0.2 * c; } else { o.zl = -0.26 * c; o.zr = 0.2 * c; }
      o.add(B.pelvis, 0.2 * c); o.add(B.spine_01, 0.3 * c); o.add(B.spine_02, 0.15 * c); o.quick = k > 0.5 ? 1 : 0; out.rate = 17; break;
    }
    default:
      if (a.holding || a.toss > 0) {
        // Service : la balle est portée à deux mains, puis montée par les jambes et les bras.
        const u = a.toss; const dip = u > 0 ? sin(u * PI) : 0; const w = a.holding ? 1 : ease(u * 1.6); const y = 1.05 + (a.holding ? 0 : 0.42 * ease((1 - u) * 2.2));
        o.y += -0.03 + 0.07 * dip; o.add(B.spine_01, -0.1 * dip); o.hand(true, 0.12 - SERVE_SIDE, y, 0.38, w); o.hand(false, -0.12 - SERVE_SIDE, y, 0.38, w); o.add(B.spine_02, 0, -0.18 * w); o.add(B.spine_03, 0, -0.12 * w); out.rate = u > 0 ? 26 : 14;
      }
      if (p.calling > 0) { const w = sin(a.time * 13) * 0.18; const left = p.id % 2 === 0; o.add(left ? B.upperarm_l : B.upperarm_r, -0.4, 0, (left ? 1 : -1) * (2.15 + w)); o.add(left ? B.lowerarm_l : B.lowerarm_r, 0.35); }
  }
  if (a.mood === 'joy') {
    // Deux façons de fêter : bonds bras levés, ou poing qui frappe l'air.
    const k = ease(a.moodT / 0.22); const hop = max(0, sin(a.moodT * 7.2)); const fade = 1 - 0.6 * ease((a.moodT - 1.6) / 0.8); out.lift += hop * 0.2 * k * fade; o.y -= 0.1 * max(0, -sin(a.moodT * 7.2)) * k * fade; o.width = 0.2;
    if (p.id % 2 === 0) { o.add(B.upperarm_l, -0.3 * k, 0, 2.45 * k); o.add(B.upperarm_r, -0.3 * k, 0, -2.45 * k); o.add(B.lowerarm_l, 0.45 * k); o.add(B.lowerarm_r, 0.45 * k); o.add(B.spine_02, -0.16 * k); o.add(B.head, -0.22 * k); }
    else { const j = sin(a.moodT * 7.2); o.add(B.upperarm_r, (-1.9 - 0.45 * j) * k, 0, -0.25 * k); o.add(B.lowerarm_r, (-0.7 + 0.4 * j) * k); o.add(B.upperarm_l, 0.25 * k, 0, 0.35 * k); o.add(B.lowerarm_l, -0.5 * k); twist(o, 0.3 * k); o.add(B.head, -0.12 * k); }
    out.rate = 18;
  } else if (a.mood === 'grief') {
    const k = ease(a.moodT / 0.5); const no = sin(a.moodT * 4.5) * 0.22 * k * (1 - ease((a.moodT - 1.6) / 0.6));
    if (p.id % 2 === 0) {
      // Mains sur les cuisses, tête basse.
      o.y -= 0.09 * k; o.z -= 0.1 * k; o.add(B.pelvis, 0.28 * k); o.add(B.spine_01, 0.34 * k); o.add(B.spine_02, 0.24 * k); o.add(B.neck_01, 0.2 * k, no); o.hand(true, 0.21, a.hip * 0.64, 0.24, k); o.hand(false, -0.21, a.hip * 0.64, 0.24, k);
    } else {
      // Épaules tombées, bras ballants, regard au sol.
      o.add(B.spine_01, 0.1 * k); o.add(B.spine_02, 0.2 * k); o.add(B.spine_03, 0.12 * k); o.add(B.neck_01, 0.34 * k, no); o.add(B.head, 0.16 * k); o.add(B.upperarm_l, 0.2 * k, 0, -0.12 * k); o.add(B.upperarm_r, 0.2 * k, 0, 0.12 * k); o.add(B.lowerarm_l, 0.6 * k); o.add(B.lowerarm_r, 0.6 * k);
    }
    out.rate = 9;
  } else look(o, a, p.action === 'strike' ? 0.75 : 1);
  return out;
}
const out = { rate: 14, lift: 0 };

/** Posture de contact, dosée par k. La hanche sort vers la balle, le buste contrebalance, le bras du même côté dégage la voie. */
function contact(o: Pose, a: AnimInput, sd: number, k: number, kind: string): void {
  const low = kind === 'low'; const jump = kind === 'jump'; const y = clamp(a.hitY, 0.3, 1.02) - 0.03;
  coil(o, sd, clamp(a.bearing, -0.25, 1.05) * k); o.x -= sd * (low ? 0.12 : 0.2) * k; o.z += 0.05 * k; o.y += (clamp(y - a.hip, low ? -0.56 : -0.36, jump ? 0.02 : -0.06) + 0.075) * k;
  o.add(B.pelvis, -0.12 * k, 0, sd * -0.3 * k); o.add(B.spine_01, 0.03 * k, 0, sd * -0.08 * k); o.add(B.spine_02, 0.03 * k, 0, sd * -0.06 * k); o.add(B.spine_03, 0, 0, sd * 0.04 * k); o.add(B.neck_01, 0, 0, sd * 0.18 * k); o.add(B.head, 0, 0, sd * 0.12 * k);
  const near = sd > 0 ? B.upperarm_r : B.upperarm_l; const far = sd > 0 ? B.upperarm_l : B.upperarm_r;
  o.add(near, -0.5 * k, 0, -sd * 0.95 * k); o.add(near + 1, -0.6 * k); o.add(far, 0.3 * k, 0, sd * 0.85 * k); o.add(far + 1, 0.1 * k);
  o.quick = 1; o.width = 0.15 + (jump ? 0.03 : 0.12) * k;
  const zNear = low ? -0.4 : -0.1; const zFar = low ? 0.26 : 0.13; if (sd > 0) { o.zr = zNear * k; o.zl = zFar * k; } else { o.zl = zNear * k; o.zr = zFar * k; }
  if (low) {
    // Genou au sol du côté de la balle, main opposée en appui si la balle rase le sol.
    o.add(B.spine_01, 0.12 * k, 0, 0); const g = clamp((0.45 - a.hitY) / 0.2, 0, 1) * k; if (g > 0.05) o.hand(sd > 0, sd * 0.5, 0.07, 0.08, g); o.add(B.spine_01, 0, 0, -sd * 0.3 * g);
  }
  // En l'air : genou du côté de la balle remonté, l'autre jambe allongée derrière.
  if (jump) { out.lift = clamp(a.hitY - a.hip - 0.05, 0.12, 0.55) * k; if (sd > 0) { o.tr = 0.34 * k; o.tl = 0.1 * k; } else { o.tl = 0.34 * k; o.tr = 0.1 * k; } }
}

/** Armé : bassin tourné à l'opposé, jambes fléchies, bras écartés. */
function load(o: Pose, sd: number, k: number): void {
  coil(o, sd, -0.66 * k); o.add(B.spine_03, 0, -sd * 0.16 * k); o.x += sd * 0.12 * k; o.y -= 0.12 * k; o.z -= 0.03 * k; o.width += 0.07 * k; if (sd > 0) { o.zr -= 0.14 * k; o.zl += 0.08 * k; } else { o.zl -= 0.14 * k; o.zr += 0.08 * k; }
  o.add(B.pelvis, 0.08 * k, 0, sd * 0.1 * k); o.add(B.spine_01, 0.08 * k, 0, -sd * 0.04 * k); spread(o, 0.5 * k);
}

/** Glissade sur la hanche. k : engagement du corps ; down : contact avec le sol. */
function slide(o: Pose, sd: number, k: number, down: number): void {
  if (k >= 1 || down >= 1 || k > 0.02) {
    const r = 1 - k; for (let i = 0; i < o.r.length; i++) o.r[i] *= r; o.ik = r * r; o.x *= r; o.z *= r;
    // Le côté qui frappe passe devant, le buste se couche à l'opposé.
    o.yaw = sd * 1.15 * k; o.roll = -sd * (0.3 * k + 1.0 * down); o.pitch = 0.12 * k;
    const n = sd > 0 ? B.thigh_r : B.thigh_l; const m = sd > 0 ? B.thigh_l : B.thigh_r;
    // Jambe d'appui repliée dessous, l'autre allongée dans la glissade.
    o.add(m, -0.85 * k, 0, sd * 0.05 * k); o.add(m + 1, 1.55 * k); o.add(m + 2, 0.5 * k); o.add(n, -0.3 * k, 0, -sd * 0.12 * down); o.add(n + 1, 0.5 * k); o.add(n + 2, 0.4 * k);
    o.add(B.spine_01, 0.12 * k, 0, sd * 0.26 * down); o.add(B.spine_02, 0.08 * k, 0, sd * 0.26 * down); o.add(B.spine_03, 0, -sd * 0.3 * k, sd * 0.16 * down); o.add(B.neck_01, 0, -sd * 0.35 * k, sd * 0.25 * down); o.hand(sd > 0, sd * 0.3, 0.05, -0.62, down * k);
    const g = sd > 0 ? B.upperarm_l : B.upperarm_r; const h = sd > 0 ? B.upperarm_r : B.upperarm_l;
    o.add(g, 0.1 * k, 0, sd * (0.6 * k + 0.35 * down)); o.add(g + 1, -0.35 * k); o.add(h, -0.5 * k, 0, -sd * 1.15 * k); o.add(h + 1, -0.5 * k);
  }
}

function look(o: Pose, a: AnimInput, k: number): void { o.add(B.neck_01, a.lookPitch * 0.4 * k, a.lookYaw * 0.4 * k); o.add(B.head, a.lookPitch * 0.45 * k, a.lookYaw * 0.45 * k); o.add(B.spine_03, 0, a.lookYaw * 0.12 * k); }
function twist(o: Pose, k: number): void { o.add(B.spine_01, 0, k * 0.3); o.add(B.spine_02, 0, k * 0.35); o.add(B.spine_03, 0, k * 0.35); }
function arms(o: Pose, x: number, out: number, elbow: number): void {
  o.add(B.upperarm_l, x, 0, out); o.add(B.upperarm_r, x, 0, -out); o.add(B.lowerarm_l, -elbow); o.add(B.lowerarm_r, -elbow);
}
function spread(o: Pose, k: number): void { o.add(B.upperarm_l, -0.15 * k, 0, 0.85 * k); o.add(B.upperarm_r, -0.15 * k, 0, -0.85 * k); o.add(B.lowerarm_l, -0.35 * k); o.add(B.lowerarm_r, -0.35 * k); }
/** Rotation du bassin, compensée en partie par le buste. */
function coil(o: Pose, side: number, k: number): void { o.add(B.pelvis, 0, side * k); twist(o, -side * k * 0.75); }
