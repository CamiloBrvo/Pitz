import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, cos, fract, length, mod, positionGeometry, sin, smoothstep, time, uniform, uv, varying, vec2, vec3 } from 'three/tsl';

/** Force de la poussière en suspension : 1 à l'aube, presque rien à midi. Réglée par Stage. */
export const moteGlow = uniform(1);

/** Vie discrète autour du terrain : poussière dans la lumière rasante, oiseaux au-dessus de la vallée. Deux appels de dessin. */
export class Life {
  readonly group = new THREE.Group();

  constructor(motes: number, birds: number) {
    if (motes) this.group.add(this.#motes(motes)); if (birds) this.group.add(this.#birds(birds));
  }

  #motes(n: number): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.instanceCount = n;
    const s = new Float32Array(n * 4); let k = 3; for (let i = 0; i < s.length; i++) s[i] = (k = (k * 16807) % 2147483647) / 2147483647; g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const a = attribute<'vec4'>('seed', 'vec4'); const box = vec3(16, 5, 16); const t = time.mul(a.w.mul(0.5).add(0.5));
    // Les grains restent dans une boîte qui suit la caméra, sans saut visible : ils s'effacent près des bords.
    const p = a.xyz.mul(box).add(vec3(sin(t.mul(0.5).add(a.x.mul(40))).mul(0.5).add(t.mul(0.12)), sin(t.mul(0.37).add(a.y.mul(50))).mul(0.3), cos(t.mul(0.43).add(a.z.mul(60))).mul(0.5)));
    const rel = mod(p.sub(cameraPosition), box).sub(box.mul(0.5)); const c = cameraPosition.add(rel); const d = length(rel.xz);
    const to = rel.negate().normalize(); const right = vec3(to.z, 0, to.x.negate()).normalize(); const up = to.cross(right); const size = a.w.mul(0.007).add(0.005);
    m.positionNode = c.add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(size));
    const fade = smoothstep(8, 5, d).mul(smoothstep(1.6, 3.4, d)).mul(sin(t.mul(1.3).add(a.x.mul(90))).mul(0.4).add(0.6)).mul(smoothstep(0.1, 0.8, c.y));
    m.colorNode = color(0xffd9a0); m.opacityNode = smoothstep(1, 0.1, length(uv().sub(0.5)).mul(2)).mul(varying(fade)).mul(0.5).mul(moteGlow);
    const o = new THREE.Mesh(g, m); o.name = 'FX_motes'; o.frustumCulled = false; o.renderOrder = 3; return o;
  }

  #birds(n: number): THREE.Mesh {
    const pos: number[] = []; const id: number[] = []; let k = 11; const rnd = (): number => (k = (k * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const s = [rnd(), rnd(), rnd()]; for (const w of [-1, 1]) for (const [x, z] of [[0, -0.3], [0, 0.3], [1, 0.12], [0, 0.32], [0, 0.55], [0.14, 0.62]]) { pos.push(x * w, 0, z); id.push(...s); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(id, 3));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, color: 0x2a2320 }); const a = attribute<'vec3'>('seed', 'vec3'); const v = positionGeometry;
    // Trois vols tournent lentement ; les ailes battent puis planent.
    const flock = a.x.mul(3).floor(); const turn = time.mul(0.045).add(flock.mul(2.1)).add(a.y.mul(0.22)); const R = flock.mul(45).add(95).add(a.z.mul(16)); const beat = smoothstep(0.25, 0.6, fract(time.mul(0.11).add(a.y))); const flap = sin(time.mul(9).add(a.z.mul(30))).mul(0.55).mul(beat).add(0.16);
    const side = vec2(cos(turn), sin(turn)); const fwd = vec2(side.y.negate(), side.x); const span = v.x.mul(1.1); const len = v.z.mul(-1.1);
    m.positionNode = vec3(side.x.mul(R.add(span)).add(fwd.x.mul(len)), flock.mul(9).add(34).add(a.y.mul(7)).add(sin(turn.mul(3)).mul(3)).add(v.x.abs().mul(flap)), side.y.mul(R.add(span)).add(fwd.y.mul(len)).sub(60));
    const o = new THREE.Mesh(g, m); o.name = 'FX_birds'; o.frustumCulled = false; return o;
  }

  dispose(): void { for (const o of this.group.children) { const m = o as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.group.removeFromParent(); }
}
