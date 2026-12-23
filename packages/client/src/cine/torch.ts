/** Une torche posée près des comédiens : la vraie torche du terrain, sa flamme, et la lumière chaude qu'elle jette sur eux. */
import * as THREE from 'three/webgpu';
import { Fire } from '../render/fx-fire.ts';
import { lamps } from '../render/fx-light.ts';
import { loadModel } from '../render/scenery.ts';

const X = 1.5; const Z = 2.95; const SIZE = 0.8;
/** Lumière, un peu détachée de la flamme : l'une dessine l'épaule et la nuque par derrière, la deuxième réchauffe la joue droite, la dernière débouche le visage côté caméra. Force au carré de la taille. */
const LIGHTS = [{ x: 0.98, y: 1.5, z: 3.7, power: 2.2 }, { x: 1.45, y: 1.3, z: 4.9, power: 0.5 }, { x: -0.5, y: 1.75, z: 5.7, power: 0.3 }];

export class Torch {
  readonly #group = new THREE.Group(); readonly #fire: Fire;
  constructor(root: THREE.Object3D) {
    this.#fire = new Fire([{ x: X, y: 2.08 * SIZE, z: Z, size: 0.8, smoke: 0.25 }]); this.#group.name = 'Torche du menu'; this.#group.add(this.#fire.mesh); root.add(this.#group);
    void loadModel('props.glb').then((m) => { const o = m?.getObjectByName('PRP_torch_LOD0')?.clone(); if (!o) return; o.position.set(X, 0, Z); o.scale.setScalar(SIZE); this.#group.add(o); });
    this.light(true);
  }
  /** Gardée d'un menu à l'autre : rien n'est recompilé au retour. */
  light(on: boolean): void { this.#group.visible = on; lamps(this.#fire, on ? LIGHTS : null); }
}
