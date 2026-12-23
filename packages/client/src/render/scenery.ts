import * as THREE from 'three/webgpu';
import { MACAWS, SLOPE_X, WALL_Y } from '@pitz/game-core';
import type { QualityPreset, Venue } from '../app/contracts.ts';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { backdrop, liftStelae } from './backdrop.ts';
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

/** Allègement par qualité : [part de triangles gardée au moins, écart admis en mètres]. Rien n'est créé : seule la liste de triangles change. */
const TRIM: Record<QualityPreset, { sculpture: [number, number]; head: [number, number]; wall: [number, number]; relief: [number, number] }> = {
  high: { sculpture: [0.45, 0.02], head: [0.28, 0.012], wall: [0.4, 0.003], relief: [0.4, 0.003] }, medium: { sculpture: [0.3, 0.03], head: [0.28, 0.012], wall: [0.22, 0.012], relief: [0.3, 0.006] }, low: { sculpture: [0.2, 0.045], head: [0.12, 0.04], wall: [0.12, 0.022], relief: [0.25, 0.007] },
};
const lean = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();
/** Distance (m) sous laquelle une tête d'ara est dessinée entière : elle est filmée en gros plan. */
const NEAR_HEAD = 7;
/** Remplace la tête par un niveau de détail : entière de près, allégée au-delà. */
function closeUp(m: THREE.Mesh): void {
  const lod = new THREE.LOD(); lod.name = m.name; lod.position.copy(m.position); lod.quaternion.copy(m.quaternion); lod.scale.copy(m.scale); m.parent!.add(lod);
  const whole = new THREE.Mesh(m.geometry, m.material); whole.userData.whole = true; for (const o of [whole, m]) { o.castShadow = o.receiveShadow = true; o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); o.updateMatrix(); }
  m.userData.near = true; lod.addLevel(whole, 0); lod.addLevel(m, NEAR_HEAD, 0.05);
}
/** Têtes, sculptures, terrain et façades. */
async function lighten(root: THREE.Object3D, quality: QualityPreset): Promise<void> {
  const list: { m: THREE.Mesh; rule: [number, number] }[] = []; const t = TRIM[quality];
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || m.userData.whole) return; const n = m.name + (m.parent?.name ?? ''); if (/MacawHead/.test(n)) list.push({ m, rule: t.head }); else if (/macaw|spout|maize/i.test(n)) list.push({ m, rule: t.sculpture }); else if (/Relief/.test(n)) list.push({ m, rule: t.relief }); else if (/BLD_(Court|Temple|Village)/.test(n)) list.push({ m, rule: t.wall }); });
  for (const { m, rule } of list) {
    if (rule === t.head && !m.userData.near) closeUp(m);
    const full = (m.userData.full ??= m.geometry) as THREE.BufferGeometry; let e = lean.get(full); if (!e) lean.set(full, (e = new Map())); const key = rule.join(); let g = e.get(key);
    if (!g) { const p = full.attributes.position; const pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); } e.set(key, (g = reindexed(full, await simplify(full, new Uint32Array(full.index!.array), pos, rule[0], rule[1], rule === t.relief, rule === t.wall || rule === t.relief, ((m.material as THREE.Material).userData.uvScale as number | undefined) ?? 1)))); }
    m.geometry = g;
  }
}

/** Décor de la partie : terrain d'abord, vallée et cité ensuite. */
export class Scenery {
  readonly group = new THREE.Group();
  /** Surfaces proches où le public peut se tenir. */
  readonly court = new THREE.Group(); readonly far = new THREE.Group();
  #land: Landscape | null = null; #venue: Venue | null = null; #quality: QualityPreset | null = null; #city = false; #flags: THREE.Group | null = null; #behind: THREE.Group | null = null;

  readonly #ray = new THREE.Raycaster(); #farKey = '';

  constructor() { this.far.userData.distant = true; this.group.add(this.court, this.far); }

  /** Hauteur du sol construit sous un point, 0 si le modèle manque. */
  readonly #floor = (x: number, z: number): number => { this.#ray.set(new THREE.Vector3(x, 4, z), new THREE.Vector3(0, -1, 0)); this.court.updateMatrixWorld(true); return this.#ray.intersectObject(this.court, true)[0]?.point.y ?? 0; };

