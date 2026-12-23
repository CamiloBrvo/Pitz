// Flammes, braises et fumées des torches et des encensoirs, et la lueur qu'ils jettent autour d'eux.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, mix, positionGeometry, sin, smoothstep, texture, time, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { lamps } from './fx-light.ts';
import { air, wisps } from './sky.ts';

type F = THREE.Node<'float'>; type V3 = THREE.Node<'vec3'>;
/** Foyer : `smoke` règle la fumée de 0 à 1. */
export interface Hearth { x: number; y: number; z: number; size: number; smoke: number }
const PUFFS = 14; const EMBERS = 7;

/** Tout le feu du terrain en un seul appel de dessin, animé par la carte graphique. */
export class Fire {
  readonly mesh: THREE.Mesh;

  constructor(list: readonly Hearth[]) {
    const pos: number[] = []; const at: number[] = []; const kind: number[] = []; const tex: number[] = []; const idx: number[] = [];
    // `kind` : x = sorte (0 fumée, 1 flamme, 2 braise) ; y = phase ; z = taille ; w = force de la fumée.
    const quad = (h: Hearth, sort: number, phase: number): void => { const o = pos.length / 3; for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(x, y, 0); at.push(h.x, h.y, h.z); kind.push(sort, phase, h.size, h.smoke); tex.push(x + 0.5, y); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    // Les fumées d'abord : la flamme se dessine par-dessus.
    for (const h of list) for (let i = 0; i < PUFFS; i++) quad(h, 0, i / PUFFS);
    const lit = list.filter((h) => h.size < 3); for (const h of lit) { quad(h, 1, 0); quad(h, 1, 0.5); for (let i = 0; i < EMBERS; i++) quad(h, 2, i / EMBERS); }
    lamps(this, lit.map((h) => ({ x: h.x, y: h.y + h.size * 0.22, z: h.z, power: h.size * h.size })));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // Couleur déjà multipliée par l'opacité : la flamme s'ajoute, la fumée couvre, dans le même matériau.
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    const o = attribute<'vec3'>('at', 'vec3'); const k = attribute<'vec4'>('kind', 'vec4'); const flame = k.x.equal(1); const ember = k.x.equal(2); const pick = (smoke: F, fire: F, spark: F): F => flame.select(fire, ember.select(spark, smoke)) as unknown as F;
    const seed = o.x.mul(1.7).add(o.z).add(k.y.mul(5.3)); const age = fract(time.mul(ember.select(float(0.62), float(0.12))).add(k.y).add(seed.mul(0.31))) as unknown as F; const size = k.z;
    const toEye = cameraPosition.sub(o); const flat = vec2(toEye.x, toEye.z).normalize(); const right = vec3(flat.y, 0, flat.x.negate());
    const gust = sin(time.mul(0.63).add(o.z)).mul(0.5).add(sin(time.mul(1.37).add(o.x)).mul(0.3)); const beat = sin(time.mul(8.3).add(seed)).mul(0.06).add(sin(time.mul(13.1).add(seed.mul(2))).mul(0.04));
    const plume = age.pow(0.7).mul(k.w.mul(0.75).add(0.7)).add(0.15) as unknown as F; const w = pick(plume, float(0.46) as unknown as F, float(0.022) as unknown as F).mul(size); const h = pick(plume, beat.add(k.y.mul(-0.22)).add(0.58) as unknown as F, float(0.022) as unknown as F).mul(size);
    const rise = pick(age.mul(k.w.mul(1.9).add(2.3)).add(0.1) as unknown as F, float(-0.06) as unknown as F, age.mul(1.35).add(0.12) as unknown as F).mul(size);
    // La fumée s'incline avec le vent en montant ; les braises zigzaguent.
    const blow = age.mul(age).mul(gust.mul(0.35).add(0.75)).add(sin(time.mul(0.8).add(k.y.mul(19))).mul(0.09).mul(age)) as unknown as F; const zig = sin(age.mul(9).add(seed.mul(7))).mul(0.12).add(age.mul(gust).mul(0.3)) as unknown as F; const drift = pick(blow, float(0) as unknown as F, zig).mul(size);
    const lean = flame.select(uv().y.mul(uv().y).mul(gust).mul(0.07).mul(size), float(0));
    m.positionNode = o.add(right.mul(positionGeometry.x.mul(w).add(lean))).add(vec3(drift, positionGeometry.y.mul(h).add(rise), drift.mul(ember.select(float(-0.7), float(0.45)))));
    const u = uv(); const vk = varying(k); const va = varying(age); const vs = varying(seed); const map = wisps(); const noise = (p: THREE.Node): THREE.Node<'vec4'> => texture(map, p as THREE.Node<'vec2'>) as unknown as THREE.Node<'vec4'>;
    // Flamme : langues déchirées qui montent, cœur clair, pointes rouges.
    const n1 = noise(vec2(u.x.mul(0.16).add(vs), u.y.mul(0.13).sub(time.mul(0.31)))); const n2 = noise(vec2(u.x.mul(0.3).sub(vs), u.y.mul(0.2).sub(time.mul(0.52))));
    const bend = n1.g.sub(0.5).mul(u.y).mul(1.1); const x = u.x.sub(0.5).add(bend).abs(); const wide = u.y.oneMinus().max(0).pow(0.8).mul(smoothstep(-0.12, 0.2, u.y)).mul(0.4).add(0.004);
    const body = smoothstep(0, 1, float(1).sub(x.div(wide)).add(n2.b.sub(0.5).mul(u.y).mul(2))); const heat = body.mul(u.y.mul(-0.75).add(1.15)).clamp(0, 1) as unknown as F; const cut = smoothstep(1, 0.82, u.y).mul(smoothstep(0.5, 0.42, u.x.sub(0.5).abs()));
    const fire = mix(mix(vec3(0.75, 0.07, 0.01), vec3(1.0, 0.33, 0.045), smoothstep(0.08, 0.42, heat)), vec3(1.0, 0.76, 0.36), smoothstep(0.45, 0.95, heat)).mul(body).mul(cut).mul(heat.mul(3.2).add(0.9));
    // Braise : point vif qui s'éteint en montant.
    const dot = smoothstep(0.5, 0.05, u.sub(0.5).length()).mul(va.oneMinus().pow(1.5)).mul(sin(time.mul(17).add(vs.mul(11))).mul(0.3).add(0.7)); const spark = vec3(1, 0.36, 0.07).mul(dot).mul(6);
    // Fumée : bouffées rongées par les bords, éclairées par le ciel et traversées par le soleil à contre-jour.
    const r = u.sub(0.5).length().mul(2); const fluff = noise(u.mul(0.22).add(vec2(vs.mul(0.37), va.mul(0.25).add(vs)))); const puff = smoothstep(0.12, 0.85, float(1).sub(r).add(fluff.r.sub(0.45).mul(0.75))).mul(smoothstep(1, 0.72, r)).mul(smoothstep(0, 0.1, va)).mul(va.oneMinus().pow(1.2)).mul(vk.w.min(1)).mul(0.95).min(0.8);
    const mu = varying(toEye.normalize().negate().dot(air.sunDir).max(0)); const grey = vec3(0.78, 0.73, 0.68).mul((air.rimCool as unknown as V3).mul(0.24).add((air.sun as unknown as V3).mul(mu.pow(8).mul(2.4).add(0.55))));
    const isFire = vk.x.greaterThan(0.5).and(vk.x.lessThan(1.5)); const isSpark = vk.x.greaterThan(1.5);
    m.colorNode = vec4(isFire.select(fire, isSpark.select(spark, grey.mul(puff))), 1); m.opacityNode = isFire.select(body.mul(cut).mul(0.35), isSpark.select(float(0), puff));
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'FX_fire'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }

  dispose(): void { lamps(this, null); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
