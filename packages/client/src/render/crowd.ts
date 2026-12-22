import * as THREE from 'three/webgpu';
import { attribute, float, instanceIndex, max, positionLocal, sin, smoothstep, time, uniform, vec3, vertexColor } from 'three/tsl';

export type Role = 'noble' | 'villager' | 'servant' | 'musician' | 'priest' | 'guard' | 'king';
export interface Spot { x: number; y: number; z: number; yaw: number; role: Role; seated: boolean }
export interface CrowdModel { near: THREE.BufferGeometry; far: THREE.BufferGeometry; roles: readonly Role[]; seated: boolean; source?: THREE.MeshStandardMaterial }

/** Nombre de spectateurs en modèle détaillé, choisis au plus près de l'allée. */
const NEAR = 70;

/** Foule en instances. Tout le mouvement est calculé par la carte graphique, piloté par trois valeurs. */
export class Crowd {
  readonly group = new THREE.Group();
  /** 0 calme, 1 debout et bras au ciel. */
  readonly #joy = uniform(0); readonly #tension = uniform(0); readonly #hush = uniform(0);
  #joyTarget = 0; #hushTarget = 0;
  count = 0;

  constructor(models: readonly CrowdModel[], spots: readonly Spot[], focus: { x: number; z: number }, seed = 7) {
    let s = seed; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const dist = (p: Spot): number => Math.hypot(p.x - focus.x, (p.z - focus.z) * 0.8); const limit = spots.map(dist).sort((a, b) => a - b)[NEAR] ?? Infinity;
    const byModel = new Map<string, { m: CrowdModel; near: boolean; list: Spot[] }>();
    for (const sp of spots) {
      const fit = models.filter((m) => m.roles.includes(sp.role) && m.seated === sp.seated); const pool = fit.length ? fit : models.filter((m) => m.roles.includes(sp.role));
      if (!pool.length) continue;
      const m = pool[Math.floor(rnd() * pool.length)]; const near = dist(sp) < limit;
      const k = `${models.indexOf(m)}${near}`; let e = byModel.get(k); if (!e) byModel.set(k, (e = { m, near, list: [] })); e.list.push(sp);
    }
    const mat4 = new THREE.Matrix4(); const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const sc = new THREE.Vector3(); const up = new THREE.Vector3(0, 1, 0); const tint = new THREE.Color();
    for (const { m, near, list } of byModel.values()) {
      const geo = (near ? m.near : m.far).clone(); const seedAttr = new Float32Array(list.length); for (let i = 0; i < list.length; i++) seedAttr[i] = rnd();
      geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seedAttr, 1));
      const mesh = new THREE.InstancedMesh(geo, this.#material(m), list.length);
      list.forEach((sp, i) => {
        const h = 0.94 + rnd() * 0.12; p.set(sp.x, sp.y, sp.z); q.setFromAxisAngle(up, Math.PI - sp.yaw + (rnd() - 0.5) * 0.35); sc.set(h, h, h); mesh.setMatrixAt(i, mat4.compose(p, q, sc));
        const v = 0.82 + rnd() * 0.3; mesh.setColorAt(i, tint.setRGB(v, v * (0.95 + rnd() * 0.07), v * (0.9 + rnd() * 0.12)));
      });
      mesh.castShadow = false; mesh.receiveShadow = near; mesh.computeBoundingSphere(); this.group.add(mesh); this.count += list.length;
    }
  }

  #material(m: CrowdModel): THREE.Material {
    const src = m.source; const mat = new THREE.MeshStandardNodeMaterial({ roughness: src ? 0.85 : 0.88, map: src?.map ?? null, normalMap: src?.normalMap ?? null, alphaTest: src?.alphaTest ?? 0, side: src?.side ?? THREE.FrontSide, vertexColors: !src });
    const seed = attribute<'float'>('seed', 'float'); const t = time.add(seed.mul(37)); const y = positionLocal.y;
    const w = smoothstep(0.05, 1.5, y); const energy = this.#joy.mul(seed.mul(0.7).add(0.5)).min(1);
    // Balancement lent, inclinaison vers le terrain sous tension, bonds quand on marque.
    const sway = sin(t.mul(seed.mul(0.8).add(0.8))).mul(0.022).add(sin(t.mul(3.1).add(seed.mul(9))).mul(0.028).mul(energy)).mul(w).mul(float(1).sub(this.#hush.mul(0.85)));
    const hop = max(0, sin(t.mul(seed.mul(2).add(8.5)))).mul(0.17).mul(energy).mul(m.seated ? 0.45 : 1);
    const lean = this.#tension.mul(0.09).mul(w).mul(w);
    // Bras : poids fourni par le modèle (uv1.x), sinon déduit de l'écart au corps. Étoffes et plumes : uv1.y.
    const real = m.near.hasAttribute('uv1') && m.far.hasAttribute('uv1'); const w1 = attribute<'vec2'>(real ? 'uv1' : 'normal', 'vec2');
    const arm = (real ? w1.x : smoothstep(0.17, 0.3, positionLocal.x.abs()).mul(smoothstep(0.55, 0.75, y))).mul(energy);
    const lift = arm.mul(real ? float(0.34).add(sin(t.mul(9)).mul(0.05)) : float(1.42).sub(y).mul(1.7).add(sin(t.mul(9)).mul(0.05)));
    const loose = real ? w1.y.mul(sin(t.mul(2.3).add(y.mul(5)))).mul(0.018) : float(0);
    mat.positionNode = positionLocal.add(vec3(sway.add(loose), hop.add(lift), lean.add(sway.mul(0.4)))); void instanceIndex; void vertexColor;
    return mat;
  }

  cheer(k: number): void { this.#joyTarget = Math.max(this.#joyTarget, k); }
  hush(on: boolean): void { this.#hushTarget = on ? 1 : 0; }
  update(dt: number, tension: number): void {
    this.#joyTarget = Math.max(0, this.#joyTarget - dt * 0.3); this.#joy.value += (this.#joyTarget - this.#joy.value) * Math.min(1, dt * 6);
    this.#tension.value += (tension - this.#tension.value) * Math.min(1, dt * 3); this.#hush.value += (this.#hushTarget - this.#hush.value) * Math.min(1, dt * 3);
  }
  dispose(): void { for (const o of this.group.children) { const m = o as THREE.InstancedMesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } this.group.removeFromParent(); }
}

/** Silhouettes simples, tant que les vrais personnages ne sont pas chargés. */
export function placeholderCrowd(): CrowdModel[] {
  const make = (cloth: number, skin: number, hat: number | null, seated: boolean): THREE.BufferGeometry => {
    const parts: [THREE.BufferGeometry, number][] = []; const drop = seated ? 0.42 : 0;
    const add = (g: THREE.BufferGeometry, c: number, x: number, y: number, z = 0): void => { g.translate(x, y - drop, z); parts.push([g.toNonIndexed(), c]); };
    add(new THREE.CylinderGeometry(0.13, 0.2, 0.85, 8), cloth, 0, 0.43 + drop); add(new THREE.CapsuleGeometry(0.15, 0.3, 2, 8), skin, 0, 1.08); add(new THREE.SphereGeometry(0.1, 8, 6), skin, 0, 1.47); add(new THREE.SphereGeometry(0.105, 8, 6), 0x140d0a, 0, 1.5, -0.02);
    for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.04, 0.42, 2, 6), skin, s * 0.24, 1.0);
    if (hat !== null) add(new THREE.ConeGeometry(0.17, 0.3, 8), hat, 0, 1.68);
    let n = 0; for (const [g] of parts) n += g.attributes.position.count; const P = new Float32Array(n * 3); const N = new Float32Array(n * 3); const C = new Float32Array(n * 3); let o = 0; const c = new THREE.Color();
    for (const [g, col] of parts) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); c.set(col); for (let i = 0; i < g.attributes.position.count; i++) c.toArray(C, (o + i) * 3); o += g.attributes.position.count; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
  };
  const list: CrowdModel[] = []; const add = (roles: Role[], cloth: number, skin: number, hat: number | null, seated = false): void => { const g = make(cloth, skin, hat, seated); list.push({ near: g, far: g, roles, seated }); };
  add(['villager'], 0xd8c8a6, 0x7d4a2e, null); add(['villager'], 0xb14a2e, 0x8a5636, null); add(['villager'], 0xcdb98e, 0x6f4228, 0xb99a5e); add(['noble', 'king'], 0xe9e0cd, 0x8a5433, 0x2c7f62); add(['noble'], 0x9b2f22, 0x7b4a2f, 0x2f8a8c); add(['noble'], 0xe4d6b4, 0x84502f, 0x1f6d54, true); add(['servant'], 0xcfc0a0, 0x70422a, null); add(['musician'], 0xc88a3c, 0x6d3f27, 0xe6dcc6); add(['priest'], 0x2a2320, 0x6d3f27, 0x20403a); add(['guard'], 0xa7602f, 0x70422a, 0x8d3a24);
  return list;
}
