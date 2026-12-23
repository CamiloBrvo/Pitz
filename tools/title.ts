/**
 * Titre du jeu : quatre lettres dessinées ici, puis taillées et éclairées par calcul (distance au bord, donc vraies arêtes).
 * node tools/title.ts <dossier> [largeur]   écrit title-a.png (stèle), title-b.png (jade), title-c.png (stuc et cinabre)
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const [out = '.', size = '1800'] = process.argv.slice(2);

/** Toutes les lettres ont 700 unités de haut. */
const stem = (a: number, b: number, s: number, t: number, k: number, top = true): string => {
  const up = top ? `M${a - s} 0H${b + s}V${t}Q${b + k * 0.16} ${t + 6} ${b} ${t + k}` : `M${a} 0H${b}V${t + k}`;
  return `${up}V${700 - t - k}Q${b + k * 0.16} ${694 - t} ${b + s} ${700 - t}V700H${a - s}V${700 - t}Q${a - k * 0.16} ${694 - t} ${a} ${700 - t - k}V${t + k}${top ? `Q${a - k * 0.16} ${t + 6} ${a - s} ${t}` : ''}Z`;
};
/** Capitale de pierre : pleins et déliés, empattements fins. `w` : plein, `f` : délié. */
function roman(w: number, f: number, s: number, k: number, gap: number): { d: string[]; width: number } {
  const d: string[] = []; let x = s;
  const b = x + w; const r = 285 + w * 0.35; d.push(stem(x, b, s, f * 0.62, k), `M${b - 2} 0H${b + r * 0.36}C${b + r * 0.8} 0 ${b + r} 88 ${b + r} 197C${b + r} 306 ${b + r * 0.8} 394 ${b + r * 0.36} 394H${b - 2}ZM${b - 2} ${f}V${394 - f}H${b + r * 0.3}C${b + (r - w) * 0.8} ${394 - f} ${b + r - w} 300 ${b + r - w} 197C${b + r - w} 94 ${b + (r - w) * 0.8} ${f} ${b + r * 0.3} ${f}Z`);
  x = b + r + gap + s; d.push(stem(x, x + w, s, f * 0.62, k)); x += w + s + gap;
  const T = 500; const m = x + T / 2 - w / 2; d.push(stem(m, m + w, s, f * 0.62, k, false), `M${x} 0H${x + T}L${x + T + 10} 128H${x + T - 7}Q${x + T - 26} ${f + 10} ${x + T - 104} ${f}H${x + 104}Q${x + 26} ${f + 10} ${x + 7} 128H${x - 10}Z`);
  x += T + gap; const Z = 470; const q = w * 1.36;
  d.push(`M${x + 14} 0H${x + Z}V${f * 0.5}L${x + q} ${700 - f}H${x + Z - 96}Q${x + Z - 22} ${690 - f} ${x + Z - 2} 566H${x + Z + 16}L${x + Z + 4} 700H${x - 8}V${700 - f * 0.5}L${x + Z - q} ${f}H${x + 108}Q${x + 38} ${f + 10} ${x + 20} 124H${x + 2}Z`);
  return { d, width: x + Z + 16 };
}
/** Lettres d'architecte : traits égaux, angles rabattus et bouts obliques comme une voûte à encorbellement. */
function hewn(w: number, gap: number): { d: string[]; width: number } {
  const d: string[] = []; let x = 0; const c = 104; const i = c - w * 0.42; const P = 366; const h = 404;
  d.push(`M${x} 0H${x + P - c}L${x + P} ${c}V${h - c}L${x + P - c} ${h}H${x + w}V700H${x}ZM${x + w} ${w}V${h - w}H${x + P - w - i}L${x + P - w} ${h - w - i}V${w + i}L${x + P - w - i} ${w}Z`); x += P + gap;
  d.push(`M${x} 0H${x + w}V700H${x}Z`); x += w + gap;
  const T = 480; const e = w * 0.6; d.push(`M${x} 0H${x + T}L${x + T - e} ${w}H${x + (T + w) / 2}V700H${x + (T - w) / 2}V${w}H${x + e}Z`); x += T + gap;
  const Z = 430; const q = w * 1.24; d.push(`M${x + 6} 0H${x + Z}V${w * 0.86}L${x + q} ${700 - w}H${x + Z + 6}L${x + Z + 6 - e} 700H${x}V${700 - w * 0.86}L${x + Z - q} ${w}H${x + 6 + e}Z`);
  return { d, width: x + Z + 6 };
}
/** Trait fin et régulier, boucle ronde, sans empattement : la plus sobre des trois. */
function slender(w: number, gap: number): { d: string[]; width: number } {
  const d: string[] = []; let x = 0; const r = 206; const a = 150;
  d.push(`M${x} 0H${x + a}A${r} ${r} 0 0 1 ${x + a} ${r * 2}H${x + w}V700H${x}ZM${x + w} ${w}V${r * 2 - w}H${x + a}A${r - w} ${r - w} 0 0 0 ${x + a} ${w}Z`); x += a + r + gap;
  d.push(`M${x} 0H${x + w}V700H${x}Z`); x += w + gap;
  const T = 470; d.push(`M${x} 0H${x + T}V${w}H${x + (T + w) / 2}V700H${x + (T - w) / 2}V${w}H${x}Z`); x += T + gap;
  const Z = 440; const q = w * 1.26; d.push(`M${x} 0H${x + Z}V${w * 0.8}L${x + q} ${700 - w}H${x + Z}V700H${x}V${700 - w * 0.8}L${x + Z - q} ${w}H${x}Z`);
  return { d, width: x + Z };
}
const LOOKS = {
  a: { ...roman(118, 40, 46, 58, 92), cap: 1e3, slope: 0.56, grain: 1.5, rough: 0.4, base: [238, 226, 200], low: [150, 112, 88], sun: [255, 238, 208], sky: [176, 186, 180], gloss: 0, vein: 0 },
  b: { ...hewn(84, 112), cap: 20, slope: 0.8, grain: 0.2, rough: 0, base: [62, 122, 98], low: [8, 44, 38], sun: [255, 246, 222], sky: [96, 158, 146], gloss: 0.55, vein: 0.2 },
  c: { ...slender(72, 150), cap: 1e3, slope: 0.92, grain: 0.6, rough: 0.16, base: [250, 238, 212], low: [178, 48, 30], sun: [255, 236, 204], sky: [196, 92, 70], gloss: 0.05, vein: 0 },
};
type Look = (typeof LOOKS)['a'];

