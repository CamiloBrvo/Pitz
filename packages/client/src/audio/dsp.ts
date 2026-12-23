/** Outils de synthèse hors temps réel. Tout est calculé à partir de nombres : aucun échantillon enregistré. */
export type Samples = Float32Array<ArrayBuffer>;
export const TAU = Math.PI * 2;

export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const buffer = (seconds: number, rate: number): Samples => new Float32Array(Math.ceil(seconds * rate));

type FilterKind = 'low' | 'high' | 'band';
/** Filtre du second ordre (formules RBJ), réglable en cours de route. */
export class Biquad {
  #b0 = 0; #b1 = 0; #b2 = 0; #a1 = 0; #a2 = 0; #x1 = 0; #x2 = 0; #y1 = 0; #y2 = 0;
  readonly #kind: FilterKind; readonly #rate: number;
  constructor(kind: FilterKind, freq: number, q: number, rate: number) { this.#kind = kind; this.#rate = rate; this.set(freq, q); }
  set(freq: number, q: number): void {
    const w = TAU * Math.min(0.45, freq / this.#rate); const c = Math.cos(w); const al = Math.sin(w) / (2 * q); const a0 = 1 + al;
    if (this.#kind === 'band') { this.#b0 = al / a0; this.#b1 = 0; this.#b2 = -al / a0; } else {
      const k = this.#kind === 'low' ? 1 - c : 1 + c;
      this.#b0 = this.#b2 = k / 2 / a0; this.#b1 = (this.#kind === 'low' ? k : -k) / a0;
    }
    this.#a1 = (-2 * c) / a0; this.#a2 = (1 - al) / a0;
  }
  run(x: number): number {
    const y = this.#b0 * x + this.#b1 * this.#x1 + this.#b2 * this.#x2 - this.#a1 * this.#y1 - this.#a2 * this.#y2;
    this.#x2 = this.#x1; this.#x1 = x; this.#y2 = this.#y1; this.#y1 = y; return y;
  }
}

/** Mode vibrant : sinus amorti dont la hauteur glisse de f0 à f1. */
export function tone(out: Samples, rate: number, at: number, f0: number, f1: number, glide: number, decay: number, gain: number, attack = 0.0012): void {
  let phase = 0; const start = Math.floor(at * rate); const n = Math.min(out.length, start + Math.ceil(decay * 7 * rate));
  for (let i = start; i < n; i++) {
    const t = (i - start) / rate; const f = f1 + (f0 - f1) * Math.exp(-t / glide);
    phase += (TAU * f) / rate; out[i] += Math.sin(phase) * gain * Math.exp(-t / decay) * Math.min(1, t / attack);
  }
}

/** Souffle filtré : claquement, frottement, respiration, selon la durée et la bande. */
export function noise(out: Samples, rate: number, rand: () => number, at: number, kind: FilterKind, f0: number, f1: number, q: number, attack: number, decay: number, gain: number, length = decay * 7): void {
  const filter = new Biquad(kind, f0, q, rate); const start = Math.floor(at * rate); const total = Math.ceil((attack + length) * rate);
  for (let i = 0; i < total && start + i < out.length; i++) {
    const t = i / rate; if (i % 32 === 0) filter.set(f1 + (f0 - f1) * Math.exp(-t / (length * 0.35)), q);
    const env = t < attack ? t / attack : Math.exp(-(t - attack) / decay);
    out[start + i] += filter.run(rand() * 2 - 1) * env * gain;
  }
}

/** Petite cour en stuc : premières réflexions puis courte queue assombrie. */
export function room(x: Samples, rate: number, rand: () => number, wet: number, tail: number): Samples {
  const out = new Float32Array(x.length + Math.ceil(tail * 3 * rate)); out.set(x);
  const n = Math.ceil(tail * 3 * rate);
  const lp = new Biquad('low', 1900, 0.7, rate);
  // Peu de rebonds, tirés au hasard puis assombris : assez dense pour un impact, bien moins coûteux qu'une convolution.
  const taps = 90; const send = new Float32Array(out.length);
  for (let k = 0; k < taps; k++) {
    const d = Math.floor((0.007 + (k / taps) ** 1.6 * tail * 2.2 + rand() * 0.006) * rate); if (d >= n) continue;
    const g = (rand() < 0.5 ? -1 : 1) * Math.exp(-d / rate / tail) * (k < 6 ? 0.55 : 0.2);
    for (let i = 0; i < x.length; i++) send[i + d] += x[i] * g;
  }
  for (let i = 0; i < out.length; i++) out[i] += lp.run(send[i]) * wet;
  return out;
}

/**
 * Grande cour de pierre, pour les tambours : l'autre pente, les façades, les gradins répondent un par un, puis une queue sombre.
 * Six lignes à retard qui s'échangent leur énergie : coût constant, quelle que soit la durée.
 */
export function court(x: Samples, rate: number, rand: () => number, wet: number, seconds: number): Samples {
  const out = new Float32Array(x.length + Math.ceil(seconds * rate)); out.set(x); const send = new Float32Array(out.length);
  for (const [at, g] of [[0.019, 0.5], [0.033, 0.36], [0.052, 0.42], [0.079, 0.5], [0.121, 0.34], [0.168, 0.24]]) { const d = Math.floor(at * (0.96 + rand() * 0.08) * rate); for (let i = 0; i < x.length && i + d < send.length; i++) send[i + d] += x[i] * g; }
  const lines = [0.0297, 0.0371, 0.0411, 0.0533, 0.0617, 0.0719].map((s) => new Float32Array(Math.floor(s * (0.97 + rand() * 0.06) * rate))); const at = lines.map(() => 0); const held = lines.map(() => 0);
  const keep = lines.map((l) => 10 ** ((-3 * l.length) / rate / seconds)); const lp = new Biquad('low', 1500, 0.6, rate); const hp = new Biquad('high', 45, 0.7, rate);
  for (let i = 0; i < out.length; i++) {
    let sum = 0; for (let k = 0; k < 6; k++) { held[k] += (lines[k][at[k]] - held[k]) * 0.42; sum += held[k]; }
    const mean = sum / 3; for (let k = 0; k < 6; k++) { lines[k][at[k]] = (held[k] - mean) * keep[k] + send[i] * 0.5; at[k] = (at[k] + 1) % lines[k].length; }
    out[i] += hp.run(lp.run(send[i] * 0.7 + sum * 0.4)) * wet;
  }
  return trim(out);
}
/** Coupe la fin inaudible (sous -56 dB de la crête) : une voix se libère dès qu'elle ne dit plus rien. */
function trim(x: Samples): Samples {
  let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); let n = x.length; while (n > 512 && Math.abs(x[n - 1]) < m * 0.0016) n--; return n === x.length ? x : x.slice(0, n);
}

export function saturate(x: Samples, drive: number): Samples { const k = Math.tanh(drive); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive) / k; return x; }
export function normalize(x: Samples, peak: number): Samples {
  let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); const g = peak / m; for (let i = 0; i < x.length; i++) x[i] *= g;
  // Fondu final, pour ne jamais claquer.
  const f = Math.min(x.length, 256); for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f; return x;
}
/** Boucle sans couture : la fin se fond dans le début. */
export function loop(x: Samples, fade: number): Samples {
  const n = x.length - fade; const out = x.slice(0, n);
  for (let i = 0; i < fade; i++) { const k = i / fade; out[i] = x[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k); }
  return out;
}

