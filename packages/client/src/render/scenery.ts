import * as THREE from 'three/webgpu';
import { MACAWS } from '@pitz/game-core';
import type { QualityPreset, Venue } from '../app/contracts.ts';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { gltf } from './characters.ts';
import { Merger, reindexed, simplify, worldPositions } from './fx-geometry.ts';
import { greyCourt } from './grey-court.ts';
import { Landscape } from './landscape.ts';
import { dress, useSheets } from './surfaces.ts';

const DIR = 'models/env/';
const cache = new Map<string, Promise<THREE.Group | null>>();
/** Charge un décor une seule fois. Un fichier manquant n'arrête pas le jeu. */
export function loadModel(file: string): Promise<THREE.Group | null> {
  let p = cache.get(file);
  if (!p) cache.set(file, (p = Promise.all([gltf.loadAsync(DIR + file), sheets()]).then(([g]) => { share(g); g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = dress(m.material as THREE.Material, m.geometry); }); return g.scene; }, (e: unknown) => { console.warn(`Décor absent : ${file}`, e); return null; })));
  return p;
}
let kit: Promise<void> | null = null;
/** Matières communes (stuc, frises, bois, tissus) : une seule fois, avant d'habiller les décors. */
const sheets = (): Promise<void> => (kit ??= gltf.loadAsync(`${DIR}surfaces.glb`).then(useSheets, (e: unknown) => { console.warn('Matières absentes', e); }));

const pool = new Map<string, THREE.Texture>();
/** Plusieurs fichiers contiennent la même image (stuc, frises, bois) : une seule copie va en mémoire graphique. */
function share(g: GLTF): void {
  const j = g.parser.json as { textures?: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[]; images?: { name?: string; bufferView?: number }[]; bufferViews?: { byteLength: number }[] };
  g.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m) return;
    for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) {
      const t = m[slot]; if (!t) continue; const i = g.parser.associations.get(t)?.textures; const d = i === undefined ? undefined : j.textures?.[i]; const img = j.images?.[d?.extensions?.EXT_texture_webp?.source ?? d?.source ?? -1]; if (!img?.name || img.bufferView === undefined) continue;
      const key = [img.name, j.bufferViews?.[img.bufferView].byteLength, t.colorSpace, t.channel, t.wrapS, t.wrapT, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y].join(); const seen = pool.get(key); if (!seen) pool.set(key, t); else if (seen !== t) m[slot] = seen;
    }
  });
}

function prepare(g: THREE.Object3D, cast: boolean, receive: boolean): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix();
    const mat = m.material as THREE.MeshStandardMaterial; if (mat.map) mat.map.anisotropy = 8;
    // Les deux faces projettent : sans cela un filet de soleil passe au pied des murs. Le sol, lui, ne s'ombre pas lui-même.
    if (cast) mat.shadowSide = /floor/i.test(mat.name) ? null : THREE.DoubleSide;
  });
}

/** Reliefs peints : version fine (écart de deux centimètres) sur PC, version légère en qualité basse. Les têtes d'ara, filmées de très près, restent entières en qualité haute. Calculées une fois. */
const fine = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>(); const light = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
async function lighten(root: THREE.Object3D, quality: QualityPreset): Promise<void> {
  const low = quality === 'low';
  const list: THREE.Mesh[] = []; root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /macaw|spout|maize/i.test(m.name + (m.parent?.name ?? ''))) list.push(m); });
  for (const m of list) {
    const full = (m.userData.full ??= m.geometry) as THREE.BufferGeometry; if (quality === 'high' && m.name === 'PRP_MacawHead') { m.geometry = full; continue; } const cache = low ? light : fine; let g = cache.get(full);
    if (!g) { const p = full.attributes.position; const pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); } cache.set(full, (g = reindexed(full, await simplify(full, new Uint32Array(full.index!.array), pos, low ? 0.2 : 0.45, low ? 0.045 : 0.02, true)))); }
    m.geometry = g;
  }
}

/** Décor de la partie : terrain d'abord, vallée et cité ensuite. */
export class Scenery {
  readonly group = new THREE.Group();
  /** Surfaces proches où le public peut se tenir. */
  readonly court = new THREE.Group(); readonly far = new THREE.Group();
  #land: Landscape | null = null; #venue: Venue | null = null; #quality: QualityPreset | null = null; #city = false;

  readonly #ray = new THREE.Raycaster(); #farKey = '';

  constructor() { this.far.userData.distant = true; this.group.add(this.court, this.far); }

  /** Hauteur du sol construit sous un point, 0 si le modèle manque. */
  readonly #floor = (x: number, z: number): number => { this.#ray.set(new THREE.Vector3(x, 4, z), new THREE.Vector3(0, -1, 0)); this.court.updateMatrixWorld(true); return this.#ray.intersectObject(this.court, true)[0]?.point.y ?? 0; };

