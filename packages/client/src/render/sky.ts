// Ciel dessiné, brume par couches et réglages de lumière de chaque heure. Tout passe par des uniformes : changer d'heure ne recompile rien.
import * as THREE from 'three/webgpu';
import { atan, cameraPosition, float, fog, max, mix, normalize, positionWorld, pow, smoothstep, texture, time, uniform, vec2 } from 'three/tsl';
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
    sun: 0xfff4e6, sunI: 6.3, az: 200, el: 58, zenith: 0x2f6bab, mid: 0x74acd0, horizon: 0xd2e4e6, glow: 0xffffff, glowI: 0.35, cloud: 0xffffff, shade: 0x8fb0cb, cover: 0.62,
    sky: 0xb2cbdc, ground: 0xb09a80, hemi: 2.9, env: 0.55, haze: 0x7fb0bd, toward: 0xd3e6e6, away: 0xa6cbdb, reach: 1700, mist: 0.14,
    shaft: 0xfff0d2, shaftI: 0.16, exposure: 0.66, bloom: 0.12, bloomAt: 2.6, motes: 0.15, fire: 0.3, rim: 0.55,
  },
  dusk: {
    sun: 0xff9560, sunI: 3.4, az: 338, el: 14, zenith: 0x1b2c58, mid: 0x5f6190, horizon: 0xf0894e, glow: 0xff7a3c, glowI: 0.8, cloud: 0xff9a6e, shade: 0x353a66, cover: 0.55,
    sky: 0x8292bd, ground: 0x5a4650, hemi: 2.5, env: 0.5, haze: 0x4a5a80, toward: 0xd98a68, away: 0x525f8c, reach: 1500, mist: 0.4,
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
  const thick = y.mul(-0.011).exp().mul(0.7).add(0.3); const far = float(1).sub(L.sub(26).max(0).div(air.reach).pow(0.85).mul(-1.9).mul(thick).exp());
  // Deux hauteurs de nappes : les crêtes et les toits en émergent.
  const low = smoothstep(26, 2, y.add(drift.sub(0.5).mul(34))).mul(smoothstep(46, 230, L)).mul(air.mist);
  const tint = mix(air.haze, veil(dir), smoothstep(120, 1050, L)); return fog(mix(tint, veil(dir), low.mul(0.6)), max(far, low).min(0.93021));
}

export class Sky {
  /** Gardé d'une heure à l'autre : le recréer recompilait ses programmes en plein lancement de match (3 s de blocage en WebGL 2). */
  #maker: THREE.PMREMGenerator | null = null;
  readonly mesh: THREE.Mesh; readonly #ground: THREE.Mesh; #env: ReturnType<THREE.PMREMGenerator['fromScene']> | null = null; readonly #only = new THREE.Scene(); readonly #soil = col();

  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); const map = wisps(); const at = (p: V2): THREE.Node<'vec4'> => texture(map, p).level(float(0)) as unknown as THREE.Node<'vec4'>;
    const n = normalize(positionWorld) as unknown as V3; const up = max(n.y, 0); const s = max(n.dot(air.sunDir), 0); const az = atan(n.x, n.z).div(Math.PI * 2) as unknown as F;
    // Dégradé en trois teintes, réchauffé vers le soleil.
    const low = mix(veil(n), air.horizon, 0.35); let sky = mix(mix(low, air.mid, smoothstep(0.0, 0.27, up)), air.zenith, smoothstep(0.16, 0.85, up)) as unknown as V3;
    sky = sky.add(air.glow.mul(air.glowI).mul(pow(s, float(5)).mul(0.28).add(pow(s, float(40)).mul(0.55)))) as unknown as V3;
    const wind = time.mul(0.00055);
    // Voiles d'altitude : longs filaments au-dessus de la vallée.
    const q = n.xz.div(up.add(0.22)); const f1 = at(vec2(q.x.mul(0.16).add(q.y.mul(0.05)).add(wind.mul(2)), q.y.mul(0.42)) as unknown as V2); const f2 = at(vec2(q.x.mul(0.5).add(wind.mul(3)), q.y.mul(1.7)) as unknown as V2);
    const cirrus = smoothstep(0.42, 0.85, f1.g.mul(0.9).add(f2.g.mul(0.35)).sub(0.12)).mul(smoothstep(0.14, 0.45, up)).mul(0.5);
    sky = mix(sky, air.cloud.mul(pow(s, float(4)).mul(0.5).add(0.95)), cirrus) as unknown as V3;
    // Cumulus : bourgeons nets en haut, base plate, éclairés du côté du soleil. Deux bancs à deux hauteurs.
    const sunAz = atan(air.sunDir.x, air.sunDir.z).div(Math.PI * 2);
    const bank = (base: number, tall: number, scale: number, seed: number, amount: F): void => {
      const dens = (du: F | number, dv: F | number): F => {
        const u = az.add(du).add(seed).add(wind.mul(scale)); const v = up.add(dv); const warp = at(vec2(u.mul(scale * 5), v.mul(scale * 1.6)) as unknown as V2);
        const big = at(vec2(u.mul(scale * 2), v.mul(scale * 0.62).add(seed)).add(warp.g.sub(0.5).mul(0.07)) as unknown as V2).r; const fine = at(vec2(u.mul(scale * 7), v.mul(scale * 2.3)).add(warp.r.mul(0.03)) as unknown as V2).r; const patch = at(vec2(u.mul(scale), seed * 3.1) as unknown as V2).g;
        const h = v.sub(base).div(tall); const dome = h.max(0).pow(1.25).mul(0.55).add(smoothstep(0.03, -0.12, h).mul(1.2)); return big.mul(0.62).add(fine.mul(0.3)).add(patch.sub(0.5).mul(1.15)).sub(dome) as unknown as F;
      };
      const d = dens(0, 0); const edge = float(0.78).sub(amount.mul(0.5)); const a = smoothstep(edge, edge.add(0.075), d);
      // Un second relevé vers le soleil donne le modelé ; le dessous reste dans l'ombre.
      const to = az.sub(sunAz); const turn = to.sub(to.round()).negate().clamp(-0.02, 0.02); const lit = d.sub(dens(turn as unknown as F, 0.022)).mul(2.6).add(0.42).clamp(0, 1); const body = smoothstep(0.15, 0.85, lit.add(up.sub(base).div(tall).mul(0.35)));
      const rim = float(1).sub(smoothstep(edge, edge.add(0.22), d)).mul(pow(s, float(6))).mul(1.5);
      const tone = mix(air.shade, air.cloud.mul(1.12), body).add(air.glow.mul(rim)); sky = mix(sky, mix(tone, veil(n), smoothstep(base + 0.16, 0.0, up).mul(0.6)), a.mul(0.96)) as unknown as V3;
    };
    bank(0.2, 0.34, 3, 0.37, air.cover.mul(0.86) as unknown as F); bank(0.075, 0.2, 5, 0.71, air.cover as unknown as F);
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
    this.#only.add(this.mesh, this.#ground); this.#env = (this.#maker ??= new THREE.PMREMGenerator(renderer)).fromScene(this.#only, 0.02, 1, 2500, { renderTarget: this.#env });
    scene.environment = this.#env.texture; scene.environmentIntensity = m.env; scene.add(this.mesh);
  }
}
