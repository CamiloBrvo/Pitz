import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, float, length, mix, mx_cell_noise_float, mx_noise_float, positionGeometry, positionWorld, sin, smoothstep, texture, time, uv, vec2, vec3 } from 'three/tsl';
import { SLOPE_X, WALL_Y } from '@pitz/game-core';
import type { QualityPreset, Venue } from '../app/contracts.ts';
import { cleared } from './backdrop.ts';
import { Flora, grain, type FarPlant, type Plant } from './foliage.ts';
import { Fire, type Hearth } from './fx-fire.ts';
import { Life } from './fx-life.ts';
import { Merger } from './fx-geometry.ts';
import { Sight } from './fx-sight.ts';
import { loadModel } from './scenery.ts';
import { air, cloudShade, wisps } from './sky.ts';
import { setWind, windClock } from './wind.ts';
import { lamps } from './fx-light.ts';

/** Emprise des bâtiments modélisés : la vallée commence autour. */
const CITY = { x0: -118, x1: 106, z0: -230, z1: 290 };
const VILLAGE = { x0: -27, x1: 27, z0: -27, z1: 27 };
const DENSITY: Record<QualityPreset, number> = { low: 0.1, medium: 0.5, high: 1 };
/** Écart entre deux arbres de la canopée lointaine, en multiple de l'écart normal. */
const FOREST: Record<QualityPreset, number> = { low: 1.7, medium: 1.32, high: 1 };
/** Défrichements cultivés face au terrain : x, z, rayon (ROUGE). */
const CLEARINGS: readonly (readonly [number, number, number])[] = [[-38, -325, 42], [84, -345, 38], [-150, -300, 40], [40, 388, 40], [-84, 372, 42], [150, 340, 40]];
const sights = new Map<Venue, Sight>();
const { sin: msin, cos: mcos, hypot, max, min, floor, PI } = Math;
const sm = (a: number, b: number, v: number): number => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function hash(x: number, z: number): number { const h = msin(x * 127.1 + z * 311.7) * 43758.5453; return h - floor(h); }
function noise(x: number, z: number): number {
  const i = floor(x); const k = floor(z); const u = sm(0, 1, x - i); const v = sm(0, 1, z - k);
  return (hash(i, k) * (1 - u) + hash(i + 1, k) * u) * (1 - v) + (hash(i, k + 1) * (1 - u) + hash(i + 1, k + 1) * u) * v;
}
const fbm = (x: number, z: number): number => noise(x, z) * 0.55 + noise(x * 2.1 + 7, z * 2.1) * 0.28 + noise(x * 4.3, z * 4.3 + 3) * 0.17;

/** Vallée de Copán suggérée : plaine cultivée, rivière au sud-est, collines boisées (formes ROUGE). */
export class Landscape {
  readonly group = new THREE.Group();
  readonly #keep: typeof CITY; readonly #off: number;
  #seed = 5;
  readonly #sight: Sight; readonly #low: boolean; readonly #parts = new Map<string, { m: THREE.Material; cast: boolean; g: Merger }>();
  readonly #floor: (x: number, z: number) => number; readonly #fire: Fire; readonly #life: Life; readonly #hearths: Hearth[] = [];
  /** Bâti proche seulement au village : la cité tient la vallée à plus de 100 m du terrain. */
  readonly #near: boolean;

