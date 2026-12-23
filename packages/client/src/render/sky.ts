// Ciel dessiné, brume par couches et réglages de lumière de chaque heure. Tout passe par des uniformes : changer d'heure ne recompile rien.
import * as THREE from 'three/webgpu';
import { Fn, Loop, atan, cameraPosition, float, fog, max, mix, normalize, positionWorld, pow, smoothstep, texture, time, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Ambience } from '../app/contracts.ts';

type F = THREE.Node<'float'>; type V2 = THREE.Node<'vec2'>; type V3 = THREE.Node<'vec3'>;
/** Heures du jour. `rise`, le lever du soleil, sert au menu et à l'ouverture et compte comme une aube. */
export type Hour = Ambience | 'rise';

export interface Mood {
  /** Soleil : couleur, force, azimut depuis le nord, hauteur (degrés). */
  sun: number; sunI: number; az: number; el: number;
  /** Dégradé du ciel, de haut en bas, et lueur autour du soleil. */
  zenith: number; mid: number; horizon: number; glow: number; glowI: number;
  /** Nuages : lumière, ombre, couverture. */
  cloud: number; shade: number; cover: number;
  /** Lumière du ciel et du sol sur les surfaces à l'ombre. */
  sky: number; ground: number; hemi: number; env: number;
  /** Brume : proche, lointaine face au soleil, lointaine dos au soleil ; distance ; nappes au sol. */
  haze: number; toward: number; away: number; reach: number; mist: number;
  /** Rayons : couleur et force. */
  shaft: number; shaftI: number;
  exposure: number; bloom: number; bloomAt: number; motes: number; fire: number; rim: number;
}
/** Le soleil d'aube vient du nord-nord-est : choix ROUGE pour que la lumière rase l'allée malgré les bâtiments. */
export const MOODS: Record<Hour, Mood> = {
  dawn: {
    sun: 0xffd9b4, sunI: 5.8, az: 24, el: 25, zenith: 0x1c5a96, mid: 0x6fa6bd, horizon: 0xf0dcc4, glow: 0xffb874, glowI: 0.75, cloud: 0xffe2b8, shade: 0x7791a8, cover: 0.5,
    sky: 0xbccbd4, ground: 0xa98a6c, hemi: 2.9, env: 0.5, haze: 0x8ba3a6, toward: 0xdccdb8, away: 0x9dbfd0, reach: 2300, mist: 0.24,
    shaft: 0xffdcb8, shaftI: 0.42, exposure: 0.72, bloom: 0.16, bloomAt: 1.9, motes: 1, fire: 0.55, rim: 1,
  },
  rise: {
    sun: 0xffc592, sunI: 5.4, az: 14, el: 13, zenith: 0x4a7298, mid: 0xd2b3a0, horizon: 0xffcb98, glow: 0xffa25c, glowI: 0.9, cloud: 0xffd2ac, shade: 0xa08a92, cover: 0.5,
    sky: 0xb7b6bf, ground: 0xa88464, hemi: 2.4, env: 0.45, haze: 0xa39a90, toward: 0xf4c592, away: 0xeebb98, reach: 1500, mist: 0.42,
    shaft: 0xffbe86, shaftI: 0.6, exposure: 0.78, bloom: 0.24, bloomAt: 1.4, motes: 1, fire: 1.1, rim: 1.2,
  },
  noon: {
    sun: 0xfff4e6, sunI: 6.3, az: 200, el: 58, zenith: 0x2f6bab, mid: 0x74acd0, horizon: 0xd2e4e6, glow: 0xffffff, glowI: 0.35, cloud: 0xffffff, shade: 0x86a5c0, cover: 0.62,
    sky: 0xb2cbdc, ground: 0xb09a80, hemi: 2.9, env: 0.55, haze: 0x7fb0bd, toward: 0xd3e6e6, away: 0xa6cbdb, reach: 1700, mist: 0.14,
    shaft: 0xfff0d2, shaftI: 0.16, exposure: 0.66, bloom: 0.12, bloomAt: 2.6, motes: 0.15, fire: 0.3, rim: 0.55,
  },
  dusk: {
    sun: 0xff9560, sunI: 3.4, az: 338, el: 14, zenith: 0x1b2c58, mid: 0x5f6190, horizon: 0xf0894e, glow: 0xff7a3c, glowI: 0.8, cloud: 0xff9a6e, shade: 0x65608c, cover: 0.55,
    sky: 0x8292bd, ground: 0x5a4650, hemi: 2.5, env: 0.5, haze: 0x4a5a80, toward: 0xd98a68, away: 0x7480ae, reach: 1500, mist: 0.4,
    shaft: 0xff9a66, shaftI: 0.35, exposure: 1.05, bloom: 0.3, bloomAt: 0.95, motes: 0.5, fire: 2.8, rim: 0.8,
  },
};