/** Formants des voyelles, en hertz, pour une voix d'homme. */
const VOWELS = { a: [730, 1220, 2550, 3400], e: [500, 1780, 2500, 3450], o: [470, 840, 2450, 3300], u: [330, 720, 2300, 3200], n: [540, 1380, 2480, 3350] } as const;
export type Vowel = keyof typeof VOWELS;
const WIDTH = [85, 105, 170, 240] as const; const WEIGHT = [0.7, 1.15, 0.85, 0.5] as const;

export interface Voice {
  /** Hauteur au début, au sommet et à la fin, en hertz ; `top` place le sommet (0 à 1). */
  pitch: readonly [number, number, number]; top: number;
  vowels: readonly Vowel[]; start: number; length: number; attack: number; release: number; gain: number;
  /** Taille du conduit vocal : 1 homme, 1.17 femme, 1.34 enfant. */
  tract: number; breath: number;
  /** 0 parole posée, 1 cri : la gorge se ferme plus vite, l'aigu monte. */
  effort: number;
  /** Grain de la gorge, de 0 à 1 : une impulsion sur deux faiblit, la voix s'éraille. */
  rough?: number;
  /** Souffle lancé avant la voyelle, de 0 à 1. */
  puff?: number;
}
/**
 * Une voix sans parole. La gorge donne des impulsions irrégulières (hauteur et force changent à chaque battement),
 * le conduit vocal passe d'une voyelle à l'autre. C'est cette irrégularité qui l'éloigne d'un orgue.
 */
