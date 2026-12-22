/** Recettes de tous les sons. La frappe de hanche passe avant tout le reste. */
import { Biquad, buffer, loop, noise, normalize, rng, room, saturate, tone, voice, type Samples } from './dsp.ts';

export const RATE = 44100;
/** La foule est grave et diffuse : la moitié de la résolution suffit. */
export const CROWD_RATE = 22050;

/**
 * Caoutchouc plein sur cuir. Quatre couches : masse grave qui descend, claquement mat du cuir,
 * ressort bref du caoutchouc, cour en stuc. La saturation crée des harmoniques audibles sur petits haut-parleurs.
 */
function hip(q: 'perfect' | 'good' | 'poor', seed: number): Samples {
  const r = rng(seed); const x = buffer(0.62, RATE); const j = 0.97 + r() * 0.06;
  if (q === 'perfect') {
    tone(x, RATE, 0, 168 * j, 54 * j, 0.028, 0.15, 1.25); tone(x, RATE, 0, 262 * j, 176 * j, 0.02, 0.075, 0.95);
    noise(x, RATE, r, 0, 'band', 620, 260, 0.8, 0.0008, 0.026, 6.5); noise(x, RATE, r, 0, 'low', 2800, 800, 0.7, 0.0004, 0.006, 1.7);
    tone(x, RATE, 0.004, 372 * j, 290 * j, 0.03, 0.05, 0.5);
    return normalize(room(saturate(x, 1.9), RATE, r, 0.5, 0.15), 0.95);
  }
  if (q === 'good') {
    tone(x, RATE, 0, 160 * j, 66 * j, 0.024, 0.105, 1.05); tone(x, RATE, 0, 228 * j, 158 * j, 0.018, 0.05, 0.72);
    noise(x, RATE, r, 0, 'band', 430, 230, 0.8, 0.0015, 0.024, 3.6); noise(x, RATE, r, 0, 'low', 1300, 600, 0.7, 0.0008, 0.005, 0.5);
    return normalize(room(saturate(x, 1.6), RATE, r, 0.38, 0.11), 0.78);
  }
  // Ratée : la balle glisse sur le bord de la ceinture. Deux contacts mous, peu de masse, plus de frottement.
  tone(x, RATE, 0, 190 * j, 108 * j, 0.02, 0.04, 0.45); tone(x, RATE, 0.021, 170 * j, 96 * j, 0.02, 0.035, 0.32);
  noise(x, RATE, r, 0, 'band', 760, 420, 0.7, 0.003, 0.02, 2.6); noise(x, RATE, r, 0.02, 'band', 980, 480, 0.6, 0.006, 0.045, 1.25);
  return normalize(room(saturate(x, 1.2), RATE, r, 0.25, 0.08), 0.55);
}

