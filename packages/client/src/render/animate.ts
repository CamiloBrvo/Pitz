import { PLAYERS, type PlayerState } from '@pitz/game-core';
import { B, Pose } from './rig.ts';

const { sin, max, min, exp, abs, PI } = Math;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Au service, le corps se tient à gauche de la balle : elle reste visible depuis la caméra, puis tombe sur la hanche droite. */
export const SERVE_SIDE = 0.27;

/** Contexte lu par la posture, dans le repère du joueur. */
export interface AnimInput {
  /** Secondes depuis le début de l'action. */
  t: number;
  /** Direction de déplacement (avant, gauche) et vitesse. */
  fwd: number; strafe: number; speed: number;
  /** Accélération lissée, avant et gauche (m/s²). */
  accF: number; accS: number;
  /** Puissance du geste, de 0 à 1 : charge de la frappe, renforcée par un contact parfait. */
  power: number;
  /** Temps suspendu au contact, en secondes : le corps et la balle se figent avant de se libérer. */
  hold: number;
  /** Appel de balle : bras levé (1 gauche, -1 droit), variante de 0 à 2, ouverture de la main. */
  callSide: 1 | -1; callKind: number; callHand: number;
  /** Balle reçue dans le corps : direction depuis le joueur (x vers sa gauche, z devant lui) et hauteur. */
  shockX: number; shockY: number; shockZ: number;
  /** Secondes depuis la frappe d'un autre joueur, ou une grande valeur. */
  alert: number;
  /** Avance du buste sur le bassin quand le joueur tourne (radians). */
  twist: number;
  /** Orientation des jambes par rapport au buste, avance du pied gauche (-1 à 1) et oscillation du bassin. */
  legYaw: number; lead: number; bob: number;
  ballSide: 1 | -1; lookYaw: number; lookPitch: number;
  /** Approche du contact, de 0 à 1 à l'instant de la frappe ; hauteur de la balle ; écart de la balle vers l'avant du côté qui frappe (radians). */
  near: number; hitY: number; bearing: number;
  /** Hauteur du bassin debout, pour amener la hanche à la balle. */
  hip: number;
  /** Lancer de service : 1 au lâcher, puis retombe. */
  toss: number;
  /** Ramassage : temps depuis qu'il se baisse, ou -1. Balle qui lui arrive : temps restant, ou -1. Temps depuis qu'il l'a reçue. */
  stoop: number; ballY: number; await: number; caught: number;
  holding: boolean; tired: number; time: number;
  /** Hors de l'échange : 1 debout et relâché, 0 en garde. */
  calm: number;
}
export const restInput = (): AnimInput => ({
  t: 0, fwd: 0, strafe: 0, speed: 0, accF: 0, accS: 0, power: 0.6, hold: 0, callSide: 1, callKind: 0, callHand: 0.3, shockX: 0, shockY: 1, shockZ: 1, alert: 9, twist: 0, legYaw: 0, lead: 0, bob: 0, ballSide: 1, lookYaw: 0, lookPitch: 0, near: 0, hitY: 0.95, bearing: 0.6, hip: 0.93, toss: 0,
  stoop: -1, ballY: 0.1, await: -1, caught: 9, holding: false, tired: 0, time: 0, calm: 0,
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
  const g = 1 - a.calm; o.y = -0.02 - 0.055 * g - 0.02 * min(1, run) * g + a.bob; o.z = 0.02 + clamp(a.accF, -20, 20) * 0.004; o.x = clamp(a.accS, -20, 20) * 0.007;
  o.add(B.pelvis, 0.03 + 0.09 * g, a.legYaw * 0.55); twist(o, -a.legYaw * 0.5 + a.twist * 0.95);
  // La tête part la première dans un virage, le buste suit, le bassin ferme la marche.
  const lead = clamp(a.accS * 0.011, -0.22, 0.22); o.add(B.neck_01, 0, lead * 0.5 + a.twist * 0.1); o.add(B.head, 0, lead * 0.5 + a.twist * 0.1);
  o.add(B.spine_01, 0.1 * g); o.add(B.spine_02, 0.07 * g - 0.03 * a.calm);
  arms(o, 0.02 - 0.22 * g, 0.16 + 0.04 * g, 0.32 + 0.43 * g);
  // Respiration et transfert de poids au repos.
  const br = sin(a.time * (1.6 + a.tired * 3.4) + p.id) * (0.012 + a.tired * 0.035);
  o.add(B.spine_02, -br * 1.6); o.add(B.spine_03, -br); o.add(B.clavicle_l, 0, 0, br); o.add(B.clavicle_r, 0, 0, -br);
  const sway = sin(a.time * 0.9 + p.id * 2) * still; o.x += sway * 0.022; o.add(B.pelvis, 0, 0, sway * 0.025); o.add(B.spine_01, 0, 0, -sway * 0.03);

  const push = Math.hypot(a.accF, a.accS); const firm = ease((push - 1) / 5);
  if (push > 1) {
    // Le corps penche toujours dans le sens de la poussée au sol : en avant au départ, en arrière au freinage, vers l'intérieur d'un virage.
    const against = clamp(-(a.accF * a.fwd + a.accS * a.strafe) / 24, 0, 1); const b = against * min(1, a.speed * 0.5); const go = clamp((a.accF * a.fwd + a.accS * a.strafe) / 26, 0, 1);
    o.y -= (0.1 * b + 0.035 * go) * firm; o.z -= 0.04 * b * Math.sign(a.fwd) * abs(a.fwd); spread(o, 0.34 * b); o.width += 0.05 * b;
    const lf = clamp(a.accF, -30, 30) * 0.0165 * firm; const ls = clamp(a.accS, -30, 30) * 0.0155 * firm; o.add(B.pelvis, lf * 0.5, 0, -ls * 0.5); o.add(B.spine_01, lf * 0.45, 0, -ls * 0.3); o.add(B.spine_02, lf * 0.2, 0, -ls * 0.15); o.add(B.neck_01, -lf * 0.5, 0, ls * 0.25); o.add(B.head, -lf * 0.35, 0, ls * 0.45);
    // Bras de contrepoids : ils partent à l'opposé de la poussée.
    o.add(B.upperarm_l, lf * 0.5 - 0.25 * go * firm, 0, max(0, -ls) * 0.7); o.add(B.upperarm_r, lf * 0.5 + 0.25 * go * firm, 0, -max(0, ls) * 0.7);
  }
  if (run > 0.001) {
    // Le buste mène au départ, retient à l'arrêt et penche vers l'intérieur des virages.
    const s = a.lead * min(1.2, run); const lean = 0.05 * f + 0.05 * max(0, f - 1); const side = 0.05 * l;
    o.add(B.pelvis, lean * 0.45, -0.13 * s, -side * 0.4 - 0.04 * s); o.add(B.spine_01, lean * 0.5, 0.1 * s, -side * 0.4 + 0.03 * s); o.add(B.spine_02, lean * 0.25, 0.14 * s, -side * 0.2); o.add(B.spine_03, 0, 0.1 * s);
    o.add(B.neck_01, -lean * 0.5, -0.12 * s); o.add(B.head, -lean * 0.3, -0.08 * s, side * 0.4);
    const w = 0.62 * (0.6 + 0.4 * abs(a.fwd)) * (0.75 + 0.35 * run); o.add(B.upperarm_l, s * w + 0.1 * run, 0, -0.02); o.add(B.upperarm_r, -s * w + 0.1 * run, 0, 0.02);
    // Coudes ouverts derrière, fermés devant.
    o.add(B.lowerarm_l, -0.65 * run + 0.25 * s); o.add(B.lowerarm_r, -0.65 * run - 0.25 * s);
  }
  if (a.tired > 0 && still > 0.3) {
    // À bout de souffle : penché, mains sur les cuisses.
    const k = a.tired * still; o.y -= 0.07 * k; o.z -= 0.09 * k; o.add(B.pelvis, 0.22 * k); o.add(B.spine_01, 0.3 * k); o.add(B.spine_02, 0.22 * k); o.add(B.neck_01, -0.25 * k);
    if (p.action === 'idle' && !a.holding) { o.hand(true, 0.2, a.hip * 0.66, 0.22, 0.95 * k); o.hand(false, -0.2, a.hip * 0.66, 0.22, 0.95 * k); }
  }

  const sd = a.ballSide;
  switch (p.action) {
    case 'charge': case 'swing': {
      // Armé : la hanche se dérobe, le poids passe sur la jambe opposée, puis tout part ensemble vers la balle.
      const k = p.action === 'swing' ? 1 : 0.5 * snap(a.t / 0.1) + 0.55 * p.charge; const n = ease(a.near); load(o, sd, k * (1 - n)); if (n > 0) contact(o, a, sd, n, a.hitY < 0.55 ? 'low' : a.hitY > UP.jumpFrom ? 'jump' : a.hitY > UP.shoulderFrom ? 'shoulder' : a.hitY > UP.elbowFrom ? 'elbow' : 'normal');
      out.rate = n > 0 ? 34 : 15; break;
    }
    case 'strike': {
      // t = 0 est l'image de contact, la même pour toutes les frappes. Le corps se fige un instant contre la balle, la hanche la traverse, puis tout le corps suit et se rétablit d'un pas.
      const t = max(0, a.t - a.hold); const w = 0.55 + 0.75 * a.power; const thru = snap(t / 0.11); const back = ease((t - 0.13) / (0.24 + 0.08 * a.power)); contact(o, a, sd, 1 - back, p.kind);
      const go = thru * (1 - back) * w; const late = snap((t - 0.03) / 0.13) * (1 - ease((t - 0.18) / 0.26)) * w;
      o.z += 0.15 * go; o.x -= sd * 0.07 * go; coil(o, sd, 0.8 * go); o.add(B.pelvis, 0, 0, -sd * 0.12 * go);
      // Le buste passe après la hanche, les bras après le buste : le fouet part du sol.
      o.add(B.spine_02, 0, sd * 0.2 * late); o.add(B.spine_03, -0.08 * late, sd * 0.34 * late); o.add(B.head, 0, -sd * 0.2 * late);
      const lead = sd > 0 ? B.upperarm_l : B.upperarm_r; const trail = sd > 0 ? B.upperarm_r : B.upperarm_l; o.add(lead, 0.45 * late, 0, sd * 0.3 * late); o.add(trail, -0.25 * late, 0, sd * 0.55 * late); o.add(trail + 1, 0.3 * late);
      // La jambe du côté de la balle passe devant et reçoit le poids ; les deux jambes poussent, puis amortissent.
      if (p.kind === 'normal') { const step = 0.4 * thru * (1 - 0.7 * back) * min(1.15, w); if (sd > 0) o.zr += step; else o.zl += step; o.y += 0.05 * go; }
      if (p.kind === 'jump') { const u = max(0, 1 - (t / 0.3) ** 2); out.lift *= u; o.tl *= u; o.tr *= u; if (u < 0.05) o.y -= 0.13 * sin(clamp((t - 0.28) / 0.16, 0, 1) * PI); } else if (back > 0) o.y -= (0.05 + 0.05 * a.power) * sin(back * PI);
      out.rate = a.t < 0.06 ? 27 : 21; break;
    }
    case 'whiff': {
      // Dans le vide : la rotation n'est arrêtée par rien, le corps part en vrille et se rattrape d'un pas.
      const spin = ease(a.t / 0.12) * (1 - ease((a.t - 0.16) / 0.24)); const fall = sin(clamp(a.t / 0.4, 0, 1) * PI);
      coil(o, sd, 1.15 * spin); o.x -= sd * 0.17 * spin; o.y -= 0.09 * fall; o.quick = 1; o.width = 0.2; if (sd > 0) o.zr = 0.26 * fall; else o.zl = 0.26 * fall;
      o.add(B.spine_01, 0.3 * fall, 0, sd * 0.2 * spin); o.add(B.spine_02, 0.16 * fall); spread(o, 0.95 * fall); o.add(sd > 0 ? B.upperarm_l : B.upperarm_r, -0.7 * fall); out.rate = 24; break;
    }
    case 'body': {
      // Choc : le corps cède là où la balle frappe, et du côté où elle le pousse. La tête et les bras suivent en retard.
      const k = sin(min(1, a.t / 0.05) * PI / 2) * exp(-max(0, a.t - 0.05) * 7.5); const late = sin(clamp(a.t / 0.28, 0, 1) * PI); const high = clamp((a.shockY - 0.45) / 0.45, 0, 1); const low = 1 - high; const f = a.shockZ; const l = a.shockX; const front = max(0, f); const back = max(0, -f);
      const fold = (front * 0.8 - back * 0.45) * high * k;
      o.z -= f * k * (0.16 * high + 0.07 * low); o.x -= l * k * (0.12 * high + 0.07 * low); o.y -= 0.06 * k + (0.07 + 0.06 * low) * late * (1 - k);
      o.add(B.pelvis, 0.26 * fold + 0.1 * low * k * back, l * 0.12 * k, l * 0.08 * high * k); o.add(B.spine_01, 0.42 * fold, 0, l * 0.2 * high * k - l * 0.1 * low * k); o.add(B.spine_02, 0.32 * fold + 0.1 * low * k, 0, l * 0.16 * high * k); o.add(B.neck_01, 0.16 * late * high * f - 0.2 * fold, 0, -l * 0.12 * late * high);
      const arms = k * (0.35 + 0.35 * front * high); o.add(B.upperarm_l, -arms, 0, 0.35 * k); o.add(B.upperarm_r, -arms, 0, -0.35 * k);
      // Touché bas : le genou de ce côté plie, l'autre jambe reprend le poids.
      if (l >= 0) o.tl += 0.05 * low * late; else o.tr += 0.05 * low * late;
      o.quick = 1; o.zl -= 0.12 * k * f * high; o.zr -= 0.24 * k * f * high; out.rate = 34; break;
    }
    case 'dive': {
      // Le corps se jette, hanche en avant, puis glisse sur la cuisse : main au sol derrière, l'autre bras ouvre la voie.
      const k = snap(a.t / 0.15); const down = ease((a.t - 0.06) / 0.19); slide(o, sd, k, down); const far = sin(clamp(a.t / 0.3, 0, 1) * PI);
      // Extension complète pendant le vol : le bras du dessus et la jambe basse s'allongent vers la balle.
      o.add(B.spine_02, 0, 0, -sd * 0.16 * far); o.add(sd > 0 ? B.upperarm_r : B.upperarm_l, -0.3 * far, 0, -sd * 0.25 * far); o.add(sd > 0 ? B.calf_r : B.calf_l, -0.35 * far * k);
      out.lift = 0.17 * sin(clamp(a.t / 0.22, 0, 1) * PI); out.rate = 30; look(o, a, 0.6); return out;
    }
    case 'getUp': {
      // Du flanc au genou, puis la jambe libre se jette devant : le relevé finit dans la première foulée.
      const k = a.t / 0.5; const r = 1 - ease(k / 0.5); const go = min(1, run * 1.6); const pose = o.y; const wide = o.width; slide(o, sd, r, r); o.ik = ease(k / 0.24);
      const c = (1 - ease((k - 0.2) / 0.78)) * (1 - 0.3 * go); o.y = pose - 0.4 * c; o.z += 0.05 * c; o.width = wide + (0.18 - wide) * (1 - go) * (1 - k); const far = 0.24 * c * (1 - go); if (sd > 0) { o.zr -= far; o.zl += far * 0.8; } else { o.zl -= far; o.zr += far * 0.8; }
      // Genoux repliés tant que les pieds ne portent pas : des jambes tendues pousseraient le bassin en l'air.
      const f = ease(k / 0.12) * c * (1 - 0.35 * r); o.add(B.thigh_l, -1.1 * f); o.add(B.thigh_r, -1.1 * f); o.add(B.calf_l, 2 * f); o.add(B.calf_r, 2 * f);
      o.add(B.pelvis, 0.2 * c); o.add(B.spine_01, 0.28 * c); o.add(B.spine_02, 0.14 * c); o.quick = k > 0.5 && go < 0.3 ? 1 : 0; out.rate = k < 0.4 ? 22 : 15; break;
    }
    default:
      if (a.stoop >= 0) { scoop(o, a); out.rate = 26; break; }
      if (a.await >= 0) {
        // La balle arrive : appuis larges, mains ouvertes devant soi, qui se referment quand elle est là.
        const k = ease(1 - a.await / 0.55); const open = 0.13 * ease(a.await / 0.16); o.y -= 0.05 * k; o.width += 0.05 * k; o.add(B.spine_01, 0.05 * k); o.hand(true, -0.06 + open, 1.1, 0.37, k, 2); o.hand(false, -0.06 - open, 1.1, 0.37, k, 2); o.gl = o.gr = 1; o.el = o.er = 0.3; out.rate = 20; break;
      }
      if (a.holding || a.toss > 0) {
        // Service : la balle, lourde, repose dans les deux mains contre la hanche droite ; elle monte par les jambes, puis les paumes s'ouvrent.
        const u = a.toss; const dip = u > 0 ? sin(u * PI) : 0; const w = a.holding ? 1 : ease(u * 1.6); const up = a.holding ? 0 : 0.3 * ease((1 - u) * 3); const hit = a.caught < 0.5 ? sin(PI * Math.sqrt(a.caught / 0.5)) : 0; const y = 1.04 + up - 0.1 * hit; o.y -= 0.075 * hit; o.add(B.spine_01, 0.1 * hit);
        // Le corps respire sous le poids : la balle monte et descend d'un rien, le bassin répond.
        const sway = a.holding ? sin(a.time * 1.9) : 0;
        o.y += -0.045 + 0.09 * dip + 0.006 * sway; o.x += 0.025; o.add(B.pelvis, -0.02, 0, -0.03); o.add(B.spine_01, 0.05 - 0.12 * dip); o.add(B.spine_02, 0.03, -0.15 * w); o.add(B.spine_03, 0.02, -0.12 * w); o.add(B.head, 0, 0.14 * w);
        const x = -0.13; const z = 0.31 + up * 0.25; o.hand(true, x, y + 0.006 * sway, z, w, 2); o.hand(false, x, y + 0.006 * sway, z, w, 2); o.gl = o.gr = 1; o.under = 0; o.el = o.er = 0.25; out.rate = u > 0 ? 30 : 14;
      }
      if (a.alert < 0.62 && !a.holding && a.toss <= 0) {
        // Un autre vient de frapper : on se tasse sur ses appuis, mains devant, prêt à partir des deux côtés.
        const u = a.alert / 0.62; const k = sin(PI * Math.pow(u, 0.62)) ** 2 * (1 - 0.6 * min(1, run)); o.y -= 0.075 * k; o.width += 0.055 * k * still; o.z += 0.02 * k; o.add(B.pelvis, 0.09 * k); o.add(B.spine_01, 0.08 * k); o.add(B.spine_02, 0.05 * k); o.add(B.neck_01, -0.1 * k); o.add(B.head, -0.08 * k);
        o.add(B.upperarm_l, -0.24 * k, 0, 0.2 * k); o.add(B.upperarm_r, -0.24 * k, 0, -0.2 * k); o.add(B.lowerarm_l, -0.2 * k); o.add(B.lowerarm_r, -0.2 * k); if (still > 0.5) o.quick = 1; out.rate = 24;
      }
      if (p.calling > 0) call(o, a, clamp(1 - p.calling / 60, 0, 1), min(1, a.speed / 3));
  }
  look(o, a, p.action === 'strike' ? 0.75 : 1);
  return out;
}
const out = { rate: 14, lift: 0 };

/**
 * Appel de balle : le buste s'ouvre d'abord, le bras suit, coude souple, puis la main fait signe. Bras levé, bras tendu paume au ciel,
 * ou main ramenée vers soi. Le bras remplace celui de la course ; le reste du corps continue de courir.
 */
function call(o: Pose, a: AnimInput, u: number, run: number): void {
  const d = a.callSide; const k = ease(u / 0.24) * (1 - ease((u - 0.7) / 0.3)); const lead = ease(u / 0.16) * (1 - ease((u - 0.62) / 0.34)); const sign = ease((u - 0.2) / 0.12) * (1 - ease((u - 0.66) / 0.14)); const w = sin((u - 0.2) * PI * 5.2) * sign; const body = lead * (1 - 0.45 * run);
  let ax = -0.62; let az = 1.92 + 0.1 * w; let el = -0.42 - 0.2 * w; let roll = 0.2;
  if (a.callKind === 1) { ax = -1.28; az = 0.42; el = -0.5 - 0.42 * (0.5 + 0.5 * w) * sign; roll = 0.55; } else if (a.callKind === 2) { ax = -1.05; az = 1.0; el = -0.75 - 0.5 * (0.5 + 0.5 * w) * sign; roll = 0.35; }
  const i = (d > 0 ? B.upperarm_l : B.upperarm_r) * 3; o.r[i] += (ax - o.r[i]) * k; o.r[i + 1] += (-d * roll - o.r[i + 1]) * k; o.r[i + 2] += (d * az - o.r[i + 2]) * k; o.r[i + 3] += (el - o.r[i + 3]) * k; o.r[i + 6] += (-0.25 - 0.3 * w - o.r[i + 6]) * k;
  for (let n = 4; n < 9; n++) if (n !== 6) o.r[i + n] *= 1 - k;
  o.add(B.spine_02, -0.05 * body, d * 0.13 * body, -d * 0.05 * body); o.add(B.spine_03, -0.05 * body, d * 0.14 * body, -d * 0.05 * body); o.add(B.head, -0.05 * body); if (run < 0.3) { o.x += d * 0.03 * body; o.y += 0.012 * body; }
  a.callHand = 0.3 + (0.42 * max(0, w) - 0.42) * k;
}
/** Ramasser puis lancer : jambes fléchies, dos long, la balle remonte contre le ventre, les jambes la lancent à deux mains. */
function scoop(o: Pose, a: AnimInput): void {
  const g = a.stoop; const down = ease(g / 0.24) * (1 - ease((g - 0.3) / 0.3)) * clamp(1.12 - a.ballY, 0.2, 1); const up = ease((g - 0.3) / 0.3); const wind = ease((g - 0.44) / 0.12) * (1 - ease((g - 0.57) / 0.11)); const go = ease((g - 0.57) / 0.15);
  o.width = 0.24; o.zl = 0.06; o.zr = -0.08; o.y -= 0.36 * down + 0.09 * wind - 0.03 * go; o.z -= 0.14 * down; o.add(B.pelvis, 0.5 * down + 0.06 * wind - 0.05 * go); o.add(B.spine_01, 0.36 * down + 0.1 * wind - 0.08 * go); o.add(B.spine_02, 0.26 * down - 0.05 * go); o.add(B.neck_01, -0.3 * down); o.add(B.head, -0.15 * down);
  const y = a.ballY + (0.98 - a.ballY) * up - 0.16 * wind + 0.36 * go; const z = 0.46 - 0.12 * up * (1 - go) - 0.02 * wind + 0.12 * go; const w = ease(g / 0.2); o.hand(true, 0, y, z, w); o.hand(false, 0, y, z, w); o.gl = o.gr = w; o.el = o.er = 0.25;
}
/** Départ vif, arrivée douce : le corps répond dès la première image. */
const snap = (t: number): number => 1 - (1 - clamp(t, 0, 1)) ** 2.6;
/** Posture de contact, dosée par k. La hanche sort vers la balle, le buste contrebalance, le bras du même côté dégage la voie. */
function contact(o: Pose, a: AnimInput, sd: number, k: number, kind: string): void {
  if (kind === 'elbow' || kind === 'shoulder') { upper(o, a, sd, k, kind === 'elbow'); return; }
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

const UP = PLAYERS.strike.upper;
/** Balle haute : les jambes poussent, le buste va vers la balle. Coude levé et replié devant la poitrine, ou épaule en avant et bras serré ; la main reste loin de la balle. */
function upper(o: Pose, a: AnimInput, sd: number, k: number, elbow: boolean): void {
  coil(o, sd, clamp(a.bearing, -0.25, 1.05) * 0.8 * k); o.x += sd * 0.1 * k; o.z += 0.06 * k; o.y += (elbow ? 0.03 : 0.06) * k; o.width += 0.08 * k;
  o.add(B.pelvis, 0.04 * k, 0, -sd * 0.08 * k); o.add(B.spine_01, 0.05 * k, 0, -sd * 0.1 * k); o.add(B.spine_02, 0.04 * k, sd * 0.12 * k, -sd * 0.1 * k); o.add(B.spine_03, 0, sd * 0.2 * k, -sd * 0.06 * k); o.add(B.neck_01, -0.05 * k, 0, sd * 0.2 * k); o.add(B.head, 0, 0, sd * 0.14 * k);
  const near = sd > 0 ? B.upperarm_r : B.upperarm_l; const far = sd > 0 ? B.upperarm_l : B.upperarm_r;
  o.add(near, (elbow ? -0.55 : -0.3) * k, 0, -sd * (elbow ? 1.15 : 0.1) * k); o.add(near + 1, (elbow ? -1.7 : -1.35) * k); o.add(sd > 0 ? B.clavicle_r : B.clavicle_l, 0, 0, -sd * (elbow ? 0.14 : 0.26) * k);
  o.add(far, 0.25 * k, 0, sd * 0.6 * k); o.add(far + 1, -0.2 * k); o.quick = 1; if (sd > 0) { o.zr = 0.16 * k; o.zl = -0.12 * k; } else { o.zl = 0.16 * k; o.zr = -0.12 * k; }
}

/** Armé : bassin tourné à l'opposé, jambes fléchies, bras écartés. */
function load(o: Pose, sd: number, k: number): void {
  coil(o, sd, -0.8 * k); o.add(B.spine_03, 0, -sd * 0.22 * k); o.x += sd * 0.14 * k; o.y -= 0.24 * k; o.z -= 0.07 * k; o.width += 0.07 * k; if (sd > 0) { o.zr -= 0.14 * k; o.zl += 0.08 * k; } else { o.zl -= 0.14 * k; o.zr += 0.08 * k; }
  o.add(B.pelvis, 0.14 * k, 0, sd * 0.12 * k); o.add(B.spine_01, 0.14 * k, 0, -sd * 0.05 * k); o.add(B.neck_01, -0.12 * k); o.add(B.head, -0.1 * k); spread(o, 0.62 * k);
  // Bras opposé ramené devant, bras du côté de la balle tiré en arrière : le ressort est tendu.
  o.add(sd > 0 ? B.upperarm_l : B.upperarm_r, -0.45 * k); o.add(sd > 0 ? B.upperarm_r : B.upperarm_l, 0.5 * k);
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
