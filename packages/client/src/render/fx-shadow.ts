// Ombres du soleil en trois cartes de taille fixe : près de la caméra (chaque image), terrain (une image sur deux), vallée (au changement).
import * as THREE from 'three/webgpu';
import { Fn, If, float, mix, shadowPositionWorld, smoothstep, texture, uniform, vec2 } from 'three/tsl';

type F = THREE.Node<'float'>; type V3 = THREE.Node<'vec3'>;
const SIZE = 2048; /** Recul de la lumière : assez loin pour ne couper aucun arbre ni bâtiment placé entre elle et la zone. */
const back = (radius: number): number => Math.max(90, radius * 1.7);
/** Calques de projection : ce qui bouge ou borde le terrain, puis la vallée. */
export const LOCAL = 3; export const REMOTE = 4;

/** Calque de l'ombre de torche : le héros de l'affiche et sa balle, rien d'autre. */
export const TORCH = 5;
/** Calque lu par la seule carte proche du soleil : le héros, toujours à deux pas de la caméra, n'a rien à faire dans celle du terrain. */
export const CLOSE = 6;

/** Neuf lectures filtrées, sans tirage aléatoire : bord doux et régulier, aucun grain. */
const soften = (SIZE: number) => Fn(({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: V3 }) => {
  const p = shadowCoord.xy.mul(SIZE).add(0.5); const base = p.floor(); const s = p.sub(base); const b = base.sub(0.5);
  const ux = [float(4).sub(s.x.mul(3)), float(7), s.x.mul(3).add(1)]; const x = [float(3).sub(s.x.mul(2)).div(ux[0]).sub(2), s.x.add(3).div(7), s.x.div(ux[2]).add(2)];
  const uy = [float(4).sub(s.y.mul(3)), float(7), s.y.mul(3).add(1)]; const y = [float(3).sub(s.y.mul(2)).div(uy[0]).sub(2), s.y.add(3).div(7), s.y.div(uy[2]).add(2)];
  let sum: F = float(0) as unknown as F; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum = sum.add((texture(depthTexture, b.add(vec2(x[i], y[j])).div(SIZE)).compare(shadowCoord.z) as unknown as F).mul(ux[i].mul(uy[j]))) as unknown as F;
  return sum.div(144);
});
const soft = soften(SIZE);

/** Carte d'ombre dont la cible existe dès le départ et n'est jamais détruite : ni changement de qualité, ni rayons ne la perdent. */
class Held extends THREE.ShadowNode {
  readonly sunlight: THREE.DirectionalLight; readonly tex = new THREE.DepthTexture(SIZE, SIZE); readonly face: THREE.RenderTarget; readonly radius: number; readonly centre = new THREE.Vector3();
  constructor(radius: number, layer: number, bias: number, normalBias: number) {
    const l = new THREE.DirectionalLight(); l.castShadow = true; super(l, l.shadow); this.sunlight = l; this.radius = radius; const s = l.shadow; const c = s.camera; c.userData.sun = true;
    c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 1; c.far = back(radius) + Math.max(60, radius * 1.6); c.layers.set(layer); c.updateProjectionMatrix();
    s.mapSize.set(SIZE, SIZE); s.bias = -bias / (c.far - c.near); s.normalBias = normalBias; s.autoUpdate = false; s.needsUpdate = true; (s as unknown as { filterNode: unknown }).filterNode = soft;
    this.tex.name = `Ombre ${radius} m`; this.tex.compareFunction = THREE.LessEqualCompare; this.face = new THREE.RenderTarget(SIZE, SIZE, { count: 0 }); this.face.depthTexture = this.tex;
  }
  setupRenderTarget(): { shadowMap: THREE.RenderTarget; depthTexture: THREE.DepthTexture } { return { shadowMap: this.face, depthTexture: this.tex }; }
  /** Centre la carte sur un point, calé sur ses pixels pour que les bords ne tremblent pas. */
  aim(x: number, y: number, z: number, right: THREE.Vector3, up: THREE.Vector3, dir: THREE.Vector3): void {
    const t = (this.radius * 2) / SIZE; const c = this.centre.set(x, y, z); const a = Math.round(c.dot(right) / t) * t; const b = Math.round(c.dot(up) / t) * t; const d = c.dot(dir);
    c.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, d); const l = this.sunlight; l.target.position.copy(c); l.position.copy(c).addScaledVector(dir, back(this.radius)); l.updateMatrixWorld(); l.target.updateMatrixWorld(); l.shadow.needsUpdate = true;
  }
}

