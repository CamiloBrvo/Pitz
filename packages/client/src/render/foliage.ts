// Végétation : vent par rafales, feuilles traversées par le soleil, trois niveaux de détail en fondu tramé, puis images de substitution.
import * as THREE from 'three/webgpu';
import { BRDF_Lambert, Fn, atan, attribute, cameraPosition, cameraViewMatrix, dFdx, dFdy, diffuseColor, float, interleavedGradientNoise, mix, normalLocal, positionGeometry, positionViewDirection, positionWorld, screenCoordinate, smoothstep, texture, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { QualityPreset } from '../app/contracts.ts';
import { REMOTE } from './fx-shadow.ts';
import { air, cloudShade, wisps } from './sky.ts';
import { gustNode, swayNode } from './wind.ts';

type F = THREE.Node<'float'>; type V3 = THREE.Node<'vec3'>; type V4 = THREE.Node<'vec4'>;
const { hypot, max, min, sin, PI } = Math;

/** Part du soleil qui traverse la couronne et éclaire ses feuilles à l'ombre. */
const FILTER = 1.05;
const matte = (): V3 => BRDF_Lambert({ diffuseColor: diffuseColor.rgb }) as unknown as V3;
type Ctx = { context: { irradiance: V3; ambientOcclusion: F; reflectedLight: { indirectDiffuse: V3 } } };
/** Éclairage du feuillage : bord d'ombre large, lumière qui passe à travers le limbe à contre-jour, léger vernis. */
class LeafLight extends THREE.LightingModel {
  readonly #n: V3; readonly #thin: number | F; readonly #open: F; readonly #gloss: number;
  constructor(n: V3, thin: number | F, open: F, gloss: number) { super(); this.#n = n; this.#thin = thin; this.#open = open; this.#gloss = gloss; }
  override direct(l: Parameters<THREE.LightingModel['direct']>[0]): void {
    const { lightDirection: d, lightColor: c, reflectedLight: r } = l as unknown as { lightDirection: V3; lightColor: V3; reflectedLight: { directDiffuse: V3; directSpecular: V3 } };
    const k = this.#thin ? 0.34 : 0.12; const front = (this.#n.dot(d) as unknown as F).add(k).div(1 + k).clamp(); const back = (positionViewDirection.dot(d) as unknown as F).negate().mul(0.5).add(0.5).clamp().pow(3).mul(this.#thin).mul(this.#open);
    r.directDiffuse.addAssign(c.mul(front.mul(this.#open.mul(0.55).add(0.45)).add(vec3(1.25, 1.12, 0.36).mul(back))).mul(matte()));
    if (this.#gloss) r.directSpecular.addAssign(c.mul(this.#n.dot(d.add(positionViewDirection).normalize()).clamp().pow(18).mul(front).mul(this.#open).mul(this.#gloss).mul(smoothstep(30, 6, positionWorld.sub(cameraPosition).length())).mul(diffuseColor.g.mul(8).min(1.5))));
  }
  override indirect(b: THREE.NodeBuilder): void { const { irradiance, ambientOcclusion, reflectedLight } = (b as unknown as Ctx).context; reflectedLight.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion ?? 1).mul(this.#open.mul(0.4).add(this.#thin ? 1.35 : 0.95)).mul(matte()));
    // Dessous des couronnes : le jour filtré par les feuilles du dessus, vert-jaune, plus fort là où le feuillage s'ouvre.
    if (this.#thin) { const under = smoothstep(0.35, -0.55, this.#n.dot(vec3(0, 1, 0).transformDirection(cameraViewMatrix)) as unknown as F); reflectedLight.indirectDiffuse.addAssign(air.sun.mul(air.sunDir.y.clamp(0, 1)).mul(vec3(0.62, 0.8, 0.26)).mul(under.mul(0.75).add(0.25)).mul(this.#open.mul(0.55).add(0.45)).mul(this.#thin).mul(FILTER).mul(matte())); }
  }
}
class LeafMaterial extends THREE.MeshLambertNodeMaterial {
  model: (() => THREE.LightingModel) | null = null;
  override setupEnvironment(): null { return null; }
  override setupLightingModel(): THREE.PhongLightingModel { return this.model!() as THREE.PhongLightingModel; }
}

/** Fondu tramé : `fade` positif = part visible, négatif = le complément exact, pour que deux niveaux se relaient sans trou. */
const seen = (fade: F): THREE.Node<'bool'> => { const n = interleavedGradientNoise(screenCoordinate.xy); return fade.greaterThanEqual(0).select(n.lessThanEqual(fade), n.greaterThan(fade.negate())) as unknown as THREE.Node<'bool'>; };
/** Teinte propre à chaque arbre : clair ou sombre, jaune ou bleuté ; un arbre sur cent est en fleurs (Tabebuia et Tecoma, ROUGE). */
function tint(c: V3, seed: F, bloom: boolean): V3 {
  const a = seed.mul(17.13).fract(); const b = seed.mul(41.7).fract(); const t = c.mul(vec3(b.mul(0.42).add(0.86), 1.04, b.mul(-0.34).add(1.12))).mul(a.mul(0.42).add(0.84)); if (!bloom) return t as unknown as V3;
  const l = c.dot(vec3(0.3, 0.6, 0.1)); const petal = mix(vec3(2.9, 1.5, 2.1), vec3(3.5, 2.5, 0.5), seed.greaterThan(0.9925).select(float(1), float(0))).mul(l); return mix(t, petal, smoothstep(0.982, 0.983, seed).mul(smoothstep(0.03, 0.1, l)).mul(0.9)) as unknown as V3;
}
const A = attribute<'vec4'>('iA', 'vec4'); const B = attribute<'vec4'>('iB', 'vec4');
const turnY = (p: V3, a: F): V3 => { const c = a.cos(); const s = a.sin(); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))) as unknown as V3; };

/** iA = position, taille ; iB = lacet, espèce, fondu, graine. `stiff` divise le balancement d'ensemble. */
function nearMaterial(src: THREE.MeshStandardMaterial, leaf: boolean, tree: boolean, cover: boolean): LeafMaterial {
  const m = new LeafMaterial(); m.name = src.name; m.side = leaf ? THREE.DoubleSide : THREE.FrontSide; m.shadowSide = THREE.DoubleSide; const c = attribute<'vec4'>('color', 'vec4');
  m.positionNode = Fn(() => {
    const p = turnY(positionGeometry.mul(A.w) as unknown as V3, B.x as unknown as F); normalLocal.assign(turnY(normalLocal, B.x as unknown as F)); const w = p.add(A.xyz).toVar(); return w.add(swayNode(w as unknown as V3, c.a as unknown as F, tree ? 0.2 : 0.11));
  })();
  const n = varying(normalLocal).transformDirection(cameraViewMatrix).normalize() as unknown as V3; m.normalNode = n; m.maskNode = seen(varying(B.z) as unknown as F);
  const tx = texture(src.map!); const o = smoothstep(0.2, 0.95, c.g) as unknown as F; const col = tint(tx.rgb.mul(leaf && tree ? c.rgb.mul(0.8).add(vec3(0.17, 0.2, 0.1)) : c.rgb).mul(leaf ? 1.5 : 1.15) as unknown as V3, varying(B.w) as unknown as F, leaf && tree);
  if (leaf) {
    // Une carte vue par la tranche ne montre que des traits : elle s'efface.
    const flat = dFdx(positionWorld).cross(dFdy(positionWorld)).normalize().dot(cameraPosition.sub(positionWorld).normalize()).abs(); m.colorNode = vec4(col, tx.a.mul(tree ? smoothstep(0.06, 0.34, flat) : smoothstep(0.02, 0.16, flat))); m.alphaTest = 0.4; m.alphaToCoverage = cover; } else m.colorNode = vec4(col.mul(texture(src.normalMap!).xy.sub(0.5).dot(vec2(0.55, 0.9)).add(1)), 1);
  m.model = () => new LeafLight(n, leaf ? 0.85 : 0, o, leaf ? 0.012 : 0); return m;
}
/** Cadre utile de chaque espèce dans sa case (gauche, droite, haut, bas) : le panneau ne couvre que l'arbre, pas le vide autour. */
const FRAMES = [[0.0, 1.0, 0.07, 1.0], [0.004, 0.996, 0.172, 1.0], [0.0, 1.0, 0.258, 1.0], [0.176, 0.824, 0.047, 1.0], [0.012, 0.988, 0.156, 1.0], [0.168, 0.832, 0.043, 1.0], [0.23, 0.77, 0.059, 1.0], [0.0, 1.0, 0.32, 1.0]];
/** Panneau qui fait face à la caméra : l'une des huit photos de l'arbre, rééclairée par ses normales. Deux photos voisines se relaient en fondu tramé. */
function farMaterial(src: THREE.MeshStandardMaterial, cover: boolean): LeafMaterial {
  const m = new LeafMaterial(); m.name = 'MAT_veg_far'; const S = A.w; const mid = A.xyz.add(vec3(0, S.mul(0.5), 0)); const to = cameraPosition.sub(mid); const flat = vec2(to.x, to.z).length(); const rel = varying(atan(to.x, to.z).sub(B.x).div(PI / 2)); const el = varying(to.y.div(flat.max(1)));
  const frame = uniformArray(FRAMES.map((f) => new THREE.Vector4(...f)), 'vec4').element(B.y.add(0.5).toInt()) as unknown as V4; const q = vec2(mix(frame.x, frame.y, uv().x), mix(frame.z, frame.w, uv().y)); const face = varying(q);
  m.positionNode = Fn(() => { const f = to.normalize(); const r = vec3(f.z, 0, f.x.negate()).normalize(); const u = f.cross(r); const s = swayNode(A.xyz as unknown as V3, 1, 0.3).dot(r).mul(q.y.oneMinus().pow(2)).div(S); return mid.add(r.mul(q.x.sub(0.5).add(s)).add(u.mul(float(0.5).sub(q.y))).mul(S)); })();
  const dots = interleavedGradientNoise(screenCoordinate.xy.add(vec2(37, 71))); const base = rel.floor(); const k = base.add(smoothstep(0.36, 0.64, rel.sub(base)).greaterThan(dots).select(float(1), float(0))); const row = smoothstep(0.24, 0.52, el).greaterThan(dots).select(float(4), float(0));
  const cell = vec2(k.sub(k.div(4).floor().mul(4)).add(row), varying(B.y).add(0.5).floor()); const turn = rel.sub(k).mul(PI / 2).add(varying(B.x)) as unknown as F; const at = cell.add(face.clamp(0.004, 0.996)).div(8); const gx = dFdx(face).div(8); const gy = dFdy(face).div(8);
  const read = (t: THREE.Texture): THREE.TextureNode => texture(t, at).grad(gx, gy) as unknown as THREE.TextureNode; const tx = read(src.map!); const nn = read(src.normalMap!).xyz.mul(2).sub(1); const world = turnY(vec3(nn.x, nn.z, nn.y.negate()) as unknown as V3, turn).normalize(); const n = world.transformDirection(cameraViewMatrix).normalize() as unknown as V3; m.normalNode = n;
  const d = varying(positionWorld.sub(cameraPosition).length()); m.maskNode = seen(varying(B.z) as unknown as F); const l = tx.rgb.dot(vec3(0.3, 0.6, 0.1)); const o = smoothstep(0.006, 0.055, l) as unknown as F;
  // Peuplements : la forêt passe par nappes du vert-jaune à l'olive et au vert bleuté.
  const ws = texture(wisps(), A.xz.mul(0.0019)).level(float(0)); const stand = mix(mix(vec3(0.7, 0.86, 1.02), vec3(1, 1, 1), smoothstep(0.3, 0.48, ws.g)), vec3(1.36, 1.17, 0.74), smoothstep(0.5, 0.68, ws.g)).mul(ws.b.mul(0.3).add(0.84));
  // Au-delà de 1, iB.z dit si l'arbre dépasse ses voisins : les cimes prennent le jour, les arbres dominés restent dans l'ombre.
  const sky = varying(B.z.greaterThan(1.001).select(B.z.sub(1), float(0.6))); const shade = mix(mix(0.2, 0.62, sky), mix(0.62, 1.28, sky), smoothstep(0.32, 0.88, face.y.oneMinus())); const leafy = smoothstep(0, 0.03, tx.g.sub(tx.r));
  m.colorNode = vec4(tint(tx.rgb.mul(o.mul(1.15).add(0.62)).mul(shade).mul(mix(0.6, 1, leafy)) as unknown as V3, varying(B.w) as unknown as F, true).mul(varying(gustNode(A.xyz as unknown as V3)).mul(0.14).add(0.9)).mul(varying(cloudShade(A.xz as unknown as THREE.Node<'vec2'>))).mul(varying(stand)), tx.a); m.alphaTestNode = mix(0.42, 0.2, smoothstep(120, 800, d)); m.alphaTest = 0.4; m.alphaToCoverage = cover; m.model = () => new LeafLight(n, leafy.mul(0.62) as unknown as F, o, 0); return m;
}
/** Ombre portée des arbres éloignés du terrain : trois découpes croisées, invisibles à la caméra. */
function castMaterial(src: THREE.MeshStandardMaterial): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.name = 'MAT_veg_cast'; m.shadowSide = THREE.DoubleSide; m.positionNode = turnY(positionGeometry.mul(A.w) as unknown as V3, B.x as unknown as F).add(A.xyz); m.colorNode = vec4(0, 0, 0, texture(src.map!, varying(vec2(uv().x, uv().y.add(B.y)).div(8))).a); m.alphaTest = 0.35; return m;
}
function castShape(): THREE.BufferGeometry {
  const p: number[] = []; const t: number[] = []; const i: number[] = []; [[1, 0, 0, 0], [0, 0, -1, 1], [1, 0, 0, 4]].forEach(([dx, , dz, cell], j) => { for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { if (j < 2) p.push((u - 0.5) * dx, 1 - v, (u - 0.5) * dz); else p.push(u - 0.5, 0.66, v - 0.5); t.push(cell + u, v); } i.push(j * 4, j * 4 + 1, j * 4 + 2, j * 4, j * 4 + 2, j * 4 + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(i); return g;
}

/** Distances de relais : premier niveau, deuxième, puis effacement (0 = image de substitution). */
interface Spec { a: number; b: number; end: number; tree: boolean }
const TREE = (a: number, b: number): Spec => ({ a, b, end: 0, tree: true }); const LOW = (a: number, b: number, end: number): Spec => ({ a, b, end, tree: false });
const SPECS = { ceiba: TREE(34, 85), amate: TREE(26, 62), guanacaste: TREE(26, 62), caoba: TREE(26, 62), corozo: TREE(30, 75), coyol: TREE(26, 60), pino: TREE(26, 60), cacao: LOW(16, 45, 170), flor: LOW(18, 50, 190), mata: LOW(13, 34, 150), carbon: LOW(13, 34, 150), helecho: LOW(9, 24, 70), heliconia: LOW(14, 38, 120), milpa: LOW(13, 34, 170), maguey: LOW(12, 32, 100), malanga: LOW(11, 30, 42), bromelia: LOW(8, 20, 50), zacate: LOW(7, 20, 62), pasto: LOW(9, 24, 60), espiga: LOW(11, 28, 95), cempasuchil: LOW(9, 24, 70), liana: LOW(16, 45, 130) } satisfies Record<string, Spec>;
export type Plant = keyof typeof SPECS;
/** Ordre des rangées de la planche lointaine. */
const FAR: readonly string[] = ['ceiba', 'amate', 'guanacaste', 'caoba', 'corozo', 'coyol', 'pino', 'bosque'];
export type FarPlant = 'ceiba' | 'amate' | 'guanacaste' | 'caoba' | 'corozo' | 'coyol' | 'pino' | 'bosque';
const REACH: Record<QualityPreset, number> = { low: 0.4, medium: 0.7, high: 1 };

/** Matières partagées par les deux lieux et jamais détruites : changer de lieu ne recompile rien, et aucun programme ne disparaît pendant sa préparation. */
const MATS = new Map<string, THREE.Material>();
const shared = (k: string, make: () => THREE.Material): THREE.Material => { let m = MATS.get(k); if (!m) MATS.set(k, (m = make())); return m; };

class Batch {
  readonly a: THREE.InstancedBufferAttribute; readonly b: THREE.InstancedBufferAttribute; readonly meshes: THREE.Mesh[] = []; n = 0; readonly #geos: THREE.InstancedBufferGeometry[] = [];
  constructor(name: string, parts: readonly { g: THREE.BufferGeometry; m: THREE.Material }[], cap: number, shade: boolean) {
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    for (const { g, m } of parts) { const q = new THREE.InstancedBufferGeometry(); q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setAttribute('iA', this.a); q.setAttribute('iB', this.b); q.instanceCount = 0; const o = new THREE.Mesh(q, m); o.name = name; o.frustumCulled = false; o.userData.distant = true; o.userData.shade = shade; o.castShadow = shade; o.receiveShadow = name !== 'VEG_far'; o.renderOrder = 1; this.meshes.push(o); this.#geos.push(q); }
  }
  push(src: Float32Array, i: number, kind: number, fade: number, size: number): void { const j = this.n++ * 4; const k = i * 6; const a = this.a.array; const b = this.b.array; a[j] = src[k]; a[j + 1] = src[k + 1]; a[j + 2] = src[k + 2]; a[j + 3] = src[k + 3] * size; b[j] = src[k + 4]; b[j + 1] = kind; b[j + 2] = fade; b[j + 3] = src[k + 5]; }
  flush(): void { for (const g of this.#geos) g.instanceCount = this.n; for (const m of this.meshes) m.visible = this.n > 0; if (!this.n) return; for (const x of [this.a, this.b]) { x.clearUpdateRanges(); x.addUpdateRange(0, this.n * 4); x.needsUpdate = true; } }
  dispose(): void { for (const g of this.#geos) { g.index = null; g.dispose(); } }
}
interface Kind { spec: Spec; lods: Batch[]; far: number; list: Float32Array; n: number; r: number; h: number }

/** Toutes les plantes d'un lieu. `plant` puis `wood` déclarent, `build` met en place ; ensuite tout suit la caméra seul. */
export class Flora {
  readonly group = new THREE.Group(); readonly #models: THREE.Object3D; readonly #far: THREE.Object3D; readonly #q: QualityPreset; readonly #want = new Map<Plant, number[]>(); readonly #woods: number[] = []; readonly #kinds: Kind[] = []; #impostor: Batch | null = null; readonly #mats: THREE.Material[] = []; readonly #geo: THREE.BufferGeometry[] = []; readonly #sizes: number[] = [];
  readonly #eye = new THREE.Vector3(1e9, 0, 0); readonly #frustum = new THREE.Frustum(); readonly #mat = new THREE.Matrix4(); readonly #last = new THREE.Matrix4(); readonly #ball = new THREE.Sphere();

  constructor(models: THREE.Object3D, far: THREE.Object3D, q: QualityPreset) { this.#models = models; this.#far = far; this.#q = q; this.group.name = 'VEG'; models.updateMatrixWorld(true); far.updateMatrixWorld(true); }
  /** Plante suivie : niveaux de détail selon la distance. */
  plant(k: Plant, x: number, y: number, z: number, s: number, yaw: number, seed: number): void { let l = this.#want.get(k); if (!l) this.#want.set(k, (l = [])); l.push(x, y, z, s, yaw, seed); }
  /** Arbre lointain, toujours en image de substitution. */
  wood(k: FarPlant, x: number, y: number, z: number, s: number, yaw: number, seed: number): void { this.#woods.push(FAR.indexOf(k), x, y, z, s, yaw, seed); }

  /** Géométrie en mètres, repère du monde. */
  #bake(m: THREE.Mesh): THREE.BufferGeometry {
    const s = m.geometry; const n = s.attributes.position.count; const o = new THREE.BufferGeometry(); const v = new THREE.Vector3(); const p = new Float32Array(n * 3); const q = new Float32Array(n * 3); const t = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(s.attributes.position, i).applyMatrix4(m.matrixWorld).toArray(p, i * 3); v.fromBufferAttribute(s.attributes.normal, i).transformDirection(m.matrixWorld).toArray(q, i * 3); t[i * 2] = s.attributes.uv.getX(i); t[i * 2 + 1] = s.attributes.uv.getY(i); }
    o.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.BufferAttribute(q, 3)); o.setAttribute('uv', new THREE.BufferAttribute(t, 2)); o.setAttribute('color', s.attributes.color); o.setIndex(s.index); this.#geo.push(o); return o;
  }
  #parts(name: string): THREE.Mesh[] { const o = this.#models.getObjectByName(name); const l: THREE.Mesh[] = []; o?.traverse((c) => { if ((c as THREE.Mesh).isMesh) l.push(c as THREE.Mesh); }); return l; }

  build(): void {
    const cover = this.#q === 'high'; const mat = (m: THREE.Mesh, tree: boolean): THREE.Material => { const s = m.material as THREE.MeshStandardMaterial; return shared(`${s.name}${tree}${cover}`, () => nearMaterial(s, /leaf/.test(s.name), tree, cover)); };
    const quad = this.#far.getObjectByName('VEG_ceiba_FAR0'); let src: THREE.Mesh | null = null; quad?.traverse((o) => { if ((o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
    FAR.forEach((n, i) => { const o = this.#far.getObjectByName(`VEG_${n}_FAR${i}`); this.#sizes.push(o ? new THREE.Box3().setFromObject(o).max.y : 20); }); if (!src) return; const fm = shared(`far${cover}`, () => farMaterial((src as THREE.Mesh).material as THREE.MeshStandardMaterial, cover));
    const card = new THREE.PlaneGeometry(1, 1); const cu = card.attributes.uv; for (let i = 0; i < cu.count; i++) cu.setY(i, 1 - cu.getY(i)); this.#geo.push(card);
    let trees = 0; for (const [k, l] of this.#want) if (SPECS[k].tree) trees += l.length / 6; let cast: Batch | null = null; if (trees && this.#q !== 'low') { const g = castShape(); const cm = shared('cast', () => castMaterial((src as THREE.Mesh).material as THREE.MeshStandardMaterial)); this.#geo.push(g); cast = new Batch('VEG_cast', [{ g, m: cm }], trees, false); this.group.add(...cast.meshes); }
    for (const [k, l] of this.#want) {
      const spec: Spec = SPECS[k]; const n = l.length / 6; const lods: Batch[] = []; const box = new THREE.Box3();
      for (let i = 0; i < 3; i++) { const p = this.#parts(`VEG_${k}_LOD${i}`); if (!p.length) continue; if (!i) for (const m of p) box.expandByObject(m); lods.push(new Batch(`VEG_${k}_${i}`, p.map((m) => ({ g: this.#bake(m), m: mat(m, spec.tree) })), n, false)); }
      if (lods.length < 3) continue; for (const b of lods) this.group.add(...b.meshes); const list = new Float32Array(l); const p2 = this.#parts(`VEG_${k}_LOD2`); if (!spec.tree && box.max.y > 0.9) this.#shadows(new Batch(`VEG_${k}_s`, p2.map((m) => ({ g: this.#bake(m), m: mat(m, false) })), n, false), list, n); if (spec.tree) { this.#shadows(lods.pop()!, list, n); for (let i = 0; i < n; i++) { const d = hypot(list[i * 6], list[i * 6 + 2]); if (d >= 100 && d < 250) cast?.push(list, i, FAR.indexOf(k), 1, this.#sizes[FAR.indexOf(k)]); } } this.#kinds.push({ spec, lods, far: FAR.indexOf(k), list, n, r: hypot(box.max.x, box.max.z, box.max.y * 0.5), h: box.max.y * 0.5 });
    }
    if (cast) { cast.flush(); this.#hide(cast); }
    if (trees) { this.#impostor = new Batch('VEG_far', [{ g: card, m: fm }], trees, false); this.#impostor.meshes[0].renderOrder = 2; this.group.add(...this.#impostor.meshes); }
    this.#forest(card, fm);
    // Un triangle vide, dessiné en premier, donne la caméra de l'image : la vallée se règle sans dépendre de la boucle du jeu.
    const eye = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, -90, 0, 0, -90, 0, 0, -90, 0], 3)), new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false })); this.#geo.push(eye.geometry); this.#mats.push(eye.material); eye.name = 'FX_eye'; eye.frustumCulled = false; eye.renderOrder = -100; eye.onBeforeRender = (_r, _s, c) => { if ((c as THREE.PerspectiveCamera).isPerspectiveCamera) this.update(c as THREE.PerspectiveCamera); }; this.group.add(eye);
    this.group.traverse((o) => { o.matrixAutoUpdate = false; });
  }

  /** Le troisième niveau porte l'ombre dans la carte fixe de la vallée, sans dépendre de la caméra, qui ne voit pas son calque. Herbes et fleurs n'en portent pas. */
  #shadows(b: Batch, list: Float32Array, n: number): void { for (let i = 0; i < n; i++) if (hypot(list[i * 6], list[i * 6 + 2]) < 100) b.push(list, i, 0, 1, 1); b.flush(); this.#casters.push(b); this.#hide(b); }
  #hide(b: Batch): void { for (const m of b.meshes) { m.layers.disableAll(); m.layers.enable(REMOTE); m.castShadow = true; m.receiveShadow = false; m.userData.shade = false; } }
  readonly #casters: Batch[] = [];

  /** Canopée fixe : secteurs triés du terrain vers l'horizon, pour que les premiers plans cachent les suivants. */
  #forest(card: THREE.BufferGeometry, m: THREE.Material): void {
    const w = this.#woods; const N = 14; const open = crownLight(w, this.#sizes); const bins: number[][] = Array.from({ length: N * 2 }, () => []); for (let i = 0; i < w.length; i += 7) { const r = hypot(w[i + 1], w[i + 3]); bins[(r < 620 ? 0 : N) + (Math.floor(((Math.atan2(w[i + 3], w[i + 1]) / (2 * PI) + 1) % 1) * N) % N)].push(i); }
    for (const l of bins) {
      if (!l.length) continue; l.sort((a, b) => hypot(w[a + 1], w[a + 3]) - hypot(w[b + 1], w[b + 3])); const g = new THREE.InstancedBufferGeometry(); g.index = card.index; g.setAttribute('position', card.attributes.position); g.setAttribute('uv', card.attributes.uv); const a = new Float32Array(l.length * 4); const b = new Float32Array(l.length * 4); const box = new THREE.Box3(); const v = new THREE.Vector3();
      l.forEach((i, j) => { const s = w[i + 4] * this.#sizes[w[i]]; a.set([w[i + 1], w[i + 2], w[i + 3], s], j * 4); b.set([w[i + 5], w[i], 1.01 + open[i / 7] * 0.98, w[i + 6]], j * 4); box.expandByPoint(v.set(w[i + 1], w[i + 2], w[i + 3])); box.expandByPoint(v.setY(w[i + 2] + s)); });
      g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = l.length; g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 25; const o = new THREE.Mesh(g, m); o.name = 'VEG_forest'; o.userData.distant = true; o.userData.shade = false; o.renderOrder = 3; this.#geo.push(g); this.group.add(o);
    }
  }

  /** Répartit chaque plante entre ses niveaux. Aucune allocation. */
  update(cam: THREE.PerspectiveCamera): void {
    const M = this.#mat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (M.equals(this.#last)) return; this.#last.copy(M); this.#frustum.setFromProjectionMatrix(M); const e = this.#eye.setFromMatrixPosition(cam.matrixWorld); const zoom = max(0.6, 1.73 / cam.projectionMatrix.elements[5]); const K = REACH[this.#q] / zoom; const far = this.#impostor; if (far) far.n = 0; const ball = this.#ball;
    for (const k of this.#kinds) {
      const { spec, lods, list } = k; const a = spec.a * K; const b = spec.b * K; const end = (spec.end || 1e9) * K; for (const l of lods) l.n = 0;
      for (let i = 0; i < k.n; i++) {
        const j = i * 6; const s = list[j + 3]; const x = list[j]; const y = list[j + 1]; const z = list[j + 2]; const d = hypot(x - e.x, z - e.z, max(0, e.y - y - k.h * 2 * s)); if (d > end) continue; ball.center.set(x, y + k.h * s, z); ball.radius = k.r * s; if (!this.#frustum.intersectsSphere(ball)) continue; const hide = spec.end ? min(1, (end - d) / (end * 0.2)) : 1;
        const l = d < a ? 0 : d < b ? 1 : 2; if (l === 2) { if (spec.tree) far!.push(list, i, k.far, 1, this.#sizes[k.far]); else lods[2].push(list, i, 0, hide, 1); continue; }
        const lim = l ? b : a; const t = (lim - d) / (lim * 0.07); if (t >= 1) { lods[l].push(list, i, 0, hide, 1); continue; }
        lods[l].push(list, i, 0, t, 1); if (l && spec.tree) far!.push(list, i, k.far, -t, this.#sizes[k.far]); else lods[l + 1].push(list, i, 0, -t, 1);
      }
      for (const l of lods) l.flush();
    }
    far?.flush();
  }
  /** Retire tout de suite, libère plus tard : la carte graphique peut encore préparer ces maillages. */
  dispose(): void { this.group.removeFromParent(); setTimeout(() => { for (const k of this.#kinds) for (const b of k.lods) b.dispose(); for (const b of this.#casters) b.dispose(); this.#impostor?.dispose(); for (const g of this.#geo) g.dispose(); for (const m of this.#mats) m.dispose(); }, 20000); }
}
/** Nombre pseudo-aléatoire stable tiré d'une position. */
export const grain = (x: number, z: number): number => { const h = sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };
/** Part de ciel de chaque arbre lointain, de 0 (dominé) à 1 (émergent), selon la hauteur de ses voisins à moins de 20 m. */
function crownLight(w: readonly number[], sizes: readonly number[]): Float32Array {
  const D = 20; const key = (x: number, z: number): number => (Math.floor(x / D) + 500) * 1000 + Math.floor(z / D) + 500; const cells = new Map<number, number[]>(); const top = (i: number): number => w[i + 2] + w[i + 4] * sizes[w[i]] * 0.86; const out = new Float32Array(w.length / 7);
  for (let i = 0; i < w.length; i += 7) { const k = key(w[i + 1], w[i + 3]); const c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); }
  for (let i = 0; i < w.length; i += 7) {
    let sum = 0; let n = 0; const t = top(i); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cells.get(key(w[i + 1] + a * D, w[i + 3] + b * D)) ?? []) { const d = hypot(w[j + 1] - w[i + 1], w[j + 3] - w[i + 3]); if (j === i || d > D) continue; const g = 1 - d / (D * 1.2); sum += (top(j) - t) * g; n += g; }
    out[i / 7] = n ? min(1, max(0, 0.55 - sum / n / 11)) : 0.8;
  }
  return out;
}
