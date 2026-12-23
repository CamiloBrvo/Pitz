/**
 * Arrière-plans du terrain : ce que la caméra de jeu voit au-dessus du public, au nord et au sud.
 * Le bâti attesté (city.glb) ne bouge pas. Tout ce qui est posé ici est une hypothèse (ROUGE, docs/HISTOIRE.md).
 */
import * as THREE from 'three/webgpu';
import type { QualityPreset, Venue } from '../app/contracts.ts';
import { Fire } from './fx-fire.ts';
import { lamps } from './fx-light.ts';
import { Merger } from './fx-geometry.ts';

/**
 * Quartiers étagés sur les premières pentes de Copán : pièce, x, z, rayon défriché, rotation ajoutée à l'orientation vers le terrain, hauteur de la cour basse au-dessus du sol.
 * Places choisies là où la pente suit le mieux les terrasses de la pièce. L'axe du jeu reste libre.
 */
export const TERRACES: readonly (readonly ['a' | 'b' | 'c', number, number, number, number, number])[] = [
  ['a', 158, -392, 26, 0.5, -1.9], ['b', -106, -362, 26, -0.5, -1.4], ['c', 74, -416, 26, -0.5, 1.7], ['b', 110, -446, 26, -0.5, -0.8], ['c', -70, -416, 26, 0.5, 1.5], ['c', -220, -338, 26, 0.25, 2.3],
];
/** Vrai là où la forêt laisse la place à un quartier : son emprise, et la pente juste devant, qui le cacherait sinon. */
export function cleared(x: number, z: number): boolean {
  for (const [, a, b, r] of TERRACES) {
    const d = Math.hypot(a, b); const along = ((x - a) * -a + (z - b) * -b) / d; const side = Math.abs(((x - a) * b - (z - b) * a) / d);
    if (along > -r * 0.7 && along < r + 26 && side < r) return true;
  }
  return false;
}