/** Ombre d'une torche sur le héros de l'affiche. Dessinée seulement quand une de ses matières est à l'écran : rien à payer en match ni ailleurs. */
export class TorchShadow extends THREE.ShadowNode {
  readonly lamp: THREE.SpotLight; readonly tex: THREE.DepthTexture; readonly face: THREE.RenderTarget;
  constructor(size = 1024) {
    const l = new THREE.SpotLight(); l.castShadow = true; super(l, l.shadow); this.lamp = l; l.angle = 0.5; l.distance = 4; const s = l.shadow; s.camera.near = 0.7; s.camera.layers.set(TORCH); s.camera.userData.sun = true;
    s.mapSize.set(size, size); s.bias = -0.0012; s.normalBias = 0.005; (s as unknown as { filterNode: unknown }).filterNode = soften(size);
    this.tex = new THREE.DepthTexture(size, size); this.tex.name = 'Ombre de torche'; this.tex.compareFunction = THREE.LessEqualCompare; this.face = new THREE.RenderTarget(size, size, { count: 0 }); this.face.depthTexture = this.tex;
  }
  setupRenderTarget(): { shadowMap: THREE.RenderTarget; depthTexture: THREE.DepthTexture } { return { shadowMap: this.face, depthTexture: this.tex }; }
  aim(x: number, y: number, z: number, tx: number, ty: number, tz: number): void { const l = this.lamp; l.position.set(x, y, z); l.target.position.set(tx, ty, tz); l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
}

export class SunShadow extends THREE.ShadowBaseNode {
  readonly near = new Held(8.5, LOCAL, 0.02, 0.014); readonly court = new Held(38, LOCAL, 0.05, 0.05); readonly valley = new Held(230, REMOTE, 0.6, 0.35);
  readonly #at = uniform(new THREE.Vector3()); readonly #dir = uniform(new THREE.Vector3(0, 1, 0)); readonly #right = new THREE.Vector3(); readonly #up = new THREE.Vector3(); readonly #look = new THREE.Vector3(); #tick = 0; #stale = 2;

  constructor(light: THREE.DirectionalLight, shadow: THREE.LightShadow) { super(light, shadow as never); this.near.sunlight.shadow.camera.layers.enable(CLOSE); }
  setup(builder: THREE.NodeBuilder): THREE.Node {
    return Fn(() => {
      this.setupShadowPosition(builder); const p = shadowPositionWorld as unknown as V3; const lit = float(1).toVar(); const d = p.sub(this.#at) as unknown as V3; const r = d.sub(this.#dir.mul(d.dot(this.#dir))).length(); const a = smoothstep(8.4, 7, r).toVar();
      const inCourt = smoothstep(37, 32, p.sub(vec3c(0, 0, 2)).length()).toVar();
      If(a.lessThan(1).and(inCourt.greaterThan(0)), () => { lit.assign(mix(float(1), this.court as unknown as F, inCourt)); });
      If(a.greaterThan(0), () => { lit.assign(mix(lit, this.near as unknown as F, a)); });
      return lit.mul(mix(float(1), this.valley as unknown as F, smoothstep(226, 185, p.sub(vec3c(0, 0, 20)).length())));
    })() as unknown as THREE.Node;
  }
  /** Le terrain entier est redessiné une image sur `every` ; le joueur suivi l'est toujours à chaque image. */
  every = 2;
  /** Changement d'heure ou de décor : la vallée sera redessinée. */
  refresh(): void { this.#stale = 2; }
  /** `reach` : distance du sujet devant la caméra. */
  follow(cam: THREE.Camera, dir: THREE.Vector3, reach: number): void {
    const r = this.#right.set(0, 1, 0).cross(dir).normalize(); const u = this.#up.crossVectors(dir, r); this.#dir.value.copy(dir); const f = cam.getWorldDirection(this.#look); const h = Math.hypot(f.x, f.z) || 1; const k = Math.min(6.2, reach) / h;
    this.near.aim(cam.position.x + f.x * k, 1, cam.position.z + f.z * k, r, u, dir); this.#at.value.copy(this.near.centre);
    if (this.#tick++ % this.every === 0) this.court.aim(0, 0, 2, r, u, dir); if (this.#stale > 0) { this.#stale--; this.valley.aim(0, 0, 20, r, u, dir); }
  }
}
const vec3c = (x: number, y: number, z: number): THREE.UniformNode<'vec3', THREE.Vector3> => uniform(new THREE.Vector3(x, y, z));
