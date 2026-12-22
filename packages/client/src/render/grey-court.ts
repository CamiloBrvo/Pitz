import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, BACK_Z, COURT, END_X, LIP_Y, MACAWS, SLOPE_X, TOP_Y, WALL_Y } from '@pitz/game-core';

/** Terrain en volumes simples : prototype, secours, et contrôle visuel des plans de collision. */
export function greyCourt(): THREE.Group {
  const g = new THREE.Group(); const mat = (c: number): THREE.Material => new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const floor = mat(0xb9b0a2); const bench = mat(0x97908a); const wall = mat(0x7f7a76); const dark = mat(0x5b5652);
  add(new THREE.BoxGeometry(80, 0.4, 90), mat(0x8c867c), 0, -0.215, 0); add(new THREE.BoxGeometry(ALLEY_X * 2, 0.02, ALLEY_Z * 2), floor, 0, -0.01, 0);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(END_X * 2, 0.02, BACK_Z - ALLEY_Z), floor, 0, -0.01, (s * (BACK_Z + ALLEY_Z)) / 2);
    const sh = new THREE.Shape(); sh.moveTo(ALLEY_X, 0); sh.lineTo(ALLEY_X, LIP_Y); sh.lineTo(SLOPE_X, TOP_Y); sh.lineTo(SLOPE_X, 0); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: ALLEY_Z * 2, bevelEnabled: false }); geo.translate(0, 0, -ALLEY_Z); if (s < 0) geo.scale(-1, 1, 1); add(geo, bench);
    add(new THREE.BoxGeometry(8, WALL_Y, ALLEY_Z * 2), wall, s * (SLOPE_X + 4), WALL_Y / 2, 0);
    add(new THREE.BoxGeometry(6, 5, COURT.building.length), dark, s * (SLOPE_X + 5), WALL_Y + 2.5, 0);
  }
  add(new THREE.BoxGeometry(ALLEY_X * 2, 0.012, 0.09), dark, 0, 0, 0); for (const z of [-BACK_Z, BACK_Z]) add(new THREE.BoxGeometry(END_X * 2, 0.012, 0.12), dark, 0, 0, z);
  for (const m of MACAWS) add(new THREE.BoxGeometry(COURT.macaw.depth, COURT.macaw.height, COURT.macaw.width), mat(m.owner === null ? 0xc58a2b : 0xa8402c), m.x, m.y, m.z);
  return g;
}