type Place = readonly [piece: string, x: number, z: number, yaw?: number, scale?: number, y?: number];
/** Terrasse de l'acropole, au sud ; son bord est à z = 71. */
const TOP = 13.5;
const { PI } = Math;
/** Copán : abris et mâts derrière les gradins du nord et de part et d'autre du sud. Rien à moins de 7 m de l'axe, rien de rouge près de lui. */
const COPAN: readonly Place[] = [
  // Nord, derrière le public : toits de palme de hauteurs inégales, vélums, mâts qui encadrent le ciel.
  ['ramada_a', -19.5, -44, 0.06], ['ramada_b', -31, -39, 0.22, 1.05], ['ramada_b', 20.5, -48, -0.05], ['ramada_a', 30, -41, -0.2],
  ['velum_a', -10.6, -37.5, 0.05], ['velum_b', 9.8, -38, -0.06], ['velum_a', 22.5, -36, -0.12, 0.95],
  ['mast_a', -14.4, -35], ['mast_c', -8.2, -43], ['mast_b', -23.6, -35.5], ['mast_a', 13.2, -35], ['mast_c', 8.6, -46], ['mast_b', 26.6, -35.5], ['mast_c', -36, -46], ['mast_a', 37, -47],
  // Bannières de fête au sommet de la structure 4, qui garde sa forme et sa place.
  ['mast_c', -41.4, -94.6, 0, 0.62, 7.6], ['mast_c', -34.6, -94.6, 0, 0.62, 7.6],
  // Place du nord : une allée d'étals sous toiles basses et des brûleurs d'encens, devant la structure 4.
  ['velum_b', -13, -58, 0.5, 0.62], ['velum_a', -19.5, -64, 0.9, 0.56], ['velum_b', -12.5, -71, 1.2, 0.6], ['velum_a', 13.5, -59, -0.6, 0.56], ['velum_b', 20, -66, -0.9, 0.62], ['velum_a', 14, -74, -1.2, 0.58], ['ramada_b', 27, -78, -1, 0.85],
  ...([[-9.5, -62, 0], [9.5, -62, 0], [-31.5, -82, 0], [-44.5, -82, 0], [-32.6, -93.6, 7.6], [-43.4, -93.6, 7.6]] as const).map(([x, z, y]): Place => ['PRP_incense_burner_LOD0', x, z, 0, 1.7, y]),
  // Sud, au sol : deux abris écartés, puis une file de mâts devant les murs de l'acropole.
  ['ramada_b', -21, 41, PI - 0.1, 1.05], ['ramada_a', 24, 43, PI + 0.12], ['velum_b', 17.4, 34.5, PI + 0.1], ['velum_a', -18.4, 34.5, PI - 0.1],
  ['mast_a', -11.6, 29.5, PI], ['mast_c', 11.4, 29.5, PI], ['mast_b', -16.2, 30.2, PI], ['mast_b', 15.8, 30.2, PI],
  // Sud, sur la terrasse : longues salles de palme et mâts, à droite et à gauche de l'axe.
  ['ramada_a', 15, 84, PI, 1.15, TOP], ['ramada_b', 27.5, 80, PI, 1.1, TOP], ['velum_a', 7.8, 75, PI, 0.9, TOP], ['mast_c', 11.4, 72.2, PI, 0.8, TOP], ['mast_b', 21.5, 72.2, PI, 0.8, TOP], ['mast_a', 33, 72.2, PI, 0.8, TOP], ['mast_c', -9.2, 72.2, PI, 0.8, TOP], ['mast_b', -58.5, 72.2, PI, 0.8, TOP],
];
/** Village : maisons, greniers, séchoirs et clôtures étagés entre les talus et le hameau. */
const HAMLET: readonly Place[] = [
  ...([-1, 1] as const).flatMap((s): Place[] => {
    const f = s < 0 ? 0 : PI; const m = -s; // même composition au sud, retournée
    return [
      ['mast_c', m * -9.4, s * 25.5, f, 0.66], ['mast_b', m * 9.6, s * 25.8, f, 0.62],
      ['PRP_house_b_LOD0', m * -14.5, s * 40, f + 0.35, 1.12], ['PRP_house_a_LOD0', m * 15.5, s * 43, f - 0.4, 1.15], ['PRP_house_a_LOD0', m * -23, s * 50, f + 0.5, 1.1], ['PRP_house_c_LOD0', m * 24.5, s * 36, f - 0.7, 1.1], ['PRP_house_b_LOD0', m * 25, s * 55, f - 0.3, 1.15],
      ['PRP_granary_LOD0', m * -9.6, s * 47, f + 0.2, 1.15], ['PRP_granary_LOD0', m * 10.2, s * 52, f - 0.3, 1.2], ['PRP_granary_LOD0', m * 19, s * 34, f, 1],
      ['rack_maize', m * 9.8, s * 33.5, f - 0.35], ['rack_cloth', m * -9.2, s * 34.5, f + 0.3], ['rack_maize', m * -18.5, s * 34, f + 0.5], ['velum_b', m * 13.2, s * 28.8, f - 0.15, 0.74], ['velum_a', m * -14, s * 29, f + 0.15, 0.66],
      ...[0, 1, 2, 3].flatMap((i): Place[] => [['fence', m * (-7.8 - i * 4.1), s * (31 + i * 0.7), f + 0.17], ['fence', m * (8.6 + i * 4.1), s * (38.2 + i * 0.5), f - 0.12]]),
    ];
  }),
];

