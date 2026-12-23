/** Recettes de tous les sons. La frappe de hanche passe avant tout le reste. */
import { Biquad, buffer, court, loop, noise, normalize, rng, room, saturate, struck, thicken, tone, voice, type Samples, type Vowel } from './dsp.ts';

export const RATE = 44100;
/** La foule est grave et diffuse : la moitié de la résolution suffit. */
export const CROWD_RATE = 22050;
type Rand = () => number;

// --- Frappe -------------------------------------------------------------------------

/**
 * Caoutchouc plein sur ceinture épaisse. Masse grave qui descend, chair (souffle grave, court), cuir mat, cour en stuc.
 * La saturation crée des harmoniques audibles sur petits haut-parleurs. Les modes changent d'une variante à l'autre ;
 * le moteur ajoute par-dessus un claquement (`slap`) et une masse (`sub`) tirés à part : le mélange ne se répète pas.
 */
function hip(q: 'perfect' | 'good' | 'poor', seed: number): Samples {
  const r = rng(seed); const x = buffer(0.62, RATE); const j = 0.95 + r() * 0.1; const m = (): number => 0.92 + r() * 0.16;
  if (q === 'perfect') {
    tone(x, RATE, 0, 172 * j, 54 * j, 0.029, 0.14, 1.05); tone(x, RATE, 0, 262 * j * m(), 176 * j, 0.02, 0.078, 1.1);
    noise(x, RATE, r, 0, 'band', 240 * m(), 170, 0.9, 0.002, 0.05, 1.7);
    noise(x, RATE, r, 0, 'band', 620 * m(), 260, 0.8, 0.0008, 0.024 * m(), 6); noise(x, RATE, r, 0, 'low', 3400, 900, 0.7, 0.0003, 0.007, 2.8);
    struck(x, RATE, 0.001, 0.0024, [[372 * m(), 0.055, 0.95], [548 * m(), 0.03, 0.7], [905 * m(), 0.014, 0.5]], 1);
    return normalize(room(saturate(x, 1.9), RATE, r, 0.5, 0.15), 0.95);
  }
  if (q === 'good') {
    tone(x, RATE, 0, 160 * j, 68 * j, 0.024, 0.09, 0.95); tone(x, RATE, 0, 228 * j * m(), 162 * j, 0.018, 0.058, 0.85);
    noise(x, RATE, r, 0, 'band', 200 * m(), 150, 0.9, 0.003, 0.035, 1.1);
    noise(x, RATE, r, 0, 'band', 430 * m(), 230, 0.8, 0.0015, 0.024, 3.4); noise(x, RATE, r, 0, 'low', 1300, 600, 0.7, 0.0008, 0.005, 0.5);
    return normalize(room(saturate(x, 1.6), RATE, r, 0.3, 0.09), 0.62);
  }
  // Ratée : la balle glisse sur le bord de la ceinture. Deux contacts mous, peu de masse, plus de frottement.
  const gap = 0.016 + r() * 0.012;
  tone(x, RATE, 0, 190 * j, 108 * j, 0.02, 0.04, 0.45); tone(x, RATE, gap, 170 * j, 96 * j, 0.02, 0.035, 0.32);
  noise(x, RATE, r, 0, 'band', 760 * m(), 420, 0.7, 0.003, 0.02, 2.6); noise(x, RATE, r, gap, 'band', 980 * m(), 480, 0.6, 0.006, 0.045, 1.25);
  return normalize(room(saturate(x, 1.2), RATE, r, 0.25, 0.08), 0.55);
}
/** Claquement du cuir : la première milliseconde, celle qui donne la netteté. */
function slap(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.2, RATE);
  noise(x, RATE, r, 0, 'band', 2300 + r() * 900, 1100, 0.7, 0.0002, 0.0035 + r() * 0.002, 5); noise(x, RATE, r, 0.001 + r() * 0.003, 'band', 1250 + r() * 500, 700, 0.9, 0.0004, 0.009 + r() * 0.004, 3);
  struck(x, RATE, 0, 0.0009, [[1180 + r() * 420, 0.008, 0.5], [1900 + r() * 600, 0.005, 0.35]], 1);
  return normalize(room(x, RATE, r, 0.35, 0.09), 0.8);
}
/** Masse : le coup senti dans le ventre, sous 90 Hz. */
function sub(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE); const j = 0.95 + r() * 0.1;
  tone(x, RATE, 0, 118 * j, 44 * j, 0.035, 0.11, 1, 0.003); return normalize(saturate(x, 1.5), 0.8);
}
function dig(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE); const j = 0.94 + r() * 0.12;
  tone(x, RATE, 0, 150 * j, 78 * j, 0.02, 0.07, 1); noise(x, RATE, r, 0, 'band', 560 * j, 300, 0.7, 0.002, 0.03, 3.4); noise(x, RATE, r, 0.03, 'band', 1300, 700, 0.6, 0.02, 0.09, 0.4);
  return normalize(room(saturate(x, 1.4), RATE, r, 0.3, 0.1), 0.7);
}
function body(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.35, RATE); const j = 0.92 + r() * 0.16;
  tone(x, RATE, 0, 140 * j, 88 * j, 0.02, 0.05, 1); noise(x, RATE, r, 0, 'band', 420 * j, 240, 0.8, 0.002, 0.022, 4);
  return normalize(room(x, RATE, r, 0.2, 0.08), 0.55);
}

// --- Rebonds : une version douce et une version dure, mêlées selon la vitesse ------------

