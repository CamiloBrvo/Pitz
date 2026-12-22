import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, float, fract, mix, mx_noise_float, positionGeometry, sin, smoothstep, time, uv, varying, vec2, vec3, vec4 } from 'three/tsl';

/** Foyer : `smoke` règle la fumée de 0 à 1. */
export interface Hearth { x: number; y: number; z: number; size: number; smoke: number }
const PUFFS = 9;

/** Toutes les flammes et fumées du terrain en un seul appel de dessin, animées par la carte graphique. */
export class Fire {
  readonly mesh: THREE.Mesh;

  constructor(list: readonly Hearth[]) {
    const pos: number[] = []; const at: number[] = []; const kind: number[] = []; const tex: number[] = []; const idx: number[] = [];
    // `kind` : x = -1 pour une flamme, sinon phase de la bouffée ; y = taille ; z = force de la fumée.
    const quad = (h: Hearth, phase: number): void => { const o = pos.length / 3; for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(x, y, 0); at.push(h.x, h.y, h.z); kind.push(phase, h.size, h.smoke); tex.push(x + 0.5, y); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const h of list) { for (let i = 0; i < PUFFS; i++) quad(h, i / PUFFS); if (h.size < 3) quad(h, -1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // Couleur déjà multipliée par l'opacité : la flamme s'ajoute, la fumée couvre, dans le même matériau.
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    const o = attribute<'vec3'>('at', 'vec3'); const k = attribute<'vec3'>('kind', 'vec3'); const flame = k.x.lessThan(0); const seed = o.x.mul(1.7).add(o.z);
    const age = fract(time.mul(0.17).add(k.x).add(seed.mul(0.31))); const toEye = cameraPosition.sub(o); const flat = vec2(toEye.x, toEye.z).normalize(); const right = vec3(flat.y, 0, flat.x.negate());
    const w = flame.select(float(0.24), age.mul(0.8).add(0.2)).mul(k.y); const h = flame.select(sin(time.mul(9).add(seed)).mul(0.05).add(0.44), age.mul(0.8).add(0.2)).mul(k.y);
    const rise = flame.select(float(-0.05), age.mul(1.9).add(0.08)).mul(k.y); const drift = flame.select(float(0), age.mul(age).mul(0.55).add(sin(time.mul(0.7).add(k.x.mul(9))).mul(0.07).mul(age))).mul(k.y);
    m.positionNode = o.add(right.mul(positionGeometry.x).mul(w)).add(vec3(drift, positionGeometry.y.mul(h).add(rise), drift.mul(0.4)));
    const u = uv(); const vk = varying(k); const va = varying(age); const n = mx_noise_float(vec3(u.x.mul(3), u.y.mul(2.4).sub(time.mul(2.1)), varying(seed)));
    // Flamme : goutte étroite, cœur clair, bords orangés.
    const tip = u.y.oneMinus(); const body = smoothstep(0, 0.32, float(0.5).sub(u.x.add(n.mul(0.16).mul(u.y)).sub(0.5).abs().div(tip.mul(smoothstep(-0.18, 0.22, u.y)).mul(0.95).add(0.02))));
    const fire = mix(color(0xff5a12), color(0xffd58a), smoothstep(0.35, 1, body.mul(tip.mul(0.5).add(0.62)))).mul(body).mul(2.1);
    const r = u.sub(0.5).length().mul(2); const puff = smoothstep(1, 0.1, r.add(n.mul(0.35))).mul(smoothstep(0, 0.14, va)).mul(va.oneMinus()).mul(vk.z).mul(0.2); const grey = mix(color(0xcdb9a2), color(0xe6d9c6), va);
    m.colorNode = vec4(vk.x.lessThan(0).select(fire, grey.mul(puff)), 1); m.opacityNode = vk.x.lessThan(0).select(body.mul(0.25), puff);
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'FX_fire'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }

  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
