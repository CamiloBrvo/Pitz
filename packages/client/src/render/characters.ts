import * as THREE from 'three/webgpu';
import { color, float, mix, texture, uv } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { BodyFactory } from './actors.ts';
import type { CrowdModel, Role } from './crowd.ts';

export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const DIR = 'models/chars/';
const load = (f: string): Promise<THREE.Group | null> => gltf.loadAsync(DIR + f).then((g) => g.scene, (e: unknown) => { console.warn(`Personnage absent : ${f}`, e); return null; });

/** Pour la planche de postures. */
export async function loadCharacterForDev(url: string): Promise<() => THREE.Object3D> {
  const g = await gltf.loadAsync(url); return () => { const c = clone(g.scene); c.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }); return c; };
}

const TEAM = [0xa3271c, 0x2b8fa3] as const;

/** Peinture d'équipe. Peau : R rayures (rouge), G points (bleu). Équipement, avec ses propres UV : B textiles teintés. */
function paint(src: THREE.MeshStandardMaterial, mask: THREE.Texture, team: 0 | 1, patterns: boolean): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, src); m.name = src.name; m.metalness = 0;
  if (!src.map) return m;
  const k = texture(mask, uv()); const base = texture(src.map, uv());
  // La peau garde son grain : la peinture multiplie la lumière du support au lieu de la remplacer.
  const lum = base.rgb.dot(base.rgb).sqrt().mul(0.9).add(0.45); const amount = /gear/i.test(src.name) ? k.b.mul(0.8) : float(team === 0 || !patterns ? k.r : k.g).mul(0.88);
  m.colorNode = mix(base.rgb, color(TEAM[team]).mul(lum), amount); return m;
}

/** Corps des joueurs. Les modèles légers servent en qualité basse. */
export async function loadBodies(light: boolean, patterns: () => boolean): Promise<BodyFactory | null> {
  const s = light ? '_lod1' : ''; const [a, b, mask] = await Promise.all([load(`player_a${s}.glb`), load(`player_b${s}.glb`), new THREE.TextureLoader().loadAsync(`${DIR}player_paint.webp`).catch(() => null)]);
  const models = [a, b].filter((m) => m !== null); if (!models.length) return null;
  // Les deux autres arrivent en arrière-plan : un match lancé avant se joue avec les deux premiers.
  if (models.length === 2) void Promise.all([load(`player_c${s}.glb`), load(`player_d${s}.glb`)]).then(([c, d]) => { if (c && d) models.push(c, d); });
  if (mask) { mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 4; }
  const made = new Map<string, THREE.Material>();
  return (team, index) => {
    const c = clone(models[(team * 2 + index) % models.length]);
    c.traverse((o) => {
      const m = o as THREE.SkinnedMesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
      const src = m.material as THREE.MeshStandardMaterial; if (!mask || !/skin|gear/i.test(src.name)) return;
      const key = `${src.uuid}${team}${patterns()}`; let p = made.get(key); if (!p) made.set(key, (p = paint(src, mask, team, patterns()))); m.material = p;
    });
    return c;
  };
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
  king?.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return models.length ? { models, king } : null;
}
/** Positions remises en flottants et en mètres : les instances n'ont plus de transformation cachée. */
function flat(m: THREE.Mesh): THREE.BufferGeometry {
  const g = m.geometry.clone();
  for (const n of ['position', 'normal']) { const a = g.attributes[n]; if (!a) continue; const o = new Float32Array(a.count * 3); const v = new THREE.Vector3(); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); if (n === 'position') v.applyMatrix4(m.matrixWorld); else v.transformDirection(m.matrixWorld); v.toArray(o, i * 3); } g.setAttribute(n, new THREE.BufferAttribute(o, 3)); }
  return g;
}