/** Stuc : dur en surface, plein dessous. */
function bounce(seed: number, hard: boolean): Samples {
  const r = rng(seed); const x = buffer(0.42, RATE); const j = 0.93 + r() * 0.14;
  if (hard) {
    tone(x, RATE, 0, 215 * j, 84 * j, 0.015, 0.06, 0.98); tone(x, RATE, 0, 410 * j, 335 * j, 0.02, 0.034, 0.7); tone(x, RATE, 0.004, 150 * j, 205 * j, 0.03, 0.03, 0.35, 0.004);
    noise(x, RATE, r, 0, 'band', 1250 * j, 480, 0.7, 0.0003, 0.011, 4.6); struck(x, RATE, 0, 0.0012, [[690 * j, 0.02, 0.75], [1420 * j, 0.009, 0.5]], 1);
    return normalize(room(saturate(x, 1.7), RATE, r, 0.45, 0.13), 0.85);
  }
  tone(x, RATE, 0, 150 * j, 78 * j, 0.02, 0.062, 1.1, 0.003); struck(x, RATE, 0, 0.005, [[235 * j, 0.03, 0.5], [380 * j, 0.018, 0.25]], 1);
  noise(x, RATE, r, 0, 'band', 520 * j, 300, 0.7, 0.002, 0.012, 1.8);
  return normalize(room(x, RATE, r, 0.3, 0.1), 0.6);
}
/** Terre battue du village : mate, sans écho, avec quelques grains. */
function earth(seed: number, hard: boolean): Samples {
  const r = rng(seed); const x = buffer(0.36, RATE); const j = 0.93 + r() * 0.14;
  tone(x, RATE, 0, (hard ? 165 : 130) * j, 62 * j, 0.02, hard ? 0.075 : 0.055, 1, 0.002); noise(x, RATE, r, 0, 'low', hard ? 700 : 420, 220, 0.7, 0.0015, 0.022, hard ? 2.2 : 1.3);
  if (hard) for (let i = 0; i < 14; i++) noise(x, RATE, r, 0.012 + r() ** 2 * 0.16, 'band', 1900 + r() * 1700, 1500, 1.4, 0.0005, 0.003, 0.35 * r());
  return normalize(saturate(x, hard ? 1.5 : 1.1), hard ? 0.8 : 0.55);
}
/** Pente : maçonnerie pleine de remblai, plus creuse, avec un frottement qui suit la balle. */
function slope(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE); const j = 0.93 + r() * 0.14;
  tone(x, RATE, 0, 250 * j, 128 * j, 0.02, 0.085, 0.9); tone(x, RATE, 0, 188 * j, 181 * j, 0.05, 0.06, 0.4);
  noise(x, RATE, r, 0, 'band', 950, 520, 0.7, 0.0006, 0.012, 1.5); noise(x, RATE, r, 0.012, 'band', 1700, 900, 0.8, 0.02, 0.07, 0.32);
  return normalize(room(saturate(x, 1.4), RATE, r, 0.5, 0.16), 0.75);
}
/** Mur du fond et parement : pierre dressée, sec. */
function wall(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.45, RATE); const j = 0.93 + r() * 0.14;
  tone(x, RATE, 0, 190 * j, 96 * j, 0.012, 0.05, 0.8); struck(x, RATE, 0, 0.0011, [[455 * j, 0.03, 0.8], [770 * j, 0.018, 0.6], [1290 * j, 0.009, 0.4]], 1);
  noise(x, RATE, r, 0, 'band', 1700, 800, 0.7, 0.0003, 0.009, 3); return normalize(room(saturate(x, 1.5), RATE, r, 0.6, 0.2), 0.8);
}
/** Tête d'ara : bloc de tuf tenu par son tenon. Modes brefs et non harmoniques, jamais métalliques. */
function macaw(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.7, RATE); const j = 0.96 + r() * 0.08;
  for (const [f, d, g] of [[318, 0.085, 1], [507, 0.06, 0.95], [842, 0.04, 0.75], [1290, 0.024, 0.55], [1935, 0.014, 0.35]]) tone(x, RATE, 0, f * j * 1.02, f * j, 0.01, d, g, 0.0004);
  tone(x, RATE, 0, 150, 72, 0.02, 0.09, 0.6); noise(x, RATE, r, 0, 'band', 2300, 900, 0.6, 0.0003, 0.012, 4);
  return normalize(room(saturate(x, 1.5), RATE, r, 0.7, 0.24), 0.95);
}

// --- Déplacement -----------------------------------------------------------------------

