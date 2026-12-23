/**
 * Prise de la balle : calculée une fois au chargement, sur la vraie peau de chaque main.
 * La balle est posée dans la paume au rayon exact, puis chaque phalange se plie jusqu'à la toucher.
 * En jeu, il ne reste qu'à placer les poignets : le contact est juste par construction.
 */
import * as THREE from 'three/webgpu';
import { PHYSICS } from '@pitz/game-core';

/** Jeu laissé entre la peau et la balle : la peau pliée s'écarte un peu de ses os. */
const GAP = 0.002;
const NAMES = ['index', 'middle', 'ring', 'pinky', 'thumb'] as const;
/** Écartement de chaque doigt autour de la balle (radians). */
const SPREAD = [0.16, 0.03, -0.11, -0.26, 0] as const;

export interface HandGrip {
  /** Centre de la balle depuis le poignet, direction des doigts, normale de la paume : repère du modèle au repos. */
  centre: THREE.Vector3; along: THREE.Vector3; normal: THREE.Vector3;
  /** Rotation locale de chaque phalange, serrée puis entrouverte. */
  tight: Map<THREE.Object3D, THREE.Quaternion>; loose: Map<THREE.Object3D, THREE.Quaternion>;
}

/** Sphère sur laquelle se moule une main posée à plat : un dos large, presque plat. */
export const BACK = 1.2;

/** `axis` : axe de flexion local de chaque phalange. `R` : rayon de ce que la main épouse. */
export function solveGrip(model: THREE.Object3D, s: 'l' | 'r', axis: Map<THREE.Object3D, THREE.Vector3>, R: number = PHYSICS.ball.radius): HandGrip | null {
  const flat = R > 0.2;
  const bone = (n: string): THREE.Object3D | null => model.getObjectByName(n) ?? null; const hand = bone(`hand_${s}`); const ix = bone(`index_01_${s}`); const pk = bone(`pinky_01_${s}`); const md = bone(`middle_01_${s}`); if (!hand || !ix || !pk || !md) return null;
  model.updateMatrixWorld(true); const inv = model.matrixWorld.clone().invert(); const at = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  const w = at(hand); const along = at(md).sub(w).normalize(); const across = at(ix).sub(at(pk)).multiplyScalar(s === 'l' ? -1 : 1); across.addScaledVector(along, -across.dot(along)).normalize(); const normal = across.clone().cross(along).normalize();
  const skin = collect(model, s, inv); const palm = skin.get(hand) ?? [];
  // La paume : on approche la balle jusqu'au premier contact.
  const c = new THREE.Vector3(); let h = R + 0.05; const place = (): THREE.Vector3 => c.copy(w).addScaledVector(along, 0.078).addScaledVector(normal, h);
  if (palm.length) for (; h > R - 0.02; h -= 0.0005) { place(); let near = 9; for (const p of palm) near = Math.min(near, p.distanceTo(c)); if (near <= R + GAP) break; } else h = R + 0.02;
  place();
  const tight = new Map<THREE.Object3D, THREE.Quaternion>(); const loose = new Map<THREE.Object3D, THREE.Quaternion>(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const m = new THREE.Matrix4();
  NAMES.forEach((f, n) => {
    const chain = [1, 2, 3].map((k) => bone(`${f}_0${k}_${s}`)); if (chain.some((b) => !b)) return;
    // Peau de chaque phalange dans le repère de son os, au repos.
    const local = chain.map((b) => { m.copy(b!.matrixWorld).invert().multiply(model.matrixWorld); return (skin.get(b!) ?? []).map((x) => x.clone().applyMatrix4(m)); });
    chain.forEach((b, k) => {
      const rest = b!.quaternion.clone(); const ax = axis.get(b!)!; if (k === 0 && SPREAD[n]) { const side = normal.clone().transformDirection(model.matrixWorld).applyQuaternion(b!.getWorldQuaternion(q).invert()).normalize(); rest.multiply(q.setFromAxisAngle(side, SPREAD[n] * (flat ? 0.4 : 1) * (s === 'l' ? -1 : 1))); }
      const near = (a: number): number => { b!.quaternion.copy(rest).multiply(q.setFromAxisAngle(ax, a)); b!.updateMatrixWorld(true); let d = 9; for (let i = k; i < 3; i++) { m.copy(inv).multiply(chain[i]!.matrixWorld); for (const x of local[i]) d = Math.min(d, p.copy(x).applyMatrix4(m).distanceTo(c)); } return d; };
      // De la main ouverte vers la balle : la première position qui touche est la bonne. Les phalanges suivantes sont encore tendues.
      let a = flat ? -0.75 : f === 'thumb' ? -1.1 : k ? -0.25 : -0.7; const end = f === 'thumb' ? 0.9 : 1.3; while (a < end && near(a) > R + GAP) a += 0.01; a -= 0.01; near(a);
      tight.set(b!, b!.quaternion.clone()); loose.set(b!, rest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ax, a - (k === 0 ? 0.12 : 0.03))));
    });
  });
  return { centre: c.sub(w), along, normal, tight, loose };
}

/** Sommets de la main rangés par os dominant, dans le repère du modèle. */
function collect(model: THREE.Object3D, s: string, inv: THREE.Matrix4): Map<THREE.Object3D, THREE.Vector3[]> {
  const out = new Map<THREE.Object3D, THREE.Vector3[]>(); const v = new THREE.Vector3(); const want = new RegExp(`^(hand|index|middle|ring|pinky|thumb)(_0[123])?_${s}$`);
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh) return; m.skeleton.update(); const si = m.geometry.attributes.skinIndex; const sw = m.geometry.attributes.skinWeight; const use = m.skeleton.bones.map((b) => want.test(b.name));
    for (let i = 0; i < m.geometry.attributes.position.count; i++) {
      let top = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, top)) top = k; const j = si.getComponent(i, top); if (!use[j]) continue; const b = m.skeleton.bones[j];
      let l = out.get(b); if (!l) out.set(b, (l = [])); l.push(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(inv).clone());
    }
  });
  return out;
}
