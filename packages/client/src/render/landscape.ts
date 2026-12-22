import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, float, length, mix, mx_noise_float, positionGeometry, positionWorld, sin, smoothstep, time, vec3 } from 'three/tsl';
import { ALLEY_X, ALLEY_Z, LIP_Y, SLOPE_X, TOP_Y, WALL_Y } from '@pitz/game-core';
import type { QualityPreset, Venue } from '../app/contracts.ts';
import { Fire, type Hearth } from './fx-fire.ts';
import { Life } from './fx-life.ts';
import { Merger, reindexed } from './fx-geometry.ts';
import { Sight } from './fx-sight.ts';

/** Emprise des bâtiments modélisés : la vallée commence autour. */
const CITY = { x0: -118, x1: 106, z0: -230, z1: 290 };
const VILLAGE = { x0: -27, x1: 27, z0: -27, z1: 27 };
const DENSITY: Record<QualityPreset, number> = { low: 0.1, medium: 0.6, high: 1 };
/** Arbres lointains tirés au sort avant d'écarter ceux que le relief cache. */
const FOREST: Record<QualityPreset, number> = { low: 4200, medium: 17000, high: 26000 };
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
    let sight = sights.get(venue); if (!sight) sights.set(venue, (sight = new Sight(solids, (x, z) => this.height(x, z)))); this.#sight = sight;
    this.group.add(this.#ground(this.#low ? 0.6 : 1), this.#river());
    this.#plant(props, DENSITY[quality], venue, FOREST[quality]);
    if (venue === 'copan') this.#hearths.push(...this.#court(props));
    this.#fire = new Fire(this.#hearths); this.#life = new Life({ low: 0, medium: 160, high: 260 }[quality], this.#low ? 0 : 24); this.group.add(this.#fire.mesh, this.#life.group);
    this.#merge();
    if (venue === 'village') this.group.add(this.#banks());
    this.group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  }
  get sight(): Sight { return this.#sight; }

  #rnd(): number { this.#seed = (this.#seed * 16807) % 2147483647; return this.#seed / 2147483647; }
  /** Distance au bord de la zone bâtie, négative dedans. */
  #out(x: number, z: number): number { const k = this.#keep; const dx = max(k.x0 - x, x - k.x1); const dz = max(k.z0 - z, z - k.z1); return max(dx, dz) < 0 ? max(dx, dz) : hypot(max(0, dx), max(0, dz)); }
  /** Axe de la rivière : elle vient du nord-est et tourne vers le sud-ouest. */
  #riverX(z: number): number { return 215 - this.#off + msin(z * 0.006 + this.#off) * 42 + sm(120, 700, z) * -430 + sm(-200, -900, z) * 260; }
  height(x: number, z: number): number {
    const d = this.#out(x, z); const r = hypot(x, (z - 30) * 1.25);
    const roll = (fbm(x * 0.012, z * 0.012) - 0.45) * 5 * sm(4, 140, d);
    const hill = sm(420, 1350, r + fbm(x * 0.0022, z * 0.0022) * 520 - 200); const ridge = 0.45 + fbm(x * 0.0035 + 9, z * 0.0035) * 1.05;
    const river = 1 - sm(14, 62, Math.abs(x - this.#riverX(z)) * 0.86);
    return -0.32 + roll * (1 - river) + hill * ridge * 250 - river * 3.4 * sm(0, 30, d);
  }

  #ground(k: number): THREE.Mesh {
    const seg = Math.round(168 * k); const rings = Math.round(92 * k); const pos: number[] = [0, this.height(0, 30), 30]; const wood: number[] = [0]; const idx: number[] = [];
    for (let r = 1; r <= rings; r++) {
      const t = r / rings; const R = 1750 * (t * 0.16 + t ** 3.1 * 0.84);
      for (let s = 0; s < seg; s++) { const a = (s / seg) * PI * 2; const x = mcos(a) * R; const z = 30 + msin(a) * R; const y = this.height(x, z); pos.push(x, y, z); wood.push(max(this.#wood(x, z), sm(14, 70, y) * 0.92)); }
    }
    for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
    for (let r = 1; r < rings; r++) for (let s = 0; s < seg; s++) { const a = 1 + (r - 1) * seg + s; const b = 1 + (r - 1) * seg + ((s + 1) % seg); idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wood', new THREE.Float32BufferAttribute(wood, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 }); this.#own.push(m); const p = positionWorld.xz;
    const big = mx_noise_float(p.mul(0.021)).mul(0.5).add(0.5); const fine = mx_noise_float(p.mul(0.9)).mul(0.5).add(0.5); const grain = mx_noise_float(p.mul(7)).mul(0.5).add(0.5);
    const near = smoothstep(90, 8, length(positionWorld.sub(cameraPosition)));
    const earth = mix(color(0xb08a5c), color(0xc9a878), fine).mul(float(0.88).add(grain.mul(0.24).mul(near)));
    const grass = mix(color(0x75793a), color(0x9a9048), fine); const forest = mix(color(0x2a3d20), color(0x3f5029), big);
    const cover = smoothstep(0.38, 0.66, big.add(fine.mul(0.22))); const keep = venueMask(this.#keep);
    m.colorNode = mix(mix(earth, grass, cover.mul(keep)), forest, attribute<'float'>('wood', 'float'));
    const full = new THREE.Mesh(g, m); const mesh = new THREE.Mesh(reindexed(g, this.#sight.visible(full)), m); mesh.name = 'LND_ground'; mesh.userData.distant = true; mesh.receiveShadow = true; return mesh;
  }
  #wood(x: number, z: number): number { return sm(0.42, 0.62, fbm(x * 0.006 + 3, z * 0.006) + sm(300, 900, hypot(x, z)) * 0.45 - (this.#out(x, z) < 45 ? 0.4 : 0)); }

  #river(): THREE.Mesh {
    const pos: number[] = []; const idx: number[] = []; const n = 120;
    for (let i = 0; i <= n; i++) { const z = -950 + (i / n) * 1900; const x = this.#riverX(z); const w = 17; pos.push(x - w, -2.5, z, x + w, -2.5, z); if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.12 }); this.#own.push(m); m.colorNode = mix(color(0x3f5a4a), color(0x587060), mx_noise_float(vec3(positionWorld.x.mul(0.2), positionWorld.z.mul(0.05).sub(time.mul(0.25)), 0)));
    return new THREE.Mesh(g, m);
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

  /** Forêt : une instance par arbre, sans teinte ni ombre propre. */
  #trees(geo: THREE.BufferGeometry, mat: THREE.Material, list: readonly number[]): void {
    const n = list.length / 5; if (!n) { return; } const M = new THREE.Matrix4(); const P = new THREE.Vector3(); const Q = new THREE.Quaternion(); const S = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0); const T = new THREE.Color();
    const im = new THREE.InstancedMesh(geo.clone(), mat, n); im.name = 'LND_forest'; im.userData.distant = true;
    for (let i = 0; i < n; i++) { const j = i * 5; const h = hash(list[j], list[j + 2]); P.set(list[j], list[j + 1], list[j + 2]); Q.setFromAxisAngle(Y, list[j + 3]); S.set(list[j + 4], list[j + 4] * (0.85 + h * 0.4), list[j + 4]); im.setMatrixAt(i, M.compose(P, Q, S)); const v = 0.7 + h * 0.55; im.setColorAt(i, T.setRGB(v * (0.96 + h * 0.14), v, v * 0.9)); }
    im.computeBoundingSphere(); this.group.add(im);
  }

  #plant(props: THREE.Object3D | null, k: number, venue: Venue, total: number): void {
    const get = (n: string): THREE.Object3D | null => props?.getObjectByName(n) ?? null;
    const lists = new Map<string, number[]>(); const put = (n: string, x: number, z: number, s: number, yaw = this.#rnd() * 6.283): void => { let l = lists.get(n); if (!l) lists.set(n, (l = [])); l.push(x, this.height(x, z) - 0.06, z, yaw, s); };
    const wet = (x: number, z: number): boolean => Math.abs(x - this.#riverX(z)) < 27;
    // Quartiers : maisons groupées autour de cours, cuisines, greniers, potagers (RELIEF et nombre ROUGE).
    const homes: [number, number][] = []; const groups = Math.round((venue === 'copan' ? 95 : 16) * (0.5 + k * 0.5));
    for (let g = 0, t = 0; g < groups && t < groups * 30; t++) {
      const a = this.#rnd() * 6.283; const R = (venue === 'copan' ? 120 : 34) + this.#rnd() ** 1.6 * (venue === 'copan' ? 460 : 190); const x = mcos(a) * R; const z = 30 * (venue === 'copan' ? 1 : 0) + msin(a) * R * (venue === 'copan' ? 1.5 : 1); const d = this.#out(x, z);
      if (d < 13 || wet(x, z) || homes.some(([hx, hz]) => hypot(hx - x, hz - z) < 21)) continue; homes.push([x, z]); g++;
      const n = 2 + floor(this.#rnd() * 3); const turn = this.#rnd() * 6.283; const near = d < 75 && this.#near;
      // Fumée des cuisines : quelques colonnes fines au-dessus des hameaux.
      if (g % 4 === 0 && this.#hearths.length < (this.#low ? 5 : 12) && this.#sight.sees(x, this.height(x, z) + 16, z, 4)) this.#hearths.push({ x, y: this.height(x, z) + 2, z, size: 9, smoke: 0.9 });
      for (let i = 0; i < n; i++) { const b = turn + (i / n) * 6.283; const hx = x + mcos(b) * 7.2; const hz = z + msin(b) * 7.2; put(`PRP_house_${'abc'[floor(this.#rnd() * 3)]}_LOD${near ? 0 : 1}`, hx, hz, 0.92 + this.#rnd() * 0.16, -b - PI / 2); }
      if (this.#rnd() < 0.5) put(`PRP_granary_LOD${near ? 0 : 1}`, x + mcos(turn + 0.8) * 11, z + msin(turn + 0.8) * 11, 1);
      put(this.#rnd() < 0.5 ? 'PRP_tree_palm_LOD1' : 'PRP_tree_broadleaf_LOD1', x + mcos(turn + 2.4) * 12, z + msin(turn + 2.4) * 12, 0.8 + this.#rnd() * 0.5);
      if (this.#rnd() < 0.62 * k + 0.1) { const c = turn + 1.6; const cx = x + mcos(c) * 17; const cz = z + msin(c) * 17; for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) if ((this.#near || (i + j) % 3 === 0) && this.#out(cx + i * 1.3, cz + j * 1.1) > 3) put(`PRP_maize_LOD${near && d < 18 ? 0 : 1}`, cx + i * 1.3 + this.#rnd() * 0.3, cz + j * 1.1, 0.85 + this.#rnd() * 0.3); }
    }
    const free = (x: number, z: number, r: number): boolean => !wet(x, z) && !homes.some(([hx, hz]) => hypot(hx - x, hz - z) < r);
    for (let i = 0, t = 0; i < 260 * k && t < 4000; t++) { const a = this.#rnd() * 6.283; const R = this.#rnd() * 330 + 30; const x = mcos(a) * R; const z = msin(a) * R * 1.3 + 20; const d = this.#out(x, z); if (d < 7 || d > 170 || !free(x, z, 14)) continue; i++; const u = this.#rnd(); const s = 0.75 + this.#rnd() * 0.7; put(u < 0.1 && d > 20 ? 'PRP_tree_ceiba_LOD1' : u < 0.62 ? `PRP_tree_broadleaf_LOD${d < 45 && this.#near ? 0 : 1}` : u < 0.85 ? 'PRP_tree_pine_LOD1' : 'PRP_tree_palm_LOD1', x, z, s); }
    for (let i = 0, t = 0; i < 420 * k && t < 5000; t++) { const a = this.#rnd() * 6.283; const R = 20 + this.#rnd() * (venue === 'copan' ? 270 : 90); const x = mcos(a) * R; const z = msin(a) * R * 1.3 + 10; const d = this.#out(x, z); if (d < 1.5 || d > 70 || !free(x, z, 9)) continue; i++; put(this.#rnd() < 0.35 ? `PRP_bush_LOD${this.#low ? 1 : 0}` : `PRP_grass_LOD${this.#low ? 1 : 0}`, x, z, 0.7 + this.#rnd() * 0.8); }
    for (const [n, l] of lists) { const src = get(n); if (src) this.#scatter(src, l); }
    // Forêt lointaine : volumes très simples, teintés et noyés dans la brume. Les arbres cachés par le relief
    // ou les bâtiments sont écartés ; le reste est découpé en secteurs pour le tri par la caméra.
    const geos = [crown(0, this.#low ? 1 : 2), crown(1, 1), cone(), crown(2, 0)]; const far: number[][] = Array.from({ length: geos.length * SECTORS }, () => []);
    for (let i = 0, t = 0; i < total && t < total * 5; t++) {
      const a = this.#rnd() * 6.283; const R = 230 + this.#rnd() ** 0.8 * 1250; const x = mcos(a) * R; const z = 30 + msin(a) * R; const d = this.#out(x, z); const y = this.height(x, z);
      if (d < 90 || this.#rnd() > max(this.#wood(x, z), sm(14, 70, y)) || wet(x, z)) continue; i++;
      const pine = y > 60 && this.#rnd() < 0.45; const s = (R < 600 ? 1 : 1.5) * (this.#low ? 1.35 : 1) * (0.75 + this.#rnd() * 0.7); if (!this.#sight.sees(x, y + 11 * s, z, 4 * s)) continue;
      far[(pine ? 2 : R < 330 ? 0 : R < 620 ? 1 : 3) * SECTORS + floor((a / 6.2832) * SECTORS)].push(x, y, z, a * 7, s);
    }
    const leaf = new THREE.MeshStandardNodeMaterial({ roughness: 1, color: 0x55692f, vertexColors: true }); const needle = new THREE.MeshStandardNodeMaterial({ roughness: 1, color: 0x3d5631, vertexColors: true }); this.#own.push(leaf, needle);
    if (!this.#low) { const n = mx_noise_float(positionWorld.mul(0.75)).mul(0.5).add(mx_noise_float(positionWorld.mul(2.3)).mul(0.35)).add(1); leaf.colorNode = color(0x55692f).mul(n); needle.colorNode = color(0x3d5631).mul(n); }
    far.forEach((l, i) => { const g = floor(i / SECTORS); this.#trees(geos[g], g === 2 ? needle : leaf, l); });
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

  /** Terrain de village : mêmes plans de collision, en terre damée (ROUGE). */
  #banks(): THREE.Group {
    const g = new THREE.Group(); const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.DoubleSide }); this.#own.push(m); const p = positionWorld;
    const n = mx_noise_float(p.mul(0.7)).mul(0.5).add(0.5); const f = mx_noise_float(p.mul(6)).mul(0.5).add(0.5);
    m.colorNode = mix(color(0x9a6b42), color(0xbf9464), n).mul(f.mul(0.22).add(0.88));
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape(); sh.moveTo(ALLEY_X, -0.4); sh.lineTo(ALLEY_X, LIP_Y); sh.lineTo(SLOPE_X, TOP_Y); sh.lineTo(SLOPE_X, WALL_Y); sh.lineTo(SLOPE_X + 4.2, WALL_Y); sh.lineTo(SLOPE_X + 11, -0.4); sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: ALLEY_Z * 2, bevelEnabled: false }); geo.translate(0, 0, -ALLEY_Z); if (s < 0) { geo.scale(-1, 1, 1); const a = geo.attributes.position; const v = new THREE.Vector3(); const w = new THREE.Vector3(); for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i + 1); w.fromBufferAttribute(a, i + 2); a.setXYZ(i + 1, w.x, w.y, w.z); a.setXYZ(i + 2, v.x, v.y, v.z); } geo.computeVertexNormals(); }
      const b = new THREE.Mesh(geo, m); b.castShadow = b.receiveShadow = true; g.add(b);
    }
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(15, 41).rotateX(-PI / 2), m); fl.position.y = -0.005; fl.receiveShadow = true; g.add(fl);
    const chalk = new THREE.MeshStandardNodeMaterial({ color: 0xe9ddc0, roughness: 1 }); this.#own.push(chalk); for (const z of [-20, 0, 20]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(z ? 14 : 7, 0.1).rotateX(-PI / 2), chalk); l.position.set(0, 0.004, z); l.receiveShadow = true; g.add(l); }
    return g;
  }

  dispose(): void { this.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); } }); for (const m of this.#own) m.dispose(); this.#fire.dispose(); this.#life.dispose(); this.group.removeFromParent(); }
}

/** 0 dans la zone bâtie (terre battue), 1 dehors. */
function venueMask(k: typeof CITY): ReturnType<typeof float> {
  const dx = float(k.x0).sub(positionWorld.x).max(positionWorld.x.sub(k.x1)); const dz = float(k.z0).sub(positionWorld.z).max(positionWorld.z.sub(k.z1)); return float(smoothstep(-6, 26, dx.max(dz)));
}
const SECTORS = 6;
/** Couronne : dôme bosselé posé au sol, normales adoucies, pour lire un feuillage continu et non des cailloux. */
function crown(k: number, detail: number): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, detail); const p = src.attributes.position; const pos: number[] = []; const nor: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    if ((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 < -0.35) continue;
    for (let j = i; j < i + 3; j++) { const x = p.getX(j); const y = p.getY(j); const z = p.getZ(j); const h = hash(Math.round(x * 50) + k * 7, Math.round(z * 50 + y * 90)); const r = detail ? 0.82 + h * 0.3 : 1.04; const l = hypot(x + (h - 0.5) * 0.7, y + 0.25, z + (0.5 - h) * 0.7); pos.push(x * r * 4.9, 2.2 + y * r * 5.2, z * r * 4.9); nor.push((x + (h - 0.5) * 0.7) / l, (y + 0.25) / l, (z + (0.5 - h) * 0.7) / l); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); src.dispose(); return shade(g, 0, 6.6);
}
function cone(): THREE.BufferGeometry { const g = new THREE.ConeGeometry(2.3, 10.5, 6, 2, true); g.translate(0, 4.6, 0); return shade(g, 0, 9); }
function shade(g: THREE.BufferGeometry, a: number, b: number): THREE.BufferGeometry { const p = g.attributes.position; const c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.fill(0.42 + 0.58 * sm(a, b, p.getY(i)), i * 3, i * 3 + 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; }
