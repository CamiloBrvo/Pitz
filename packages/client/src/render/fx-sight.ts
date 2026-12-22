import * as THREE from 'three/webgpu';
import { worldPositions } from './fx-geometry.ts';

/** Zone où la caméra peut se trouver (voir follow-camera.ts et la caméra du menu dans app.ts). */
const EYES = { x: [-7.6, -2.5, 2.5, 7.6], z: [-20, -11, -2, 8, 17, 26.6], y: 6.8 };
const GRID = { x0: -130, z0: -236, nx: 244, nz: 532 };
const AZ = 720; const STEP = 2.5; const NEAR = 132; const WIDE = 25; const FAR = 72; const TAU = Math.PI * 2;

/**
 * Ce que le terrain laisse voir. Les bâtiments sont réduits à une carte de hauteurs ; pour chaque point
 * de vue, on retient l'angle du relief le plus haut déjà rencontré. Un objet sous cet angle est caché.
 */
export class Sight {
  readonly #near = new Float32Array(EYES.x.length * EYES.z.length * AZ * NEAR); readonly #far = new Float32Array(AZ * FAR);

  constructor(solids: readonly THREE.Object3D[], ground: (x: number, z: number) => number) {
    const { x0, z0, nx, nz } = GRID; const top = new Float32Array(nx * nz).fill(-5);
    for (const s of solids) { s.updateMatrixWorld(true); s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !/scaffold/i.test(m.name)) raise(top, m); }); }
    // Minimum des voisins : un rebord mince ou une arête ne cache rien.
    const low = new Float32Array(top.length).fill(-5);
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { let v = Infinity; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) v = Math.min(v, top[(k + b) * nx + i + a]); low[k * nx + i] = v; }
    let o = 0;
    for (const ex of EYES.x) for (const ez of EYES.z) for (let a = 0; a < AZ; a++) {
      const c = Math.cos((a / AZ) * TAU) * STEP; const s = Math.sin((a / AZ) * TAU) * STEP; let best = -9;
      for (let d = 1; d <= NEAR; d++) { const i = Math.floor(ex + c * d - x0); const k = Math.floor(ez + s * d - z0); if (i >= 0 && k >= 0 && i < nx && k < nz) { const v = (low[k * nx + i] - EYES.y) / (d * STEP); if (v > best) best = v; } this.#near[o++] = best; }
    }
    for (let a = 0; a < AZ; a++) { let best = -9; for (let d = 1; d <= FAR; d++) { const r = d * WIDE; if (r > 200) best = Math.max(best, (ground(Math.cos((a / AZ) * TAU) * r, Math.sin((a / AZ) * TAU) * r) - EYES.y - 2) / r); this.#far[a * FAR + d - 1] = best; } }
  }

  /** Vrai si un objet de rayon `r` dont le sommet est à la hauteur `y` dépasse, vu d'un point au moins. */
  sees(x: number, y: number, z: number, r: number): boolean {
    let e = 0;
    for (const ex of EYES.x) for (const ez of EYES.z) {
      const dx = x - ex; const dz = z - ez; const d = Math.hypot(dx, dz); const near = Math.min(NEAR, Math.floor((d - r) / STEP) - 1); if (near < 1) return true;
      const t = (y - EYES.y) / d; const a = Math.round((Math.atan2(dz, dx) / TAU + 1) * AZ); const w = Math.min(60, Math.ceil((r / d / TAU) * AZ)); const far = Math.min(FAR, Math.floor((d - r - 40) / WIDE) - 1);
      for (const k of [a, a - w, a + w]) { const q = k % AZ; if (t > this.#near[(e * AZ + q) * NEAR + near - 1] && (far < 1 || t > this.#far[q * FAR + far - 1])) return true; }
      e++;
    }
    return false;
  }

  /** Index des triangles de `m` visibles depuis le terrain, sans les faces toujours tournées de dos. */
  visible(m: THREE.Mesh, both = false): Uint32Array {
    const p = worldPositions(m); const src = m.geometry.index; const n = src ? src.count : p.length / 3; const out: number[] = []; const [x0, x1] = [EYES.x[0], EYES.x[EYES.x.length - 1]]; const [z0, z1] = [EYES.z[0], EYES.z[EYES.z.length - 1]];
    for (let i = 0; i < n; i += 3) {
      const a = src ? src.getX(i) : i; const b = src ? src.getX(i + 1) : i + 1; const c = src ? src.getX(i + 2) : i + 2; const ax = p[a * 3]; const ay = p[a * 3 + 1]; const az = p[a * 3 + 2];
      const ux = p[b * 3] - ax; const uy = p[b * 3 + 1] - ay; const uz = p[b * 3 + 2] - az; const vx = p[c * 3] - ax; const vy = p[c * 3 + 1] - ay; const vz = p[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
      if (!both && nx * ((nx > 0 ? x1 : x0) - ax) + ny * ((ny > 0 ? EYES.y : 0.5) - ay) + nz * ((nz > 0 ? z1 : z0) - az) <= 0) continue;
      const cx = ax + (ux + vx) / 3; const cz = az + (uz + vz) / 3; const r = Math.sqrt(Math.max((ax - cx) ** 2 + (az - cz) ** 2, (ax + ux - cx) ** 2 + (az + uz - cz) ** 2, (ax + vx - cx) ** 2 + (az + vz - cz) ** 2));
      if (this.sees(cx, ay + Math.max(0, uy, vy), cz, r)) out.push(a, b, c);
    }
    return new Uint32Array(out);
  }
}

/** Écrit la hauteur des faces d'un maillage dans la carte. */
function raise(top: Float32Array, m: THREE.Mesh): void {
  const p = worldPositions(m); const src = m.geometry.index; const n = src ? src.count : p.length / 3; const { x0, z0, nx, nz } = GRID;
  for (let i = 0; i < n; i += 3) {
    const a = (src ? src.getX(i) : i) * 3; const b = (src ? src.getX(i + 1) : i + 1) * 3; const c = (src ? src.getX(i + 2) : i + 2) * 3;
    const ax = p[a] - x0; const az = p[a + 2] - z0; const bx = p[b] - x0; const bz = p[b + 2] - z0; const cx = p[c] - x0; const cz = p[c + 2] - z0; const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-6) continue;
    const i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx))); const k1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    for (let k = Math.max(0, Math.floor(Math.min(az, bz, cz))); k <= k1; k++) for (let q = Math.max(0, Math.floor(Math.min(ax, bx, cx))); q <= i1; q++) {
      const x = q + 0.5; const z = k + 0.5; const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d; const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u < 0 || v < 0 || u + v > 1) continue;
      const y = u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1]; if (y > top[k * nx + q]) top[k * nx + q] = y;
    }
  }
}