/** Pied nu : talon, puis plante. Sur la terre, plus sourd et un peu granuleux. */
function step(seed: number, soil: boolean): Samples {
  const r = rng(seed); const x = buffer(0.17, RATE); const j = 0.85 + r() * 0.3; const roll = 0.016 + r() * 0.016;
  tone(x, RATE, 0, (soil ? 105 : 125) * j, (soil ? 60 : 74) * j, 0.012, 0.022, 0.45); noise(x, RATE, r, 0, 'band', (soil ? 260 : 420) * j, 240, 0.8, 0.003, 0.014, 2.6);
  noise(x, RATE, r, roll, 'band', (soil ? 900 : 1500) * j, soil ? 600 : 1000, 0.6, 0.006, 0.018, soil ? 0.5 : 0.45);
  if (soil) for (let i = 0; i < 7; i++) noise(x, RATE, r, roll + r() * 0.05, 'band', 2200 + r() * 1500, 1800, 1.5, 0.0004, 0.0025, 0.22 * r());
  return normalize(x, 0.4);
}
/** Freinage et pivot : la plante du pied accroche puis dérape. */
function scuff(seed: number, soil: boolean): Samples {
  const r = rng(seed); const l = 0.09 + r() * 0.08; const x = buffer(0.34, RATE);
  noise(x, RATE, r, 0, 'band', (soil ? 700 : 1500) + r() * 500, soil ? 380 : 780, 0.7, 0.012, l * 0.45, 1.6, l * 2); tone(x, RATE, 0.004, 128, 82, 0.02, 0.022, 0.3);
  // Accroches successives de la peau sur l'enduit.
  let t = 0.008; while (t < l) { noise(x, RATE, r, t, 'band', 1100 + r() * 900, 800, 1.2, 0.0006, 0.004, 0.6 * (1 - t / l)); t += 0.007 + r() * 0.013; }
  return normalize(x, 0.45);
}
function slide(seed: number, soil: boolean): Samples {
  const r = rng(seed); const x = buffer(0.9, RATE); const k = soil ? 0.6 : 1;
  tone(x, RATE, 0.02, 115, 62, 0.03, 0.06, 0.6); noise(x, RATE, r, 0.02, 'band', 420 * k, 260, 0.7, 0.003, 0.03, 1.4);
  noise(x, RATE, r, 0.04, 'band', 1250 * k, 480 * k, 0.6, 0.04, 0.19, 2.6, 0.78);
  for (let i = 0; i < (soil ? 40 : 22); i++) noise(x, RATE, r, 0.05 + r() * 0.5, 'band', 1800 + r() * 1600, 1500, 1.5, 0.0005, 0.004, 0.45 * r());
  return normalize(x, 0.7);
}
/** Pagne et rembourrage : froissement bref, par petites bouffées. */
function cloth(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.26, RATE); let t = 0;
  for (let i = 0; i < 3; i++) { noise(x, RATE, r, t, 'band', 900 + r() * 900, 520, 0.6, 0.02 + r() * 0.02, 0.018 + r() * 0.02, 0.5 + r() * 0.5, 0.12); t += 0.02 + r() * 0.035; }
  noise(x, RATE, r, 0, 'band', 260, 190, 0.7, 0.03, 0.04, 0.8, 0.15); return normalize(x, 0.35);
}
/** Coup de hanche : l'air déplacé, avant le contact. */
function whoosh(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.3, RATE); noise(x, RATE, r, 0, 'band', 300 + r() * 80, 620, 0.9, 0.07, 0.035, 1, 0.16); noise(x, RATE, r, 0.03, 'band', 950, 1300, 0.8, 0.05, 0.025, 0.35, 0.1); return normalize(x, 0.35);
}
function breath(seed: number, hard: boolean): Samples {
  const r = rng(seed); const x = buffer(hard ? 0.36 : 0.78, RATE); const t = 0.96 + r() * 0.14;
  if (hard) {
    // Effort : l'air sort d'un coup, avec un peu de gorge.
    noise(x, RATE, r, 0, 'band', 900 * t, 600 * t, 1.1, 0.012, 0.07, 1); noise(x, RATE, r, 0, 'band', 1900 * t, 1300 * t, 1.4, 0.016, 0.05, 0.5);
    voice(x, RATE, r, { pitch: [150 * t, 142 * t, 96 * t], top: 0.2, vowels: ['a', 'n'], start: 0, length: 0.17, attack: 0.012, release: 0.11, gain: 0.35, tract: 1, breath: 0.45, effort: 0.25 });
  } else { noise(x, RATE, r, 0, 'band', 1300 * t, 1700 * t, 1.3, 0.16, 0.05, 0.55, 0.12); noise(x, RATE, r, 0.33, 'band', 1000 * t, 650 * t, 1.1, 0.06, 0.1, 1, 0.33); }
  return normalize(x, hard ? 0.38 : 0.25);
}

/** Effort d'un joueur : un « han » du ventre, sans mot. */
function grunt(seed: number, big: boolean): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE); const f = (big ? 128 : 112) + r() * 26; const l = (big ? 0.24 : 0.15) + r() * 0.06;
  voice(x, RATE, r, { pitch: [f * 1.05, f * (big ? 1.28 : 1.1), f * 0.72], top: 0.22, vowels: r() < 0.5 ? ['a', 'n'] : ['e', 'a'], start: 0, length: l, attack: 0.014, release: l * 0.55, gain: 1, tract: 0.98 + r() * 0.06, breath: 0.3, effort: big ? 0.7 : 0.35, rough: 0.25 + r() * 0.35, puff: 0.9 });
  noise(x, RATE, r, l * 0.7, 'band', 1100, 700, 0.9, 0.03, 0.06, big ? 0.35 : 0.25); return normalize(room(x, RATE, r, 0.14, 0.08), big ? 0.55 : 0.4);
}
/** Perles de jade et de coquille qui s'entrechoquent sur la poitrine. */
function beads(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.2, RATE); const n = 3 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) { const f = 2300 + r() * 2600; struck(x, RATE, r() ** 1.5 * 0.09, 0.00025, [[f, 0.006 + r() * 0.004, 1], [f * 1.7, 0.003, 0.5]], 0.4 + r() * 0.6); } return normalize(x, 0.22);
}
/** Ceinture de bois et de cuir qui se tend, cordes comprises. */
function creak(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.3, RATE); let t = 0; const f = 420 + r() * 160;
  while (t < 0.2) { struck(x, RATE, t, 0.0011, [[f, 0.01, 1], [f * 2.3, 0.006, 0.6], [f * 3.9, 0.004, 0.3]], (0.3 + r() * 0.7) * Math.sin((Math.PI * (t + 0.02)) / 0.24)); t += 0.007 + r() * 0.012; }
  noise(x, RATE, r, 0, 'band', 700, 520, 0.8, 0.06, 0.05, 0.4, 0.18); return normalize(x, 0.28);
}
/** Éclats de stuc et poussière qui retombent après un choc dur. */
function grit(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE); for (let i = 0; i < 26; i++) { const t = 0.02 + r() ** 1.8 * 0.4; struck(x, RATE, t, 0.0003, [[2400 + r() * 3200, 0.002 + r() * 0.003, 1]], (0.2 + r() * 0.8) * Math.exp(-t * 6)); }
  noise(x, RATE, r, 0.004, 'band', 2600, 1400, 0.6, 0.01, 0.06, 0.25, 0.3); return normalize(x, 0.3);
}

// --- Voix -------------------------------------------------------------------------------

/** Qui parle : homme, femme ou enfant. */
const someone = (r: Rand): { f: number; tract: number } => { const w = r(); return w < 0.52 ? { f: 98 + r() * 44, tract: 0.97 + r() * 0.08 } : w < 0.92 ? { f: 178 + r() * 58, tract: 1.13 + r() * 0.08 } : { f: 265 + r() * 60, tract: 1.3 + r() * 0.08 }; };
const CALLS: readonly (readonly Vowel[])[] = [['e', 'a'], ['o', 'o'], ['a', 'a'], ['e', 'e', 'n'], ['o', 'a', 'o'], ['u', 'o']];

