import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { BodyFactory } from './actors.ts';
import type { CrowdModel } from './crowd.ts';
import { dress, type Dress } from './skin.ts';

export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const DIR = 'models/chars/';
const load = (f: string): Promise<THREE.Group | null> => gltf.loadAsync(DIR + f).then((g) => g.scene, (e: unknown) => { console.warn(`Personnage absent : ${f}`, e); return null; });

/** Pour la planche de postures. */
export async function loadCharacterForDev(url: string): Promise<() => THREE.Object3D> {
  const g = await gltf.loadAsync(url); return () => { const c = clone(g.scene); dress(c); return c; };
}

/** Corps disponibles. Les rivaux ne se chargent que si on les demande. */
export type BodyId = 'player_a' | 'player_b' | 'player_c' | 'player_d' | 'rival_council' | 'rival_weaver' | 'rival_returned';
/** Fabrique des corps, avec choix du modèle par joueur. */
export interface Bodies extends BodyFactory {
  /** Impose un modèle à un joueur (`null` : retour au choix normal). La promesse aboutit quand il est prêt. */
  choose(team: 0 | 1, index: number, id: BodyId | null): Promise<boolean>;
  /** Oublie tous les choix. */
  reset(): void;
}

/** Peinture de guerre propre à chaque corps : une planche pour le corps et l'étoffe, une pour la tête. */
async function masks(id: BodyId, light: boolean): Promise<Pick<Dress, 'mask' | 'faceMask'>> {
  const get = (f: string): Promise<THREE.Texture | null> => new THREE.TextureLoader().loadAsync(DIR + f).then((t) => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; }, () => null);
  const name = id.startsWith('player') ? id.replace('player_', 'player_paint_') : `${id}_paint`;
  const [mask, faceMask] = await Promise.all([get(`${name}.webp`), light ? null : get(`${name}_face.webp`)]);
  return { mask, faceMask };
}

/** Corps des joueurs. Les modèles légers servent en qualité basse. */
export async function loadBodies(light: boolean, patterns: () => boolean): Promise<Bodies | null> {
  const file = (id: BodyId): string => `${id}${light && id.startsWith('player') ? '_lod1' : ''}.glb`; const ready = new Map<BodyId, THREE.Group>(); const asked = new Map<BodyId, Promise<boolean>>(); const paint = new Map<BodyId, Pick<Dress, 'mask' | 'faceMask'>>();
  const get = (id: BodyId): Promise<boolean> => { let p = asked.get(id); if (!p) asked.set(id, (p = load(file(id)).then(async (g) => { if (g) { paint.set(id, await masks(id, light)); ready.set(id, g); } else asked.delete(id); return !!g; }))); return p; };
  await Promise.all([get('player_a'), get('player_b')]);
  if (!ready.size) return null;
  // Les deux autres arrivent en arrière-plan : un match lancé avant se joue avec les deux premiers.
  void get('player_c'); void get('player_d');
  const made = new Map<string, THREE.Material>(); const order: readonly BodyId[] = ['player_a', 'player_b', 'player_c', 'player_d']; const chosen = new Map<number, BodyId>();
  const make = (team: 0 | 1, index: number): THREE.Object3D => {
    const list = order.filter((id) => ready.has(id)); const want = chosen.get(team * 8 + index); const id = want && ready.has(want) ? want : list[(team * 2 + index) % list.length];
    const c = clone(ready.get(id)!); dress(c, { team, patterns: patterns(), ...paint.get(id) }, made); return c;
  };
  return Object.assign(make, {
    choose: async (team: 0 | 1, index: number, id: BodyId | null): Promise<boolean> => { const k = team * 8 + index; if (!id) { chosen.delete(k); return true; } const ok = await get(id); if (ok) chosen.set(k, id); return ok; },
    reset: (): void => chosen.clear(),
  });
}

/** Le roi. Le public animé charge ses propres fichiers (voir crowd.ts) : la liste de modèles reste vide. */
export async function loadCrowd(): Promise<{ models: CrowdModel[]; king: THREE.Object3D | null }> {
  const king = await load('king.glb'); if (king) dress(king); return { models: [], king };
}