const col = (): THREE.UniformNode<'color', THREE.Color> => uniform(new THREE.Color()); const num = (v = 0): THREE.UniformNode<'float', number> => uniform(v);
/** État courant de la lumière, lu par le ciel, la brume, les rayons et la lumière de contour. */
export const air = {
  sunDir: uniform(new THREE.Vector3(0, 1, 0)), zenith: col(), mid: col(), horizon: col(), glow: col(), glowI: num(), cloud: col(), shade: col(), cover: num(),
  haze: col(), toward: col(), away: col(), reach: num(900), mist: num(), shaft: col(), shaftI: num(), fire: num(1), rim: num(1), sun: col(), rimCool: col(),
};

/** Bruit raccordable partagé : R volutes rondes (nuages, fumée), G nappes, B filaments, A détail. */
let noise: THREE.DataTexture | null = null;
export function wisps(): THREE.DataTexture {
  if (noise) return noise; const S = 256; let s = 5; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const grid = (n: number): Float32Array => Float32Array.from({ length: n * n * 2 }, rnd);
  const value = (g: Float32Array, n: number, u: number, v: number): number => { const x = Math.floor(u); const y = Math.floor(v); let a = u - x; let b = v - y; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const at = (i: number, j: number): number => g[(((j % n) + n) % n * n + ((i % n) + n) % n) * 2]; return (at(x, y) * (1 - a) + at(x + 1, y) * a) * (1 - b) + (at(x, y + 1) * (1 - a) + at(x + 1, y + 1) * a) * b; };
  const puff = (g: Float32Array, n: number, u: number, v: number): number => { const x = Math.floor(u); const y = Math.floor(v); let d = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = (((y + j + n) % n) * n + ((x + i + n) % n)) * 2; const p = x + i + g[k] - u; const q = y + j + g[k + 1] - v; d = Math.min(d, p * p + q * q); } return Math.max(0, 1 - d); };
  const N = [4, 8, 16, 32, 64]; const V = N.map(grid); const P = [6, 12, 24, 48].map((n) => [grid(n), n] as const); const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S; const v = y / S; let f = 0; let a = 0.5; for (let i = 0; i < 5; i++) { f += value(V[i], N[i], u * N[i], v * N[i]) * a; a *= 0.5; }
    let p = 0; a = 0.54; for (const [g, n] of P) { p += puff(g, n, u * n, v * n) * a; a *= 0.5; }
    const fil = 1 - Math.abs(value(V[1], 8, u * 8 + f * 2, v * 8) * 2 - 1); const o = (y * S + x) * 4; out[o] = Math.min(255, p * 255); out[o + 1] = f * 255; out[o + 2] = fil * 255; out[o + 3] = value(V[4], 64, u * 64, v * 64) * 255;
  }
  noise = new THREE.DataTexture(out, S, S); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.magFilter = THREE.LinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true; return noise;
}

/** Couleur de la brume dans une direction : dorée face au soleil, bleutée dans son dos. */
const veil = (dir: V3): V3 => mix(air.away, air.toward, smoothstep(0.1, 0.95, dir.dot(air.sunDir).mul(0.5).add(0.5))) as unknown as V3;