/** Appel bref du coéquipier : une voyelle, aucun mot. */
function shout(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.42, RATE); const f = 158 + r() * 30;
  voice(x, RATE, r, { pitch: [f * 0.86, f * 1.32, f * 1.05], top: 0.35, vowels: CALLS[seed % 2], start: 0, length: 0.33, attack: 0.022, release: 0.12, gain: 1, tract: 1, breath: 0.14, effort: 0.75, rough: 0.2, puff: 0.7 });
  return normalize(room(x, RATE, r, 0.2, 0.1), 0.6);
}
/** Cri isolé dans les gradins : donne des visages à la foule. */
function heckle(seed: number): Samples {
  const r = rng(seed); const x = buffer(1.1, CROWD_RATE); const p = someone(r); const n = r() < 0.4 ? 2 : 1; let t = 0;
  for (let i = 0; i < n; i++) { const l = 0.22 + r() * 0.4; const h = p.f * (1.35 + r() * 0.4); voice(x, CROWD_RATE, r, { pitch: [h * 0.8, h, h * (0.68 + r() * 0.2)], top: 0.2 + r() * 0.3, vowels: CALLS[(seed + i) % CALLS.length], start: t, length: l, attack: 0.03, release: l * 0.45, gain: 1, tract: p.tract, breath: 0.16, effort: 0.6 + r() * 0.35, rough: r() < 0.5 ? 0.3 + r() * 0.5 : 0.1, puff: r() }); t += l + 0.05 + r() * 0.08; }
  return normalize(room(x, CROWD_RATE, r, 0.6, 0.24), 0.5);
}
/** Voisin de gradin qui parle bas : quelques syllabes sans mot, tout près, presque sans écho. */
function aside(seed: number): Samples {
  const r = rng(seed); const x = buffer(1.7, CROWD_RATE); const p = someone(r); let t = 0.02; let h = p.f * (1.08 + r() * 0.12); const n = 4 + Math.floor(r() * 4);
  for (let i = 0; i < n && t < 1.4; i++) { const l = 0.1 + r() * 0.13; voice(x, CROWD_RATE, r, { pitch: [h, h * (1.03 + r() * 0.1), h * 0.94], top: 0.4, vowels: CALLS[Math.floor(r() * CALLS.length)], start: t, length: l, attack: 0.018, release: 0.05, gain: 0.7 + r() * 0.3, tract: p.tract, breath: 0.22, effort: 0.1 + r() * 0.15, rough: r() * 0.2, puff: r() < 0.4 ? 0.6 : 0 }); t += l + (r() < 0.2 ? 0.16 : 0.02 + r() * 0.04); h *= 0.97; }
  if (r() < 0.35) for (let i = 0; i < 4; i++) voice(x, CROWD_RATE, r, { pitch: [p.f * 1.7, p.f * 1.6, p.f * 1.4], top: 0.2, vowels: ['a'], start: Math.min(1.1, t) + i * 0.13, length: 0.09, attack: 0.015, release: 0.05, gain: 0.55 - i * 0.1, tract: p.tract, breath: 0.4, effort: 0.3, puff: 1 });
  return normalize(room(x, CROWD_RATE, r, 0.18, 0.12), 0.45);
}
/** Clameur lointaine, de l'autre côté de l'acropole : l'air et la pierre n'en laissent que le grave et le médium. */
function far(seed: number): Samples {
  const r = rng(seed); const x = buffer(2.4, CROWD_RATE);
  for (let i = 0; i < 16; i++) { const p = someone(r); const h = p.f * (1.4 + r() * 0.3); const t = r() * 0.7; const l = 0.5 + r() * 1; voice(x, CROWD_RATE, r, { pitch: [h * 0.8, h, h * 0.75], top: 0.3, vowels: CALLS[Math.floor(r() * CALLS.length)], start: t, length: l, attack: 0.12, release: l * 0.5, gain: 0.5 + r() * 0.5, tract: p.tract, breath: 0.2, effort: 0.55 }); }
  const y = court(x, CROWD_RATE, r, 1.1, 1.6); const lp = new Biquad('low', 1250, 0.6, CROWD_RATE); for (let i = 0; i < y.length; i++) y[i] = lp.run(y[i]);
  return normalize(y, 0.5);
}
/** Conversations : chacun parle par phrases, avec des silences. `tense` : la même foule, debout, qui pousse. */
function murmur(seed: number, tense: boolean): Samples {
  const r = rng(seed); const s = 8; const x = buffer(s + 1, CROWD_RATE);
  for (let i = 0; i < (tense ? 30 : 24); i++) {
    const p = someone(r); const dist = 0.3 + r() * 0.7; let t = -r() * 1.5;
    while (t < s + 1) {
      const count = 2 + Math.floor(r() * (tense ? 3 : 7)); let h = p.f * (tense ? 1.28 + r() * 0.25 : 1.05 + r() * 0.15);
      for (let k = 0; k < count && t < s + 0.9; k++) {
        const l = tense ? 0.16 + r() * 0.42 : 0.09 + r() * 0.13; const v = CALLS[Math.floor(r() * CALLS.length)];
        if (t >= 0) voice(x, CROWD_RATE, r, { pitch: [h, h * (1.02 + r() * 0.08), h * 0.93], top: 0.4, vowels: v, start: t, length: l, attack: 0.02 + r() * 0.02, release: 0.05, gain: dist * (0.6 + r() * 0.4), tract: p.tract, breath: 0.2, effort: tense ? 0.5 : 0.12 });
        t += l + 0.015 + r() * 0.05; h *= 0.975;
      }
      t += tense ? 0.1 + r() * 0.5 : 0.3 + r() * 1.3;
    }
  }
  const y = thicken(x, CROWD_RATE, r, 2, 0.09, 0.9); noise(y, CROWD_RATE, r, 0, 'band', tense ? 900 : 700, tense ? 900 : 700, 0.4, 0.05, 1e6, tense ? 0.3 : 0.12, s + 1);
  const lp = new Biquad('low', tense ? 4800 : 3400, 0.6, CROWD_RATE); for (let i = 0; i < y.length; i++) y[i] = lp.run(y[i]);
  return normalize(loop(room(y, CROWD_RATE, r, 0.5, 0.2).slice(0, y.length), CROWD_RATE), 0.7);
}
/** `explode` : un ara ; `cheer` : un point ; `groan` : un point perdu ; `gasp` : on retient son souffle ; `ooh` : belle frappe. */
function crowd(seed: number, kind: 'explode' | 'cheer' | 'groan' | 'gasp' | 'ooh'): Samples {
  const r = rng(seed); const len = { explode: 4.4, cheer: 2.8, groan: 2.1, gasp: 1.1, ooh: 1.5 }[kind]; const n = { explode: 58, cheer: 40, groan: 30, gasp: 24, ooh: 26 }[kind]; const x = buffer(len, CROWD_RATE);
  for (let i = 0; i < n; i++) {
    const p = someone(r); const gain = 0.35 + r() * 0.65; const late = r() ** 2 * (kind === 'gasp' ? 0.12 : 0.38); const room2 = len - late;
    if (kind === 'groan') { const h = p.f * (1.15 + r() * 0.2); voice(x, CROWD_RATE, r, { pitch: [h * 0.95, h, h * 0.6], top: 0.15, vowels: r() < 0.6 ? ['o', 'o', 'u'] : ['a', 'n', 'n'], start: late, length: room2 * (0.5 + r() * 0.35), attack: 0.09, release: 0.5, gain, tract: p.tract, breath: 0.24, effort: 0.2 }); }
    else if (kind === 'gasp') { noise(x, CROWD_RATE, r, late, 'band', 900 * p.tract + r() * 400, 1700, 1.2, 0.13, 0.05, 0.9 * gain, 0.16); voice(x, CROWD_RATE, r, { pitch: [p.f * 1.3, p.f * 1.6, p.f * 1.5], top: 0.6, vowels: ['a', 'o'], start: late, length: 0.24 + r() * 0.22, attack: 0.05, release: 0.12, gain: gain * 0.35, tract: p.tract, breath: 0.55, effort: 0.25 }); }
    else if (kind === 'ooh') { const h = p.f * (1.2 + r() * 0.2); voice(x, CROWD_RATE, r, { pitch: [h * 0.85, h * 1.12, h * 0.8], top: 0.4, vowels: r() < 0.7 ? ['o', 'o', 'u'] : ['u', 'o'], start: late, length: 0.6 + r() * 0.5, attack: 0.1, release: 0.35, gain, tract: p.tract, breath: 0.22, effort: 0.35 }); }
    else {
      // Une longue clameur, ou plusieurs cris courts.
      let t = late; const many = r() < 0.45; const h = p.f * (kind === 'explode' ? 1.75 : 1.5) * (0.9 + r() * 0.25); const end = len * (0.55 + r() * 0.45);
      while (t < end) { const l = Math.min(len - t, many ? 0.25 + r() * 0.3 : (len - t) * (0.6 + r() * 0.4)); if (l < 0.1) break; voice(x, CROWD_RATE, r, { pitch: [h * 0.78, h, h * 0.72], top: 0.18 + r() * 0.25, vowels: CALLS[Math.floor(r() * CALLS.length)], start: t, length: l, attack: 0.05 + r() * 0.06, release: l * 0.5, gain: gain * (1 - (t / len) * 0.5), tract: p.tract, breath: 0.2, effort: 0.65 + r() * 0.35, rough: r() ** 2 * 0.8, puff: r() * 0.8 }); t += l + 0.05 + r() * 0.12; if (!many) break; }
    }
  }
  const soft = kind === 'groan' || kind === 'gasp' || kind === 'ooh'; const y = thicken(x, CROWD_RATE, r, soft ? 2 : 3, 0.1, soft ? 0.1 : 0.22);
  if (!soft) noise(y, CROWD_RATE, r, 0.02, 'band', 1100, 760, 0.45, 0.1, len * 0.3, 1.1, len - 0.2);
  return normalize(room(saturate(normalize(y, 1), 1.3), CROWD_RATE, r, 0.45, 0.22), kind === 'explode' ? 0.95 : soft ? 0.65 : 0.8);
}

