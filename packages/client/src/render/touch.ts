/**
 * Relief du dos, relevé une fois par modèle : une main posée sur un partenaire touche sa vraie peau, à plat.
 * Au-dessus de la ceinture, seule la peau compte (ni cheveux ni bijoux) ; plus bas, la ceinture.
 */
import * as THREE from 'three/webgpu';

const X0 = -0.26; const Y0 = 0.74; const STEP = 0.02; const NX = 27; const NY = 45; const BELT = 1.11;
interface Skin { z: Float32Array; mesh: Int8Array; vertex: Uint32Array; rest: Float32Array }
const done = new WeakMap<THREE.BufferGeometry, Skin>();

export class Relief {
  readonly #z: Float32Array; readonly #map: Skin; readonly #meshes: THREE.SkinnedMesh[] = [];
  /** Sommet suivi : sa place au repos, puis sa place réelle, muscles et épaule compris. */
  readonly rest = new THREE.Vector3(); readonly live = new THREE.Vector3();
  constructor(model: THREE.Object3D) {
    const meshes: { m: THREE.SkinnedMesh; skin: boolean }[] = []; model.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) meshes.push({ m, skin: false }); }); for (const e of meshes) this.#meshes.push(e.m);
    const key = meshes[0]?.m.geometry; const old = key && done.get(key); if (old) { this.#z = old.z; this.#map = old; return; }
    let z = new Float32Array(NX * NY).fill(9); const kept: { at: Float32Array; ok: Uint8Array; skin: boolean }[] = []; const inv = model.matrixWorld.clone().invert(); const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const e of meshes) {
      const { m } = e; const si = m.geometry.attributes.skinIndex; const sw = m.geometry.attributes.skinWeight; const n = si.count; const ok = new Uint8Array(n); m.skeleton.update(); const names = m.skeleton.bones.map((b) => b.name);
      for (let i = 0; i < n; i++) { let t = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, t)) t = k; const b = names[si.getComponent(i, t)] ?? ''; if (b.startsWith('index_0')) e.skin = true; ok[i] = /^(pelvis|spine|clavicle|neck)/.test(b) ? 1 : 0; }
      const at = new Float32Array(n * 3); for (let i = 0; i < n; i++) if (ok[i]) m.getVertexPosition(i, p[0]).applyMatrix4(m.matrixWorld).applyMatrix4(inv).toArray(at, i * 3);
      kept.push({ at, ok, skin: e.skin }); const ix = m.geometry.index; const count = ix ? ix.count : n;
      for (let f = 0; f < count; f += 3) {
        const a = ix ? ix.getX(f) : f; const b = ix ? ix.getX(f + 1) : f + 1; const c = ix ? ix.getX(f + 2) : f + 2; if (!ok[a] || !ok[b] || !ok[c]) continue; p[0].fromArray(at, a * 3); p[1].fromArray(at, b * 3); p[2].fromArray(at, c * 3);
        const d = (p[1].y - p[2].y) * (p[0].x - p[2].x) + (p[2].x - p[1].x) * (p[0].y - p[2].y); if (Math.abs(d) < 1e-9) continue;
        const x0 = Math.ceil((Math.min(p[0].x, p[1].x, p[2].x) - X0) / STEP); const x1 = Math.floor((Math.max(p[0].x, p[1].x, p[2].x) - X0) / STEP); const y0 = Math.ceil((Math.min(p[0].y, p[1].y, p[2].y) - Y0) / STEP); const y1 = Math.floor((Math.max(p[0].y, p[1].y, p[2].y) - Y0) / STEP);
        for (let j = Math.max(0, y0); j <= Math.min(NY - 1, y1); j++) for (let i = Math.max(0, x0); i <= Math.min(NX - 1, x1); i++) {
          const x = X0 + i * STEP; const y = Y0 + j * STEP; if (y > BELT && !e.skin) continue;
          const u = ((p[1].y - p[2].y) * (x - p[2].x) + (p[2].x - p[1].x) * (y - p[2].y)) / d; const v = ((p[2].y - p[0].y) * (x - p[2].x) + (p[0].x - p[2].x) * (y - p[2].y)) / d; if (u < 0 || v < 0 || u + v > 1) continue;
          const h = u * p[0].z + v * p[1].z + (1 - u - v) * p[2].z; const k = j * NX + i; if (h < z[k]) z[k] = h;
        }
      }
    }
    // Trous et bords : la valeur voisine ; puis un lissage, une paume ne suit pas chaque pli.
    for (let pass = 0; pass < 12; pass++) { const w = z.slice(); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (z[k] < 8 && pass < 10) continue; let s = 0; let c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (j + b) * NX + i + a; if (j + b < 0 || j + b >= NY || i + a < 0 || i + a >= NX || z[q] > 8) continue; s += z[q]; c++; } if (c) w[k] = s / c; } z = w; }
    for (let i = 0; i < z.length; i++) if (z[i] > 8) z[i] = -0.1; this.#z = z;
    // Sommet de peau le plus proche de chaque case.
    const near = new Float32Array(z.length).fill(9); const mesh = new Int8Array(z.length).fill(-1); const vertex = new Uint32Array(z.length); const rest = new Float32Array(z.length * 3);
    kept.forEach((e, n) => { for (let i = 0; i < e.ok.length; i++) { if (!e.ok[i]) continue; const x = e.at[i * 3]; const y = e.at[i * 3 + 1]; if (y > BELT && !e.skin) continue; const u = Math.round((x - X0) / STEP); const v = Math.round((y - Y0) / STEP); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const p = u + a; const q = v + b; if (p < 0 || q < 0 || p >= NX || q >= NY) continue; const k = q * NX + p; const d = Math.hypot(x - X0 - p * STEP, y - Y0 - q * STEP, e.at[i * 3 + 2] - z[k]); if (d < near[k] && d < 0.05) { near[k] = d; mesh[k] = n; vertex[k] = i; rest.set(e.at.subarray(i * 3, i * 3 + 3), k * 3); } } } });
    this.#map = { z, mesh, vertex, rest }; if (key) done.set(key, this.#map);
  }
  #at(x: number, y: number): number {
    const u = Math.max(0, Math.min(NX - 1.001, (x - X0) / STEP)); const v = Math.max(0, Math.min(NY - 1.001, (y - Y0) / STEP)); const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const k = j * NX + i; const z = this.#z;
    return (z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + NX] * (1 - a) + z[k + NX + 1] * a) * b;
  }
  /** Suit le sommet le plus proche de (x, y) : `rest` dans le repère du modèle, `live` dans le monde. Faux s'il n'y en a pas. */
  track(x: number, y: number): boolean {
    const i = Math.round((x - X0) / STEP); const j = Math.round((y - Y0) / STEP); if (i < 0 || j < 0 || i >= NX || j >= NY) return false; const k = j * NX + i; const n = this.#map.mesh[k]; const m = n < 0 ? null : this.#meshes[n]; if (!m) return false;
    const v = this.#map.vertex[k]; m.getVertexPosition(v, this.live).applyMatrix4(m.matrixWorld); this.rest.fromArray(this.#map.rest, k * 3); return true;
  }
  /** Point de la peau et sa normale, dans le repère du modèle au repos. */
  read(x: number, y: number, p: THREE.Vector3, n: THREE.Vector3): void {
    const e = 0.035; p.set(x, y, this.#at(x, y)); n.set((this.#at(x + e, y) - this.#at(x - e, y)) / (2 * e), (this.#at(x, y + e) - this.#at(x, y - e)) / (2 * e), -1).normalize();
  }
}
