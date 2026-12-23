import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, cos, dFdx, dFdy, float, fract, length, mix, mod, positionGeometry, positionWorld, sin, smoothstep, time, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { air } from './sky.ts';
import { gustNode, windClock, windDir } from './wind.ts';

type F = THREE.Node<'float'>; type V3 = THREE.Node<'vec3'>;

/** Force de la poussière en suspension : 1 à l'aube, presque rien à midi. Réglée par Stage. */
export const moteGlow = uniform(1);

/** Vie discrète autour du terrain : pollen, feuilles emportées, papillons, aras rouges par couples et rapaces au loin. Cinq appels de dessin, tout est calculé par la carte graphique. */
export class Life {
  readonly group = new THREE.Group();

  /** `spots` : massifs fleuris où volent les papillons. */
  constructor(motes: number, birds: number, leaves = 0, spots: readonly (readonly [number, number, number])[] = []) {
    if (leaves) this.group.add(this.#leaves(leaves)); if (spots.length) this.group.add(this.#butterflies(spots)); if (birds) this.group.add(this.#macaws(10));
    if (motes) this.group.add(this.#motes(motes)); if (birds) this.group.add(this.#birds(birds));
  }

  #motes(n: number): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.instanceCount = n;
    const s = new Float32Array(n * 4); let k = 3; for (let i = 0; i < s.length; i++) s[i] = (k = (k * 16807) % 2147483647) / 2147483647; g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const a = attribute<'vec4'>('seed', 'vec4'); const box = vec3(16, 5, 16); const t = time.mul(a.w.mul(0.5).add(0.5));
    // Les grains restent dans une boîte qui suit la caméra, sans saut visible : ils s'effacent près des bords.
    const p = a.xyz.mul(box).add(vec3(sin(t.mul(0.5).add(a.x.mul(40))).mul(0.5).add(windDir.x.mul(windClock).mul(0.22)), sin(t.mul(0.37).add(a.y.mul(50))).mul(0.3), cos(t.mul(0.43).add(a.z.mul(60))).mul(0.5).add(windDir.y.mul(windClock).mul(0.22))));
    const rel = mod(p.sub(cameraPosition), box).sub(box.mul(0.5)); const c = cameraPosition.add(rel); const d = length(rel.xz);
    const to = rel.negate().normalize(); const right = vec3(to.z, 0, to.x.negate()).normalize(); const up = to.cross(right); const size = a.w.mul(0.007).add(0.005);
    m.positionNode = c.add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(size));
    const fade = smoothstep(8, 5, d).mul(smoothstep(1.6, 3.4, d)).mul(sin(t.mul(1.3).add(a.x.mul(90))).mul(0.4).add(0.6)).mul(smoothstep(0.1, 0.8, c.y));
    m.colorNode = color(0xffd9a0); m.opacityNode = smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(varying(fade)).mul(0.5).mul(moteGlow);
    const o = new THREE.Mesh(g, m); o.name = 'FX_motes'; o.frustumCulled = false; o.renderOrder = 3; return o;
  }

