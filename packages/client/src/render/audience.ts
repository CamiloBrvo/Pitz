import * as THREE from 'three/webgpu';
import { ALLEY_Z, BACK_Z, SLOPE_X } from '@pitz/game-core';
import type { Venue } from '../app/contracts.ts';
import type { Role, Spot } from './crowd.ts';

const G = 1; const X0 = -24; const Z0 = -40; const NX = 48; const NZ = 80;
/** Surfaces horizontales du décor, rangées par case de 1 m : trouver un appui coûte quelques triangles. */
class Floor {
  readonly #cells: number[][] = Array.from({ length: NX * NZ }, () => []);
  readonly #t: number[] = [];
  constructor(root: THREE.Object3D) {
    const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3(); const n = new THREE.Vector3(); const e = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const pos = m.geometry.attributes.position; const ix = m.geometry.index; const count = ix ? ix.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        a.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(m.matrixWorld);
        n.subVectors(b, a).cross(e.subVectors(c, a)); const l = n.length(); if (l < 1e-7 || n.y / l < 0.9) continue;
        const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - X0) / G)); const x1 = Math.min(NX - 1, Math.floor((Math.max(a.x, b.x, c.x) - X0) / G));
        const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - Z0) / G)); const z1 = Math.min(NZ - 1, Math.floor((Math.max(a.z, b.z, c.z) - Z0) / G));
        if (x0 > x1 || z0 > z1) continue; const k = this.#t.length; this.#t.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.#cells[z * NX + x].push(k);
      }
    });
  }
  /** Appui le plus haut sous `top`, ou null. */
  at(x: number, z: number, top: number): number | null {
    const cx = Math.floor((x - X0) / G); const cz = Math.floor((z - Z0) / G); if (cx < 0 || cz < 0 || cx >= NX || cz >= NZ) return null;
    const t = this.#t; let best: number | null = null;
    for (const k of this.#cells[cz * NX + cx]) {
      const d = (t[k + 5] - t[k + 8]) * (t[k] - t[k + 6]) + (t[k + 6] - t[k + 3]) * (t[k + 2] - t[k + 8]); if (Math.abs(d) < 1e-9) continue;
      const u = ((t[k + 5] - t[k + 8]) * (x - t[k + 6]) + (t[k + 6] - t[k + 3]) * (z - t[k + 8])) / d; const v = ((t[k + 8] - t[k + 2]) * (x - t[k + 6]) + (t[k] - t[k + 6]) * (z - t[k + 8])) / d;
      if (u < 0 || v < 0 || u + v > 1) continue; const y = u * t[k + 1] + v * t[k + 4] + (1 - u - v) * t[k + 7]; if (y < top && (best === null || y > best)) best = y;
    }
    return best;
  }
}

/**
 * Place le public sur les surfaces réelles du décor (placement ROUGE, PROMPT section 8) :
 * nobles à l'est et à l'ouest, roi au centre est, peuple au nord, prêtres, gardes et musiciens au sud.
 * Vendeurs et porteurs circulent dans des couloirs laissés libres, au nord derrière les gradins et au sud derrière les musiciens (ROUGE).
 */
