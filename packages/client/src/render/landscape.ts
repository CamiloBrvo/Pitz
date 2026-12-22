import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, float, length, mix, mx_noise_float, positionLocal, positionWorld, sin, smoothstep, time, vec3 } from 'three/tsl';
import { ALLEY_X, ALLEY_Z, LIP_Y, SLOPE_X, TOP_Y, WALL_Y } from '@pitz/game-core';
import type { QualityPreset, Venue } from '../app/contracts.ts';

/** Emprise des bâtiments modélisés : la vallée commence autour. */
const CITY = { x0: -118, x1: 106, z0: -230, z1: 290 };
const VILLAGE = { x0: -27, x1: 27, z0: -27, z1: 27 };
const DENSITY: Record<QualityPreset, number> = { low: 0.22, medium: 0.55, high: 1 };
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

  constructor(props: THREE.Object3D | null, venue: Venue, quality: QualityPreset) {
    this.#keep = venue === 'copan' ? CITY : VILLAGE; this.#off = venue === 'copan' ? 0 : 40;
    this.group.add(this.#ground(quality === 'low' ? 0.6 : 1), this.#river());
    this.#plant(props, DENSITY[quality], venue);
    if (venue === 'village') this.group.add(this.#banks());
    this.group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  }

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
      for (let s = 0; s < seg; s++) { const a = (s / seg) * PI * 2; const x = mcos(a) * R; const z = 30 + msin(a) * R; pos.push(x, this.height(x, z), z); wood.push(this.#wood(x, z)); }
    }
    for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
    for (let r = 1; r < rings; r++) for (let s = 0; s < seg; s++) { const a = 1 + (r - 1) * seg + s; const b = 1 + (r - 1) * seg + ((s + 1) % seg); idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wood', new THREE.Float32BufferAttribute(wood, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 }); const p = positionWorld.xz;
    const big = mx_noise_float(p.mul(0.021)).mul(0.5).add(0.5); const fine = mx_noise_float(p.mul(0.9)).mul(0.5).add(0.5); const grain = mx_noise_float(p.mul(7)).mul(0.5).add(0.5);
    const near = smoothstep(90, 8, length(positionWorld.sub(cameraPosition)));
    const earth = mix(color(0xb08a5c), color(0xc9a878), fine).mul(float(0.88).add(grain.mul(0.24).mul(near)));
    const grass = mix(color(0x75793a), color(0x9a9048), fine); const forest = mix(color(0x2f4524), color(0x4a5a2d), big);
    const cover = smoothstep(0.38, 0.66, big.add(fine.mul(0.22))); const keep = venueMask(this.#keep);
    m.colorNode = mix(mix(earth, grass, cover.mul(keep)), forest, attribute<'float'>('wood', 'float'));
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return mesh;
  }
  #wood(x: number, z: number): number { return sm(0.42, 0.62, fbm(x * 0.006 + 3, z * 0.006) + sm(300, 900, hypot(x, z)) * 0.45 - (this.#out(x, z) < 45 ? 0.4 : 0)); }

  #river(): THREE.Mesh {
    const pos: number[] = []; const idx: number[] = []; const n = 120;
    for (let i = 0; i <= n; i++) { const z = -950 + (i / n) * 1900; const x = this.#riverX(z); const w = 17; pos.push(x - w, -2.5, z, x + w, -2.5, z); if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.12 }); m.colorNode = mix(color(0x3f5a4a), color(0x587060), mx_noise_float(vec3(positionWorld.x.mul(0.2), positionWorld.z.mul(0.05).sub(time.mul(0.25)), 0)));
    return new THREE.Mesh(g, m);
  }

  #instances(src: THREE.Object3D, list: readonly number[], sway: number, near = false): void {
    if (!list.length) return; src.updateMatrixWorld(true); const n = list.length / 5; const M = new THREE.Matrix4(); const P = new THREE.Vector3(); const Q = new THREE.Quaternion(); const S = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0); const T = new THREE.Color();
    src.traverse((o) => {
      const s = o as THREE.Mesh; if (!s.isMesh) return; const geo = s.geometry.clone(); let mat = s.material as THREE.Material;
      if ((geo.attributes.position as THREE.BufferAttribute).normalized || !s.matrixWorld.equals(I)) { const a = geo.attributes.position; const f = new Float32Array(a.count * 3); const v = new THREE.Vector3(); for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(s.matrixWorld).toArray(f, i * 3); geo.setAttribute('position', new THREE.BufferAttribute(f, 3)); }
      if (sway > 0) { const c = mat as THREE.MeshStandardMaterial; const k = new THREE.MeshStandardNodeMaterial({ map: c.map, color: c.color, roughness: 1, alphaTest: c.alphaTest, side: c.side, vertexColors: c.vertexColors }); const y = positionLocal.y.max(0); k.positionNode = positionLocal.add(vec3(sin(time.mul(1.1).add(positionWorld.x.mul(0.3))), 0, sin(time.mul(0.9).add(positionWorld.z.mul(0.3)))).mul(y).mul(sway)); mat = k; }
      const im = new THREE.InstancedMesh(geo, mat, n);
      for (let i = 0; i < n; i++) { const j = i * 5; P.set(list[j], list[j + 1], list[j + 2]); Q.setFromAxisAngle(Y, list[j + 3]); S.setScalar(list[j + 4]); im.setMatrixAt(i, M.compose(P, Q, S)); const v = 0.78 + hash(list[j], list[j + 2]) * 0.4; im.setColorAt(i, T.setRGB(v * 1.02, v, v * 0.94)); }
      im.castShadow = near; im.receiveShadow = near; im.computeBoundingSphere(); this.group.add(im);
    });
  }

  #plant(props: THREE.Object3D | null, k: number, venue: Venue): void {
    const get = (n: string): THREE.Object3D | null => props?.getObjectByName(n) ?? null;
    const lists = new Map<string, number[]>(); const put = (n: string, x: number, z: number, s: number, yaw = this.#rnd() * 6.283): void => { let l = lists.get(n); if (!l) lists.set(n, (l = [])); l.push(x, this.height(x, z) - 0.06, z, yaw, s); };
    const wet = (x: number, z: number): boolean => Math.abs(x - this.#riverX(z)) < 27;
    // Quartiers : maisons groupées autour de cours, cuisines, greniers, potagers (RELIEF et nombre ROUGE).
    const homes: [number, number][] = []; const groups = Math.round((venue === 'copan' ? 95 : 16) * (0.5 + k * 0.5));
    for (let g = 0, t = 0; g < groups && t < groups * 30; t++) {
      const a = this.#rnd() * 6.283; const R = (venue === 'copan' ? 120 : 34) + this.#rnd() ** 1.6 * (venue === 'copan' ? 460 : 190); const x = mcos(a) * R; const z = 30 * (venue === 'copan' ? 1 : 0) + msin(a) * R * (venue === 'copan' ? 1.5 : 1); const d = this.#out(x, z);
      if (d < 13 || wet(x, z) || homes.some(([hx, hz]) => hypot(hx - x, hz - z) < 21)) continue; homes.push([x, z]); g++;
      const n = 2 + floor(this.#rnd() * 3); const turn = this.#rnd() * 6.283; const near = d < 75;
      for (let i = 0; i < n; i++) { const b = turn + (i / n) * 6.283; const hx = x + mcos(b) * 7.2; const hz = z + msin(b) * 7.2; put(`PRP_house_${'abc'[floor(this.#rnd() * 3)]}_LOD${near ? 0 : 1}`, hx, hz, 0.92 + this.#rnd() * 0.16, -b - PI / 2); }
      if (this.#rnd() < 0.5) put(`PRP_granary_LOD${near ? 0 : 1}`, x + mcos(turn + 0.8) * 11, z + msin(turn + 0.8) * 11, 1);
      put(this.#rnd() < 0.5 ? 'PRP_tree_palm_LOD1' : 'PRP_tree_broadleaf_LOD1', x + mcos(turn + 2.4) * 12, z + msin(turn + 2.4) * 12, 0.8 + this.#rnd() * 0.5);
      if (this.#rnd() < 0.62 * k + 0.1) { const c = turn + 1.6; const cx = x + mcos(c) * 17; const cz = z + msin(c) * 17; for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) if (this.#out(cx + i * 1.3, cz + j * 1.1) > 3) put(`PRP_maize_LOD${near && k > 0.5 ? 0 : 1}`, cx + i * 1.3 + this.#rnd() * 0.3, cz + j * 1.1, 0.85 + this.#rnd() * 0.3); }
    }
    const free = (x: number, z: number, r: number): boolean => !wet(x, z) && !homes.some(([hx, hz]) => hypot(hx - x, hz - z) < r);
    for (let i = 0, t = 0; i < 260 * k && t < 4000; t++) { const a = this.#rnd() * 6.283; const R = this.#rnd() * 330 + 30; const x = mcos(a) * R; const z = msin(a) * R * 1.3 + 20; const d = this.#out(x, z); if (d < 7 || d > 170 || !free(x, z, 14)) continue; i++; const u = this.#rnd(); const s = 0.75 + this.#rnd() * 0.7; put(u < 0.1 && d > 20 ? 'PRP_tree_ceiba_LOD1' : u < 0.62 ? `PRP_tree_broadleaf_LOD${d < 45 ? 0 : 1}` : u < 0.85 ? 'PRP_tree_pine_LOD1' : 'PRP_tree_palm_LOD1', x, z, s); }
    for (let i = 0, t = 0; i < 420 * k && t < 5000; t++) { const a = this.#rnd() * 6.283; const R = 20 + this.#rnd() * (venue === 'copan' ? 270 : 90); const x = mcos(a) * R; const z = msin(a) * R * 1.3 + 10; const d = this.#out(x, z); if (d < 1.5 || d > 70 || !free(x, z, 9)) continue; i++; put(this.#rnd() < 0.35 ? 'PRP_bush_LOD0' : 'PRP_grass_LOD0', x, z, 0.7 + this.#rnd() * 0.8); }
    if (venue === 'copan') this.#court(put, k);
    for (const [n, l] of lists) { const src = get(n); if (src) this.#instances(src, l, /tree|bush|grass|maize/.test(n) ? 0.006 : 0, /canopy|drum|torch|incense|bench/.test(n)); }
    // Forêt lointaine : volumes très simples, teintés et noyés dans la brume.
    // Découpée en secteurs pour que la caméra écarte ce qui est derrière elle.
    const geos = [blob(0, 1), blob(1, 0), cone()]; const far: number[][] = Array.from({ length: geos.length * SECTORS }, () => []); const total = 15000 * k;
    for (let i = 0, t = 0; i < total && t < total * 5; t++) { const a = this.#rnd() * 6.283; const R = 230 + this.#rnd() ** 0.8 * 1250; const x = mcos(a) * R; const z = 30 + msin(a) * R; if (this.#out(x, z) < 90 || this.#rnd() > this.#wood(x, z) || wet(x, z)) continue; i++; const pine = this.height(x, z) > 60 && this.#rnd() < 0.6; const s = (R < 600 ? 1 : 1.55) * (0.8 + this.#rnd() * 0.7); far[(pine ? 2 : R < 480 ? 0 : 1) * SECTORS + floor((a / 6.2832) * SECTORS)].push(x, this.height(x, z), z, a * 7, s); }
    const leaf = new THREE.MeshStandardNodeMaterial({ roughness: 1, color: 0x4b5f2c }); const needle = new THREE.MeshStandardNodeMaterial({ roughness: 1, color: 0x334a2a });
    far.forEach((l, i) => { const g = floor(i / SECTORS); this.#instances(new THREE.Mesh(geos[g], g === 2 ? needle : leaf), l, 0); });
  }

  /** Abords du terrain : dais royal à l'est, tambours, torches et encensoirs au sud. */
  #court(put: (n: string, x: number, z: number, s: number, yaw?: number) => void, k: number): void {
    void k; const raised: [string, number, number, number, number][] = [['PRP_canopy_LOD0', SLOPE_X + 1.55, WALL_Y, 0, PI / 2]];
    for (const [n, x, y, z, yaw] of raised) { this.#lift.push([n, x, y, z, yaw]); }
    for (const x of [-4.9, -3.4, -1.9]) put('PRP_drum_LOD0', x, 23.4, 1, 0);
    for (const s of [-1, 1]) { put('PRP_incense_burner_LOD0', s * 8.4, 21.6, 1.15, 0); put('PRP_torch_LOD0', s * 7.4, 20.9, 1, 0); }
  }
  readonly #lift: [string, number, number, number, number][] = [];
  /** Objets posés en hauteur, ajoutés après la végétation. */
  raise(props: THREE.Object3D | null): void {
    for (const [n, x, y, z, yaw] of this.#lift) { const s = props?.getObjectByName(n); if (!s) continue; const o = s.clone(); o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.traverse((c) => { c.castShadow = c.receiveShadow = true; }); this.group.add(o); }
  }

  /** Terrain de village : mêmes plans de collision, en terre damée (ROUGE). */
  #banks(): THREE.Group {
    const g = new THREE.Group(); const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.DoubleSide }); const p = positionWorld;
    const n = mx_noise_float(p.mul(0.7)).mul(0.5).add(0.5); const f = mx_noise_float(p.mul(6)).mul(0.5).add(0.5);
    m.colorNode = mix(color(0x9a6b42), color(0xbf9464), n).mul(f.mul(0.22).add(0.88));
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape(); sh.moveTo(ALLEY_X, -0.4); sh.lineTo(ALLEY_X, LIP_Y); sh.lineTo(SLOPE_X, TOP_Y); sh.lineTo(SLOPE_X, WALL_Y); sh.lineTo(SLOPE_X + 4.2, WALL_Y); sh.lineTo(SLOPE_X + 11, -0.4); sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: ALLEY_Z * 2, bevelEnabled: false }); geo.translate(0, 0, -ALLEY_Z); if (s < 0) { geo.scale(-1, 1, 1); const a = geo.attributes.position; const v = new THREE.Vector3(); const w = new THREE.Vector3(); for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i + 1); w.fromBufferAttribute(a, i + 2); a.setXYZ(i + 1, w.x, w.y, w.z); a.setXYZ(i + 2, v.x, v.y, v.z); } geo.computeVertexNormals(); }
      const b = new THREE.Mesh(geo, m); b.castShadow = b.receiveShadow = true; g.add(b);
    }
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(15, 41).rotateX(-PI / 2), m); fl.position.y = -0.005; fl.receiveShadow = true; g.add(fl);
    const chalk = new THREE.MeshStandardNodeMaterial({ color: 0xe9ddc0, roughness: 1 }); for (const z of [-20, 0, 20]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(z ? 14 : 7, 0.1).rotateX(-PI / 2), chalk); l.position.set(0, 0.004, z); l.receiveShadow = true; g.add(l); }
    return g;
  }

  dispose(): void { this.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); } }); this.group.removeFromParent(); }
}

const I = new THREE.Matrix4();
/** 0 dans la zone bâtie (terre battue), 1 dehors. */
function venueMask(k: typeof CITY): ReturnType<typeof float> {
  const dx = float(k.x0).sub(positionWorld.x).max(positionWorld.x.sub(k.x1)); const dz = float(k.z0).sub(positionWorld.z).max(positionWorld.z.sub(k.z1)); return float(smoothstep(-6, 26, dx.max(dz)));
}
const SECTORS = 6;
function blob(k: number, detail: number): THREE.BufferGeometry { const g = new THREE.IcosahedronGeometry(3.4, detail); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i); const r = 0.78 + hash(Math.round(x * 9) + k * 5, Math.round(z * 9 + y * 5)) * 0.42; p.setXYZ(i, x * r, 4.4 + y * r * (k ? 0.85 : 1.1), z * r); } g.computeVertexNormals(); return g; }
function cone(): THREE.BufferGeometry { const g = new THREE.ConeGeometry(2.3, 10.5, 6, 2, true); g.translate(0, 6, 0); return g; }
