/** Une torche posée près des comédiens : la vraie torche du terrain, sa flamme, et la lumière chaude qu'elle jette sur eux. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, positionGeometry, sin, smoothstep, time, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { Fire } from '../render/fx-fire.ts';
import { lamps } from '../render/fx-light.ts';
import { loadModel } from '../render/scenery.ts';
import { cast, studio } from '../render/skin.ts';

const X = 1.5; const Z = 2.95; const SIZE = 0.8;
/** Lumière, un peu détachée de la flamme : l'une dessine l'épaule et la nuque par derrière, la deuxième réchauffe la joue droite, la dernière débouche à peine le visage côté caméra. Force au carré de la taille. */
const LIGHTS = [{ x: 0.98, y: 1.5, z: 3.7, power: 2.2 }, { x: 1.45, y: 1.3, z: 4.9, power: 0.5 }, { x: -0.5, y: 1.75, z: 5.7, power: 0.16 }];
/** Avec le héros détaillé, ces deux vraies lumières remplacent la joue et le débouchage : elles ont une direction et un reflet. Chaud à droite et presque de face, pour que le visage passe avant tout ; froid à gauche. */
const HERO = [{ x: 1.5, y: 1.95, z: 5.9, r: 52, g: 35, b: 20.5 }, { x: -2.1, y: 2.5, z: 3.5, r: 10, g: 19, b: 34 }];

export class Torch {
  readonly #group = new THREE.Group(); readonly #fire: Fire;
  constructor(root: THREE.Object3D) {
    this.#fire = new Fire([{ x: X, y: 2.08 * SIZE, z: Z, size: 0.8, smoke: 0.25 }]); this.#group.name = 'Torche du menu'; this.#group.add(this.#fire.mesh, sparks()); root.add(this.#group);
    void loadModel('props.glb').then((m) => { const o = m?.getObjectByName('PRP_torch_LOD0')?.clone(); if (!o) return; o.position.set(X, 0, Z); o.scale.setScalar(SIZE); this.#group.add(o); });
  }
  /** Gardée d'un menu à l'autre : rien n'est recompilé au retour. */
  light(on: boolean, hero: boolean): void {
    this.#group.visible = on; lamps(this.#fire, !on ? null : hero ? LIGHTS.slice(0, 1) : LIGHTS);
    HERO.forEach((h, i) => { studio[i].at.value.set(h.x, h.y, h.z); studio[i].tint.value.setRGB(h.r, h.g, h.b); });
    cast.aim(HERO[0].x, HERO[0].y, HERO[0].z, 0.22, 1.2, 4.35);
  }
}

/** Quelques braises qui dérivent de la torche vers le joueur. Un seul appel de dessin, animé par la carte graphique. */
function sparks(): THREE.Mesh {
  const N = 26; const pos: number[] = []; const seed: number[] = []; const tex: number[] = []; const idx: number[] = []; let s = 11; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < N; i++) { const o = i * 4; const a = [rnd(), rnd(), rnd(), rnd()]; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(x - 0.5, y - 0.5, 0); tex.push(x, y); seed.push(...a); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4)); g.setIndex(idx);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending }); const k = attribute<'vec4'>('seed', 'vec4');
  const age = fract(time.mul(k.x.mul(0.05).add(0.075)).add(k.y)); const turn = age.mul(7).add(k.z.mul(6.283));
  // Départ autour de la flamme ; l'air chaud monte, le vent du matin pousse vers la gauche et vers nous.
  const at = vec3(k.w.sub(0.5).mul(0.35).add(X).sub(age.mul(k.z.mul(1.5).add(0.5))).add(sin(turn).mul(0.09)), age.pow(0.8).mul(k.x.mul(1.1).add(0.75)).add(1.6).add(sin(turn.mul(1.7)).mul(0.05)), age.mul(k.y.mul(2.3).add(0.3)).add(Z).add(sin(turn.mul(0.8)).mul(0.1)));
  const eye = cameraPosition.sub(at).normalize(); const right = vec3(eye.z, 0, eye.x.negate()).normalize(); const up = eye.cross(right); const size = k.w.mul(0.007).add(0.006);
  m.positionNode = at.add(right.mul(positionGeometry.x).add(up.mul(positionGeometry.y)).mul(size)); const va = varying(age); const vk = varying(k);
  const glow = smoothstep(0.5, 0.05, uv().sub(vec2(0.5)).length()).mul(smoothstep(0, 0.06, va)).mul(va.oneMinus().pow(1.4)).mul(sin(time.mul(vk.x.mul(9).add(7)).add(vk.y.mul(20))).mul(0.35).add(0.65));
  m.colorNode = vec4(vec3(1, 0.34, 0.065).mul(glow).mul(3.2), 1); m.opacityNode = float(1); const o = new THREE.Mesh(g, m); o.name = 'FX_embers'; o.frustumCulled = false; o.renderOrder = 3; return o;
}