/** Couloirs des passants : le premier fait le tour des gradins, le second longe le sud. Nombres pairs x, z ; `stops` = étapes où l'on s'arrête. */
const LANES: readonly { at: readonly number[]; stops: readonly number[]; top: number }[] = [
  { at: [-12.6, -16.2, -12.6, -21, -11.8, -25.2, -6, -25.4, 0, -25.4, 6, -25.4, 11.8, -25.2, 12.6, -21, 12.6, -16.2], stops: [1, 3, 5, 7], top: 4 },
  { at: [-13, 22.5, -9.5, 26.2, -3, 26.6, 4, 26.6, 9.5, 26.2, 13, 22.5], stops: [1, 3, 4], top: 2 },
];
const LANE_Z = -25.3;
/** Musiciens : x, z, modèle (m1 trompe, m2 tambour, m3 carapace, m4 hochets). */
const BAND: readonly (readonly [number, number, string])[] = [[-5.2, 22.05, 'm2'], [-3.4, 22.05, 'm2'], [-1.6, 22.05, 'm2'], [-4.3, 22.75, 'm1'], [-2.5, 22.75, 'm1'], [-6.05, 22.2, 'm3'], [-0.75, 22.2, 'm3'], [-5.6, 23.05, 'm4'], [-1.15, 23.0, 'm4']];
/** Sud-est : x, z, rang, modèle, point regardé (le milieu du groupe, tiré vers le terrain). */
const COURT_SOUTH: readonly (readonly [number, number, Role, string, number, number])[] = [
  [1.55, 22.5, 'priest', '', 2.6, 21.6], [2.25, 22.15, 'noble', 'noble_m2', 1.6, 21.2], [2.2, 22.95, 'priest', '', 1.9, 21.4],
  [3.35, 23.5, 'servant', 'servant_f1', 3.6, 21],
  [3.95, 22.3, 'noble', 'noble_m1', 4.9, 21.7], [4.75, 22.45, 'priest', '', 4.0, 21.6],
  [4.6, 24.1, 'priest', '', 5.4, 23.2], [5.35, 23.95, 'noble', 'noble_f1', 4.7, 23],
  [6.0, 22.75, 'servant', 'servant_m1', 6.2, 20],
  [6.55, 22.25, 'priest', '', 7.3, 21.4], [7.3, 22.4, 'noble', 'noble_m2', 6.5, 21.6], [7.05, 23.05, 'priest', '', 6.9, 21.2], [7.45, 24.2, 'servant', 'servant_f1', 6.6, 22],
];

/**
 * Peuple au loin, au sud (ROUGE) : petits groupes sur le grand escalier du bâtiment 11 (debout : seuls les nobles ont un corps assis), passage libre au milieu, et curieux au bord de la terrasse.
 * L'escalier hiéroglyphique (x = 24 à 43) reste vide, comme l'axe du jeu. x, marche (0 à 33, ou -1 : terrasse), rang, assis.
 */
const FAR_SOUTH: readonly (readonly [number, number, Role, boolean])[] = [
  [-12.6, 5, 'villager', false], [-13.5, 5, 'villager', false], [-13.1, 7, 'villager', false], [-15.0, 6, 'villager', false],
  [-17.6, 11, 'villager', false], [-18.5, 11, 'villager', false], [-19.6, 12, 'servant', false], [-18.1, 13, 'villager', false], [-20.4, 10, 'villager', false],
  [-13.3, 18, 'noble', true], [-14.3, 18, 'noble', true], [-13.8, 20, 'servant', false],
  [-23.2, 4, 'villager', false], [-24.1, 4, 'villager', false], [-25.4, 5, 'villager', false], [-23.8, 6, 'villager', false],
  [-21.7, 21, 'villager', false], [-22.7, 21, 'villager', false], [-23.4, 23, 'villager', false],
  [-16.2, 27, 'priest', false], [-17.1, 27, 'priest', false], [-28.4, 15, 'villager', false], [-29.4, 15, 'villager', false], [-28.9, 17, 'villager', false], [-31.2, 8, 'villager', false], [-32.1, 9, 'villager', false],
  [12.7, -1, 'noble', false], [13.6, -1, 'noble', false], [14.7, -1, 'servant', false], [18.4, -1, 'villager', false], [19.2, -1, 'villager', false], [23.6, -1, 'villager', false], [24.5, -1, 'villager', false], [25.7, -1, 'villager', false], [29.8, -1, 'noble', false], [30.7, -1, 'servant', false],
];

