import * as THREE from 'three/webgpu';
import { MACAWS } from '@pitz/game-core';
import type { QualityPreset, Venue } from '../app/contracts.ts';
import { gltf } from './characters.ts';
import { greyCourt } from './grey-court.ts';
import { Landscape } from './landscape.ts';

const DIR = 'models/env/';
const cache = new Map<string, Promise<THREE.Group | null>>();
/** Charge un décor une seule fois. Un fichier manquant n'arrête pas le jeu. */
export function loadModel(file: string): Promise<THREE.Group | null> {
  let p = cache.get(file);
  if (!p) cache.set(file, (p = gltf.loadAsync(DIR + file).then((g) => g.scene, (e: unknown) => { console.warn(`Décor absent : ${file}`, e); return null; })));
  return p;
}

function prepare(g: THREE.Object3D, cast: boolean, receive: boolean): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix();
    const mat = m.material as THREE.MeshStandardMaterial; if (mat.map) mat.map.anisotropy = 8; mat.metalness = 0;
  });
}

/** Décor de la partie : terrain d'abord, vallée et cité ensuite. */
export class Scenery {
  readonly group = new THREE.Group();
  /** Surfaces proches où le public peut se tenir. */
  readonly court = new THREE.Group(); readonly far = new THREE.Group();
  #land: Landscape | null = null; #venue: Venue | null = null; #quality: QualityPreset | null = null; #city = false;

  constructor() { this.group.add(this.court, this.far); }

  async loadNear(venue: Venue, quality: QualityPreset): Promise<void> {
    if (this.#venue !== venue) {
      this.#venue = venue; const copan = venue === 'copan';
      const [court, buildings, head] = await Promise.all([copan ? loadModel('court.glb') : null, copan ? loadModel('buildings.glb') : null, loadModel('macaw_head.glb')]);
      if (this.#venue !== venue) return;
      this.court.clear();
      if (copan) { if (court) { prepare(court, true, true); this.court.add(court); } else this.court.add(greyCourt()); if (buildings) { prepare(buildings, true, true); this.court.add(buildings); } }
      if (head) for (const m of MACAWS) {
        // La tête regarde -Z dans son fichier ; elle fait face à l'allée.
        const o = head.clone(); o.position.set(m.x, m.y, m.z); o.rotation.y = m.x < 0 ? -Math.PI / 2 : Math.PI / 2;
        o.traverse((c) => { c.castShadow = c.receiveShadow = true; }); this.court.add(o);
      }
      this.#quality = null;
    }
    // En qualité basse, les petits reliefs ne projettent plus d'ombre : ils coûteraient une seconde passe.
    this.court.traverse((o) => { if (/macaw|spout|maize/i.test(o.name + (o.parent?.name ?? ''))) o.castShadow = quality !== 'low'; });
    this.far.visible = venue === 'copan';
    if (venue === 'village' || this.#city) await this.#valley(venue, quality);
  }

  async #valley(venue: Venue, quality: QualityPreset): Promise<void> {
    if (this.#quality === quality) return; this.#quality = quality;
    const props = await loadModel('props.glb'); if (this.#venue !== venue || this.#quality !== quality) return;
    this.#land?.dispose(); this.#land = new Landscape(props, venue, quality); this.#land.raise(props); this.group.add(this.#land.group);
  }

  async loadFar(quality: QualityPreset): Promise<void> {
    const g = await loadModel('city.glb'); if (g && !this.far.children.length) { prepare(g, false, true); this.far.add(g); }
    this.#city = true; if (this.#venue) await this.#valley(this.#venue, quality);
  }
}
