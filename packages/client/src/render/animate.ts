import type { PlayerState } from '@pitz/game-core';
import { B, Pose } from './rig.ts';

const { sin, cos, max, min, exp, PI } = Math;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

export type Mood = 'none' | 'joy' | 'grief';

/** Contexte lu par la posture, dans le repère du joueur. */
export interface AnimInput {
  /** Secondes depuis le début de l'action. */
  t: number;
  fwd: number; strafe: number; phase: number; speed: number;
  ballSide: 1 | -1; lookYaw: number; lookPitch: number;
  holding: boolean; tired: number; mood: Mood; moodT: number; time: number;
}

/** Calcule la posture cible. Renvoie la vitesse d'amortissement voulue (1/s). */
export function animate(o: Pose, p: Readonly<PlayerState>, a: AnimInput): { rate: number; lift: number } {
  o.clear();
  let rate = 14; let lift = 0;
  const run = clamp(a.speed / 4.6, 0, 1.4); const still = 1 - min(1, run * 2.5);
  const s = sin(a.phase); const c = cos(a.phase);
  // Garde basse : genoux fléchis, prêt à partir.
  const ready = 0.32;
  legs(o, -ready * 0.9, ready * 1.7, -ready * 0.9, ready * 1.7);
  o.add(B.thigh_l, 0, 0, 0.13); o.add(B.thigh_r, 0, 0, -0.13); o.add(B.calf_l, 0, 0, -0.08); o.add(B.calf_r, 0, 0, 0.08);
  foot(o, -ready * 0.8);
  o.add(B.spine_01, 0.16); o.add(B.spine_02, 0.08);
  arms(o, -0.22, 0.24, 0.8);
  // Respiration.
  const br = sin(a.time * (1.6 + a.tired * 3.4) + p.id) * (0.012 + a.tired * 0.035);
  o.add(B.spine_02, -br * 1.6); o.add(B.spine_03, -br); o.add(B.clavicle_l, 0, 0, br); o.add(B.clavicle_r, 0, 0, -br);
  o.x += sin(a.time * 0.7 + p.id * 2) * 0.018 * still;

  if (run > 0.02) {
    const f = a.fwd * run; const l = a.strafe * run; const amp = 0.72;
    o.add(B.thigh_l, -s * amp * f - 0.12 * run, 0, s * 0.42 * l); o.add(B.thigh_r, s * amp * f - 0.12 * run, 0, -s * 0.42 * l);
    o.add(B.calf_l, max(0, c) * 1.25 * run); o.add(B.calf_r, max(0, -c) * 1.25 * run);
    o.add(B.foot_l, s * 0.25 * f); o.add(B.foot_r, -s * 0.25 * f);
    o.add(B.upperarm_l, s * 0.75 * f, 0, 0.05); o.add(B.upperarm_r, -s * 0.75 * f, 0, -0.05);
    o.add(B.lowerarm_l, -0.45 * run); o.add(B.lowerarm_r, -0.45 * run);
    o.add(B.pelvis, 0, s * 0.1 * f, 0); o.add(B.spine_02, 0, -s * 0.16 * f, 0);
    o.pitch += 0.13 * f; o.roll -= 0.1 * l;
    lift += Math.abs(c) * 0.045 * max(0, run - 0.5);
  }
  if (a.tired > 0 && still > 0.3) {
    const k = a.tired * still; o.add(B.spine_01, 0.25 * k); o.add(B.spine_02, 0.2 * k); o.add(B.upperarm_l, -0.3 * k); o.add(B.upperarm_r, -0.3 * k);
  }

  const sd = p.action === 'strike' || p.action === 'dive' ? p.side : a.ballSide;
  switch (p.action) {
    case 'charge': case 'swing': {
      // Armé : la hanche recule, le poids passe sur la jambe arrière, les bras s'écartent.
      const k = 0.35 + 0.65 * p.charge; const w = p.action === 'swing' ? 0.7 : 1;
      coil(o, sd, -0.62 * k * w); o.y -= 0.02; bend(o, 0.3 * k); spread(o, 0.55 * k);
      o.x += sd * 0.09 * k; rate = 16; break;
    }
    case 'strike': {
      // t = 0 est l'image de contact, la même pour toutes les frappes.
      const hit = a.t < 0.05 ? 0.55 + 0.45 * (a.t / 0.05) : exp(-(a.t - 0.05) * 6.5);
      coil(o, sd, 0.95 * hit); o.x -= sd * 0.17 * hit; o.z += 0.13 * hit;
      o.add(B.pelvis, -0.18 * hit, 0, sd * -0.3 * hit); o.add(B.spine_01, 0.05, 0, sd * 0.42 * hit); o.add(B.spine_03, 0, 0, sd * 0.2 * hit);
      spread(o, 1.05 * hit);
      const lead = sd === 1 ? B.thigh_r : B.thigh_l; const back = sd === 1 ? B.thigh_l : B.thigh_r;
      if (p.kind === 'low') {
        o.add(lead, -0.95 * hit); o.add(lead + 1, 0.95 * hit); o.add(back, 0.55 * hit); o.add(back + 1, 1.35 * hit); o.add(back + 2, 0.5 * hit);
      } else if (p.kind === 'jump') {
        lift += 0.38 * max(0, cos(min(a.t * 5.2, PI / 2)));
        o.add(lead, -0.7 * hit); o.add(lead + 1, 0.9 * hit); o.add(back, 0.35 * hit); o.add(back + 1, 0.5 * hit);
      } else { bend(o, 0.2 * hit); o.add(lead, 0.18 * hit, 0, 0); o.add(back, -0.28 * hit); }
      rate = a.t < 0.07 ? 75 : 20; break;
    }
    case 'whiff': { const k = exp(-a.t * 5); coil(o, sd, 0.8 * k); spread(o, 0.7 * k); o.add(B.spine_01, 0.3 * (1 - k)); o.x -= sd * 0.12 * k; rate = 22; break; }
    case 'body': { const k = exp(-a.t * 9); o.add(B.spine_01, 0.45 * k); o.add(B.spine_02, 0.3 * k); o.z -= 0.08 * k; bend(o, 0.25 * k); spread(o, 0.35 * k); rate = 34; break; }
    case 'dive': {
      const k = ease(a.t / 0.16); const land = ease((a.t - 0.16) / 0.2);
      o.clear(); o.pitch = 1.15 * k + 0.3 * land; o.roll = -sd * 0.35 * k;
      legs(o, 0.12, 0.25, 0.3, 0.55); o.add(B.thigh_l, 0, 0, 0.2); o.add(B.thigh_r, 0, 0, -0.2);
      o.add(B.upperarm_l, -2.75 * k, 0, 0.3); o.add(B.upperarm_r, -2.75 * k, 0, -0.3); o.add(B.lowerarm_l, -0.3); o.add(B.lowerarm_r, -0.3);
      o.add(B.neck_01, -0.5 * k); o.add(B.head, -0.35 * k); o.add(B.spine_01, -0.12 * k); foot(o, 0.7);
      lift += 0.2 * sin(clamp(a.t / 0.3, 0, 1) * PI); return { rate: 26, lift };
    }
    case 'getUp': {
      const k = ease(a.t / 0.5); const r = 1 - k;
      o.pitch += 1.25 * r * r; bend(o, 1.0 * sin(k * PI)); o.add(B.upperarm_l, -1.5 * r, 0, 0.2); o.add(B.upperarm_r, -1.5 * r, 0, -0.2);
      o.add(B.neck_01, -0.4 * r); rate = 15; break;
    }
    default:
      if (a.holding) { o.add(B.upperarm_l, -0.55, 0, -0.18); o.add(B.upperarm_r, -0.55, 0, 0.18); o.add(B.lowerarm_l, -0.55, 0.35, 0); o.add(B.lowerarm_r, -0.55, -0.35, 0); }
      if (p.calling > 0) o.add(p.team === 0 ? B.upperarm_l : B.upperarm_r, -1.7, 0, p.team === 0 ? 0.35 : -0.35);
  }
  if (a.mood === 'joy') {
    const h = max(0, sin(a.moodT * 7.5)); const k = ease(a.moodT / 0.25);
    lift += h * 0.16 * k; o.add(B.upperarm_l, -2.3 * k, 0, 0.5 * k); o.add(B.upperarm_r, -2.3 * k, 0, -0.5 * k); o.add(B.spine_01, -0.25 * k); o.add(B.head, -0.2 * k);
  } else if (a.mood === 'grief') {
    const k = ease(a.moodT / 0.6); o.add(B.spine_01, 0.3 * k); o.add(B.spine_02, 0.2 * k); o.add(B.neck_01, 0.35 * k); o.add(B.upperarm_l, 0.25 * k); o.add(B.upperarm_r, 0.25 * k); o.add(B.lowerarm_l, 0.5 * k); o.add(B.lowerarm_r, 0.5 * k);
  } else {
    o.add(B.neck_01, a.lookPitch * 0.4, a.lookYaw * 0.4); o.add(B.head, a.lookPitch * 0.45, a.lookYaw * 0.45); o.add(B.spine_03, 0, a.lookYaw * 0.12);
  }
  return { rate, lift };
}