/** Brume : voile bleu-vert proche, puis couleur du ciel au loin, et nappes qui traînent au fond de la vallée. */
export function haze(): THREE.Node {
  const v = positionWorld.sub(cameraPosition); const L = v.length(); const dir = v.div(L.max(0.001)) as unknown as V3; const y = positionWorld.y.max(0);
  const drift = texture(wisps(), positionWorld.xz.mul(0.0021).add(vec2(time.mul(0.0016), time.mul(0.0007)))).level(float(0)).g;
  const thick = y.mul(-0.011).exp().mul(0.7).add(0.3); const far = float(1).sub(L.sub(26).max(0).div(air.reach).pow(0.85).mul(-1.9).mul(thick).mul(smoothstep(520, 1150, L).mul(1.25).add(1)).exp());
  // Nappes basses près du terrain, plus hautes entre les collines : les crêtes et les toits en émergent, et chaque plan se détache du suivant.
  const deep = smoothstep(430, 820, L); const low = smoothstep(mix(26, 78, deep), mix(2, 14, deep), y.add(drift.sub(0.5).mul(mix(34, 60, deep)))).mul(smoothstep(46, 230, L)).mul(air.mist.add(deep.mul(0.34)));
  const tint = mix(air.haze, veil(dir), smoothstep(120, 1050, L)); return fog(mix(tint, veil(dir), low.mul(0.6)), max(far, low).min(0.93021));
}