  /** Lumière simple des petites choses vivantes : soleil des deux côtés, ciel, sans carte d'ombre. */
  #lit(base: V3, through: number): V3 {
    const n = dFdx(positionWorld).cross(dFdy(positionWorld)).normalize(); const l = n.dot(air.sunDir); const face = n.dot(cameraPosition.sub(positionWorld)).sign(); const lit = l.mul(face); return base.mul(air.sun.mul(lit.clamp().add(lit.negate().clamp().mul(through))).mul(1.5).add(air.mid.mul(0.55)).add(0.1)) as unknown as V3;
  }

  /** Feuilles sèches que le vent traîne et fait tournoyer, autour de la caméra. */
  #leaves(n: number): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0.42, 0.12, -0.1, 0, 0, 1, -0.42, 0.12, -0.1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
    const s = new Float32Array(n * 4); let k = 91; for (let i = 0; i < s.length; i++) s[i] = (k = (k * 16807) % 2147483647) / 2147483647; g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.name = 'MAT_leaf_blown'; const a = attribute<'vec4'>('seed', 'vec4'); const box = vec3(34, 9, 34); const v = a.w.mul(0.9).add(0.9); const t = windClock.mul(v);
    const p = a.xyz.mul(box).add(vec3(windDir.x.mul(t).mul(1.7).add(sin(t.mul(1.1).add(a.z.mul(40))).mul(0.7)), t.mul(-0.42), windDir.y.mul(t).mul(1.7).add(cos(t.mul(0.9).add(a.x.mul(40))).mul(0.7)))); const half = box.mul(0.5);
    const c = vec3(cameraPosition.x, float(4.5), cameraPosition.z); const rel = mod(p.sub(c), box).sub(half); const w = c.add(rel).toVar(); const near = smoothstep(17, 12, length(rel.xz)).mul(smoothstep(2.2, 4, length(w.sub(cameraPosition)))).mul(smoothstep(0, 0.4, w.y)).mul(smoothstep(9, 7.4, w.y)); const up = gustNode(w as unknown as V3).mul(0.9);
    const r1 = t.mul(3.1).add(a.x.mul(60)); const r2 = t.mul(2.3).add(a.y.mul(60)); const q = positionGeometry.mul(a.w.mul(0.025).add(0.032)).mul(near); const y1 = vec3(q.x.mul(cos(r1)).add(q.y.mul(sin(r1))), q.y.mul(cos(r1)).sub(q.x.mul(sin(r1))), q.z); const z1 = vec3(y1.x.mul(cos(r2)).add(y1.z.mul(sin(r2))), y1.y.add(y1.z.mul(sin(r1.mul(0.7))).mul(0.6)), y1.z.mul(cos(r2)).sub(y1.x.mul(sin(r2))));
    m.positionNode = w.add(z1).add(vec3(0, up, 0)); const hue = varying(a.z); m.colorNode = this.#lit(mix(mix(color(0x7a4a22), color(0xb98a2e), smoothstep(0.2, 0.6, hue)), color(0x6f7f2c), smoothstep(0.7, 0.95, hue)) as unknown as V3, 0.7);
    const o = new THREE.Mesh(g, m); o.name = 'FX_leaves'; o.frustumCulled = false; return o;
  }

  /** Papillons : morphos bleus, piérides jaunes, monarques. Vol en zigzag, pauses ailes jointes. */
  #butterflies(spots: readonly (readonly [number, number, number])[]): THREE.Mesh {
    const per = 5; const n = spots.length * per; const g = new THREE.InstancedBufferGeometry(); const p: number[] = []; const id: number[] = [];
    const q: number[] = [];
    // Aile antérieure puis postérieure, en éventail depuis l'attache ; uv = distance au bord, nervure. Le corps porte u = -1.
    const wings = [[[0.06, -0.2], [0.3, -0.52], [0.58, -0.75], [0.82, -0.84], [0.97, -0.8], [1, -0.66], [0.92, -0.44], [0.84, -0.22], [0.72, -0.04], [0.4, 0.04], [0.06, 0.02]], [[0.06, -0.04], [0.42, -0.06], [0.66, 0.02], [0.78, 0.18], [0.76, 0.38], [0.64, 0.55], [0.48, 0.66], [0.34, 0.68], [0.2, 0.52], [0.05, 0.22]]];
    for (const e of [-1, 1]) for (const [w, out] of wings.entries()) { const o = p.length / 3; p.push(0.03 * e, w * -0.012, w * 0.06 - 0.08); q.push(0, 0.5); out.forEach(([x, z], i) => { p.push(x * e, w * -0.012, z); q.push(1, i / (out.length - 1)); if (i) id.push(o, o + i, o + i + 1); }); }
    const c0 = p.length / 3; for (const [z, r] of [[-0.34, 0.035], [-0.12, 0.075], [0.46, 0.02]]) for (const [x, y] of [[r, 0], [0, r], [-r, 0], [0, -r]]) { p.push(x, y, z); q.push(-1, 0); } for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) { const a = c0 + k * 4 + i; const b = c0 + k * 4 + ((i + 1) % 4); id.push(a, b, a + 4, b, b + 4, a + 4); }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(q, 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.instanceCount = n; const s = new Float32Array(n * 4); const h = new Float32Array(n * 4); let k = 51; const rnd = (): number => (k = (k * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const [x, y, z] = spots[i % spots.length]; h.set([x, y, z, rnd()], i * 4); s.set([rnd(), rnd(), rnd(), rnd()], i * 4); } g.setAttribute('home', new THREE.InstancedBufferAttribute(h, 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.name = 'MAT_butterfly'; const a = attribute<'vec4'>('seed', 'vec4'); const H = attribute<'vec4'>('home', 'vec4');
    const path = (t: F): V3 => vec3(sin(t.mul(0.31).add(a.x.mul(50))).mul(3.4).add(sin(t.mul(1.3).add(a.y.mul(50))).mul(0.7)), sin(t.mul(0.53).add(a.z.mul(40))).mul(0.55).add(sin(t.mul(3.7).add(a.x.mul(30))).mul(0.12)).add(1.35), cos(t.mul(0.27).add(a.z.mul(50))).mul(3).add(cos(t.mul(1.1).add(a.w.mul(50))).mul(0.7))) as unknown as V3;
    const t = time.mul(a.w.mul(0.4).add(0.8)) as unknown as F; const c = path(t); const f0 = path(t.add(0.12) as unknown as F).sub(c); const f = vec3(f0.x, 0, f0.z).normalize(); const r = vec3(f.z.negate(), 0, f.x); const beat = sin(time.mul(a.x.mul(9).add(17)).add(a.y.mul(60))).mul(0.95).add(0.35); const v = positionGeometry.mul(a.z.mul(0.02).add(0.045)); const x = v.x.abs();
    m.positionNode = H.xyz.add(c).add(r.mul(v.x.mul(beat.cos()))).add(vec3(0, x.mul(beat.sin()).add(positionGeometry.y.mul(0.05)), 0)).add(f.mul(v.z.negate()));
    const kind = varying(H.w); const U = uv(); const rim = U.x.add(sin(U.y.mul(26)).mul(0.03)); const vein = smoothstep(0.1, 0.02, U.y.mul(9).fract().sub(0.5).abs()).mul(smoothstep(0.3, 0.6, U.x)).mul(0.55); const spot = smoothstep(0.05, 0.02, U.x.sub(0.93).abs()).mul(smoothstep(0.7, 0.95, sin(U.y.mul(44)))); const wing = mix(mix(color(0x1f7fe0), color(0xf2d23a), smoothstep(0.38, 0.4, kind)), color(0xe07a1c), smoothstep(0.7, 0.72, kind)); m.colorNode = this.#lit(mix(mix(wing.mul(U.x.mul(0.35).add(0.72)), color(0x17120f), smoothstep(0.76, 0.86, rim).max(vein).max(U.x.lessThan(0).select(float(1), float(0)))), color(0xe8e2d0), spot) as unknown as V3, 0.8);
    const o = new THREE.Mesh(g, m); o.name = 'FX_butterflies'; o.frustumCulled = false; return o;
  }

  /** Aras rouges, oiseaux de Copán, toujours par deux : corps fuselé, longue queue, ailes à trois couleurs en deux segments. */
  #macaws(n: number): THREE.Mesh {
    const pos: number[] = []; const col: number[] = []; const wing: number[] = []; const id: number[] = []; const red = [0.62, 0.028, 0.02]; const yel = [0.85, 0.46, 0.03]; const blu = [0.02, 0.13, 0.5]; const wht = [0.78, 0.7, 0.6]; const blk = [0.03, 0.028, 0.03];
    const add = (x: number, y: number, z: number, c: readonly number[], w = 0): number => { pos.push(x, y, z); col.push(...c); wing.push(w); return pos.length / 3 - 1; };
    // Corps : anneaux de six points le long de l'axe, z vers l'avant.
    const rings: [number, number, number, readonly number[]][] = [[0.36, 0.012, -0.03, blk], [0.33, 0.034, -0.005, wht], [0.27, 0.052, 0.01, red], [0.2, 0.05, 0.004, red], [0.08, 0.075, -0.006, red], [-0.08, 0.066, -0.004, red], [-0.2, 0.036, 0.004, red], [-0.26, 0.024, 0.006, blu]]; let last = -1;
    for (const [z, r, y, c] of rings) { const o = pos.length / 3; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(Math.cos(a) * r, y + Math.sin(a) * r * 0.92, z, c); } if (last >= 0) for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; id.push(last + i, last + j, o + i, o + i, last + j, o + j); } last = o; }
    // Queue : longues plumes rouges, bordées de bleu.
    for (const [x, l, c] of [[0, 0.62, red], [0.028, 0.5, red], [-0.028, 0.5, red], [0.048, 0.34, blu], [-0.048, 0.34, blu]] as const) { const a = add(x * 0.5 - 0.018, 0.008, -0.2, c); const b = add(x * 0.5 + 0.018, 0.008, -0.2, c); const d = add(x * 1.5 + 0.014, 0, -0.2 - l * 0.8, c); const e = add(x * 1.6, -0.004, -0.2 - l, c); const f = add(x * 1.5 - 0.014, 0, -0.2 - l * 0.8, c); id.push(a, b, d, a, d, f, f, d, e); }
    // Aile : bandes rouge, jaune puis bleue du bord d'attaque au bord de fuite, rémiges bleues au bout.
    for (const e of [-1, 1]) {
      const span = [0.04, 0.16, 0.29, 0.42, 0.54]; const lead = [0.13, 0.16, 0.15, 0.08, -0.05]; const chord = [0.2, 0.23, 0.235, 0.2, 0.05];
      for (let i = 0; i < 4; i++) for (const [a, b, c] of [[0, 0.38, i < 3 ? red : blu], [0.38, 0.62, i < 3 ? yel : blu], [0.62, 1, blu]] as const) { const q = (j: number, t: number): number => add(span[j] * e, 0.03, lead[j] - chord[j] * t, c, span[j] / 0.54); const p0 = q(i, a); const p1 = q(i + 1, a); const p2 = q(i + 1, b); const p3 = q(i, b); id.push(p0, p1, p2, p0, p2, p3); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('span', new THREE.Float32BufferAttribute(wing, 1)); g.setIndex(id); g.instanceCount = n;
    // Un circuit par couple ; le second oiseau suit de près, un peu au-dessus.
    const A = new Float32Array(n * 4); const S = new Float32Array(n * 4); const loops = [[4, -62, 46, 15], [-20, -120, 84, 24], [30, 10, 74, 27], [-6, -34, 30, 19], [60, -60, 120, 33]];
    for (let i = 0; i < n; i++) { const l = loops[(i >> 1) % loops.length]; const mate = i % 2; A.set(l, i * 4); S.set([(i >> 1) * 1.9 - (mate * 2.2) / l[2], mate * 1.5, mate, (i * 0.37) % 1], i * 4); } g.setAttribute('circuit', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(S, 4));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.name = 'MAT_macaw'; const L = attribute<'vec4'>('circuit', 'vec4'); const s = attribute<'vec4'>('seed', 'vec4'); const way = L.x.greaterThan(0).select(float(1), float(-1));
    const at = (u: F): V3 => { const R = L.z.add(sin(u.mul(3)).mul(L.z).mul(0.12)).add(s.y); return vec3(L.x.add(cos(u).mul(R)), L.w.add(sin(u.mul(2).add(L.z)).mul(2.6)).add(s.z.mul(0.7)), L.y.add(sin(u).mul(R).mul(0.8).mul(way))) as unknown as V3; };
    const u = time.mul(8.5).div(L.z).add(s.x) as unknown as F; const du = float(1.2).div(L.z); const c = at(u); const c2 = at(u.add(du) as unknown as F); const c3 = at(u.add(du.mul(2)) as unknown as F); const f = c2.sub(c).normalize(); const f2 = c3.sub(c2).normalize(); const r0 = f.cross(vec3(0, 1, 0)).normalize(); const bank = f2.sub(f).dot(r0).mul(9).clamp(-0.75, 0.75); const u0 = r0.cross(f); const r = r0.mul(bank.cos()).sub(u0.mul(bank.sin())); const uu = r.cross(f);
    // Battement ample, le bout de l'aile en retard ; planés courts.
    const glide = smoothstep(0.72, 0.8, fract(time.mul(0.09).add(s.w))).mul(smoothstep(1, 0.93, fract(time.mul(0.09).add(s.w)))); const ph = time.mul(21).add(s.w.mul(40)); const w = attribute<'float'>('span', 'float'); const v = positionGeometry.mul(1.35); const root = mix(sin(ph).mul(0.62).add(0.12), float(0.14), glide); const tip = mix(sin(ph.sub(0.9)).mul(0.75), float(0.05), glide); const mid = 0.45; const inner = w.min(mid); const outer = w.sub(mid).max(0); const K = 0.54 * 1.35; const a2 = root.add(tip);
    const wx = inner.mul(root.cos()).add(outer.mul(a2.cos())).mul(K); const wy = inner.mul(root.sin()).add(outer.mul(a2.sin())).mul(K); const isW = w.greaterThan(0).select(float(1), float(0)); const x = mix(v.x, wx.mul(v.x.sign()), isW); const y = v.y.add(wy.mul(isW)).sub(sin(ph).mul(0.035)); m.positionNode = c.add(r.mul(x)).add(uu.mul(y)).add(f.mul(v.z)); m.colorNode = vec4(this.#lit(varying(attribute<'vec3'>('tone', 'vec3')) as unknown as V3, 0.45), 1);
    const o = new THREE.Mesh(g, m); o.name = 'FX_macaws'; o.frustumCulled = false; return o;
  }

  #birds(n: number): THREE.Mesh {
    const pos: number[] = []; const id: number[] = []; let k = 11; const rnd = (): number => (k = (k * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const s = [rnd(), rnd(), rnd()]; for (const w of [-1, 1]) for (const [x, z] of [[0, -0.3], [0, 0.3], [1, 0.12], [0, 0.32], [0, 0.55], [0.14, 0.62]]) { pos.push(x * w, 0, z); id.push(...s); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(id, 3));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); const a = attribute<'vec3'>('seed', 'vec3');
    // Trois vols tournent lentement ; les ailes battent puis planent. Le plus large est fait d'aigrettes blanches, qui passent devant les collines, bas au nord, plus haut au sud.
    const flock = a.x.mul(3).floor(); const white = smoothstep(1.4, 1.6, flock); const v = positionGeometry.mul(white.mul(0.55).add(1)); m.colorNode = mix(vec3(0.023, 0.017, 0.014), air.sun.mul(0.5).add(air.mid.mul(0.45)), varying(white)); const turn = time.mul(0.045).add(flock.mul(2.1)).add(a.y.mul(0.22)); const R = flock.mul(45).add(95).add(a.z.mul(16)); const beat = smoothstep(0.25, 0.6, fract(time.mul(0.11).add(a.y))); const flap = sin(time.mul(9).add(a.z.mul(30))).mul(0.55).mul(beat).add(0.16);
    const side = vec2(cos(turn), sin(turn)); const fwd = vec2(side.y.negate(), side.x); const span = v.x.mul(1.1); const len = v.z.mul(-1.1);
    m.positionNode = vec3(side.x.mul(R.add(span)).add(fwd.x.mul(len)), mix(flock.mul(9).add(34), smoothstep(-40, 60, side.y.mul(R).sub(60)).mul(30).add(19), white).add(a.y.mul(7)).add(sin(turn.mul(3)).mul(3)).add(v.x.abs().mul(flap)), side.y.mul(R.add(span)).add(fwd.y.mul(len)).sub(60));
    const o = new THREE.Mesh(g, m); o.name = 'FX_birds'; o.frustumCulled = false; return o;
  }

  dispose(): void { for (const o of this.group.children) { const m = o as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.group.removeFromParent(); }
}