function legs(o: Pose, tl: number, cl: number, tr: number, cr: number): void { o.add(B.thigh_l, tl); o.add(B.calf_l, cl); o.add(B.thigh_r, tr); o.add(B.calf_r, cr); }
function foot(o: Pose, x: number): void { o.add(B.foot_l, x); o.add(B.foot_r, x); }
function bend(o: Pose, k: number): void { legs(o, -k, k * 1.9, -k, k * 1.9); foot(o, -k * 0.9); o.add(B.spine_01, k * 0.45); }
function arms(o: Pose, x: number, out: number, elbow: number): void {
  o.add(B.upperarm_l, x, 0, out); o.add(B.upperarm_r, x, 0, -out); o.add(B.lowerarm_l, -elbow); o.add(B.lowerarm_r, -elbow);
}
function spread(o: Pose, k: number): void { o.add(B.upperarm_l, -0.15 * k, 0, 0.85 * k); o.add(B.upperarm_r, -0.15 * k, 0, -0.85 * k); o.add(B.lowerarm_l, -0.35 * k); o.add(B.lowerarm_r, -0.35 * k); }
/** Rotation du bassin, compensée en partie par le buste. */
function coil(o: Pose, side: number, k: number): void { o.add(B.pelvis, 0, side * k); o.add(B.spine_01, 0, -side * k * 0.35); o.add(B.spine_02, 0, -side * k * 0.35); o.add(B.thigh_l, 0, -side * k * 0.55); o.add(B.thigh_r, 0, -side * k * 0.55); }