/** Peinture des nuages : largeur en pixels pour un tour d'horizon, hauteur couverte (sinus de l'élévation), dérive en tours par seconde. */
const CLOUD_W = 3072; const TOP = 0.82; const DRIFT = 0.00009;
/** Grands cumulus composés pour les deux axes du jeu : azimut depuis le nord en degrés, base, demi-largeur et hauteur en radians. Derrière la balle, de grandes masses claires. */
const HEAPS: readonly (readonly [number, number, number, number])[] = [
  [-15, 0.24, 0.31, 0.21], [-44, 0.19, 0.2, 0.12], [9, 0.35, 0.1, 0.05], [27, 0.2, 0.18, 0.11], [49, 0.18, 0.35, 0.24], [76, 0.31, 0.13, 0.07], [98, 0.17, 0.36, 0.18], [133, 0.27, 0.18, 0.1],
  [153, 0.31, 0.17, 0.06], [170, 0.19, 0.26, 0.2], [195, 0.24, 0.12, 0.08], [217, 0.19, 0.34, 0.2], [244, 0.34, 0.13, 0.06], [268, 0.19, 0.28, 0.16], [303, 0.2, 0.35, 0.23],
];
/** Cumulus vus de profil : chaque nuage est un empilement de sphères posées sur une base plate, fondues entre elles puis éclairées par le soleil de l'heure. R lumière, V ciel reçu, B bord mince, A opacité. */
function paint(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: false }); m.name = 'MAT_cloud_paint'; const map = wisps(); const TAU = Math.PI * 2; const X = uv().x.mul(TAU); const Y = uv().y.mul(TOP);
  let s = 9; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647; const balls: THREE.Vector4[] = []; const owners: THREE.Vector4[] = [];
  // Une sphère : centre, rayon, base du nuage ; puis le nuage lui-même : centre, demi-largeur, hauteur.
  const heap = (az: number, base: number, w: number, h: number, n: number): void => {
    const cx = ((((180 - az) / 360) % 1) + 1) % 1 * TAU; const lean = (rnd() - 0.5) * 0.5;
    const put = (x: number, y: number, r: number, front: number): void => { balls.push(new THREE.Vector4(cx + x, base + y, r, base)); owners.push(new THREE.Vector4(cx, w, h, front)); };
    // Une rangée de tours inégales dessine le sommet, d'autres bourgeons s'avancent devant elles, plus bas.
    const crown = (q: number): number => h * Math.max(0.2, 1 - Math.abs(q - lean * (1 - q * q)) ** 2.6);
    for (let i = 0; i < n; i++) { const q = ((i + 0.5) / n) * 2 - 1 + (rnd() - 0.5) * 0.2; const top = crown(q) * (0.58 + rnd() * 0.52); const r = Math.min(top * 0.6, (w / n) * (2.1 + rnd() * 1.3)); put(q * w, Math.max(r * 0.3, top - r), r, 0); }
    for (let i = 0; i < n * 1.5; i++) { const q = (rnd() * 2 - 1) * 0.92; const top = crown(q); const r = Math.min(top * 0.5, (w / n) * (1.2 + rnd() * 1.3)); put(q * w, r * 0.3 + rnd() * Math.max(0, top * 0.72 - r), r, 0.012 + rnd() * 0.03); }
  };
  for (const [az, y, w, h] of HEAPS) heap(az, y - 0.02, w * 1.3, h * 1.4, Math.round(4 + w * 24)); for (let i = 0; i < 15; i++) heap(i * 24 + rnd() * 20, 0.11 + rnd() * 0.1, 0.07 + rnd() ** 2 * 0.22, 0.025 + rnd() * 0.045, 4);
  const A4 = uniformArray(balls, 'vec4'); const B4 = uniformArray(owners, 'vec4');
  // Bourgeons ronds sur une grille de n cases par tour, tirés au sort et fondus : pente en x et y, hauteur en z.
  const buds = Fn(([p, n]: [V2, F]) => {
    const g = p.mul(n.div(TAU)); const c = g.floor(); const f = g.sub(c); const sum = float(1e-6).toVar(); const s2 = vec2(0).toVar();
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = c.add(vec2(i, j)); const k = vec2(q.x.sub(q.x.div(n).floor().mul(n)), q.y); const h = vec2(k.dot(vec2(127.1, 311.7)), k.dot(vec2(269.5, 183.3))).sin().mul(43758.5453).fract(); const v = f.sub(h.mul(0.9).add(0.05)).sub(vec2(i, j)); const w = float(1).sub(v.dot(v)).mul(9).exp(); sum.addAssign(w); s2.addAssign(v.mul(w)); }
    return vec3(s2.div(sum), sum.log().div(9));
  }).setLayout({ name: 'cloudBuds', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'n', type: 'float' }] }) as unknown as (p: V2, n: F) => V3;
  m.colorNode = Fn(() => {
    const tap = (n: number, k: number, l: number): THREE.Node<'vec4'> => texture(map, vec2(X, Y).mul(n / TAU).add(vec2(k * 0.37, k))).level(float(l)) as unknown as THREE.Node<'vec4'>;
    const w1 = tap(8, 0.31, 2); const w2 = tap(19, 0.12, 1); const w3 = tap(46, 0.57, 0.5); const px = X.add(w1.g.sub(0.5).mul(0.05)).add(w2.g.sub(0.5).mul(0.02)).toVar(); const py = Y.add(w1.b.sub(0.5).mul(0.012)).toVar(); const K = 170;
    const sum = float(1e-9).toVar(); const broad = float(1e-6).toVar(); const nx = float(0).toVar(); const ny = float(0).toVar(); const by = float(0).toVar(); const near = float(0).toVar();
    Loop(balls.length, ({ i }: { i: THREE.Node<'int'> }) => {
      const b = A4.element(i) as unknown as THREE.Node<'vec4'>; const o = B4.element(i) as unknown as THREE.Node<'vec4'>; const q = px.sub(b.x);
      const dx = q.sub(q.div(TAU).round().mul(TAU)).div(b.z); const dy = py.sub(b.y).div(b.z); const z = b.z.mul(float(1).sub(dx.mul(dx)).sub(dy.mul(dy))).add(o.w).sub(b.w.sub(py).max(0).mul(4)); const g = z.max(-0.3).mul(K).exp();
      sum.addAssign(g); broad.addAssign(g.sqrt().sqrt()); nx.addAssign(g.mul(dx)); ny.addAssign(g.mul(dy)); by.addAssign(g.mul(py.sub(b.w).div(o.z))); near.addAssign(g.mul(o.w));
    });
    const inv = float(1).div(sum); const core = sum.log().div(K); const up = by.mul(inv); const S = air.sunDir;
    // Trois tailles de bourgeons ronds, du gros chou-fleur au détail fin, posés sur les sphères et jusque sur leur bord ; la base reste plus lisse.
    const at = vec2(px.add(w3.g.sub(0.5).mul(0.012)), py.add(w2.b.sub(0.5).mul(0.012))) as unknown as V2; const b1 = buds(at, float(70)); const b2 = buds(at, float(168)); const b3 = buds(at, float(410)); const grow = smoothstep(-0.1, 0.45, up).mul(0.65).add(0.35);
    // Le relief ne pousse que sur la masse : rien ne se détache d'elle.
    const on = smoothstep(-0.05, 0, core).mul(grow); const d = core.add(b1.z.sub(0.74).mul(0.036).add(b2.z.sub(0.74).mul(0.018)).add(b3.z.sub(0.74).mul(0.007)).mul(on)).toVar();
    const bump = b1.xy.mul(0.8).add(b2.xy.mul(0.62)).add(b3.xy.mul(0.36)).mul(grow);
    // Repère du nuage : x le long de l'horizon, y vers le haut, z vers nous.
    const N = vec3(vec2(nx, ny).mul(inv).mul(0.95).add(vec2(0, up.sub(0.4).mul(0.45))).add(bump.mul(0.85)), 0.85).normalize(); const T = vec3(S.x.mul(X.cos()).sub(S.z.mul(X.sin())), S.y.sub(Y.mul(0.4)), S.x.mul(X.sin()).add(S.z.mul(X.cos())).negate()); const L = T.normalize();
    // Proximité du soleil derrière le nuage, de 0 à 1 ; creux entre les masses ; ventre à l'ombre.
    const sunward = smoothstep(0.55, 0.99, T.z.negate().mul(float(1).sub(Y.mul(Y)).sqrt()).add(S.y.mul(Y))); const crease = smoothstep(-0.036, -0.006, core.sub(broad.log().div(K / 4))); const pits = smoothstep(0.45, 0.95, b1.z.mul(0.5).add(b2.z.mul(0.35)).add(b3.z.mul(0.15))); const belly = smoothstep(-0.05, 0.55, up);
    const back = L.z.negate().max(0); const lit = N.dot(L).mul(0.8).add(0.17).add(back.mul(N.y.mul(0.5).add(0.24))).mul(belly.mul(0.6).add(0.4)).mul(pits.mul(0.35).add(0.7)).mul(crease.mul(0.25).add(0.75)).sub(back.mul(near).mul(2));
    // Lumière qui traverse : large et diffuse près du soleil, presque nulle loin de lui, inégale selon l'épaisseur des bourgeons.
    const deep = mix(float(0.006), float(0.05), sunward.mul(sunward)).mul(w1.g.mul(1.6).add(0.2)); const through = d.max(0).div(deep).negate().exp().mul(sunward.mul(0.8).add(0.06)).mul(b2.z.mul(0.6).add(0.4));
    // Bord net en haut du côté du soleil, fondu et effiloché ailleurs.
    const crisp = smoothstep(-0.1, 0.8, N.dot(L).add(N.y.mul(0.5))).mul(smoothstep(0.1, 0.5, up)); const soft = mix(float(0.05), float(0.009), crisp).mul(w1.g.add(0.5)); const fray = w2.b.mul(0.55).add(w3.g.mul(0.45)).sub(0.5).mul(0.05).mul(float(1).sub(crisp)).mul(on);
    const sunlit = smoothstep(0.03, 1.1, lit); const veiled = pits.mul(0.15).add(N.y.mul(0.13)).add(crease.mul(0.06)).sub(0.03).max(0).mul(float(1).sub(sunlit)); // Dans l'ombre, le relief se lit encore.
    return vec4(sunlit.add(veiled), N.y.mul(0.5).add(0.5), through.clamp(0, 1), smoothstep(0, soft, d.add(fray)));
  })(); m.blending = THREE.NoBlending; return m;
}
/** Profil des trois chaînes lointaines, du fond vers l'avant, sur un tour d'horizon. */
let line: THREE.DataTexture | null = null;
function crests(): THREE.DataTexture {
  if (line) return line; const W = 4096; const out = new Uint16Array(W * 4); const H = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const ridge = (u: number, n: number, k: number): number => { const x = u * n; const i = Math.floor(x); const f = x - i; const g = f * f * (3 - 2 * f); return H(i % n, k) * (1 - g) + H((i + 1) % n, k) * g; }; const sharp = (u: number, n: number, k: number): number => 1 - Math.abs(ridge(u, n, k) * 2 - 1);
  for (let i = 0; i < W; i++) { const u = i / W; [[0.236, 0.1, 13, 1], [0.18, 0.115, 17, 7], [0.118, 0.1, 23, 13]].forEach(([base, amp, n, k], c) => { let v = 0; let a = 0.55; for (let o = 0; o < 6; o++) { v += (o ? sharp(u, n * 2 ** o, k + o) : ridge(u, n, k)) * a; a *= 0.5; } out[i * 4 + c] = THREE.DataUtils.toHalfFloat(base + (v - 0.5) * amp * 1.45); }); out[i * 4 + 3] = 15360; }
  line = new THREE.DataTexture(out, W, 1, THREE.RGBAFormat, THREE.HalfFloatType); line.wrapS = THREE.RepeatWrapping; line.minFilter = line.magFilter = THREE.LinearFilter; line.needsUpdate = true; return line;
}