  /** `solids` : bâtiments qui cachent la vallée. `floor` : hauteur réelle du sol construit. */
  constructor(props: THREE.Object3D | null, venue: Venue, quality: QualityPreset, solids: readonly THREE.Object3D[], floor: (x: number, z: number) => number) {
    this.#keep = venue === 'copan' ? CITY : VILLAGE; this.#off = venue === 'copan' ? 0 : 40; this.#low = quality === 'low'; this.#near = venue === 'village' && !this.#low; this.#floor = floor;
    setWind({ venue });
    let sight = sights.get(venue); if (!sight) sights.set(venue, (sight = new Sight(solids, (x, z) => this.height(x, z)))); this.#sight = sight;
    this.group.add(this.#ground(this.#low ? 0.6 : 1), this.#river());
    this.#plant(props, DENSITY[quality], venue); this.#canopy(FOREST[quality]); if (venue === 'copan') this.#plaza(solids);
    void this.#grow(quality);
    if (venue === 'copan') this.#hearths.push(...this.#court(props));
    this.#fire = new Fire(this.#hearths); this.#life = new Life({ low: 0, medium: 160, high: 260 }[quality], this.#low ? 0 : 24, this.#low ? 0 : venue === 'village' ? 54 : 26, this.#low ? [] : this.#spots.map(([x, z]) => [x, this.height(x, z), z])); this.group.add(this.#fire.mesh, this.#life.group);
    this.#merge();
    this.group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  }
  get sight(): Sight { return this.#sight; }
  /** Plantes déclarées, mises en place dès que leurs modèles sont chargés. */
  readonly #near2: [Plant, number, number, number, number, number, number][] = []; readonly #woods: [FarPlant, number, number, number, number, number, number][] = []; #flora: Flora | null = null; #gone = false;
  async #grow(q: QualityPreset): Promise<void> {
    const [a, b] = await Promise.all([loadModel('plants.glb'), loadModel('plants_far.glb')]); if (!a || !b || this.#gone) return;
    const f = new Flora(a, b, q); for (const p of this.#near2) f.plant(...p); for (const w of this.#woods) f.wood(...w); f.build(); this.#flora = f; this.group.add(f.group);
  }
  #tree(k: Plant, x: number, z: number, s = 1, y = this.height(x, z) - (k === 'pasto' || k === 'cempasuchil' || k === 'espiga' || k === 'zacate' ? 0.035 : 0.12)): void { this.#near2.push([k, x, y, z, s, this.#rnd() * 6.283, grain(x, z)]); }

  #rnd(): number { this.#seed = (this.#seed * 16807) % 2147483647; return this.#seed / 2147483647; }
  /** Distance au bord de la zone bâtie, négative dedans. */
  #out(x: number, z: number): number { const k = this.#keep; const dx = max(k.x0 - x, x - k.x1); const dz = max(k.z0 - z, z - k.z1); return max(dx, dz) < 0 ? max(dx, dz) : hypot(max(0, dx), max(0, dz)); }
  /** Axe de la rivière : elle vient du nord-est et tourne vers le sud-ouest. */
  #riverX(z: number): number { return 215 - this.#off + msin(z * 0.006 + this.#off) * 42 + sm(120, 700, z) * -430 + sm(-200, -900, z) * 260; }
  height(x: number, z: number): number {
    const d = this.#out(x, z); const r = hypot(x, (z - 30) * 1.25);
    const roll = (fbm(x * 0.012, z * 0.012) - 0.45) * 5 * sm(4, 140, d);
    // Trois rangs de collines séparés par des vallons : avant-monts bas et découpés, crête moyenne, crête haute. Chaque rang laisse voir le suivant par ses cols.
    const w = r + (fbm(x * 0.0024, z * 0.0024) - 0.5) * 420; const rank = (at: number, wide: number, f: number, k: number, lo: number, hi: number): number => { const t = (w - at) / wide; return Math.exp(-t * t) * (lo + (hi - lo) * sm(0.28, 0.74, fbm(x * f + k, z * f - k))); };
    const hill = r < 230 ? 0 : sm(230, 400, r) * (rank(500, 105, 0.0062, 9, 10, 74) + rank(850, 150, 0.0042, 31, 36, 158) + rank(1330, 230, 0.003, 57, 96, 262)) * (0.9 + noise(x * 0.021, z * 0.021) * 0.2);
    const river = 1 - sm(8, 38, Math.abs(x - this.#riverX(z)) * 0.86);
    return -0.32 + roll * (1 - river) + hill - river * 3.4 * sm(0, 30, d);
  }

  /** Champs et clairières sur les premières pentes, tournées vers le terrain : 1 au milieu d'un défrichement (emplacements ROUGE). */
  #field(x: number, z: number): number { const r = hypot(x, (z - 30) * 1.25); if (r < 250 || r > 720) return 0; if (this.#off === 0 && cleared(x, z)) return 0.34 + noise(x * 0.06, z * 0.06) * 0.42; const y = this.height(x, z); const own = CLEARINGS.reduce((v, [a, b, c]) => max(v, 1.25 - hypot(x - a, (z - b) * 0.8) / c + noise(x * 0.05, z * 0.05) * 0.4 - 0.2), 0); return max(sm(0.4, 0.7, own), sm(0.52, 0.6, fbm(x * 0.0105 + 21, z * 0.0105 + 4))) * (1 - sm(56, 74, y)) * sm(250, 300, r) * (1 - sm(640, 720, r)); }
  #ground(k: number): THREE.Mesh {
    const seg = Math.round(168 * k); const rings = Math.round(92 * k); const pos: number[] = [0, this.height(0, 30), 30]; const wood: number[] = [0]; const field: number[] = [0]; const idx: number[] = [];
    for (let r = 1; r <= rings; r++) {
      const t = r / rings; const R = 1750 * (t * 0.16 + t ** 3.1 * 0.84);
      for (let s = 0; s < seg; s++) { const a = (s / seg) * PI * 2; const x = mcos(a) * R; const z = 30 + msin(a) * R; const y = this.height(x, z); pos.push(x, y, z); wood.push(max(this.#wood(x, z), sm(6, 26, y) * 0.96)); field.push(this.#field(x, z)); }
    }
    for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
    for (let r = 1; r < rings; r++) for (let s = 0; s < seg; s++) { const a = 1 + (r - 1) * seg + s; const b = 1 + (r - 1) * seg + ((s + 1) % seg); idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wood', new THREE.Float32BufferAttribute(wood, 1)); g.setAttribute('field', new THREE.Float32BufferAttribute(field, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 }); this.#own.push(m); const p = positionWorld.xz;
    const big = mx_noise_float(p.mul(0.021)).mul(0.5).add(0.5); const fine = mx_noise_float(p.mul(0.9)).mul(0.5).add(0.5); const grain = mx_noise_float(p.mul(7)).mul(0.5).add(0.5);
    const near = smoothstep(90, 8, length(positionWorld.sub(cameraPosition)));
    const earth = mix(color(0xb08a5c), color(0xc9a878), fine).mul(float(0.88).add(grain.mul(0.24).mul(near)));
    const grass = mix(color(0x52662a), color(0x7d8440), fine); const forest = mix(color(0x16260f), color(0x24361a), big);
    const cover = smoothstep(this.#off ? 0.12 : 0.2, this.#off ? 0.44 : 0.52, big.add(fine.mul(0.22))); const keep = venueMask(this.#keep, this.#off ? 7 : 26);
    // Parcelles en damier irrégulier : maïs vert, chaume, terre brûlée, avec leurs sillons.
    const turn = vec2(p.x.mul(0.86).add(p.y.mul(0.5)), p.y.mul(0.86).sub(p.x.mul(0.5))); const lot = mx_cell_noise_float(vec3(turn.x.div(31), turn.y.div(23), 0)); const row = sin(turn.x.mul(2.1)).mul(0.5).add(0.5);
    const crop = mix(mix(color(0x86a03c), color(0xc2a55c), smoothstep(0.42, 0.44, lot)), color(0x8b6a44), smoothstep(0.76, 0.78, lot)).mul(row.mul(0.22).add(0.82)).mul(fine.mul(0.2).add(0.9));
    m.colorNode = mix(mix(mix(earth, grass, cover.mul(keep)), forest, attribute<'float'>('wood', 'float')), crop, smoothstep(0.42, 0.52, attribute<'float'>('field', 'float').add(fine.sub(0.5).mul(0.2)))).mul(cloudShade(p));
    // Berge : limon humide au ras de l'eau, puis sable clair.
    const base = m.colorNode as unknown as ReturnType<typeof vec3>; const y = positionWorld.y.add(fine.sub(0.5).mul(0.35)); const silt = mix(color(0x5e5138), color(0xa8946a), smoothstep(-2.42, -2.05, y)).mul(grain.mul(0.2).add(0.9)); m.colorNode = mix(silt, base, smoothstep(-2.1, -1.55, y));
    const mesh = new THREE.Mesh(g, m); mesh.name = 'LND_ground'; mesh.userData.distant = true; mesh.receiveShadow = true; return mesh;
  }
  #wood(x: number, z: number): number { return sm(0.42, 0.62, fbm(x * 0.006 + 3, z * 0.006) + sm(300, 900, hypot(x, z)) * 0.45 - (this.#out(x, z) < 45 ? 0.4 : 0)); }

  /** Rivière de Copán : courant plus vif au milieu, eau verte, reflet de la forêt et du ciel calculé sans rendu supplémentaire. */
  #river(): THREE.Mesh {
    const pos: number[] = []; const at: number[] = []; const idx: number[] = []; const n = 220; const m = 8; let run = 0; let px = this.#riverX(-1100); let pz = -1100;
    for (let i = 0; i <= n; i++) {
      const z = -1100 + (i / n) * 2200; const x = this.#riverX(z); const e = 2; const dx = this.#riverX(z + e) - this.#riverX(z - e); const l = hypot(dx, 2 * e); const nx = (2 * e) / l; const nz = -dx / l; run += hypot(x - px, z - pz); px = x; pz = z;
      for (let j = 0; j <= m; j++) { const t = (j / m) * 2 - 1; pos.push(x + nx * t * 31, -2.42, z + nz * t * 31); at.push(t, run); if (i < n && j < m) { const a = i * (m + 1) + j; idx.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshBasicNodeMaterial(); mat.name = 'MAT_river'; this.#own.push(mat); const t = uv().x; const s = uv().y; const side = t.abs(); const slow = float(1).sub(side.pow(2).mul(0.6)); const T = texture(wisps());
    // Deux trains de rides qui descendent le courant ; chacun recommence en fondu pour que les bords, plus lents, ne s'étirent pas.
    const flow = (k: number, p: number): ReturnType<typeof vec2> => { const ph = windClock.mul(0.16).add(p).fract(); const q = vec2(t.mul(31), s.sub(slow.mul(1.5).mul(ph.mul(6.25)))).mul(k); const w = ph.mul(2).sub(1).abs().oneMinus(); const a = T.sample(q).a; const b = T.sample(q.add(vec2(0.013, 0))).a; const c = T.sample(q.add(vec2(0, 0.013))).a; return vec2(b.sub(a), c.sub(a)).mul(w) as unknown as ReturnType<typeof vec2>; };
    const far = length(positionWorld.sub(cameraPosition)); const calm = smoothstep(260, 20, far).mul(0.8).add(0.2); const r2 = flow(0.055, 0).add(flow(0.055, 0.5)).add(flow(0.021, 0.25).add(flow(0.021, 0.75)).mul(1.3)).mul(calm);
    const N = vec3(r2.x.mul(0.55), 1, r2.y.mul(0.55)).normalize(); const V = cameraPosition.sub(positionWorld).normalize(); const R = V.negate().reflect(N); const up = R.y.abs(); const f = float(1).sub(N.dot(V).clamp()).pow(5).mul(0.93).add(0.04);
    const sky = mix(air.horizon, mix(air.mid, air.zenith, smoothstep(0.3, 0.95, up)), smoothstep(0.08, 0.4, up)); const crowns = T.sample(vec2(positionWorld.x.add(R.x.mul(60)).mul(0.021), up.mul(1.9))).r; const wall = mix(color(0x16280f), color(0x4a6a2c), crowns).mul(air.sun).mul(0.85); const line = crowns.mul(0.14).add(0.17);
    const mirror = mix(wall, sky, smoothstep(line, line.add(0.05), up)); const silt = T.sample(vec2(t.mul(0.4), s.mul(0.011).sub(windClock.mul(0.008)))).g; const deep = mix(color(0x2c4a38), color(0x5d7048), silt.mul(0.6).add(side.pow(3).mul(0.5))); const sunK = air.sunDir.y.mul(0.9).add(0.35);
    const glint = R.dot(air.sunDir).clamp().pow(220).mul(7).add(R.dot(air.sunDir).clamp().pow(24).mul(0.12)); const foam = smoothstep(0.74, 0.9, T.sample(vec2(t.mul(2.6), s.sub(windClock.mul(1.1)).mul(0.055))).r).mul(smoothstep(0.5, 0.74, side)).mul(0.13);
    mat.colorNode = mix(deep.mul(sunK).mul(air.sun), mirror, f.clamp()).add(air.sun.mul(glint)).add(air.sun.mul(foam)); const mesh = new THREE.Mesh(g, mat); mesh.name = 'LND_river'; mesh.userData.distant = true; mesh.userData.shade = false; return mesh;
  }

  /** Ajoute des copies d'un objet aux maillages fusionnés, un par matériau et par moitié de vallée. */
  #scatter(src: THREE.Object3D, list: readonly number[]): void {
    src.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(src); const top = box.max.y; const wide = hypot(max(-box.min.x, box.max.x), max(-box.min.z, box.max.z)); const P = new THREE.Vector3(); const Q = new THREE.Quaternion(); const S = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0); const M = new THREE.Matrix4(); const W = new THREE.Matrix4();
    for (let j = 0; j < list.length; j += 5) {
      const [x, y, z, yaw, s] = list.slice(j, j + 5); if (!this.#sight.sees(x, y + top * s, z, wide * s)) continue;
      M.compose(P.set(x, y, z), Q.setFromAxisAngle(Y, yaw), S.setScalar(s)); const v = 0.72 + hash(x, z) * 0.28;
      src.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) this.#part(m.material as THREE.Material, z < 0 ? 'n' : 's', false).add(m.geometry, W.multiplyMatrices(M, m.matrixWorld), null, v, v * 0.985, v * 0.95); });
    }
  }
  #part(m: THREE.Material, zone: string, cast: boolean): Merger { const k = `${m.uuid}${zone}${cast}`; let e = this.#parts.get(k); if (!e) this.#parts.set(k, (e = { m, cast, g: new Merger() })); return e.g; }
  #merge(): void {
    const leaves = new Map<THREE.Material, THREE.Material>();
    for (const { m, cast, g } of this.#parts.values()) {
      if (g.empty) continue; let mat = m;
      if (/leaves/.test(m.name)) {
        // Feuillage : léger balancement calculé par la carte graphique.
        const c = m as THREE.MeshStandardMaterial; let k = leaves.get(m) as THREE.MeshStandardNodeMaterial | undefined;
        if (!k) { k = new THREE.MeshStandardNodeMaterial({ map: c.map, color: c.color, roughness: 1, alphaTest: c.alphaTest, side: c.side, vertexColors: c.vertexColors }); const p = positionGeometry; k.positionNode = p.add(vec3(sin(time.mul(1.1).add(p.x.mul(0.3))), 0, sin(time.mul(0.9).add(p.z.mul(0.3)))).mul(p.y.clamp(0, 14)).mul(0.006)); this.#own.push(k); leaves.set(m, k); }
        mat = k;
      }
      const o = new THREE.Mesh(g.build(), mat); o.name = `LND_${m.name}`; o.castShadow = cast; o.receiveShadow = cast; o.userData.distant = !cast; this.group.add(o);
    }
    this.#parts.clear();
  }
  readonly #own: THREE.Material[] = [];

  #plant(props: THREE.Object3D | null, k: number, venue: Venue): void {
    const get = (n: string): THREE.Object3D | null => props?.getObjectByName(n) ?? null;
    const lists = new Map<string, number[]>(); const put = (n: string, x: number, z: number, s: number, yaw = this.#rnd() * 6.283): void => { let l = lists.get(n); if (!l) lists.set(n, (l = [])); l.push(x, this.height(x, z) - 0.06, z, yaw, s); };
    const wet = (x: number, z: number): boolean => Math.abs(x - this.#riverX(z)) < 27;
    // Quartiers : maisons groupées autour de cours, cuisines, greniers, potagers (RELIEF et nombre ROUGE).
    const homes: [number, number][] = []; const groups = Math.round((venue === 'copan' ? 95 : 16) * (0.5 + k * 0.5));
    // Au village, un hameau ferme l'axe du jeu, au nord comme au sud.
    if (venue === 'village') for (const [x, z, n] of [[-10.5, -66, 'a'], [9.5, -71, 'b'], [-2, -84, 'c'], [21, -84, 'a'], [-24, -80, 'b'], [-9, 58, 'b'], [11, 63, 'a'], [1, 77, 'c']] as [number, number, string][]) { put(`PRP_house_${n}_LOD0`, x, z, 1, (z < 0 ? 0 : PI) + (this.#rnd() - 0.5) * 0.5); homes.push([x, z]); if (n === 'b') put('PRP_granary_LOD0', x + 7, z - 2, 1); this.#tree('flor', x + 6.5, z + 5 * -msin(z), 0.9); }
    for (let g = 0, t = 0; g < groups && t < groups * 30; t++) {
      const a = this.#rnd() * 6.283; const R = (venue === 'copan' ? 120 : 34) + this.#rnd() ** 1.6 * (venue === 'copan' ? 460 : 190); const x = mcos(a) * R; const z = 30 * (venue === 'copan' ? 1 : 0) + msin(a) * R * (venue === 'copan' ? 1.5 : 1); const d = this.#out(x, z);
      if (d < 13 || wet(x, z) || (!this.#off && cleared(x, z)) || homes.some(([hx, hz]) => hypot(hx - x, hz - z) < 21)) continue; homes.push([x, z]); g++;
      const n = 2 + floor(this.#rnd() * 3); const turn = this.#rnd() * 6.283; const near = d < 75 && this.#near;
      // Fumée des cuisines : quelques colonnes fines au-dessus des hameaux.
      if (g % 4 === 0 && this.#hearths.length < (this.#low ? 5 : 12) && this.#sight.sees(x, this.height(x, z) + 16, z, 4)) this.#hearths.push({ x, y: this.height(x, z) + 2, z, size: 9, smoke: 0.9 });
      for (let i = 0; i < n; i++) { const b = turn + (i / n) * 6.283; const hx = x + mcos(b) * 7.2; const hz = z + msin(b) * 7.2; put(`PRP_house_${'abc'[floor(this.#rnd() * 3)]}_LOD${near ? 0 : 1}`, hx, hz, 0.92 + this.#rnd() * 0.16, -b - PI / 2); }
      if (this.#rnd() < 0.5) put(`PRP_granary_LOD${near ? 0 : 1}`, x + mcos(turn + 0.8) * 11, z + msin(turn + 0.8) * 11, 1);
      const yard: Plant[] = ['coyol', 'amate', 'flor', 'corozo', 'cacao', 'flor', 'cacao', 'guanacaste'];
      for (let i = 0; i < 4; i++) { const b = turn + 0.5 + i * 1.6 + this.#rnd() * 0.5; const q = 12 + this.#rnd() * 5; const tx = x + mcos(b) * q; const tz = z + msin(b) * q; const clear = venue === 'village' && Math.abs(tz) < 95 && Math.abs(tx) < 13 + Math.abs(tz) * 0.16; if (clear) this.#tree('cacao', tx, tz, 0.9 + this.#rnd() * 0.3); else this.#tree(yard[floor(this.#rnd() * yard.length)], x + mcos(b) * q, z + msin(b) * q, 0.75 + this.#rnd() * 0.35); }
      if (this.#rnd() < 0.62 * k + 0.1) { const c = turn + 1.6; const cx = x + mcos(c) * 17; const cz = z + msin(c) * 17; for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) if ((this.#near || (i + j) % 3 === 0) && this.#out(cx + i * 1.3, cz + j * 1.1) > 3) this.#tree('milpa', cx + i * 1.3 + this.#rnd() * 0.3, cz + j * 1.1, 0.85 + this.#rnd() * 0.3); }
    }
    if (venue === 'village') this.#village(k, homes); this.#shores(k, homes);
    // Feux des essarts, sur les premières pentes des deux côtés du jeu : des colonnes pâles qu'on lit depuis le terrain (ROUGE).
    if (!this.#low) for (const [x, z] of [[-48, -338], [96, -352], [-150, -310], [-92, 384], [52, 396], [150, 350]]) this.#hearths.push({ x, y: this.height(x, z) + 3, z, size: 13, smoke: 0.55 });
    // Grands arbres au dos des talus : leurs couronnes ferment les coins de l'image sans passer au-dessus de l'allée.
    if (venue === 'village') for (const [n, x, z, s, a] of [['guanacaste', -25, -16, 0.84, 1], ['amate', 26, -19, 1, 2.6], ['caoba', -25, 17, 0.8, 4], ['guanacaste', 27, 17, 0.72, 5.2]] as [Plant, number, number, number, number][]) this.#near2.push([n, x, this.height(x, z) - 0.12, z, s, a, grain(x, z)]);
    // Dans l'axe du jeu, rien de haut avant le hameau du fond.
    const axis = (x: number, z: number): boolean => venue === 'village' && Math.abs(z) < 135 && Math.abs(x) < 15 + Math.abs(z) * 0.2;
    const free = (x: number, z: number, r: number): boolean => !wet(x, z) && !homes.some(([hx, hz]) => hypot(hx - x, hz - z) < r);
    // Lisières : arbres serrés par bosquets autour de la zone bâtie, sous-bois à leurs pieds.
    const set: [number, number][] = []; const all = venue === 'copan' ? 1150 : 480;
    for (let i = 0, t = 0; i < all * (0.35 + k * 0.65) && t < 16000; t++) {
      const a = this.#rnd() * 6.283; const R = this.#rnd() * (venue === 'copan' ? 380 : 230) + 26; const x = mcos(a) * R; const z = msin(a) * R * 1.3 + 20; const d = this.#out(x, z); if (d < 9 || d > 190 || (!this.#off && cleared(x, z)) || axis(x, z) || !free(x, z, 16) || fbm(x * 0.021 + 5, z * 0.021) < 0.37 + this.#rnd() * 0.14 - sm(40, 150, d) * 0.12 || set.some(([p, q]) => hypot(p - x, q - z) < 6.5)) continue; i++; set.push([x, z]);
      const u = this.#rnd(); const kind: Plant = u < 0.05 && d > 26 ? 'ceiba' : u < 0.33 ? 'amate' : u < 0.57 ? 'caoba' : u < 0.7 ? 'guanacaste' : u < 0.86 ? 'corozo' : u < 0.95 ? 'coyol' : 'flor'; this.#tree(kind, x, z, 0.7 + this.#rnd() * 0.45);
      if (d < 110) for (let j = 0; j < 3; j++) { const b = this.#rnd() * 6.283; const q = 2 + this.#rnd() * 4.5; this.#tree((['mata', 'carbon', 'malanga', 'helecho', 'mata'] as const)[floor(this.#rnd() * 5)], x + mcos(b) * q, z + msin(b) * q, 0.8 + this.#rnd() * 0.8); }
    }
    const low: Plant[] = ['carbon', 'zacate', 'espiga', 'zacate', 'espiga', 'helecho', 'zacate'];
    for (let i = 0, t = 0; i < 900 * k && t < 9000; t++) { const a = this.#rnd() * 6.283; const R = 20 + this.#rnd() * (venue === 'copan' ? 290 : 95); const x = mcos(a) * R; const z = msin(a) * R * 1.3 + 10; const d = this.#out(x, z); if (d < 1.5 || d > 75 || !free(x, z, 9)) continue; i++; this.#tree(low[floor(this.#rnd() * low.length)], x, z, 0.8 + this.#rnd() * 0.6); }
    for (const [n, l] of lists) { const src = get(n); if (src) this.#scatter(src, l); }
  }

  /** Premier plan du village : deux milpas de part et d'autre de l'axe, jardin de cour, cacaoyers à l'ombre, herbe et fleurs au pied des talus (ROUGE). */
  #village(k: number, homes: readonly [number, number][]): void {
    const R = (a: number, b: number): number => a + this.#rnd() * (b - a); const clear = (x: number, z: number): boolean => !homes.some(([a, b]) => hypot(a - x, b - z) < 11.5); const put = (n: Plant, x: number, z: number, s: number): void => { if (clear(x, z)) this.#tree(n, x, z, s); };
    // Milpas : poquets en lignes, haricots et courges au pied, comme aujourd'hui encore.
    for (const [x0, z0, nx, nz] of [[-25, -47, 10, 13], [13.5, -52, 11, 11], [15, 33, 9, 9], [-34, 30, 9, 10]]) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (this.#rnd() > k * 0.5 + 0.5) continue; const x = x0 + i * 1.15 + R(-0.2, 0.2); const z = z0 + j * 1.2 + R(-0.2, 0.2); put('milpa', x, z, R(0.82, 1.12)); if (this.#rnd() < 0.12 * k) put('malanga', x + 0.5, z + 0.5, R(0.4, 0.6)); }
    // Bordures fleuries, à portée de vue des joueurs mais hors de l'aire de jeu.
    const beds: [Plant, number, number][] = [['cempasuchil', 0.9, 1.3], ['zacate', 0.8, 1.3], ['pasto', 0.9, 1.3], ['espiga', 0.6, 0.95], ['pasto', 0.9, 1.3], ['helecho', 0.6, 0.9], ['cempasuchil', 0.8, 1.2]];
    for (const s of [-1, 1]) { for (let i = 0; i < 150 * k; i++) { const e = this.#rnd() < 0.5 ? -1 : 1; const x = e * R(8.5, 24); const z = s * R(23.6, 31); const [n, a, b] = beds[floor(this.#rnd() * beds.length)]; put(n, x, z, R(a, b)); } for (let i = 0; i < 7; i++) put(i % 2 ? 'heliconia' : 'maguey', s * R(9.5, 23), (i % 3 ? -1 : 1) * R(24.5, 31), R(0.8, 1.15)); }
    // Herbe rase en nappes, sauf sur les sentiers battus. Une touffe sur deux est ramenée au bout des talus, devant les caméras, par un tirage à part : le reste de la vallée garde sa place.
    let own = 91; const Q = (p: number, q: number): number => { own = (own * 16807) % 2147483647; return p + (own / 2147483647) * (q - p); }; const worn = (x: number, z: number, m: number): boolean => Math.abs(x) < m + noise(z * 0.1, 3) * 2;
    for (let i = 0, t = 0; i < 2900 * k && t < 12000; t++) {
      const a = R(0, 6.283); const q = 22 + 62 * this.#rnd() ** 0.8; let x = mcos(a) * q; let z = msin(a) * q; if (this.#out(x, z) < 0.6 || worn(x, z, 3.4) || noise(x * 0.09, z * 0.09) < 0.4 || !clear(x, z)) continue; i++;
      if (i % 2) for (let n = 0; n < 6; n++) { const u = Q(-26, 26); const v = Q(23.4, 37) * (Q(0, 1) < 0.5 ? -1 : 1); if (worn(u, v, 2.2) || noise(u * 0.09, v * 0.09) < 0.3 || !clear(u, v)) continue; x = u; z = v; break; }
      this.#tree(this.#rnd() < 0.86 ? 'pasto' : this.#rnd() < 0.6 ? 'zacate' : 'cempasuchil', x, z, R(0.85, 1.35));
    }
    for (const [x, z] of [[-31, -20], [-34, -14], [-29, -9], [-35, -5], [-30, 1], [-36, 6]]) put('cacao', x, z, R(0.95, 1.25));
    // Vergers étagés des deux côtés, jusqu'à la lisière : cacaoyers devant, fleurs et palmes derrière ; l'axe du jeu reste libre.
    let far = 23; const V = (p: number, q: number): number => { far = (far * 16807) % 2147483647; return p + (far / 2147483647) * (q - p); };
    for (let i = 0, t = 0; i < 64 * (0.4 + k * 0.6) && t < 900; t++) { const v = V(0, 1); const z = (i % 2 ? 1 : -1) * (32 + v * 56); const x = (V(0, 1) < 0.5 ? -1 : 1) * (14 + v * 5 + V(0, 23)); if (!clear(x, z) || Math.abs(x - this.#riverX(z)) < 30) continue; i++; const n: Plant = v < 0.45 ? (V(0, 1) < 0.8 ? 'cacao' : 'mata') : V(0, 1) < 0.5 ? 'cacao' : V(0, 1) < 0.5 ? 'flor' : 'coyol'; this.#near2.push([n, x, this.height(x, z) - 0.12, z, V(0.85, 1.2) + v * 0.25, V(0, 6.28), grain(x, z)]); }
    this.#spots.push([-17, -26], [16, -27], [-14, 27], [19, -45], [-30, -8]);
  }
  /** Rives : joncs, balisiers, colocases et arbres penchés sur l'eau. */
  #shores(k: number, homes: readonly [number, number][]): void {
    const kinds: Plant[] = ['espiga', 'heliconia', 'malanga', 'espiga', 'pasto', 'mata', 'zacate', 'carbon', 'pasto', 'espiga']; const near = this.#off ? 210 : 330;
    for (let i = 0, t = 0; i < 1150 * k && t < 7000; t++) { const z = (this.#rnd() * 2 - 1) * near; const s = this.#rnd() < 0.5 ? -1 : 1; const w = 21.5 + this.#rnd() ** 1.6 * 17; const x = this.#riverX(z) + s * w; const y = this.height(x, z); if (y < -2.3 || this.#out(x, z) < 4 || homes.some(([a, b]) => hypot(a - x, b - z) < 11)) continue; i++; this.#tree(kinds[floor(this.#rnd() * kinds.length)], x, z, 0.8 + this.#rnd() * 0.7); if (this.#rnd() < 0.09) this.#tree(this.#rnd() < 0.6 ? 'amate' : 'corozo', x + s * 6, z, 0.7 + this.#rnd() * 0.4); }
  }
  readonly #spots: [number, number][] = [];

  /** Relief déjà franchi dans chaque direction, vu de 17 m de haut : un arbre plus bas que cette ligne ne se verrait d'aucune caméra. */
  #skyline(): (x: number, top: number, z: number) => boolean {
    const A = 240; const R = 80; const D = 20; const l = new Float32Array(A * R).fill(-1); for (let a = 0; a < A; a++) for (let i = 8; i < R; i++) { const r = i * D; const b = (a / A) * 2 * PI; l[a * R + i] = max(l[a * R + i - 1], (this.height(mcos(b) * r, msin(b) * r) - 17) / r); }
    return (x, top, z) => { const r = hypot(x, z); const i = min(R - 1, max(0, floor(r / D) - 3)); const a = Math.round(((Math.atan2(z, x) / (2 * PI) + 1) % 1) * A); let h = 9; for (let k = -2; k <= 2; k++) h = min(h, l[((a + k + A) % A) * R + i]); return (top - 17) / r > h - 0.012; };
  }

  /** Canopée des pentes, jusqu'à l'horizon : arbres seuls puis bosquets, semés sur une grille brouillée pour couvrir sans trou. */
  #canopy(gap: number): void {
    const wet = (x: number, z: number): number => Math.abs(x - this.#riverX(z)); const seen = this.#skyline(); const add = (k: FarPlant, x: number, z: number, s: number, sink: number): void => { if (this.#off === 0 && cleared(x, z)) return; if (this.#field(x, z) > 0.4 || !seen(x, this.height(x, z) - sink + 24 * s, z)) return; this.#woods.push([k, x, this.height(x, z) - sink, z, s, this.#rnd() * 6.283, grain(x, z)]); };
    const sow = (r0: number, r1: number, step: number, put: (x: number, z: number, y: number, r: number) => void): void => { const n = Math.ceil(r1 / step); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = (i + (j % 2) * 0.5 + (this.#rnd() - 0.5) * 0.8) * step; const z = 30 + (j + (this.#rnd() - 0.5) * 0.8) * step; const r = hypot(x, z - 30); if (r < r0 || r > r1) continue; const y = this.height(x, z); const w = y > 5 ? 999 : wet(x, z); if (w < 24) continue; if (this.#rnd() > max(this.#wood(x, z), sm(10, 34, y), w < 64 ? 0.9 : 0)) continue; put(x, z, y, r); } };
    const pick = (y: number): FarPlant => { const u = this.#rnd(); if (this.#rnd() < sm(70, 190, y) * 0.75) return 'pino'; return u < 0.045 ? 'ceiba' : u < 0.36 ? 'amate' : u < 0.7 ? 'caoba' : u < 0.82 ? 'guanacaste' : u < 0.95 ? 'corozo' : 'coyol'; };
    sow(150, 780, 9.6 * gap, (x, z, y) => { if (this.#out(x, z) < 190 && y < 12) return; add(pick(y), x, z, (this.#rnd() < 0.07 ? 1.25 + this.#rnd() * 0.35 : 0.6 + this.#rnd() * 0.5) * gap ** 0.8, y > 14 ? 3.2 : 0.8); });
    // Sous les pins, des feuillus bas ferment les trouées.
    sow(200, 780, 11.5 * gap, (x, z, y) => { if (y > 30) add(this.#rnd() < 0.6 ? 'amate' : 'caoba', x, z, (0.5 + this.#rnd() * 0.3) * gap ** 0.8, 3.4); });
    // Plus loin, un panneau porte tout un bosquet ; des pins isolés percent les crêtes.
    sow(740, 1520, 23 * gap, (x, z, y) => add(this.#rnd() < sm(90, 190, y) * 0.55 ? 'pino' : 'bosque', x, z, (0.8 + this.#rnd() * 0.4) * gap ** 0.85, 5));
    sow(760, 1500, 21 * gap, (x, z, y) => { if (y > 60) add(this.#rnd() < 0.7 ? 'pino' : 'ceiba', x, z, 0.8 + this.#rnd() * 0.5, 2); });
  }

  /** Arbres de la Grande Place, en fosses de terre bordées de stuc : la ceiba est l'arbre du centre du monde. Leur emplacement est ROUGE. */
  #plaza(solids: readonly THREE.Object3D[]): void {
    const ray = new THREE.Raycaster(); const rim = new THREE.MeshStandardNodeMaterial({ color: 0xcdbb98, roughness: 0.95 }); const soil = new THREE.MeshStandardNodeMaterial({ color: 0x5a4530, roughness: 1 }); this.#own.push(rim, soil);
    this.#spots.push([-21, -92], [18, -73]);
    for (const [k, x, z, s, r] of [['ceiba', -21, -96, 0.86, 4.6], ['flor', 17.5, -74, 1.15, 1.5], ['flor', 24, -118, 1.3, 1.6], ['amate', 41, -168, 0.9, 2.4], ['guanacaste', 27, -104, 0.8, 3.2], ['ceiba', 30, -262, 1, 0], ['ceiba', -44, -256, 0.95, 0]] as [Plant, number, number, number, number][]) {
      let y = this.height(x, z) - 0.15; if (r) { ray.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)); y = ray.intersectObjects([...solids], true)[0]?.point.y ?? 0; if (y > 3) continue; }
      this.#tree(k, x, z, s, y - 0.05); if (!r) continue;
      const wall = new THREE.Mesh(new THREE.LatheGeometry([[r - 0.05, 0.1], [r, 0.36], [r + 0.08, 0.4], [r + 0.34, 0.4], [r + 0.42, 0.34], [r + 0.46, -0.1]].map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 40), rim); const earth = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-PI / 2), soil); wall.position.set(x, y, z); earth.position.set(x, y + 0.16, z); for (const o of [wall, earth]) { o.name = 'LND_pit'; o.userData.distant = true; o.receiveShadow = true; this.group.add(o); }
      for (let i = 0; i < r * 7; i++) { const a = this.#rnd() * 6.283; const q = r * (0.45 + this.#rnd() * 0.45); this.#tree((['helecho', 'cempasuchil', 'malanga', 'zacate', 'cempasuchil'] as const)[i % 5], x + mcos(a) * q, z + msin(a) * q, 0.8 + this.#rnd() * 0.4, y + 0.14); }
    }
  }

  /** Abords du terrain : dais royal à l'est, tambours, torches et encensoirs (emplacements ROUGE). Renvoie les foyers. */
  #court(props: THREE.Object3D | null): Hearth[] {
    const fires: Hearth[] = []; const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0);
    const place = (n: string, x: number, z: number, s = 1, yaw = 0, y = this.#floor(x, z)): number => {
      const src = props?.getObjectByName(n); if (!src) return y; src.updateMatrixWorld(true); const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(s, s, s)); const w = new THREE.Matrix4();
      src.traverse((c) => { const o = c as THREE.Mesh; if (o.isMesh) this.#part(o.material as THREE.Material, '', true).add(o.geometry, w.multiplyMatrices(m, o.matrixWorld)); }); return y;
    };
    place('PRP_canopy_LOD0', SLOPE_X + 1.5, 0, 1, -PI / 2, WALL_Y);
    for (const z of [-2.05, 2.05]) { const y = place('PRP_incense_burner_LOD0', SLOPE_X + 0.55, z, 0.9, 0, WALL_Y); fires.push({ x: SLOPE_X + 0.55, y: y + 0.52, z, size: 0.5, smoke: 1 }); }
    for (const x of [-4.9, -3.4, -1.9]) place('PRP_drum_LOD0', x, 23.4);
    for (const s of [-1, 1]) {
      const y = place('PRP_incense_burner_LOD0', s * 6.6, 20.9, 1.15); fires.push({ x: s * 6.6, y: y + 0.66, z: 20.9, size: 0.55, smoke: 1 });
      const t = place('PRP_torch_LOD0', s * 7.4, 20.9); fires.push({ x: s * 7.4, y: t + 2.08, z: 20.9, size: 1, smoke: 0.35 });
    }
    return fires;
  }

  /** Retire tout de suite, libère plus tard : un programme supprimé pendant sa préparation est une erreur en WebGL 2. */
  dispose(): void {
    this.#gone = true; this.#flora?.dispose(); this.group.removeFromParent(); lamps(this.#fire, null);
    setTimeout(() => { this.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); } }); for (const m of this.#own) m.dispose(); this.#fire.dispose(); this.#life.dispose(); }, 20000);
  }
}

/** 0 dans la zone bâtie (terre battue), 1 dehors. */
function venueMask(k: typeof CITY, edge: number): ReturnType<typeof float> {
  const dx = float(k.x0).sub(positionWorld.x).max(positionWorld.x.sub(k.x1)); const dz = float(k.z0).sub(positionWorld.z).max(positionWorld.z.sub(k.z1)); return float(smoothstep(edge > 10 ? -6 : 0.5, edge, dx.max(dz)));
}
