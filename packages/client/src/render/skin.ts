// Matières des personnages : peau à diffusion douce, yeux humides, cheveux à reflet allongé, étoffes et plumes traversées par la lumière.
// Une seule écriture TSL pour WebGPU et WebGL 2.
import * as THREE from 'three/webgpu';
import { bitangentView, color, diffuseColor, float, mix, modelWorldMatrix, modelWorldMatrixInverse, normalMap, normalView, normalViewGeometry, positionLocal, positionViewDirection, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { swayNode } from './wind.ts';

type V3 = THREE.Node<'vec3'>; type F = THREE.Node<'float'>;
interface Look { kind: 'skin' | 'cloth' | 'hair'; /** Part de lumière qui traverse, 0 à 1. */ thin: F; /** Occlusion : pas de liseré dans les creux. */ ao: F; /** Force des reflets de mèche. */ gloss: F }
const INV_PI = 0.3183;

/** Lumière directe complétée : le passage à l'ombre rougit sur la peau, la lumière traverse étoffes et plumes. */
class BodyLighting extends THREE.PhysicalLightingModel {
  readonly #k: Look;
  constructor(k: Look) { super(); this.#k = k; }
  override direct(given: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder): void {
    // Un soleil bas colore la peau, il ne la rend pas orange : l'oeil s'habitue à la lumière du moment.
    const raw = given.lightColor as unknown as V3; const input = this.#k.kind === 'skin' ? { ...given, lightColor: mix(raw, vec3(raw.dot(vec3(0.2126, 0.7152, 0.0722))), 0.34) as unknown as typeof given.lightColor } : given;
    const { lightDirection: L0, lightColor: C0, reflectedLight: out } = input; const L = L0 as unknown as V3; const C = C0 as unknown as V3; const { kind, thin, ao, gloss } = this.#k; const V = positionViewDirection as unknown as V3; const N = normalView as unknown as V3; const alb = diffuseColor.rgb as unknown as V3;
    if (kind !== 'hair') super.direct(input, builder);
    const nl = N.dot(L); const add = (v: V3): void => { (out.directDiffuse as unknown as { addAssign(n: V3): void }).addAssign(v); };
    const through = V.dot(L.add(N.mul(0.3)).normalize().negate()).saturate();
    if (kind === 'skin') {
      // Sous la peau, le rouge va plus loin que le vert et le bleu, et ignore les pores.
      const soft = mix(N, normalViewGeometry as unknown as V3, 0.75).normalize().dot(L); const w = vec3(0.21, 0.09, 0.05); const wrap = vec3(soft).add(w).div(w.add(1)).saturate();
      add(wrap.mul(wrap.mul(0.35).add(0.65)).sub(nl.saturate()).max(0).mul(vec3(1.0, 0.66, 0.55)).mul(alb).mul(C).mul(INV_PI * 0.55));
      add(through.pow(4).mul(thin).mul(vec3(1.0, 0.34, 0.20)).mul(alb.sqrt()).mul(C).mul(0.16));
      // Duvet : liseré de lumière rasante.
      const rim = float(1).sub(N.dot(V).saturate()).pow(4); add(rim.mul(ao.mul(ao)).mul(nl.mul(0.85).add(0.15).saturate()).mul(C).mul(alb.add(0.06)).mul(0.24));
    } else if (kind === 'cloth') {
      const back = nl.negate().saturate(); add(back.mul(0.55).add(through.pow(3).mul(0.6)).mul(thin).mul(alb.mul(alb.add(0.55))).mul(C).mul(INV_PI * 1.7));
      const rim = float(1).sub(N.dot(V).saturate()).pow(3); add(rim.mul(nl.mul(0.85).add(0.15).saturate()).mul(C).mul(alb).mul(0.12));
    } else {
      // Mèche : reflet perpendiculaire à la fibre, un étroit et clair, un large et coloré.
      const T = fibre(); const H = L.add(V).normalize(); const s = (shift: F): F => { const t = T.add(N.mul(shift)).normalize().dot(H); return float(1).sub(t.mul(t)).max(0).sqrt() as unknown as F; };
      const lit = nl.mul(0.78).add(0.22).saturate(); add(lit.mul(lit).mul(alb).mul(C).mul(INV_PI * 1.15));
      // Chaque cheveu décale un peu son reflet ; au fond de la chevelure, plus rien ne brille.
      const strand = alb.div(vec3(0.010, 0.008, 0.006)).clamp(0.15, 2.6); const j = strand.x.sub(1).mul(0.028); const open = ao.mul(ao).mul(gloss).mul(lit);
      add(vec3(0.020).add(strand.mul(0.006)).mul(s(j.add(-0.09)).pow(150)).add(strand.mul(vec3(0.0175, 0.0125, 0.0088)).mul(s(j.add(0.15)).pow(30))).mul(open).mul(C)); add(through.pow(5).mul(vec3(0.42, 0.24, 0.13)).mul(C).mul(ao).mul(0.075));
    }
  }
  override indirect(builder: THREE.NodeBuilder): void {
    super.indirect(builder); const { kind } = this.#k; const r = (builder.context as { reflectedLight: { indirectDiffuse: { mulAssign(n: V3): void }; indirectSpecular: { mulAssign(n: F): void } } }).reflectedLight; const f = float(1).sub((normalView as unknown as V3).dot(positionViewDirection as unknown as V3).saturate()).pow(3);
    // Une chevelure n'est pas un miroir : le sol clair ne doit pas la griser.
    if (kind === 'hair') r.indirectSpecular.mulAssign(this.#k.ao.mul(this.#k.ao).mul(0.42) as unknown as F);
    // À contre-jour, seul le ciel éclaire : on garde la peau chaude et lisible.
    r.indirectDiffuse.mulAssign(kind === 'skin' ? vec3(1.24, 1.21, 1.18).add(f.mul(0.9)) : kind === 'cloth' ? vec3(1.22).add(f.mul(0.55)) : vec3(1.25, 1.06, 0.90).add(f.mul(1.0)).mul(this.#k.ao.mul(0.75).add(0.25)));
  }
}
/** Direction de la fibre : perpendiculaire à la tangente du dépliage. */
function fibre(): V3 { return (bitangentView as unknown as V3).normalize() as unknown as V3; }
/** Tangentes par sommet, pour que le reflet des mèches soit continu. */
function tangents(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position'); const u = g.getAttribute('uv'); const n = g.getAttribute('normal'); const ix = g.index; if (g.getAttribute('tangent') || !u || !n || !ix) return;
  const t = new Float32Array(p.count * 4); const bi = new Float32Array(p.count * 3);
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i); const b = ix.getX(i + 1); const c = ix.getX(i + 2); const x = u.getX(b) - u.getX(a); const y = u.getY(b) - u.getY(a); const z = u.getX(c) - u.getX(a); const w = u.getY(c) - u.getY(a); const d = x * w - z * y; if (Math.abs(d) < 1e-12) continue;
    const s = Math.sign(d); const f = (h: (k: number) => number): number => ((h(b) - h(a)) * w - (h(c) - h(a)) * y) * s; const vx = f((k) => p.getX(k)); const vy = f((k) => p.getY(k)); const vz = f((k) => p.getZ(k)); const e = (h: (k: number) => number): number => ((h(c) - h(a)) * x - (h(b) - h(a)) * z) * s; const bx = e((k) => p.getX(k)); const by = e((k) => p.getY(k)); const bz = e((k) => p.getZ(k)); for (const k of [a, b, c]) { bi[k * 3] += bx; bi[k * 3 + 1] += by; bi[k * 3 + 2] += bz; t[k * 4] += vx; t[k * 4 + 1] += vy; t[k * 4 + 2] += vz; }
  }
  for (let i = 0; i < p.count; i++) {
    const x = n.getX(i); const y = n.getY(i); const z = n.getZ(i); const o = i * 4; const d = t[o] * x + t[o + 1] * y + t[o + 2] * z; t[o] -= d * x; t[o + 1] -= d * y; t[o + 2] -= d * z; const l = Math.hypot(t[o], t[o + 1], t[o + 2]);
    if (l > 1e-12) { t[o] /= l; t[o + 1] /= l; t[o + 2] /= l; } else t[o] = 1;
    t[o + 3] = (y * t[o + 2] - z * t[o + 1]) * bi[i * 3] + (z * t[o] - x * t[o + 2]) * bi[i * 3 + 1] + (x * t[o + 1] - y * t[o]) * bi[i * 3 + 2] < 0 ? -1 : 1;
  }
  g.setAttribute('tangent', new THREE.BufferAttribute(t, 4));
}

class BodyMaterial extends THREE.MeshStandardNodeMaterial {
  look: Look = { kind: 'cloth', thin: float(0) as unknown as F, ao: float(1) as unknown as F, gloss: float(1) as unknown as F };
  override setupLightingModel(): THREE.PhysicalLightingModel { return new BodyLighting(this.look); }
}

/** Grain de peau raccordable : pores en creux. RVB normale, A hauteur. */
let grain: THREE.DataTexture | null = null;
function pores(): THREE.DataTexture {
  if (grain) return grain; const S = 256; const C = 30; const h = new Float32Array(S * S); let s = 9; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const P = Array.from({ length: C * C }, () => [rnd(), rnd(), 0.5 + rnd() * 0.5]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * C; const v = (y / S) * C; const iu = Math.floor(u); const iv = Math.floor(v); let a = 9; let b = 9; let k = 1;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = P[((iv + j + C) % C) * C + ((iu + i + C) % C)]; const d = Math.hypot(iu + i + q[0] - u, iv + j + q[1] - v); if (d < a) { b = a; a = d; k = q[2]; } else if (d < b) b = d; }
    // Petits losanges bombés séparés par des plis, un pore au centre de certains.
    h[y * S + x] = Math.min(1, (b - a) * 2.2) * 0.7 - Math.exp(-((a / 0.17) ** 2)) * k * 0.55;
  }
  const d = new Uint8Array(S * S * 4); const at = (x: number, y: number): number => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const nx = (at(x - 1, y) - at(x + 1, y)) * 0.9; const ny = (at(x, y - 1) - at(x, y + 1)) * 0.9; const l = Math.hypot(nx, ny, 1); d.set([(nx / l * 0.5 + 0.5) * 255, (ny / l * 0.5 + 0.5) * 255, (0.5 / l + 0.5) * 255, Math.max(0, Math.min(255, at(x, y) * 110 + 110))], (y * S + x) * 4); }
  grain = new THREE.DataTexture(d, S, S); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.generateMipmaps = true; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter; grain.anisotropy = 4; grain.needsUpdate = true; return grain;
}

/** Toile de coton raccordable, 8 x 8 fils, un dessus, un dessous. RVB normale, A hauteur. */
let cotton: THREE.DataTexture | null = null;
function weave(): THREE.DataTexture {
  if (cotton) return cotton; const S = 128; const C = 8; const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * C; const v = (y / S) * C; const i = Math.floor(u); const j = Math.floor(v); const a = Math.sin((u - i) * Math.PI); const b = Math.sin((v - j) * Math.PI); const over = (i + j) % 2 === 0; const k = 1 + 0.18 * Math.sin(i * 2.4) + 0.18 * Math.sin(j * 1.7);
    h[y * S + x] = (over ? Math.sqrt(a) * (0.55 + 0.45 * b) : Math.sqrt(b) * (0.55 + 0.45 * a)) * k * (1 + 0.12 * Math.sin((over ? v : u) * 22 + (over ? u : v) * 9));
  }
  const d = new Uint8Array(S * S * 4); const at = (x: number, y: number): number => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const nx = (at(x - 1, y) - at(x + 1, y)) * 1.4; const ny = (at(x, y - 1) - at(x, y + 1)) * 1.4; const l = Math.hypot(nx, ny, 1); d.set([(nx / l * 0.5 + 0.5) * 255, (ny / l * 0.5 + 0.5) * 255, (0.5 / l + 0.5) * 255, Math.max(0, Math.min(255, at(x, y) * 200))], (y * S + x) * 4); }
  cotton = new THREE.DataTexture(d, S, S); cotton.wrapS = cotton.wrapT = THREE.RepeatWrapping; cotton.generateMipmaps = true; cotton.minFilter = THREE.LinearMipmapLinearFilter; cotton.magFilter = THREE.LinearFilter; cotton.anisotropy = 8; cotton.needsUpdate = true; return cotton;
}