function dig(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE);
  tone(x, RATE, 0, 150, 78, 0.02, 0.07, 1); noise(x, RATE, r, 0, 'band', 560, 300, 0.7, 0.002, 0.03, 3.4); noise(x, RATE, r, 0.03, 'band', 1300, 700, 0.6, 0.02, 0.09, 0.4);
  return normalize(room(saturate(x, 1.4), RATE, r, 0.3, 0.1), 0.7);
}
function body(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.35, RATE);
  tone(x, RATE, 0, 140, 88, 0.02, 0.05, 1); noise(x, RATE, r, 0, 'band', 420, 240, 0.8, 0.002, 0.022, 4);
  return normalize(room(x, RATE, r, 0.2, 0.08), 0.55);
}
/** Balle lourde sur sol de stuc : dur en surface, plein dessous. */
function bounce(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.42, RATE); const j = 0.96 + r() * 0.08;
  tone(x, RATE, 0, 205 * j, 82 * j, 0.014, 0.06, 0.9); tone(x, RATE, 0, 410 * j, 335 * j, 0.02, 0.03, 0.6);
  noise(x, RATE, r, 0, 'band', 1150, 480, 0.7, 0.0004, 0.011, 4.5);
  return normalize(room(saturate(x, 1.5), RATE, r, 0.45, 0.13), 0.8);
}
/** Pente : maçonnerie pleine de remblai, plus creuse, avec un frottement qui suit la balle. */
function slope(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE);
  tone(x, RATE, 0, 250, 128, 0.02, 0.085, 0.9); tone(x, RATE, 0, 188, 181, 0.05, 0.06, 0.4);
  noise(x, RATE, r, 0, 'band', 950, 520, 0.7, 0.0006, 0.012, 1.5); noise(x, RATE, r, 0.012, 'band', 1700, 900, 0.8, 0.02, 0.07, 0.32);
  return normalize(room(saturate(x, 1.4), RATE, r, 0.5, 0.16), 0.75);
}
/** Tête d'ara : bloc de tuf tenu par son tenon. Modes brefs et non harmoniques, jamais métalliques. */
function macaw(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.7, RATE);
  for (const [f, d, g] of [[318, 0.085, 1], [507, 0.06, 0.95], [842, 0.04, 0.75], [1290, 0.024, 0.55], [1935, 0.014, 0.35]]) tone(x, RATE, 0, f * 1.02, f, 0.01, d, g, 0.0004);
  tone(x, RATE, 0, 150, 72, 0.02, 0.09, 0.6); noise(x, RATE, r, 0, 'band', 2300, 900, 0.6, 0.0003, 0.012, 4);
  return normalize(room(saturate(x, 1.5), RATE, r, 0.7, 0.24), 0.95);
}
function step(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.16, RATE); const j = 0.85 + r() * 0.3;
  tone(x, RATE, 0, 120 * j, 74 * j, 0.012, 0.02, 0.4); noise(x, RATE, r, 0, 'band', 420 * j, 300, 0.8, 0.003, 0.014, 2.6);
  noise(x, RATE, r, 0.018 + r() * 0.012, 'band', 1500 * j, 1000, 0.6, 0.008, 0.02, 0.4);
  return normalize(x, 0.4);
}
function slide(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.85, RATE);
  tone(x, RATE, 0.02, 115, 62, 0.03, 0.06, 0.5); noise(x, RATE, r, 0.02, 'band', 420, 260, 0.7, 0.003, 0.03, 1.3);
  noise(x, RATE, r, 0.04, 'band', 1250, 480, 0.6, 0.04, 0.19, 2.6, 0.75);
  for (let i = 0; i < 22; i++) noise(x, RATE, r, 0.05 + r() * 0.45, 'band', 1800 + r() * 1600, 1500, 1.5, 0.0005, 0.004, 0.45 * r());
  return normalize(x, 0.7);
}
function breath(seed: number, hard: boolean): Samples {
  const r = rng(seed); const x = buffer(hard ? 0.34 : 0.75, RATE);
  if (hard) { noise(x, RATE, r, 0, 'band', 900, 600, 1.1, 0.015, 0.07, 1); noise(x, RATE, r, 0, 'band', 1900, 1300, 1.4, 0.02, 0.05, 0.5); } else {
    noise(x, RATE, r, 0, 'band', 1300, 1700, 1.3, 0.16, 0.05, 0.55, 0.12); noise(x, RATE, r, 0.33, 'band', 1000, 650, 1.1, 0.06, 0.1, 1, 0.33);
  }
  return normalize(x, hard ? 0.35 : 0.25);
}
/** Appel bref du coéquipier : une voyelle, aucun mot. */
function shout(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.42, RATE);
  voice(x, RATE, r, { f0: 172 + r() * 30, f1: 225, formants: [610, 1350], start: 0, length: 0.32, attack: 0.02, gain: 1, breath: 0.12, syllables: 0 });
  return normalize(room(x, RATE, r, 0.35, 0.16), 0.6);
}

// --- Foule ---------------------------------------------------------------------