const b = await chromium.launch({ channel: 'chrome', headless: true }); const p = await b.newPage();
for (const [name, look] of Object.entries(LOOKS)) {
  const url = await p.evaluate(({ L, W }: { L: Look; W: number }) => {
    const pad = 70; const k = W / (L.width + pad * 2); const H = Math.round((700 + pad * 2) * k); const N = W * H;
    const cv = (): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d', { willReadFrequently: true })!]; };
    const [, g] = cv(); g.setTransform(k, 0, 0, k, pad * k, pad * k); for (const d of L.d) g.fill(new Path2D(d), 'evenodd'); const alpha = g.getImageData(0, 0, W, H).data;
    // Bruit de valeur, plusieurs octaves.
    const hash = (x: number, y: number): number => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
    const val = (x: number, y: number): number => { const i = Math.floor(x); const j = Math.floor(y); const u = x - i; const v = y - j; const a = u * u * (3 - 2 * u); const c = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - c) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * c; };
    const fbm = (x: number, y: number): number => val(x, y) * 0.5 + val(x * 2.1, y * 2.1) * 0.27 + val(x * 4.3, y * 4.3) * 0.15 + val(x * 8.7, y * 8.7) * 0.08;
    // Distance exacte au bord (Felzenszwalb), avec la couverture partielle du pixel de bord.
    const INF = 1e12; const F = new Float64Array(N); for (let i = 0; i < N; i++) { const a = alpha[i * 4 + 3] / 255; F[i] = a >= 1 ? INF : a <= 0 ? 0 : (a * 0.5) ** 2; }
    const line = (f: Float64Array, n: number): Float64Array => { const v = new Int32Array(n); const z = new Float64Array(n + 1); const o = new Float64Array(n); let q = 0; z[0] = -INF; z[1] = INF; for (let i = 1; i < n; i++) { let s = (f[i] + i * i - f[v[q]] - v[q] * v[q]) / (2 * i - 2 * v[q]); while (s <= z[q]) { q--; s = (f[i] + i * i - f[v[q]] - v[q] * v[q]) / (2 * i - 2 * v[q]); } q++; v[q] = i; z[q] = s; z[q + 1] = INF; } q = 0; for (let i = 0; i < n; i++) { while (z[q + 1] < i) q++; o[i] = (i - v[q]) ** 2 + f[v[q]]; } return o; };
    for (let x = 0; x < W; x++) { const f = new Float64Array(H); for (let y = 0; y < H; y++) f[y] = F[y * W + x]; const o = line(f, H); for (let y = 0; y < H; y++) F[y * W + x] = o[y]; }
    for (let y = 0; y < H; y++) { const o = line(F.slice(y * W, (y + 1) * W), W); for (let x = 0; x < W; x++) F[y * W + x] = Math.sqrt(o[x]); }
    const D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = Math.min(F[i] / k, L.cap) * L.slope;
    // Un léger adoucissement des arêtes : la pierre n'est jamais une lame.
    const soft = (r: number): void => { const t = new Float32Array(N); for (const step of [1, W]) { for (let i = 0; i < N; i++) { let s = 0; let n = 0; for (let j = -r; j <= r; j++) { const q = i + j * step; if (q >= 0 && q < N) { const w = r + 1 - Math.abs(j); s += D[q] * w; n += w; } } t[i] = s / n; } D.set(t); } }; soft(Math.max(1, Math.round(k * 2.2)));
    const [c, o] = cv(); const im = o.createImageData(W, H); const px = im.data; const l = [-0.52, -0.62, 0.59]; const half = [-0.29, -0.35, 0.89];
    const bump = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha[(y * W + x) * 4 + 3]) { const u = x / k; const v = y / k; bump[y * W + x] = (fbm(u / 26, v / 26) * 9 + val(u / 3.2, v / 3.2) * 1.5 - Math.max(0, fbm(u / 15 + 40, v / 15) - 0.66) * 46) * L.rough; }
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; const a = alpha[i * 4 + 3]; if (!a) continue; const u = x / k; const v = y / k;
      const gx = ((D[i + 1] + bump[i + 1] - D[i - 1] - bump[i - 1]) * k) / 2; const gy = ((D[i + W] + bump[i + W] - D[i - W] - bump[i - W]) * k) / 2; const m = Math.hypot(gx, gy, 1); const nx = -gx / m; const ny = -gy / m; const nz = 1 / m;
      const sun = Math.max(0, nx * l[0] + ny * l[1] + nz * l[2]); const sky = 0.5 - ny * 0.5; const bounce = Math.max(0, ny) * 0.55; const spec = Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]) ** 48 * L.gloss;
      const tone = v / 700; const cloud = fbm(u / 150 + 9, v / 110); const veins = L.vein ? Math.max(0, 1 - Math.abs(fbm(u / 170 + 3, v / 120 + v / 900) - 0.5) * 22) * L.vein + (cloud - 0.5) * 0.7 : (cloud - 0.5) * 0.24 + (val(u / 2.4, v / 2.4) - 0.5) * 0.1 * L.grain;
      // Le bord garde un reste de pigment rouge, ou s'assombrit dans le jade.
      const edge = Math.max(0, 1 - F[i] / k / 7) * 0.35;
      for (let q = 0; q < 3; q++) { let col = L.base[q] * (1 + veins) * (1 - edge) + L.low[q] * edge; col = (col / 255) * ((L.sun[q] / 255) * sun * 1.22 + (L.sky[q] / 255) * sky * 0.4 + (L.low[q] / 255) * (bounce + 0.16)); col = col * (1.06 - tone * 0.2) + (L.sun[q] / 255) * spec; px[i * 4 + q] = 255 * Math.min(1, Math.max(0, col)) ** 0.88; }
      px[i * 4 + 3] = a;
    }
    const [c2, o2] = cv(); o2.putImageData(im, 0, 0);
    o.save(); o.shadowColor = 'rgba(3, 14, 13, .8)'; o.shadowBlur = 26 * k; o.shadowOffsetY = 9 * k; o.drawImage(c2, 0, 0); o.shadowBlur = 4 * k; o.shadowOffsetY = 3 * k; o.drawImage(c2, 0, 0); o.restore();
    return c.toDataURL('image/png');
  }, { L: look as Look, W: +size });
  writeFileSync(`${out}/title-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