/** Vent sur les bouts libres : franges, plumes, pointes de cheveux. TEXCOORD_1 : x phase, y souplesse (0 fixe, 1 libre). */
function flutter(): V3 {
  const soft = uv(1).y; const at = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz as unknown as V3; const d = swayNode(at, soft.mul(soft) as unknown as F, 0.035);
  return positionLocal.add(modelWorldMatrixInverse.mul(vec4(d, 0)).xyz) as unknown as V3;
}

/** Pas des pores : la tête a sa propre planche, étirée sur le visage. */
function grid(face: boolean): THREE.Node<'vec2'> { return (face ? uv().mul(vec2(22, 31)) : uv().mul(58)) as unknown as THREE.Node<'vec2'>; }

/** Sueur de tous les corps, 0 sec à 1 ruisselant. */
export const sweat = uniform(0.45);
const TEAM = [0xa32c1b, 0x2a7f98] as const;
export interface Dress { team?: 0 | 1; /** Rayures et points pour daltoniens ; sinon rayures pour tous. */ patterns?: boolean; mask?: THREE.Texture | null; /** Même peinture, sur la planche de la tête. */ faceMask?: THREE.Texture | null }

/** Matière du moteur pour un matériau de personnage exporté (`…_skin`, `…_gear`, `…_hair`, `…_eye`). */
export function bodyMaterial(src: THREE.MeshStandardMaterial, d: Dress = {}): THREE.Material {
  const n = src.name; if (/eye/i.test(n)) return eye(src);
  const face = /face/i.test(n); const kind: Look['kind'] = /skin|face/i.test(n) ? 'skin' : /hair/i.test(n) ? 'hair' : 'cloth';
  const m = new BodyMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, src); m.name = n; m.metalness = 0; m.metalnessMap = null;
  // La face éclairée porte l'ombre : sinon la diffusion ferait apparaître le grain de la carte d'ombre sur le côté sombre.
  if (kind !== 'cloth' || src.side === THREE.FrontSide) m.shadowSide = THREE.FrontSide; if (!src.map) { m.look = { ...m.look, kind }; return m; }
  src.map.anisotropy = 8; const base = texture(src.map, uv()); const orm = src.roughnessMap ? texture(src.roughnessMap, uv()) : null; const thin = (orm ? orm.b : float(0)) as unknown as F; m.look = { kind, thin, ao: (orm ? orm.r : float(1)) as unknown as F, gloss: smoothstep(0.805, 0.795, uv().x).mul(0.9).add(0.1) as unknown as F };
  let rgb = base.rgb as unknown as V3; let rough = (orm ? orm.g.mul(src.roughness) : float(src.roughness)) as unknown as F; let amount: F | null = null;
  const paint = face ? d.faceMask : d.mask; if (paint && d.team !== undefined && kind !== 'hair') {
    const k = texture(paint, uv()); const tint = color(TEAM[d.team]) as unknown as V3; const lum = rgb.dot(vec3(0.35, 0.5, 0.15));
    if (kind === 'skin') {
      // Pigment sec posé sur la peau : dense au centre, il s'use sur les reliefs et laisse passer le grain.
      const a = (d.team === 0 || d.patterns === false ? k.r : k.g) as unknown as F; const g = texture(pores(), grid(face)).a; amount = smoothstep(0.06, 0.80, a.add(g.sub(0.43).mul(a.oneMinus()).mul(0.5))).mul(0.90) as unknown as F;
      rgb = mix(rgb, tint.mul(lum.mul(1.5).add(0.52)), amount) as unknown as V3; rough = mix(rough, 0.86, amount.mul(0.8)) as unknown as F;
    } else rgb = mix(rgb, tint.mul(lum.mul(1.25).add(0.22)), k.b.mul(0.92)) as unknown as V3;
  }
  if (kind === 'skin') {
    const px = grid(face); const g = texture(pores(), px); const base0 = src.normalMap ? texture(src.normalMap, uv()).xyz : vec3(0.5, 0.5, 1); const flat = amount ? float(1).sub(amount.mul(0.5)) : float(1);
    m.normalMap = null;     // La sueur brille par plaques : front, épaules, poitrine, là où la peau est déjà lisse.
    const wet = smoothstep(0.62, 0.36, rough).mul(sweat).mul(flat); rough = mix(rough, rough.mul(face ? 0.80 : 0.62), wet).add(g.a.sub(0.43).mul(-0.10)).clamp(0.2, 1) as unknown as F; rgb = rgb.mul(g.a.sub(0.43).mul(0.22).add(1)) as unknown as V3;
    // Le film de sueur comble le relief moyen du visage : il reste les pores, pas des bosses.
    const calm = face ? wet.mul(0.9).saturate().oneMinus().mul(0.55).add(0.25) : float(1);
    m.normalNode = normalMap(vec3(base0.xy.sub(0.5).mul(calm).add(0.5).add(g.xy.sub(0.5).mul(flat).mul(face ? 0.44 : 0.36)), base0.z));
  }
  if (kind === 'cloth' && orm) {
    // Trame du coton : le canal de finesse désigne les étoffes tissées (0,2 à 0,85) ; cuir, jade et plumes n'en ont pas.
    const w = smoothstep(0.2, 0.27, thin).mul(smoothstep(0.88, 0.82, thin)); const t = texture(weave(), uv().mul(105)); const b0 = src.normalMap ? texture(src.normalMap, uv()).xyz : vec3(0.5, 0.5, 1);
    m.normalMap = null; m.normalNode = normalMap(vec3(b0.xy.add(t.xy.sub(0.5).mul(w).mul(0.8)), b0.z)); rgb = rgb.mul(t.a.sub(0.6).mul(w).mul(0.55).add(1)) as unknown as V3;
  }
  // Sous l'équipement l'occlusion cuite tombe à zéro : si la surface perce dans une posture extrême, elle reste sombre mais jamais noire.
  if (orm && kind !== 'hair') m.aoNode = orm.r.max(0.30);
  m.colorNode = vec4(rgb, base.a); m.roughnessNode = rough; return m;
}