function murmur(seed: number, tense: boolean): Samples {
  const r = rng(seed); const s = tense ? 5 : 7; const fade = CROWD_RATE; const x = buffer(s + 1, CROWD_RATE); const n = tense ? 26 : 20;
  for (let i = 0; i < n; i++) {
    const woman = r() < 0.4; const f = (woman ? 195 : 108) * (0.85 + r() * 0.35) * (tense ? 1.22 : 1); const dist = 0.35 + r() * 0.65;
    voice(x, CROWD_RATE, r, { f0: f, f1: f * (0.95 + r() * 0.1), formants: tense ? [640 + r() * 160, 1150 + r() * 350] : [430 + r() * 220, 980 + r() * 520], start: 0, length: (s + 1) * 1.8, attack: 0.05, gain: dist, breath: 0.2, syllables: tense ? 5.2 : 3.6 });
  }
  noise(x, CROWD_RATE, r, 0, 'band', 520, 520, 0.4, 0.05, 1e6, tense ? 0.9 : 0.55, s + 1);
  const lp = new Biquad('low', tense ? 2600 : 1700, 0.6, CROWD_RATE); for (let i = 0; i < x.length; i++) x[i] = lp.run(x[i]);
  return normalize(loop(x, fade), 0.7);
}
/** `kind` : explosion sur un ara, acclamation d'un point, soupir d'un point perdu. */
function crowd(seed: number, kind: 'explode' | 'cheer' | 'groan'): Samples {
  const r = rng(seed); const len = kind === 'explode' ? 4.2 : kind === 'cheer' ? 2.6 : 2; const x = buffer(len, CROWD_RATE);
  const n = kind === 'explode' ? 46 : 28;
  for (let i = 0; i < n; i++) {
    const woman = r() < 0.42; const base = (woman ? 250 : 145) * (0.85 + r() * 0.35);
    const late = r() ** 2 * (kind === 'explode' ? 0.35 : 0.3); const l = (len - late) * (0.55 + r() * 0.45);
    voice(x, CROWD_RATE, r, kind === 'groan'
      ? { f0: base * 0.95, f1: base * 0.62, formants: [430 + r() * 90, 820 + r() * 160], start: late, length: l * 0.85, attack: 0.12, gain: 0.4 + r() * 0.6, breath: 0.22, syllables: 0 }
      : { f0: base * 1.15, f1: base * (kind === 'explode' ? 1.35 : 1.0), formants: [680 + r() * 180, 1180 + r() * 320], start: late, length: l, attack: 0.07 + r() * 0.1, gain: 0.4 + r() * 0.6, breath: 0.28, syllables: r() < 0.4 ? 3.2 : 0 });
  }
  noise(x, CROWD_RATE, r, 0.02, 'band', kind === 'groan' ? 480 : 950, kind === 'groan' ? 380 : 700, 0.45, 0.12, len * 0.33, kind === 'groan' ? 1 : 2.4, len - 0.2);
  return normalize(saturate(normalize(x, 1), 1.5), kind === 'explode' ? 0.95 : 0.75);
}

// --- Musique supposée ------------------------------------------------------------