export function voice(out: Samples, rate: number, rand: () => number, v: Voice): void {
  // Chaque bouche a ses propres résonances : c'est ce qui sépare vingt voix d'une voix copiée vingt fois.
  const own = WIDTH.map(() => v.tract * (0.94 + rand() * 0.12));
  const f = WIDTH.map((w, i) => new Biquad('band', VOWELS[v.vowels[0]][i] * own[i], (VOWELS[v.vowels[0]][i] * own[i]) / w, rate));
  const dc = new Biquad('high', 90, 0.7, rate); const tilt = new Biquad('low', 1500 + v.effort * 3800, 0.6, rate);
  const start = Math.floor(v.start * rate); const n = Math.min(out.length - start, Math.ceil(v.length * rate));
  let phase = rand(); let odd = false; const rough = v.rough ?? 0; const puff = v.puff ?? 0; let jitter = 1; let force = 1; let drift = 0; let aim = 0; const open = 0.62 - v.effort * 0.22;
  for (let i = 0; i < n; i++) {
    const k = i / n; const t = i / rate;
    if (i % 1500 === 0) aim = (rand() - 0.5) * 0.05;
    drift += (aim - drift) * 0.0009;
    if (i % 48 === 0) {
      const p = k * (v.vowels.length - 1); const j = Math.min(v.vowels.length - 1, Math.floor(p)); const a = VOWELS[v.vowels[j]]; const b = VOWELS[v.vowels[Math.min(v.vowels.length - 1, j + 1)]]; const m = p - j; const e = m * m * (3 - 2 * m);
      for (let q = 0; q < 4; q++) { const c = (a[q] + (b[q] - a[q]) * e) * own[q] * (q === 0 ? 1 + v.effort * 0.08 : 1); f[q].set(c, c / WIDTH[q]); }
    }
    const u = k < v.top ? k / v.top : (k - v.top) / (1 - v.top); const s = u * u * (3 - 2 * u);
    const hz = k < v.top ? v.pitch[0] + (v.pitch[1] - v.pitch[0]) * s : v.pitch[1] + (v.pitch[2] - v.pitch[1]) * s;
    phase += (hz * jitter * (1 + drift)) / rate;
    if (phase >= 1) { phase -= 1; jitter = 1 + (rand() - 0.5) * (0.022 + v.effort * 0.03); force = (1 + (rand() - 0.5) * (0.16 + v.effort * 0.2)) * (odd ? 1 - rough * 0.7 : 1); odd = !odd; }
    // Ouverture douce puis fermeture brusque des cordes vocales.
    const g = phase < open ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / open) : phase < open + 0.12 ? Math.cos(((phase - open) / 0.12) * Math.PI * 0.5) : 0;
    const x = tilt.run(dc.run(g * force)) * (1 - v.breath) * 1.6 + (rand() * 2 - 1) * (v.breath * (0.25 + g * 0.75) * 0.5 + (t < 0.07 ? puff * Math.sin((Math.PI * t) / 0.07) * 0.6 : 0));
    let y = 0; for (let q = 0; q < 4; q++) y += f[q].run(x) * WEIGHT[q] * (q > 1 ? 0.7 + v.effort * 0.9 : 1);
    const left = (n - i) / rate; const env = Math.min(1, t / v.attack) * Math.min(1, left / v.release);
    out[start + i] += y * env * env * (3 - 2 * env) * v.gain;
  }
}