  async loadNear(venue: Venue, quality: QualityPreset): Promise<void> {
    if (this.#venue !== venue) {
      this.#venue = venue; const copan = venue === 'copan';
      const [court, buildings, head] = await Promise.all([loadModel(copan ? 'court.glb' : 'village_court.glb'), copan ? loadModel('buildings.glb') : null, loadModel('macaw_head.glb')]);
      if (this.#venue !== venue) return;
      for (const o of this.court.children) if (o.name === 'grey') o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
      this.court.clear();
      if (copan) { if (court) { prepare(court, true, true); this.court.add(court); } else { const o = greyCourt(); o.name = 'grey'; this.court.add(o); } if (buildings) { prepare(buildings, true, true); this.court.add(buildings); } } else if (court) { prepare(court, true, true); this.court.add(court); }
      if (head) for (const m of MACAWS) {
        // La tête regarde -Z dans son fichier ; elle fait face à l'allée.
        const o = head.clone(); o.position.set(m.x, m.y, m.z); o.rotation.y = m.x < 0 ? -Math.PI / 2 : Math.PI / 2;
        o.traverse((c) => { c.castShadow = c.receiveShadow = true; }); this.court.add(o);
      }
      this.#quality = null;
    }
    await lighten(this.court, quality); if (this.#venue !== venue) return;
    // Frises et parements ne projettent pas d'ombre : le mur qui les porte le fait déjà. En qualité basse, les sculptures non plus.
    this.court.traverse((o) => { if (/macaw|spout|maize/i.test(o.name + (o.parent?.name ?? ''))) o.castShadow = quality === 'high' || (quality === 'medium' && !/spout|maize/i.test(o.name + (o.parent?.name ?? ''))); if (/Relief/.test(o.name + (o.parent?.name ?? ''))) o.castShadow = false; });
    this.far.visible = venue === 'copan';
    if (venue === 'village' || this.#city) await this.#valley(venue, quality);
  }

  /** Étendards de part et d'autre du jeu, hors de la trajectoire de la balle (emplacements ROUGE). Un maillage par matière. */
  #banners(props: THREE.Object3D | null, venue: Venue): void {
    this.#flags?.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); this.#flags?.removeFromParent(); this.#flags = null; const src = props?.getObjectByName('PRP_standard_LOD0'); if (!src) return;
    src.updateMatrixWorld(true); const by = new Map<THREE.Material, Merger>(); const at = new THREE.Matrix4(); const w = new THREE.Matrix4(); const g = new THREE.Group(); const far = venue === 'copan' ? 0.75 : 3.3;
    for (const s of [-1, 1]) for (const z of venue === 'copan' ? [-13.5, -9.6, 9.6, 13.5] : [-12.6, -4.2, 4.2, 12.6]) {
      at.makeRotationY(-s * Math.PI / 2).setPosition(s * (SLOPE_X + far), WALL_Y, z);
      src.traverse((c) => { const o = c as THREE.Mesh; if (!o.isMesh) return; const m = o.material as THREE.Material; let k = by.get(m); if (!k) by.set(m, (k = new Merger())); k.add(o.geometry, w.multiplyMatrices(at, o.matrixWorld)); });
    }
    for (const [m, k] of by) { const o = new THREE.Mesh(k.build(), m); o.name = 'PRP_standards'; o.castShadow = o.receiveShadow = true; g.add(o); }
    this.#flags = g; this.group.add(g);
  }

  async #valley(venue: Venue, quality: QualityPreset): Promise<void> {
    if (this.#quality === quality) return; this.#quality = quality;
    const props = await loadModel('props.glb'); if (this.#venue !== venue || this.#quality !== quality) return;
    const kit = await loadModel('backdrop.glb'); if (this.#venue !== venue || this.#quality !== quality) return;
    const city = venue === 'copan' ? await loadModel('city.glb') : null; if (this.#venue !== venue || this.#quality !== quality) return;
    this.#land?.dispose(); this.#land = new Landscape(props, venue, quality, city ? [this.court, city] : [], this.#floor); this.group.add(this.#land.group); this.#banners(props, venue);
    (this.#behind?.userData.fire as { dispose(): void } | undefined)?.dispose(); this.#behind?.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); this.#behind?.removeFromParent(); this.#behind = null;
    if (kit) { const land = this.#land; this.group.add((this.#behind = backdrop(kit, props, venue, quality, (x, z) => land.height(x, z)))); }
    // Le terrain de village modelé remplace les talus provisoires de landscape.ts.
    if (venue === 'village' && this.court.getObjectByName('BLD_VillageCourt')) this.#land.group.traverse((o) => { if ((o as THREE.Mesh).geometry?.type === 'ExtrudeGeometry' && o.parent) o.parent.visible = false; });
    if (city) await this.#build(city, quality);
  }

  /** Cité : seuls les triangles visibles depuis le terrain sont gardés, puis fusionnés par matériau. */
  async #build(city: THREE.Group, quality: QualityPreset): Promise<void> {
    const key: string = quality; if (this.#farKey === key) return; this.#farKey = key; const sight = this.#land!.sight;
    const parts = new Map<string, { m: THREE.Material; g: Merger }>(); const list: THREE.Mesh[] = []; city.updateMatrixWorld(true); city.traverse((o) => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh); });
    for (const m of list) {
      const mat = m.material as THREE.MeshStandardMaterial; const pos = worldPositions(m); const seen = sight.visible(m, mat.side === THREE.DoubleSide);
      // Trois distances : proche, moyenne, lointaine ; l'erreur admise reste sous le pixel.
      const bands: number[][] = [[], [], []]; for (let i = 0; i < seen.length; i += 3) { const k = seen[i] * 3; const d = Math.hypot(pos[k], pos[k + 2]); bands[d < 60 ? 0 : d < 105 ? 1 : 2].push(seen[i], seen[i + 1], seen[i + 2]); }
      for (let b = 0; b < 3; b++) {
        const error = { low: [0.03, 0.09, 0.2], medium: [0.012, 0.045, 0.11], high: [0, 0.025, 0.07] }[quality][b]; const raw = new Uint32Array(bands[b]); const idx = error ? await simplify(m.geometry, raw, pos, 0.05, error) : raw; if (!idx.length) continue;
        const zone = pos[idx[0] * 3 + 2] < 0 ? 'n' : 's'; const k = `${mat.uuid}${zone}`; let e = parts.get(k); if (!e) parts.set(k, (e = { m: mat, g: new Merger() })); e.g.add(m.geometry, m.matrixWorld, idx);
      }
      if (this.#farKey !== key) return;
    }
    this.#clearFar(); for (const { m, g } of parts.values()) { const o = new THREE.Mesh(g.build(), m); if (/stucco|trim/.test(m.name)) liftStelae(o.geometry); o.name = `CITY_${m.name}`; o.matrixAutoUpdate = false; this.far.add(o); }
  }
  #clearFar(): void { for (const o of this.far.children) (o as THREE.Mesh).geometry.dispose(); this.far.clear(); }

  async loadFar(quality: QualityPreset): Promise<void> {
    const g = await loadModel('city.glb'); if (g) prepare(g, false, false);
    this.#city = true; if (this.#venue) await this.#valley(this.#venue, quality);
  }
}