/** Ombre des nuages sur la vallée, de 0 (ombre) à 1 (soleil) : de grandes taches qui passent sur la forêt, jamais sur le terrain. */
export const cloudShade = (xz: V2): F => mix(float(1), smoothstep(0.4, 0.56, texture(wisps(), xz.mul(0.00062).add(vec2(time.mul(0.0011), time.mul(0.0005)))).level(float(0)).g), smoothstep(150, 330, xz.length()).mul(0.62)) as unknown as F;

export class Sky {
  /** Gardé d'une heure à l'autre : le recréer recompilait ses programmes en plein lancement de match (3 s de blocage en WebGL 2). */
  #maker: THREE.PMREMGenerator | null = null;
  readonly #clouds = new THREE.RenderTarget(CLOUD_W, CLOUD_W / 4, { depthBuffer: false, generateMipmaps: false }); readonly #quad = new THREE.QuadMesh(paint()); readonly #far = uniform(1);
  readonly mesh: THREE.Mesh; readonly #ground: THREE.Mesh; #env: ReturnType<THREE.PMREMGenerator['fromScene']> | null = null; readonly #only = new THREE.Scene(); readonly #soil = col();

  constructor() {
    const T = this.#clouds.texture; T.wrapS = THREE.RepeatWrapping; T.name = 'clouds';
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); const map = wisps(); const at = (p: V2): THREE.Node<'vec4'> => texture(map, p).level(float(0)) as unknown as THREE.Node<'vec4'>;
    const n = normalize(positionWorld) as unknown as V3; const up = max(n.y, 0); const s = max(n.dot(air.sunDir), 0); const az = atan(n.x, n.z).div(Math.PI * 2) as unknown as F;
    // Dégradé en trois teintes, réchauffé vers le soleil.
    const low = mix(veil(n), air.horizon, 0.35); let sky = mix(mix(low, air.mid, smoothstep(0.0, 0.27, up)), air.zenith, smoothstep(0.16, 0.85, up)) as unknown as V3;
    sky = sky.add(air.glow.mul(air.glowI).mul(pow(s, float(5)).mul(0.28).add(pow(s, float(40)).mul(0.55)))) as unknown as V3;
    const wind = time.mul(0.00055);
    // Voiles d'altitude : longs filaments au-dessus de la vallée.
    const q = n.xz.div(up.add(0.22)); const f1 = at(vec2(q.x.mul(0.16).add(q.y.mul(0.05)).add(wind.mul(2)), q.y.mul(0.42)) as unknown as V2); const f2 = at(vec2(q.x.mul(0.5).add(wind.mul(3)), q.y.mul(1.7)) as unknown as V2);
    const cirrus = smoothstep(0.42, 0.85, f1.g.mul(0.9).add(f2.g.mul(0.35)).sub(0.12)).mul(smoothstep(0.14, 0.45, up)).mul(0.62);
    sky = mix(sky, air.cloud.mul(pow(s, float(4)).mul(0.5).add(0.95)), cirrus) as unknown as V3;
    // Cumulus peints une fois par heure (voir `#paint`), puis relus : ils glissent d'un degré par demi-minute et leurs bords bourgeonnent.
    const curl = at(vec2(az.mul(23).add(wind.mul(9)), up.mul(3.7).sub(wind.mul(6))) as unknown as V2); const c = texture(this.#clouds.texture, vec2(az.add(time.mul(DRIFT)).add(curl.r.sub(0.5).mul(0.0011)).fract(), up.div(TOP).add(curl.g.sub(0.5).mul(0.006)).clamp(0.002, 0.998))).level(float(0));
    const bright = mix(mix(air.shade, air.toward.mul(0.62), smoothstep(0.35, 1, s).mul(0.62)), air.cloud.mul(1.1), c.r).add(air.mid.mul(c.g.mul(0.26).sub(0.06))).add(air.glow.mul(c.b).mul(pow(s, float(5)).mul(1.5).add(pow(s, float(30)).mul(1.6)).mul(air.glowI.add(0.25))));
    sky = mix(sky, mix(bright, veil(n), smoothstep(0.26, 0.02, up).mul(0.62)), c.a.mul(0.97)) as unknown as V3;
    // Trois chaînes de montagnes derrière les collines, de plus en plus pâles : crêtes calculées une fois. Des contreforts plus bas se recouvrent sur chaque versant, à peine plus foncés que lui.
    const crest = texture(crests(), vec2(az, 0.5)).level(float(0)); const spur = texture(crests(), vec2(az.mul(3).add(0.37), 0.5)).level(float(0)); const face = at(vec2(az.mul(61).add(up.mul(4)), up.mul(13)) as unknown as V2).g; const stone = mix(air.haze, air.away, 0.45);
    for (const [k, p, h] of [[crest.r, spur.g.sub(0.18), 0.74], [crest.g, spur.b.sub(0.118), 0.63], [crest.b, spur.r.sub(0.236), 0.5]] as const) {
      const under = k.sub(up); const fold = smoothstep(-0.004, 0.012, under.sub(0.026).add(p.mul(0.55))).mul(0.5).add(smoothstep(-0.004, 0.012, under.sub(0.058).sub(p.mul(0.6))).mul(0.5));
      const gully = fold.mul(0.75).add(face.sub(0.5).mul(1.1)).clamp(0, 1).mul(smoothstep(0.17, 0.05, under)); const body = mix(stone.mul(0.72), mix(veil(n), air.mid, 0.3), smoothstep(0, 0.17, under).mul(1 - h).mul(0.6).add(h)).mul(mix(1.05, 0.88, gully)); sky = mix(sky, body, smoothstep(0.0013, -0.0013, up.sub(k)).mul(this.#far)) as unknown as V3;
    }
    // Disque et couronne, passent devant les voiles mais pas devant les cumulus épais.
    m.colorNode = sky.add(air.sun.mul(pow(s, float(1800)).mul(26).add(pow(s, float(260)).mul(1.3))));
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1900, 48, 24), m); this.mesh.name = 'FX_sky'; this.mesh.renderOrder = -10; this.mesh.frustumCulled = false; this.mesh.userData.distant = true;
    const g = new THREE.MeshBasicNodeMaterial({ fog: false }); g.colorNode = this.#soil; this.#ground = new THREE.Mesh(new THREE.CircleGeometry(1800, 24), g); this.#ground.rotation.x = -Math.PI / 2; this.#ground.position.y = -20;
  }

  /** Applique une heure et rend le ciel dans la lumière d'ambiance de la scène. */
  set(m: Mood, scene: THREE.Scene, renderer: THREE.WebGPURenderer): void {
    const a = (m.az * Math.PI) / 180; const e = (m.el * Math.PI) / 180; air.sunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    for (const k of ['zenith', 'mid', 'horizon', 'glow', 'cloud', 'shade', 'haze', 'toward', 'away', 'shaft', 'sun'] as const) air[k].value.set(m[k]);
    for (const k of ['glowI', 'cover', 'reach', 'mist', 'shaftI', 'fire', 'rim'] as const) air[k].value = m[k]; air.rimCool.value.set(m.sky).multiplyScalar(m.hemi); this.#soil.value.set(m.ground);
    const to = renderer.getRenderTarget(); renderer.setRenderTarget(this.#clouds); this.#quad.render(renderer); renderer.setRenderTarget(to);
    this.#only.add(this.mesh, this.#ground); this.#env = (this.#maker ??= new THREE.PMREMGenerator(renderer)).fromScene(this.#only, 0.02, 1, 2500, { renderTarget: this.#env });
    scene.environment = this.#env.texture; scene.environmentIntensity = m.env; scene.add(this.mesh);
  }
}