/** Tambour vertical en bois, peau tendue. */
function drum(seed: number, f: number): Samples {
  const r = rng(seed); const x = buffer(0.75, RATE);
  tone(x, RATE, 0, f * 1.45, f, 0.018, 0.17, 1.1); tone(x, RATE, 0, f * 1.62, f * 1.59, 0.02, 0.09, 0.4); tone(x, RATE, 0, f * 2.2, f * 2.14, 0.02, 0.05, 0.22);
  noise(x, RATE, r, 0, 'band', 620, 300, 0.7, 0.0008, 0.014, 1.3);
  return normalize(room(saturate(x, 1.4), RATE, r, 0.4, 0.18), 0.8);
}
/** Tambour de bois à fente : lame épaisse, son court et boisé. */
function slit(seed: number, f: number): Samples {
  const r = rng(seed); const x = buffer(0.5, RATE);
  tone(x, RATE, 0, f * 1.03, f, 0.01, 0.1, 1, 0.0006); tone(x, RATE, 0, f * 2.76, f * 2.75, 0.01, 0.028, 0.3, 0.0005); noise(x, RATE, r, 0, 'band', 1300, 700, 0.8, 0.0004, 0.006, 0.9);
  return normalize(room(x, RATE, r, 0.35, 0.16), 0.6);
}
/** Carapace de tortue frappée avec un bois de cerf. */
function shell(seed: number, f: number): Samples {
  const r = rng(seed); const x = buffer(0.3, RATE);
  tone(x, RATE, 0, f, f * 0.99, 0.01, 0.03, 1, 0.0004); tone(x, RATE, 0, f * 1.58, f * 1.57, 0.01, 0.018, 0.6, 0.0004); noise(x, RATE, r, 0, 'band', 2100, 1500, 1, 0.0003, 0.005, 0.8);
  return normalize(room(x, RATE, r, 0.3, 0.12), 0.45);
}
function rattle(seed: number): Samples {
  const r = rng(seed); const x = buffer(0.2, RATE);
  for (let i = 0; i < 34; i++) noise(x, RATE, r, (r() + r()) * 0.06, 'band', 3600 + r() * 2600, 3600, 2.2, 0.0004, 0.004, 0.5 + r() * 0.5);
  return normalize(x, 0.3);
}
/** Longue trompe de bois : harmoniques de lèvres, attaque lente, hauteur instable. Une ou deux notes, sans mélodie. */
function trumpet(seed: number, f: number, seconds: number): Samples {
  const r = rng(seed); const x = buffer(seconds + 0.15, RATE); const lp = new Biquad('low', 500, 0.8, RATE);
  let phase = 0; let wobble = 0; let aim = 0;
  for (let i = 0; i < seconds * RATE; i++) {
    const t = i / RATE; if (i % 2200 === 0) aim = (r() - 0.5) * 0.012;
    wobble += (aim - wobble) * 0.0004;
    const env = Math.min(1, t / 0.11) * Math.min(1, (seconds - t) / 0.28); const lip = 1 - 0.09 * Math.exp(-t / 0.05);
    phase += (f * lip * (1 + wobble + Math.sin(t * 27) * 0.002)) / RATE; if (phase >= 1) phase -= 1;
    if (i % 64 === 0) lp.set(260 + 1150 * env * (0.8 + 0.2 * Math.sin(t * 3.1)), 0.8);
    const pulse = Math.tanh(3.2 * Math.sin(phase * Math.PI * 2) + 1.1) - 0.45;
    x[i] = lp.run(pulse + (r() - 0.5) * 0.16) * env;
  }
  return normalize(room(x, RATE, r, 0.5, 0.3), 0.6);
}

// --- Nature ----------------------------------------------------------------------

function wind(seed: number): Samples {
  const r = rng(seed); const x = buffer(9, CROWD_RATE); const f = new Biquad('band', 320, 0.5, CROWD_RATE); const lp = new Biquad('low', 620, 0.6, CROWD_RATE); let g = 0.5; let aim = 0.5;
  for (let i = 0; i < x.length; i++) {
    if (i % 9000 === 0) aim = 0.25 + r() * 0.75;
    g += (aim - g) * 0.00006; if (i % 64 === 0) f.set(210 + g * 330, 0.5);
    x[i] = lp.run(f.run(r() * 2 - 1)) * g;
  }
  return normalize(loop(x, CROWD_RATE), 0.5);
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
  for (let i = 0; i < 2 + Math.floor(r() * 2); i++) voice(x, RATE, r, { f0: 520 + r() * 60, f1: 400, formants: [1350, 2500], start: i * 0.36, length: 0.3, attack: 0.02, gain: 1, breath: 0.55, syllables: 0 });
  return normalize(room(saturate(x, 2), RATE, r, 0.6, 0.3), 0.3);
}