// --- Musique supposée (ROUGE) -----------------------------------------------------------

/** Tambour vertical en bois, peau tendue. */
function drum(seed: number, f: number): Samples {
  const r = rng(seed); const x = buffer(0.8, RATE); const j = 0.985 + r() * 0.03;
  tone(x, RATE, 0, f * 1.45, f * j, 0.018, 0.18, 1.1); tone(x, RATE, 0, f * 1.62, f * 1.59, 0.02, 0.09, 0.4); tone(x, RATE, 0, f * 2.2, f * 2.14, 0.02, 0.05, 0.22);
  noise(x, RATE, r, 0, 'band', 620, 300, 0.7, 0.0008, 0.014, 1.3); struck(x, RATE, 0, 0.003, [[f * 2.65, 0.035, 0.2], [f * 3.16, 0.024, 0.15]], 1);
  return normalize(room(saturate(x, 1.4), RATE, r, 0.4, 0.18), 0.8);
}
/**
 * Grand tambour vertical (Bonampak, JAUNE) frappé à la paume. L'attaque est ronde et rien ne claque au-dessus de 400 Hz :
 * c'est ce qui le sépare d'une frappe ou d'un rebond. Peau (modes d'une membrane), fût de bois, puis la cour.
 */
function pax(seed: number, hz: number, hard = 1): Samples {
  const r = rng(seed); const x = buffer(1.1, RATE); const f = hz * (0.98 + r() * 0.04); const m = (): number => 0.96 + r() * 0.08;
  tone(x, RATE, 0, f * (1.3 + hard * 0.25), f, 0.03, 0.17 + r() * 0.05, 1.1, 0.004); tone(x, RATE, 0, f * 1.68, f * 1.59 * m(), 0.03, 0.1, 0.66 * hard, 0.004); tone(x, RATE, 0, f * 2.22, f * 2.14 * m(), 0.03, 0.11, 0.5 * hard, 0.004); tone(x, RATE, 0, f * 3, f * 2.92 * m(), 0.03, 0.055, 0.2 * hard, 0.004);
  struck(x, RATE, 0, 0.007, [[126 * m(), 0.07, 0.4], [188 * m(), 0.05, 0.34], [262 * m(), 0.03, 0.2]], hard); noise(x, RATE, r, 0, 'band', 330, 190, 0.8, 0.004, 0.02, 0.9 * hard);
  return normalize(court(saturate(x, 1.8), RATE, r, 0.24, 0.5), 0.8);
}
/** Grand « boum » : trois tambours presque ensemble. Le premier tombe pile, les autres traînent un peu. */
function boom(seed: number): Samples {
  const r = rng(seed); const x = buffer(1.5, RATE); let t = 0;
  for (const f of [50, 58, 67]) {
    const k = f * (0.98 + r() * 0.04); tone(x, RATE, t, k * 1.7, k, 0.035, 0.27, 0.9, 0.003); tone(x, RATE, t, k * 1.7, k * 1.59, 0.03, 0.14, 0.66, 0.003); tone(x, RATE, t, k * 2.3, k * 2.14, 0.03, 0.16, 0.54, 0.003);
    struck(x, RATE, t, 0.006, [[118 + r() * 14, 0.09, 0.4], [178 + r() * 18, 0.07, 0.36], [255 + r() * 25, 0.04, 0.24]], 1); noise(x, RATE, r, t, 'band', 360, 190, 0.7, 0.003, 0.028, 1.2); t += 0.007 + r() * 0.008;
  }
  tone(x, RATE, 0, 74, 41, 0.06, 0.32, 0.7, 0.004);
  return normalize(court(saturate(x, 1.7), RATE, r, 0.36, 1.1), 0.95);
}
/** Paume qui reste posée : le cœur. */
function heart(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.6, RATE); const f = 54 + r() * 3;
  tone(x, RATE, 0, f * 1.45, f, 0.03, 0.11, 1, 0.009); tone(x, RATE, 0, f * 2.2, f * 2, 0.03, 0.08, 0.8, 0.008); struck(x, RATE, 0, 0.012, [[112, 0.05, 0.5], [165, 0.035, 0.3]], 1);
  return normalize(court(saturate(x, 1.6), RATE, r, 0.25, 0.5), 0.8);
}
/** Coup étouffé, peau détendue sous la main : le point perdu. */
function dull(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.9, RATE); const f = 47 + r() * 3;
  tone(x, RATE, 0, f * 2, f, 0.05, 0.2, 1.1, 0.003); tone(x, RATE, 0, f * 2.9, f * 2, 0.05, 0.1, 0.55, 0.003); struck(x, RATE, 0, 0.009, [[104, 0.07, 0.5], [148, 0.05, 0.35]], 1); noise(x, RATE, r, 0, 'low', 260, 140, 0.7, 0.003, 0.03, 1.2);
  const y = court(saturate(x, 1.7), RATE, r, 0.34, 0.6); const lp = new Biquad('low', 420, 0.6, RATE); for (let i = 0; i < y.length; i++) y[i] = lp.run(y[i]);
  return normalize(y, 0.9);
}
/** Petit tambour tenu à la main, frappé au bord ou au centre de la peau. */
function skin(seed: number, f: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE); const edge = r(); const j = 0.985 + r() * 0.03;
  tone(x, RATE, 0, f * 1.35, f * j, 0.016, 0.085 - edge * 0.03, 1, 0.0015); tone(x, RATE, 0, f * 1.64, f * 1.59, 0.02, 0.08, 0.35 + edge * 0.4, 0.002); tone(x, RATE, 0, f * 2.2, f * 2.14, 0.02, 0.05, 0.2 + edge * 0.35, 0.002);
  noise(x, RATE, r, 0, 'band', 480 + edge * 160, 300, 0.8, 0.0014, 0.012, 1.5); return normalize(court(saturate(x, 1.4), RATE, r, 0.2, 0.4), 0.8);
}
/** Carapace de tortue frappée avec un bois de cerf. */
function shell(seed: number, f: number): Samples {
  const r = rng(seed); const x = buffer(0.3, RATE);
  tone(x, RATE, 0, f, f * 0.99, 0.01, 0.03, 1, 0.0004); tone(x, RATE, 0, f * 1.58, f * 1.57, 0.01, 0.018, 0.6, 0.0004); noise(x, RATE, r, 0, 'band', 2100, 1500, 1, 0.0003, 0.005, 0.8);
  return normalize(room(x, RATE, r, 0.3, 0.12), 0.45);
}
function rattle(seed: number, long = false): Samples {
  const r = rng(seed); const x = buffer(long ? 1.3 : 0.2, RATE);
  for (let i = 0; i < (long ? 260 : 34); i++) { const t = long ? r() * 1.15 : (r() + r()) * 0.06; noise(x, RATE, r, t, 'band', 3600 + r() * 2600, 3600, 2.2, 0.0004, 0.004, (0.5 + r() * 0.5) * (long ? (t / 1.15) ** 1.5 : 1)); }
  return normalize(x, 0.3);
}
/** Longue trompe de bois : harmoniques de lèvres, attaque lente, hauteur instable. Une ou deux notes, sans mélodie. */
function trumpet(seed: number, f: number, seconds: number, bend = 0): Samples {
  const r = rng(seed); const x = buffer(seconds + 0.15, RATE); const lp = new Biquad('low', 500, 0.8, RATE); const wood = new Biquad('band', 410, 1.2, RATE); const thin = new Biquad('high', f * 2.2, 0.8, RATE);
  let phase = 0; let wobble = 0; let aim = 0; let grit = 1;
  for (let i = 0; i < seconds * RATE; i++) {
    const t = i / RATE; if (i % 2200 === 0) aim = (r() - 0.5) * 0.014;
    wobble += (aim - wobble) * 0.0004;
    const env = Math.min(1, t / 0.11) * Math.min(1, (seconds - t) / 0.28); const lip = 1 - 0.09 * Math.exp(-t / 0.05) - 0.05 * Math.max(0, 1 - (seconds - t) / 0.25);
    phase += (f * lip * (1 - bend * (t / seconds) ** 2) * (1 + wobble + Math.sin(t * 27) * 0.002)) / RATE; if (phase >= 1) { phase -= 1; grit = 1 + (r() - 0.5) * 0.16; }
    if (i % 64 === 0) lp.set(260 + 1250 * env * (0.8 + 0.2 * Math.sin(t * 3.1)), 0.8);
    const y = lp.run((Math.tanh(3.2 * Math.sin(phase * Math.PI * 2) + 1.1) - 0.45) * grit + (r() - 0.5) * 0.2) * env; x[i] = y * 0.3 + thin.run(y) * 1.1 + wood.run(y) * 0.6;
  }
  return normalize(room(x, RATE, r, 0.5, 0.3), 0.6);
}

