import * as THREE from 'three/webgpu';

/** Positions en mètres, dans le repère du monde, quel que soit le format compressé du fichier. */
export function worldPositions(m: THREE.Mesh): Float32Array {
  const a = m.geometry.attributes.position; const out = new Float32Array(a.count * 3); const v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
  return out;
}

type Simplifier = { ready: Promise<void>; simplifyWithAttributes: (i: Uint32Array, p: Float32Array, ps: number, a: Float32Array, as: number, w: number[], lock: Uint8Array | null, target: number, error: number, flags?: string[]) => [Uint32Array, number] };
let simplifier: Promise<Simplifier> | null = null;
/** Allège une liste de triangles sans créer de sommet : textures et ombres précalculées restent valables. `seams` autorise à fondre les coutures, à éviter quand une occlusion cuite a son propre dépliage ; `tint` protège teintes et usure de sommet ; `stretch` rend aux UV compressées leur taille en mètres. */
export async function simplify(g: THREE.BufferGeometry, index: Uint32Array, pos: Float32Array, ratio: number, error: number, seams = false, tint = false, stretch = 1): Promise<Uint32Array> {
  if (index.length < 300) return index;
  // Chargé seulement si une qualité en a besoin. Le module n'a pas de déclaration de types.
  // @ts-expect-error module sans types
  simplifier ??= import('three/addons/libs/meshopt_simplifier.module.js').then((m: { MeshoptSimplifier: Simplifier }) => m.MeshoptSimplifier);
  const s = await simplifier!; await s.ready; const n = g.attributes.normal; const uv = g.attributes.uv; const c = tint ? g.attributes.color : undefined; const w = c ? 9 : 5; const at = new Float32Array(pos.length / 3 * w);
  for (let i = 0; i < n.count; i++) { const k = i * w; at[k] = n.getX(i); at[k + 1] = n.getY(i); at[k + 2] = n.getZ(i); if (uv) { at[k + 3] = uv.getX(i) * stretch; at[k + 4] = uv.getY(i) * stretch; } if (c) { at[k + 5] = c.getX(i); at[k + 6] = c.getY(i); at[k + 7] = c.getZ(i); at[k + 8] = c.itemSize > 3 ? c.getW(i) : 1; } }
  return s.simplifyWithAttributes(index, pos, 3, at, w, [...(seams ? [0.1, 0.1, 0.1, 0.5, 0.5] : [0.25, 0.25, 0.25, 0.6, 0.6]), ...(c ? [0.05, 0.05, 0.05, 0.05] : [])], null, Math.floor((index.length * ratio) / 3) * 3, error, ['ErrorAbsolute', seams ? 'Permissive' : 'LockBorder'])[0];
}

/** Copie légère d'une géométrie : mêmes sommets, autre liste de triangles. */
export function reindexed(g: THREE.BufferGeometry, index: Uint32Array): THREE.BufferGeometry {
  const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); o.boundingSphere = g.boundingSphere!.clone(); o.boundingBox = g.boundingBox!.clone(); return o;
}

const V = new THREE.Vector3(); const N = new THREE.Matrix3();
/** Assemble des morceaux partageant un matériau en un seul maillage, donc un seul appel de dessin. */
export class Merger {
  readonly #pos: number[] = []; readonly #nor: number[] = []; readonly #uv: number[] = []; readonly #col: number[] = []; readonly #idx: number[] = [];

  add(g: THREE.BufferGeometry, m: THREE.Matrix4, index: ArrayLike<number> | null = null, r = 1, gr = 1, b = 1): void {
    const a = g.attributes; const list = index ?? g.index?.array ?? Array.from({ length: a.position.count }, (_, i) => i); const map = new Int32Array(a.position.count).fill(-1); N.getNormalMatrix(m); const c = a.color;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]; let t = map[s];
      if (t < 0) {
        map[s] = t = this.#pos.length / 3; V.fromBufferAttribute(a.position, s).applyMatrix4(m); this.#pos.push(V.x, V.y, V.z); V.fromBufferAttribute(a.normal, s).applyMatrix3(N).normalize(); this.#nor.push(V.x * 32767, V.y * 32767, V.z * 32767, 0);
        this.#uv.push(a.uv ? a.uv.getX(s) : 0, a.uv ? a.uv.getY(s) : 0); this.#col.push(byte((c ? c.getX(s) : 1) * r), byte((c ? c.getY(s) : 1) * gr), byte((c ? c.getZ(s) : 1) * b), c && c.itemSize === 4 ? byte(c.getW(s)) : 255);
      }
      this.#idx.push(t);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); const n = this.#pos.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.#pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(this.#nor), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.#uv), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.#col), 4, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.#idx) : new Uint16Array(this.#idx), 1)); g.computeBoundingSphere(); return g;
  }
  get empty(): boolean { return !this.#idx.length; }
}
const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