// --- Interface ---------------------------------------------------------------------

function mix(seconds: number, parts: readonly (readonly [Samples, number, number])[], peak: number): Samples {
  const x = buffer(seconds, RATE); for (const [p, at, g] of parts) { const o = Math.floor(at * RATE); for (let i = 0; i < p.length && o + i < x.length; i++) x[o + i] += p[i] * g; } return normalize(x, peak);
}

export interface Recipe { rate: number; make: () => Samples; /** Boucle de fond. */ loop?: boolean }
const one = (make: () => Samples, rate = RATE): Recipe => ({ rate, make });

export const RECIPES = {
  perfect0: one(() => hip('perfect', 11)), perfect1: one(() => hip('perfect', 12)), perfect2: one(() => hip('perfect', 13)),
  good0: one(() => hip('good', 21)), good1: one(() => hip('good', 22)), good2: one(() => hip('good', 23)),
  poor0: one(() => hip('poor', 31)), poor1: one(() => hip('poor', 32)), poor2: one(() => hip('poor', 33)),
  dig0: one(() => dig(41)), dig1: one(() => dig(42)), body0: one(() => body(45)), body1: one(() => body(46)),
  bounce0: one(() => bounce(51)), bounce1: one(() => bounce(52)), bounce2: one(() => bounce(53)),
  slope0: one(() => slope(61)), slope1: one(() => slope(62)), macaw: one(() => macaw(71)),
  step0: one(() => step(81)), step1: one(() => step(82)), step2: one(() => step(83)), step3: one(() => step(84)),
  slide: one(() => slide(91)), breath0: one(() => breath(101, false)), breath1: one(() => breath(102, false)), huff0: one(() => breath(103, true)), huff1: one(() => breath(104, true)),
  shout0: one(() => shout(111)), shout1: one(() => shout(114)),
  hover: one(() => normalize(slit(120, 610).slice(0, 5000), 0.12)), click: one(() => normalize(shell(121, 540), 0.4)), back: one(() => normalize(slit(122, 205), 0.35)),
  drumLow: one(() => drum(131, 71)), drumHigh: one(() => drum(132, 112)), slitLow: one(() => slit(133, 176)), slitHigh: one(() => slit(134, 236)),
  shell0: one(() => shell(135, 690)), shell1: one(() => shell(136, 930)), rattle0: one(() => rattle(137)), rattle1: one(() => rattle(138)),
  trumpetA: one(() => trumpet(141, 98, 2.3)), trumpetB: one(() => trumpet(142, 131, 1.7)),
  win: one(() => mix(3.4, [[drum(151, 71), 0, 1], [drum(152, 112), 0.2, 0.8], [drum(153, 112), 0.4, 0.8], [drum(154, 71), 0.6, 1], [trumpet(155, 98, 2.2), 0.6, 0.7], [trumpet(156, 147, 2), 0.75, 0.55]], 0.75)),
  lose: one(() => mix(2.2, [[drum(161, 71), 0, 1], [drum(162, 64), 0.75, 0.75], [slit(163, 150), 0.75, 0.3]], 0.6)),
  explode: one(() => crowd(171, 'explode'), CROWD_RATE), cheer: one(() => crowd(172, 'cheer'), CROWD_RATE), groan: one(() => crowd(173, 'groan'), CROWD_RATE),
  murmur: { rate: CROWD_RATE, make: () => murmur(181, false), loop: true }, tense: { rate: CROWD_RATE, make: () => murmur(182, true), loop: true }, wind: { rate: CROWD_RATE, make: () => wind(191), loop: true },
  bird0: one(() => bird(201)), bird1: one(() => bird(202)), bird2: one(() => bird(205)), bird3: one(() => bird(209)), squawk: one(() => squawk(211)),
} satisfies Record<string, Recipe>;
export type SoundName = keyof typeof RECIPES;