// --- Nature -----------------------------------------------------------------------------

function wind(seed: number): Samples {
  const r = rng(seed); const x = buffer(9, CROWD_RATE); const f = new Biquad('band', 320, 0.5, CROWD_RATE); const lp = new Biquad('low', 620, 0.6, CROWD_RATE); let g = 0.5; let aim = 0.5;
  for (let i = 0; i < x.length; i++) {
    if (i % 9000 === 0) aim = 0.25 + r() * 0.75;
    g += (aim - g) * 0.00006; if (i % 64 === 0) f.set(210 + g * 330, 0.5);
    x[i] = lp.run(f.run(r() * 2 - 1)) * g;
  }
  return normalize(loop(x, CROWD_RATE), 0.5);
}
/** Rafale qui passe dans les arbres : monte, siffle un peu, retombe. */
function gust(seed: number): Samples {
  const r = rng(seed); const l = 4.6; const x = buffer(l, CROWD_RATE); const a = new Biquad('band', 300, 0.6, CROWD_RATE); const b = new Biquad('band', 2100, 0.7, CROWD_RATE);
  for (let i = 0; i < x.length; i++) {
    const k = i / x.length; const e = Math.sin(Math.PI * k ** 0.75) ** 2 * (0.85 + 0.15 * Math.sin(k * 31)); if (i % 64 === 0) { a.set(220 + 420 * e, 0.6); b.set(1700 + 900 * e, 0.7); }
    const n = r() * 2 - 1; x[i] = a.run(n) * e + b.run(n) * e * e * 0.3;
  }
  return normalize(x, 0.6);
}
/** Phrase d'oiseau : quelques sifflements glissés. */
function bird(seed: number): Samples {
  const r = rng(seed); const n = 2 + Math.floor(r() * 4); const x = buffer(1.3, RATE); const base = 1900 + r() * 2100; let t = 0;
  for (let i = 0; i < n && t < 1; i++) {
    const l = 0.05 + r() * 0.14; const a = base * (0.85 + r() * 0.35); const b = base * (0.8 + r() * 0.45); let p = 0; const s = Math.floor(t * RATE);
    for (let k = 0; k < l * RATE; k++) { const u = k / (l * RATE); p += (Math.PI * 2 * (a + (b - a) * u + Math.sin(u * 40) * 25)) / RATE; x[s + k] += Math.sin(p) * Math.sin(Math.PI * u) ** 1.5; }
    t += l + 0.03 + r() * 0.11;
  }
  return normalize(room(x, RATE, r, 0.6, 0.3), 0.3);
}
/** Cri d'ara rouge : rauque, bref, répété. */
function squawk(seed: number): Samples {
  const r = rng(seed); const x = buffer(1.1, RATE);
  for (let i = 0; i < 2 + Math.floor(r() * 2); i++) voice(x, RATE, r, { pitch: [500 + r() * 60, 560, 390], top: 0.3, vowels: ['a', 'e'], start: i * 0.36, length: 0.3, attack: 0.02, release: 0.1, gain: 1, tract: 1.75, breath: 0.5, effort: 1 });
  return normalize(room(saturate(normalize(x, 1), 2.4), RATE, r, 0.6, 0.3), 0.3);
}