export function audience(venue: Venue, ground: THREE.Object3D, wanted: number, seed = 11): Spot[] {
  let s = seed; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const floor = new Floor(ground);
  const out: Spot[] = [];
  const put = (x: number, z: number, role: Role, seated: boolean, top: number, min = -0.5): boolean => {
    // Places réservées : dais du roi, torches et encensoirs.
    if (venue === 'copan' && ((role !== 'king' && x > 0 && Math.abs(z) < 2.3 && Math.abs(x - SLOPE_X - 1.5) < 2.5) || (Math.abs(Math.abs(x) - 7) < 1 && Math.abs(z - 20.9) < 0.9))) return false;
    if (venue === 'copan' && Math.abs(z - LANE_Z) < 0.62) return false;
    const y = floor.at(x, z, top); if (y === null || y < min) return false;
    for (const o of out) if (Math.abs(o.y - y) < 0.6 && (o.x - x) ** 2 + (o.z - z) ** 2 < 0.24) return false;
    const tz = Math.max(-ALLEY_Z, Math.min(ALLEY_Z, z * 0.7)); const tx = Math.abs(z) > BACK_Z ? x * 0.3 : 0;
    out.push({ x, y, z, yaw: Math.atan2(tx - x, -(tz - z)), role, seated }); return true;
  };
  const fill = (count: number, make: () => [number, number, Role, boolean, number, number?]): void => { const goal = out.length + count; for (let t = 0; t < count * 14 && out.length < goal; t++) put(...make()); };

  if (venue === 'village') {
    fill(Math.min(40, wanted), () => { const side = rnd() < 0.5 ? -1 : 1; return rnd() < 0.7 ? [side * (SLOPE_X + 0.5 + rnd() * 1.6), (rnd() - 0.5) * 26, 'villager', false, 7] : [(rnd() - 0.5) * 12, -(BACK_Z + 0.8 + rnd() * 2), 'villager', false, 7]; });
    return out;
  }
  put(SLOPE_X + 0.95, 0, 'king', true, 5.6, 3); for (const z of [-2.6, 2.6]) put(SLOPE_X + 1.0, z, 'servant', false, 5.6, 3);
  fill(Math.round(wanted * 0.24), () => { const side = rnd() < 0.5 ? -1 : 1; const front = rnd() < 0.55; return [side * (SLOPE_X + (front ? 0.55 : 1.25) + rnd() * 0.25), (rnd() - 0.5) * 26, rnd() < 0.9 ? 'noble' : 'servant', front && rnd() < 0.4, 5.6, 3]; });
  fill(Math.round(wanted * 0.6), () => [(rnd() - 0.5) * 30, -(BACK_Z + 0.4 + rnd() * 9), 'villager', false, 9]);
  // Orchestre à places fixes, les mêmes à toutes les qualités : on peut le filmer de près. Tambours devant, trompes entre deux tambours.
  for (const [x, z, m] of BAND) { const n = out.length; if (put(x, z, 'musician', false, 4) && out[n]) { out[n].model = `musician_${m}`; out[n].yaw = 0; } }
  // Prêtres et dignitaires par petits groupes qui se parlent, un serviteur entre deux.
  for (const [x, z, role, m, ex, ez] of COURT_SOUTH) { const n = out.length; if (put(x, z, role, false, 4) && out[n]) { if (m) out[n].model = m; out[n].yaw = Math.PI - Math.atan2(ex - x, ez - z); } }
  fill(Math.round(wanted * 0.05), () => [(rnd() < 0.5 ? -1 : 1) * (7.6 + rnd() * 2.5), BACK_Z + rnd() * 4, 'guard', false, 4]);
  if (wanted > 200) FAR_SOUTH.forEach(([x, k, role, seated], i) => { out.push({ x, y: k < 0 ? 13.5 : (k + 1) * 0.397, z: k < 0 ? 71.5 + (i % 3) * 0.3 : 58.1 + k * 0.38, yaw: Math.atan2(-x * 0.6, 70) + ((i * 7) % 5 - 2) * 0.12, role, seated }); });
  // Deux paires de porteurs parmi les étals de la place du nord (ROUGE).
  if (wanted > 200) for (const [x, z, yaw] of [[-10.4, -57.2, 0.4], [-10.9, -66.8, 2.6], [10.8, -56.9, -0.5], [11.6, -67.6, -2.4]]) out.push({ x, y: 0, z, yaw, role: 'servant', seated: false });
  // Enfants devant leurs parents, un pour douze villageois.
  const folk = out.filter((o) => o.role === 'villager' && o.z < 40); for (let k = 0; k < folk.length; k += 12) { const o = folk[k]; const n = out.length; if (put(o.x + (rnd() < 0.5 ? -0.5 : 0.5), o.z + 0.12, 'villager', false, o.y + 0.3) && out[n]) out[n].child = true; }
  const paths = LANES.map((l) => { const at: number[] = []; for (let i = 0; i < l.at.length; i += 2) at.push(l.at[i], floor.at(l.at[i], l.at[i + 1], l.top) ?? 0, l.at[i + 1]); return { at: Float32Array.from(at), stops: l.stops }; });
  const walkers = Math.max(3, Math.round(wanted * 0.026)); for (let i = 0; i < walkers; i++) { const p = paths[i % 3 === 2 ? 1 : 0]; out.push({ x: p.at[0], y: p.at[1], z: p.at[2], yaw: 0, role: 'villager', seated: false, path: p }); }
  return out;
}
