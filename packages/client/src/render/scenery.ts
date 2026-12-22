import * as THREE from 'three/webgpu';
import { MACAWS } from '@pitz/game-core';
import type { Venue } from '../app/contracts.ts';
import { gltf } from './characters.ts';
import { greyCourt } from './grey-court.ts';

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
    const mat = m.material as THREE.MeshStandardMaterial; mat.envMapIntensity = 1; if (mat.map) mat.map.anisotropy = 8; mat.metalness = 0;
  });
}

/** Décor de la partie : terrain d'abord, cité ensuite. */
export class Scenery {
  readonly group = new THREE.Group();
  readonly court = new THREE.Group(); readonly far = new THREE.Group();
  readonly macaws: THREE.Object3D[] = [];
  #venue: Venue | null = null;

  constructor() { this.group.add(this.court, this.far); }

  async loadNear(venue: Venue): Promise<void> {
    if (this.#venue === venue) return; this.#venue = venue;
    this.court.clear(); this.macaws.length = 0;
    if (venue === 'village') { const v = await loadModel('village_court.glb'); if (v) prepare(v, true, true); this.court.add(v ?? greyCourt()); }
    const [court, buildings, head] = venue === 'copan' ? await Promise.all([loadModel('court.glb'), loadModel('buildings.glb'), loadModel('macaw_head.glb')]) : [null, null, await loadModel('macaw_head.glb')];
    if (this.#venue !== venue) return;
    if (venue === 'copan') { if (court) { prepare(court, true, true); this.court.add(court); } else this.court.add(greyCourt()); if (buildings) { prepare(buildings, true, true); this.court.add(buildings); } }
    if (head) for (const m of MACAWS) {
      // La tête regarde -Z dans son fichier ; elle fait face à l'allée.
      const o = head.clone(); o.position.set(m.x, m.y, m.z); o.rotation.y = m.x < 0 ? -Math.PI / 2 : Math.PI / 2; o.updateMatrixWorld(true);
      o.traverse((c) => { c.castShadow = c.receiveShadow = true; }); this.court.add(o); this.macaws.push(o);
    }
  }

  async loadFar(): Promise<void> {
    if (this.far.children.length) return;
    for (const f of ['terrain.glb', 'city.glb']) { const g = await loadModel(f); if (g) { prepare(g, false, true); this.far.add(g); } }
  }
  showCity(v: boolean): void { this.far.visible = v; }
}
