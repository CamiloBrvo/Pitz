import * as THREE from 'three/webgpu';
import { ALLEY_Z, BACK_Z, SLOPE_X } from '@pitz/game-core';
import type { Venue } from '../app/contracts.ts';
import type { Role, Spot } from './crowd.ts';

/**
 * Place le public sur les surfaces réelles du décor (placement ROUGE, PROMPT section 8) :
 * nobles à l'est et à l'ouest, roi au centre est, peuple au nord, prêtres, gardes et musiciens au sud.
 */
export function audience(venue: Venue, ground: THREE.Object3D, wanted: number, seed = 11): Spot[] {
  let s = seed; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const ray = new THREE.Raycaster(); const from = new THREE.Vector3(); const down = new THREE.Vector3(0, -1, 0); const n = new THREE.Vector3();
  ground.updateMatrixWorld(true);
  const out: Spot[] = [];
  const put = (x: number, z: number, role: Role, seated: boolean, top: number, min = -0.5): boolean => {
    from.set(x, top, z); ray.set(from, down); const h = ray.intersectObject(ground, true)[0];
    if (!h || h.point.y < min) return false;
    if (h.face && n.copy(h.face.normal).transformDirection(h.object.matrixWorld).y < 0.85) return false;
    for (const o of out) if (Math.abs(o.y - h.point.y) < 0.6 && (o.x - x) ** 2 + (o.z - z) ** 2 < 0.24) return false;
    const tz = Math.max(-ALLEY_Z, Math.min(ALLEY_Z, z * 0.7)); const tx = Math.abs(z) > BACK_Z ? x * 0.3 : 0;
    out.push({ x, y: h.point.y, z, yaw: Math.atan2(tx - x, -(tz - z)), role, seated }); return true;
  };
  const fill = (count: number, make: () => [number, number, Role, boolean, number, number?]): void => { const goal = out.length + count; for (let t = 0; t < count * 14 && out.length < goal; t++) put(...make()); };

  if (venue === 'village') {
    fill(Math.min(40, wanted), () => { const side = rnd() < 0.5 ? -1 : 1; return rnd() < 0.7 ? [side * (SLOPE_X + 0.5 + rnd() * 1.6), (rnd() - 0.5) * 26, 'villager', false, 7] : [(rnd() - 0.5) * 12, -(BACK_Z + 0.8 + rnd() * 2), 'villager', false, 7]; });
    return out;
  }
  put(SLOPE_X + 0.95, 0, 'king', true, 5.6, 3); for (const z of [-1.5, 1.5]) put(SLOPE_X + 1.0, z, 'servant', false, 5.6, 3);
  fill(Math.round(wanted * 0.24), () => { const side = rnd() < 0.5 ? -1 : 1; const front = rnd() < 0.55; return [side * (SLOPE_X + (front ? 0.55 : 1.25) + rnd() * 0.25), (rnd() - 0.5) * 26, rnd() < 0.9 ? 'noble' : 'servant', front && rnd() < 0.4, 5.6, 3]; });
  fill(Math.round(wanted * 0.6), () => [(rnd() - 0.5) * 30, -(BACK_Z + 0.4 + rnd() * 9), 'villager', false, 9]);
  fill(9, () => [-6 + rnd() * 5, BACK_Z + 1.6 + rnd() * 1.4, 'musician', false, 4]);
  fill(Math.round(wanted * 0.05), () => [1.5 + rnd() * 6, BACK_Z + 1.8 + rnd() * 2.5, 'priest', false, 4]);
  fill(Math.round(wanted * 0.05), () => [(rnd() < 0.5 ? -1 : 1) * (7.6 + rnd() * 2.5), BACK_Z + rnd() * 4, 'guard', false, 4]);
  return out;
}