/** Oeil : cornée lisse, iris qui garde de la lumière, un éclat toujours présent. */
function eye(src: THREE.MeshStandardMaterial): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, src); m.name = src.name; m.metalness = 0; m.metalnessMap = null; m.roughnessMap = null; m.normalMap = null; m.roughness = 0.09; m.envMapIntensity = 0.75;
  const r = (positionViewDirection as unknown as V3).negate().reflect(normalView as unknown as V3); const at = (x: number, y: number, z: number): F => { const l = Math.hypot(x, y, z); return r.dot(vec3(x / l, y / l, z / l)) as unknown as F; };
  const raw = src.map ? (texture(src.map, uv()).rgb as unknown as V3) : (vec3(0.05) as unknown as V3);
  // Iris presque noir : le brun saturé virait à l'orange en plein soleil. Le blanc de l'oeil ne change pas.
  const warm = smoothstep(0.35, 0.75, raw.r.sub(raw.b).div(raw.r.add(0.01))); const alb = mix(raw, mix(raw, vec3(raw.dot(vec3(0.3, 0.5, 0.2))), 0.35).mul(0.42), warm.mul(smoothstep(0.72, 0.69, uv().y))) as unknown as V3; m.colorNode = alb;
  // Le bas de la planche porte les dents et la langue : elles restent dans l'ombre de la bouche.
  const ball = smoothstep(0.72, 0.69, uv().y); m.roughnessNode = mix(float(0.62), float(0.09), ball); m.aoNode = ball.mul(0.78).add(0.22);
  // Tête penchée, tout reflet vrai passe sous la paupière : un éclat reste donc attaché à l'iris, du même côté pour les deux yeux.
  const spot = (x: number, y: number, a: number): F => smoothstep(a, a * 0.45, uv().sub(vec2(0.5 + x, 0.34 - y)).length()) as unknown as F; const front = smoothstep(0.35, 0.75, (normalView as unknown as V3).dot(positionViewDirection as unknown as V3));
  const glint = vec3(1, 0.96, 0.88).mul(spot(0.052, 0.020, 0.026).mul(0.62).mul(front).max(smoothstep(0.984, 0.994, at(0.29, 0.17, 0.94)).mul(0.7))).add(vec3(0.90, 0.86, 0.80).mul(spot(-0.055, -0.045, 0.045).mul(0.016).mul(front)));
  m.emissiveNode = glint.add(vec3(0.85, 0.86, 0.88).mul(smoothstep(0.86, 0.985, at(-0.34, 0.12, 0.93))).mul(0.014)).add(alb.mul(0.05)).mul(ball);
  return m;
}

/** Habille un personnage entier. `cache` évite de recompiler la même matière pour deux copies. */
export function dress(root: THREE.Object3D, d: Dress = {}, cache = new Map<string, THREE.Material>()): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const src = m.material as THREE.MeshStandardMaterial; const team = /skin|face|gear/i.test(src.name) ? d.team : undefined; const key = `${src.uuid}${team ?? ''}${d.patterns ?? true}`; let p = cache.get(key); if (!p) cache.set(key, (p = bodyMaterial(src, { ...d, team }))); m.material = p;
    if (/hair/i.test(src.name)) tangents(m.geometry);
    if (/hair|gear/i.test(src.name) && m.geometry.getAttribute('uv1') && (m as THREE.SkinnedMesh).isSkinnedMesh) (p as THREE.MeshStandardNodeMaterial).positionNode ??= flutter();
    if (/eye|hair/i.test(src.name)) m.castShadow = /hair/i.test(src.name);
  });
}