/** Épaissit une foule : copies décalées et transposées. Bien moins cher que de calculer chaque gorge. */
export function thicken(x: Samples, rate: number, rand: () => number, copies: number, spread: number, delay: number): Samples {
  const out = x.slice();
  for (let c = 0; c < copies; c++) {
    const r = 1 + (rand() - 0.5) * 2 * spread; const o = Math.floor(rand() * delay * rate); const g = 0.45 + rand() * 0.4;
    for (let i = o; i < out.length; i++) { const p = (i - o) * r; const j = Math.floor(p); if (j + 1 >= x.length) break; out[i] += (x[j] + (x[j + 1] - x[j]) * (p - j)) * g; }
  }
  return out;
}
/** Corps frappé : une force brève (demi-sinus de `contact` s) met des modes amortis en mouvement. Plus le contact est long, plus le son est mat. */
export function struck(out: Samples, rate: number, at: number, contact: number, modes: readonly (readonly [number, number, number])[], gain: number): void {
  const start = Math.floor(at * rate); const push = Math.max(2, Math.floor(contact * rate));
  for (const [hz, decay, g] of modes) {
    const r = Math.exp(-1 / (decay * rate)); const c = 2 * r * Math.cos((TAU * hz) / rate); const r2 = r * r; let y1 = 0; let y2 = 0;
    const k = ((g * gain * Math.sin((TAU * hz) / rate)) / push) * Math.PI * 0.5; const n = Math.min(out.length - start, Math.ceil(decay * 7 * rate) + push);
    for (let i = 0; i < n; i++) { const y = (i < push ? Math.sin((Math.PI * i) / push) * k : 0) + c * y1 - r2 * y2; y2 = y1; y1 = y; out[start + i] += y; }
  }
}

export interface Report { peak: number; rms: number; seconds: number; centroid: number; low: number }
/** Mesures : crête, durée utile (-40 dB), centroïde spectral et part d'énergie sous 150 Hz. */
export function analyse(x: Float32Array, rate: number): Report {
  let peak = 0; let sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  let end = x.length - 1; while (end > 0 && Math.abs(x[end]) < peak * 0.01) end--;
  const n = 4096; let num = 0; let den = 0; let low = 0;
  const hops = Math.max(1, Math.min(6, Math.floor(end / n)));
  for (let hop = 0; hop < hops; hop++) {
    const o = Math.floor((hop * Math.max(0, end - n)) / Math.max(1, hops - 1 || 1));
    const re = new Float64Array(n); const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (x[o + i] ?? 0) * (hops > 1 ? 0.5 - 0.5 * Math.cos((TAU * i) / n) : 1);
    fft(re, im);
    for (let k = 1; k < n / 2; k++) { const p = re[k] ** 2 + im[k] ** 2; const f = (k * rate) / n; num += f * p; den += p; if (f < 150) low += p; }
  }
  return { peak, rms: Math.sqrt(sum / x.length), seconds: end / rate, centroid: den ? num / den : 0, low: den ? low / den : 0 };
}
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const w = -TAU / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(w * k); const s = Math.sin(w * k); const p = i + k; const q = p + len / 2;
      const xr = re[q] * c - im[q] * s; const xi = re[q] * s + im[q] * c; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
    }
  }
}