/** Assemble les pièces, un maillage par matière. `height` : relief de la vallée. */
export function backdrop(kit: THREE.Object3D, props: THREE.Object3D | null, venue: Venue, quality: QualityPreset, height: (x: number, z: number) => number): THREE.Group {
  const out = new THREE.Group(); out.name = 'BKD'; const by = new Map<THREE.Material, Merger>(); const at = new THREE.Matrix4(); const w = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0); kit.updateMatrixWorld(true); props?.updateMatrixWorld(true);
  const put = (name: string, x: number, y: number, z: number, yaw: number, s: number, light = 1): void => {
    const src = name.startsWith('PRP_') ? props?.getObjectByName(quality === 'low' ? name.replace('LOD0', 'LOD1') : name) : kit.getObjectByName(`BKD_${name}`); if (!src) return;
    at.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(s, s, s));
    src.traverse((c) => { const o = c as THREE.Mesh; if (!o.isMesh) return; const m = o.material as THREE.Material; let k = by.get(m); if (!k) by.set(m, (k = new Merger())); k.add(o.geometry, w.multiplyMatrices(at, o.matrixWorld), null, light, light > 1 ? light * 0.96 : 1, light > 1 ? light * 0.88 : 1); });
  };
  const copan = venue === 'copan'; for (const [n, x, z, yaw = 0, s = 1, y] of copan ? COPAN : HAMLET) put(n, x, y ?? (copan ? 0 : height(x, z)), z, yaw, s);
  const base = TERRACES.map(([, x, z, , , up]) => height(x, z) + up); if (copan) TERRACES.forEach(([k, x, z, , turn], i) => put(`quarter_${k}`, x, base[i], z, Math.atan2(-x, -z) + turn, 1, 1.4)); // enduit clair, à contre-jour le matin
  for (const [m, k] of by) { const g = k.build(); if (copan && /stucco/.test(m.name)) root(g, base, height); const o = new THREE.Mesh(g, m); o.name = `BKD_${m.name}`; o.castShadow = !copan && quality !== 'low'; o.receiveShadow = !copan; o.matrixAutoUpdate = false; out.add(o); }
  // Encens : un seul appel de dessin. La fumée monte au-dessus du public quand le brûleur est au sommet de la structure 4.
  // Trop loin pour éclairer le terrain : ces feux rendent leurs places de lampe.
  if (copan && quality !== 'low') { const fire = new Fire(COPAN.filter((p) => p[0].startsWith('PRP_incense')).map(([, x, z, , , y = 0]) => ({ x, y: y + 0.98, z, size: 0.95, smoke: 1 }))); lamps(fire, null); out.add(fire.mesh); out.userData.fire = fire; }
  return out;
}
/** Descend le pied des murs de soutènement sous la pente : aucun quartier ne flotte. */
const FEET = [-17, -16, -13, -12, -4, -3];
function root(g: THREE.BufferGeometry, base: readonly number[], height: (x: number, z: number) => number): void {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const z = p.getZ(i); const n = TERRACES.findIndex(([, a, b]) => Math.hypot(a - x, b - z) < 36); if (n < 0) continue;
    const y = p.getY(i); if (FEET.some((f) => Math.abs(y - base[n] - f) < 0.03)) p.setY(i, Math.min(y, height(x, z) - 3));
  }
  g.computeBoundingSphere();
}
/** Stèles de la place : elles tournent le dos au soleil du matin ; leur pierre est éclaircie pour se lire. */
const STELAE: readonly (readonly [number, number, number])[] = [[0, -28, 2.6], [-5, -146, 0.3], [-5, -126, 0.3], [-30, -191, 0.3], [-37, -161, 0.3], [-49, -117, 0.3], [-49, -136, 0.3], [-49, -152, 0.3]];
export function liftStelae(g: THREE.BufferGeometry): void {
  const p = g.attributes.position; const c = g.attributes.color as THREE.BufferAttribute; const a = c.array as Uint8Array;
  for (let i = 0; i < p.count; i++) for (const [x, z, y] of STELAE) if (p.getY(i) > y && Math.abs(p.getX(i) - x) < 1.4 && Math.abs(p.getZ(i) - z) < 1.4) { for (let k = 0; k < 3; k++) a[i * 4 + k] = Math.min(255, a[i * 4 + k] * 1.5 + 14); break; }
}