  async loadNear(venue: Venue, quality: QualityPreset): Promise<void> {
    if (this.#venue !== venue) {
      this.#venue = venue; const copan = venue === 'copan';
      const [court, buildings, head] = await Promise.all([copan ? loadModel('court.glb') : null, copan ? loadModel('buildings.glb') : null, loadModel('macaw_head.glb')]);
      if (this.#venue !== venue) return;
      for (const o of this.court.children) if (o.name === 'grey') o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
      this.court.clear();
      if (copan) { if (court) { prepare(court, true, true); this.court.add(court); } else { const o = greyCourt(); o.name = 'grey'; this.court.add(o); } if (buildings) { prepare(buildings, true, true); this.court.add(buildings); } }
      if (head) for (const m of MACAWS) {
        // La tête regarde -Z dans son fichier ; elle fait face à l'allée.
        const o = head.clone(); o.position.set(m.x, m.y, m.z); o.rotation.y = m.x < 0 ? -Math.PI / 2 : Math.PI / 2;
        o.traverse((c) => { c.castShadow = c.receiveShadow = true; }); this.court.add(o);
      }
      this.#quality = null;
    }
    await lighten(this.court, quality); if (this.#venue !== venue) return;
    // En qualité basse, les petits reliefs ne projettent plus d'ombre : ils coûteraient une seconde passe.
    this.court.traverse((o) => { if (/macaw|spout|maize/i.test(o.name + (o.parent?.name ?? ''))) o.castShadow = quality !== 'low'; });
    this.far.visible = venue === 'copan';
    if (venue === 'village' || this.#city) await this.#valley(venue, quality);
  }

  async #valley(venue: Venue, quality: QualityPreset): Promise<void> {
    if (this.#quality === quality) return; this.#quality = quality;
    const props = await loadModel('props.glb'); if (this.#venue !== venue || this.#quality !== quality) return;
    const city = venue === 'copan' ? await loadModel('city.glb') : null; if (this.#venue !== venue || this.#quality !== quality) return;
    this.#land?.dispose(); this.#land = new Landscape(props, venue, quality, city ? [this.court, city] : [], this.#floor); this.group.add(this.#land.group);
    if (city) await this.#build(city, quality);
  }

  /** Cité : seuls les triangles visibles depuis le terrain sont gardés, puis fusionnés par matériau. */
  async #build(city: THREE.Group, quality: QualityPreset): Promise<void> {
    const key = quality === 'low' ? 'low' : 'full'; if (this.#farKey === key) return; this.#farKey = key; const low = key === 'low'; const sight = this.#land!.sight;
    const parts = new Map<string, { m: THREE.Material; g: Merger }>(); const list: THREE.Mesh[] = []; city.updateMatrixWorld(true); city.traverse((o) => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh); });
    for (const m of list) {
      const mat = m.material as THREE.MeshStandardMaterial; const pos = worldPositions(m); const seen = sight.visible(m, mat.side === THREE.DoubleSide);
      // Trois distances : proche, moyenne, lointaine ; l'erreur admise reste sous le pixel.
      const bands: number[][] = [[], [], []]; for (let i = 0; i < seen.length; i += 3) { const k = seen[i] * 3; const d = Math.hypot(pos[k], pos[k + 2]); bands[d < 60 ? 0 : d < 105 ? 1 : 2].push(seen[i], seen[i + 1], seen[i + 2]); }
      for (let b = 0; b < 3; b++) {
        const error = (low ? [0.03, 0.09, 0.2] : [0, 0.025, 0.07])[b]; const raw = new Uint32Array(bands[b]); const idx = error ? await simplify(m.geometry, raw, pos, 0.05, error) : raw; if (!idx.length) continue;
        const zone = pos[idx[0] * 3 + 2] < 0 ? 'n' : 's'; const k = `${mat.uuid}${zone}`; let e = parts.get(k); if (!e) parts.set(k, (e = { m: mat, g: new Merger() })); e.g.add(m.geometry, m.matrixWorld, idx);
      }
      if (this.#farKey !== key) return;
    }
    this.#clearFar(); for (const { m, g } of parts.values()) { const o = new THREE.Mesh(g.build(), m); o.name = `CITY_${m.name}`; o.matrixAutoUpdate = false; this.far.add(o); }
  }
  #clearFar(): void { for (const o of this.far.children) (o as THREE.Mesh).geometry.dispose(); this.far.clear(); }

  async loadFar(quality: QualityPreset): Promise<void> {
    const g = await loadModel('city.glb'); if (g) prepare(g, false, false);
    this.#city = true; if (this.#venue) await this.#valley(this.#venue, quality);
  }
}
