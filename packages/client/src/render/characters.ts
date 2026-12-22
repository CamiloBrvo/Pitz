import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { BodyFactory } from './actors.ts';
import type { CrowdModel, Role } from './crowd.ts';
import { dress } from './skin.ts';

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

/** Corps des joueurs. Les modèles légers servent en qualité basse. */
export async function loadBodies(light: boolean, patterns: () => boolean): Promise<Bodies | null> {
  const file = (id: BodyId): string => `${id}${light && id.startsWith('player') ? '_lod1' : ''}.glb`; const ready = new Map<BodyId, THREE.Group>(); const asked = new Map<BodyId, Promise<boolean>>();
  const get = (id: BodyId): Promise<boolean> => { let p = asked.get(id); if (!p) asked.set(id, (p = load(file(id)).then((g) => { if (g) ready.set(id, g); else asked.delete(id); return !!g; }))); return p; };
  const [, , mask] = await Promise.all([get('player_a'), get('player_b'), new THREE.TextureLoader().loadAsync(`${DIR}player_paint.webp`).catch(() => null)]);
  if (!ready.size) return null;
  // Les deux autres arrivent en arrière-plan : un match lancé avant se joue avec les deux premiers.
  void get('player_c'); void get('player_d');
  if (mask) { mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 4; }
  const made = new Map<string, THREE.Material>(); const order: readonly BodyId[] = ['player_a', 'player_b', 'player_c', 'player_d']; const chosen = new Map<number, BodyId>();
  const make = (team: 0 | 1, index: number): THREE.Object3D => {
    const list = order.filter((id) => ready.has(id)); const src = ready.get(chosen.get(team * 8 + index)!) ?? ready.get(list[(team * 2 + index) % list.length])!;
    const c = clone(src); dress(c, { team, patterns: patterns(), mask }, made); return c;
  };
  return Object.assign(make, {
    choose: async (team: 0 | 1, index: number, id: BodyId | null): Promise<boolean> => { const k = team * 8 + index; if (!id) { chosen.delete(k); return true; } const ok = await get(id); if (ok) chosen.set(k, id); return ok; },
    reset: (): void => chosen.clear(),
  });
}

const ROLES: readonly Role[] = ['noble', 'villager', 'servant', 'musician', 'priest', 'guard'];
/** Public : maillages `CHR_<rôle>_<variante>[_seated]_near|_far`. Le roi vient de son propre fichier. */
export async function loadCrowd(): Promise<{ models: CrowdModel[]; king: THREE.Object3D | null } | null> {
  const [g, king] = await Promise.all([load('crowd.glb'), load('king.glb')]); if (!g) return null; g.updateMatrixWorld(true);
  const pairs = new Map<string, { near?: THREE.Mesh; far?: THREE.Mesh }>();
  g.traverse((o) => { const m = o as THREE.Mesh; const r = /^CHR_(.+)_(near|far)$/.exec(m.name); if (!m.isMesh || !r) return; const e = pairs.get(r[1]) ?? {}; e[r[2] as 'near' | 'far'] = m; pairs.set(r[1], e); });
  const models: CrowdModel[] = [];
  for (const [name, { near, far }] of pairs) {
    const role = ROLES.find((r) => name.startsWith(r)); const n = near ?? far; const f = far ?? near; if (!role || !n || !f) continue;
    models.push({ near: flat(n), far: flat(f), roles: [role], seated: name.includes('seated'), source: n.material as THREE.MeshStandardMaterial });
  }
  if (king) dress(king);
  return models.length ? { models, king } : null;
}
/** Positions remises en flottants et en mètres : les instances n'ont plus de transformation cachée. */
function flat(m: THREE.Mesh): THREE.BufferGeometry {
  const g = m.geometry.clone();
  for (const n of ['position', 'normal']) { const a = g.attributes[n]; if (!a) continue; const o = new Float32Array(a.count * 3); const v = new THREE.Vector3(); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); if (n === 'position') v.applyMatrix4(m.matrixWorld); else v.transformDirection(m.matrixWorld); v.toArray(o, i * 3); } g.setAttribute(n, new THREE.BufferAttribute(o, 3)); }
  return g;
}
