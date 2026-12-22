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

export interface Voice { f0: number; f1: number; formants: readonly [number, number]; start: number; length: number; attack: number; gain: number; breath: number; syllables: number }
/** Voix de foule : source glottique grossière, deux formants, syllabes irrégulières. Aucun mot. */
export function voice(out: Samples, rate: number, rand: () => number, v: Voice): void {
  const a = new Biquad('band', v.formants[0], 5, rate); const b = new Biquad('band', v.formants[1], 7, rate);
  const start = Math.floor(v.start * rate); const n = Math.min(out.length - start, Math.ceil(v.length * rate));
  let phase = rand(); let syl = 1; let target = 1; let next = 0; let drift = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n; const t = i / rate;
    if (i >= next) {
      next = i + (rate / Math.max(0.5, v.syllables)) * (0.6 + rand() * 0.9); target = v.syllables ? (rand() < 0.22 ? 0 : 0.4 + rand() * 0.6) : 1; drift = 0.94 + rand() * 0.12;
      if (v.syllables) { a.set(v.formants[0] * (0.75 + rand() * 0.6), 5); b.set(v.formants[1] * (0.8 + rand() * 0.45), 7); }
    }
    syl += (target - syl) * (30 / rate);
    phase += ((v.f0 + (v.f1 - v.f0) * k) * drift) / rate; if (phase >= 1) phase -= 1;
    const src = (1 - 2 * phase) * (1 - v.breath) + (rand() * 2 - 1) * v.breath;
    const env = Math.min(1, t / v.attack) * Math.min(1, (1 - k) / 0.45);
    out[start + i] += (a.run(src) + b.run(src) * 0.6) * env * syl * v.gain;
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