// --- Signaux courts : percussions et trompes, sans mélodie ---------------------------------

type Part = readonly [Samples, number, number];
function mix(seconds: number, parts: readonly Part[], peak: number): Samples {
  const x = buffer(seconds, RATE); for (const [p, at, g] of parts) { const o = Math.floor(at * RATE); for (let i = 0; i < p.length && o + i < x.length; i++) x[o + i] += p[i] * g; }
  return normalize(x, peak);
}
/** Roulement qui se resserre et enfle, de `from` à `to`. */
function roll(from: number, to: number, slow: number, fast: number, gain: number, seed: number): Part[] {
  const d = [drum(seed, 112), drum(seed + 1, 115), drum(seed + 2, 109)]; const out: Part[] = []; let t = from; let i = 0;
  while (t < to) { const k = (t - from) / (to - from); out.push([d[i++ % 3], t, gain * (0.3 + 0.7 * k)]); t += slow + (fast - slow) * k; }
  return out;
}
const low = (s: number): Samples => drum(s, 71);

/** Réponse de la cour, pour une oreille : l'autre pente à 7 m, les façades, les gradins du nord, puis une queue brève. Le son direct n'y est pas. */
function echo(seed: number, side: number): Samples {
  const r = rng(seed); const x = buffer(1.25, RATE); const lp = new Biquad('low', 2600, 0.6, RATE); const hp = new Biquad('high', 160, 0.7, RATE);
  for (const [t, g] of [[0.024, 0.5], [0.041, 0.62], [0.066, 0.42], [0.094, 0.5], [0.131, 0.34], [0.187, 0.26], [0.243, 0.14]]) { const at = t * (1 + side * (0.02 + r() * 0.05)); for (let i = 0; i < 16; i++) x[Math.floor((at + r() * 0.006) * RATE)] += (r() < 0.5 ? -1 : 1) * g * (0.3 + r() * 0.4); }
  for (let i = Math.floor(0.03 * RATE); i < x.length; i++) { const t = i / RATE; x[i] += (r() * 2 - 1) * 0.05 * Math.min(1, (t - 0.03) / 0.05) * Math.exp(-t / 0.17); }
  let e = 0; for (let i = 0; i < x.length; i++) { x[i] = hp.run(lp.run(x[i])); e += x[i] ** 2; } const k = 1 / Math.sqrt(e); for (let i = 0; i < x.length; i++) x[i] *= k; return x;
}

export interface Recipe { rate: number; make: () => Samples; /** Boucle de fond. */ loop?: boolean }
const one = (make: () => Samples, rate = RATE): Recipe => ({ rate, make });
/** Plusieurs variantes d'un même son : `nom0`, `nom1`… */
function many<K extends string>(name: K, n: number, make: (seed: number) => Samples, seed: number, rate = RATE): Record<`${K}${number}`, Recipe> {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [`${name}${i}`, one(() => make(seed + i), rate)])) as Record<`${K}${number}`, Recipe>;
}

/** Dans l'ordre de calcul : ce qui sert le plus tôt et le plus souvent d'abord. */
export const RECIPES = {
  hover: one(() => normalize(shell(120, 760).slice(0, 5000), 0.12)), click: one(() => normalize(shell(121, 540), 0.4)), back: one(() => normalize(shell(122, 330), 0.35)),
  wind: { rate: CROWD_RATE, make: () => wind(191), loop: true } as Recipe, shell0: one(() => shell(135, 690)), shell1: one(() => shell(136, 930)),
  trumpetA: one(() => trumpet(141, 98, 2.3)), trumpetB: one(() => trumpet(142, 131, 1.7)), rattle0: one(() => rattle(137)), rattle1: one(() => rattle(138)),
  echoL: one(() => echo(601, -1)), echoR: one(() => echo(602, 1)),
  // Tambours de la tension, tôt dans l'ordre : ils servent dès le menu.
  ...many('boom', 3, boom, 501), ...many('pax', 5, (s) => pax(s, 59 + (s % 5) * 1.7, 0.8 + (s % 3) * 0.12), 511), ...many('skin', 5, (s) => skin(s, 122 + (s % 5) * 5), 521), ...many('heart', 2, heart, 531), ...many('dull', 3, dull, 541), ...many('shiver', 2, (s) => rattle(s, true), 551),
  ...many('stab', 2, (s) => trumpet(s, 147, 0.62), 561), ...many('high', 2, (s) => trumpet(s, 196, 0.75), 565), ...many('horn', 2, (s) => trumpet(s, 98, 1.05), 569), sag: one(() => trumpet(573, 82, 1.5, 0.14)), drone: one(() => normalize(trumpet(575, 73, 3.4), 0.4)),
  ...many('perfect', 4, (s) => hip('perfect', s), 11), ...many('good', 4, (s) => hip('good', s), 21), ...many('poor', 4, (s) => hip('poor', s), 31), ...many('slap', 5, slap, 401), ...many('sub', 2, sub, 411),
  ...many('dig', 3, dig, 41), ...many('body', 3, body, 45),
  ...many('bounceHard', 3, (s) => bounce(s, true), 51), ...many('bounceSoft', 3, (s) => bounce(s, false), 54), ...many('slope', 3, slope, 61), ...many('wall', 2, wall, 66), ...many('macaw', 2, macaw, 71),
  ...many('stepStone', 6, (s) => step(s, false), 81), ...many('scuffStone', 4, (s) => scuff(s, false), 421), ...many('slideStone', 2, (s) => slide(s, false), 91),
  ...many('cloth', 4, cloth, 431), ...many('whoosh', 3, whoosh, 441), ...many('breath', 3, (s) => breath(s, false), 101), ...many('grunt', 5, (s) => grunt(s, false), 611), ...many('effort', 5, (s) => grunt(s, true), 621), ...many('beads', 4, beads, 631), ...many('creak', 3, creak, 641), ...many('grit', 4, grit, 651), ...many('huff', 4, (s) => breath(s, true), 105), ...many('shout', 4, shout, 111),
  murmur: { rate: CROWD_RATE, make: () => murmur(181, false), loop: true } as Recipe, tense: { rate: CROWD_RATE, make: () => murmur(182, true), loop: true } as Recipe,
  ...many('cheer', 4, (s) => crowd(s, 'cheer'), 581, CROWD_RATE), ...many('groan', 3, (s) => crowd(s, 'groan'), 591, CROWD_RATE), ...many('explode', 3, (s) => crowd(s, 'explode'), 471, CROWD_RATE), gasp: one(() => crowd(177, 'gasp'), CROWD_RATE), ...many('ooh', 2, (s) => crowd(s, 'ooh'), 178, CROWD_RATE),
  ...many('heckle', 10, heckle, 451, CROWD_RATE), ...many('aside', 8, aside, 661, CROWD_RATE), ...many('far', 3, far, 681, CROWD_RATE),
  bird0: one(() => bird(201)), bird1: one(() => bird(202)), bird2: one(() => bird(205)), bird3: one(() => bird(209)), squawk: one(() => squawk(211)), gust: one(() => gust(221), CROWD_RATE),
  win: one(() => mix(4.4, [[low(151), 0, 1], [drum(152, 112), 0.2, 0.8], [drum(153, 112), 0.4, 0.8], [low(154), 0.6, 1], [trumpet(155, 98, 2.4), 0.6, 0.7], [trumpet(156, 147, 2.2), 0.8, 0.55], [rattle(157, true), 0.1, 0.9], ...roll(1.4, 2.5, 0.2, 0.07, 0.5, 158), [low(162), 2.56, 1.1], [trumpet(163, 131, 1.5), 2.56, 0.6], [trumpet(164, 196, 1.4), 2.6, 0.35]], 0.8)),
  lose: one(() => mix(2.9, [[low(165), 0, 1], [drum(166, 64), 0.75, 0.75], [shell(167, 420), 0.75, 0.3], [normalize(trumpet(168, 82, 1.7), 0.3), 0.8, 0.8], [drum(169, 58), 1.7, 0.5]], 0.6)),
  ...many('stepEarth', 6, (s) => step(s, true), 87), ...many('scuffEarth', 4, (s) => scuff(s, true), 425), ...many('slideEarth', 2, (s) => slide(s, true), 93), ...many('earthHard', 3, (s) => earth(s, true), 461), ...many('earthSoft', 3, (s) => earth(s, false), 465),
};
export type SoundName = keyof typeof RECIPES;
/** Noms des variantes d'un son. */
export const variants = (name: string): SoundName[] => (Object.keys(RECIPES) as SoundName[]).filter((k) => k.startsWith(name) && /^\d+$/.test(k.slice(name.length)));
