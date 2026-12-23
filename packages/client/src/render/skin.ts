// Matières des personnages : peau à diffusion douce, yeux humides, cheveux à reflet allongé, étoffes et plumes traversées par la lumière.
// Une seule écriture TSL pour WebGPU et WebGL 2.
import * as THREE from 'three/webgpu';
import { bitangentView, cameraViewMatrix, color, dFdx, dFdy, diffuseColor, float, fwidth, mix, modelWorldMatrix, modelWorldMatrixInverse, normalMap, normalView, normalViewGeometry, positionLocal, positionView, positionViewDirection, positionWorld, roughness, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { TorchShadow } from './fx-shadow.ts';
import { swayNode } from './wind.ts';

type V3 = THREE.Node<'vec3'>; type F = THREE.Node<'float'>;
interface Look { kind: 'skin' | 'cloth' | 'hair' | 'eye'; /** Part de lumière qui traverse, 0 à 1. */ thin: F; /** Occlusion : pas de liseré dans les creux. */ ao: F; /** Force des reflets de mèche. */ gloss: F; /** Héros de l'affiche : matières de gros plan, éclairées aussi par `studio`. */ hero?: boolean; /** Chevelure du héros : hasard propre à chaque cheveu et à chaque mèche, 0 à 1. */ hair?: { one: F; lock: F } }
const INV_PI = 0.3183;
/** Projecteurs de l'affiche : la torche, chaude, et le ciel froid du côté opposé. Seules les matières du héros les lisent : rien à payer ailleurs. Positions en mètres dans le monde ; `flick` fait vaciller. */
export const studio = [0, 1].map((i) => ({ at: uniform(new THREE.Vector3(0, 3, 0)), tint: uniform(new THREE.Color(0, 0, 0)), flick: i === 0 }));
/** Volet de la torche : bas et haut du dégradé, en mètres, et part de lumière gardée sous lui. Le visage reçoit tout, le torse moins. */
export const flag = uniform(new THREE.Vector3(1.14, 1.48, 0.34));
/** Ombre portée de la torche, lue par le héros seul. */
export const cast = new TorchShadow();

/** Lumière directe complétée : le passage à l'ombre rougit sur la peau, la lumière traverse étoffes et plumes. */
class BodyLighting extends THREE.PhysicalLightingModel {
  readonly #k: Look;
  constructor(k: Look) { super(); this.#k = k; }
  override direct(given: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder): void {
    // Un soleil bas colore la peau, il ne la rend pas orange : l'oeil s'habitue à la lumière du moment.
    const raw = given.lightColor as unknown as V3; const input = this.#k.kind === 'skin' ? { ...given, lightColor: mix(raw, vec3(raw.dot(vec3(0.2126, 0.7152, 0.0722))), this.#k.hero ? 0.42 : 0.34) as unknown as typeof given.lightColor } : given;
    const { lightDirection: L0, lightColor: C0, reflectedLight: out } = input; const L = L0 as unknown as V3; const C = C0 as unknown as V3; const { kind, thin, ao, gloss } = this.#k; const V = positionViewDirection as unknown as V3; const N = normalView as unknown as V3; const alb = diffuseColor.rgb as unknown as V3;
    if (kind === 'skin' && this.#k.hero) { this.#close(L, C, out as unknown as Light); return; }
    if (kind === 'hair' && this.#k.hair) { this.#strands(L, C, out as unknown as Light, this.#k.hair); return; }
    if (kind !== 'hair') super.direct(input, builder); if (kind === 'eye') return;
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
  /** Cheveux vus de près : presque noirs. Chaque mèche place son reflet ailleurs et peu de cheveux brillent, donc jamais de bande continue. À contre-jour, seules les fibres du bord s'allument. */
  #strands(L: V3, C: V3, out: Light, { one, lock }: { one: F; lock: F }): void {
    const { ao, gloss } = this.#k; const V = positionViewDirection as unknown as V3; const N = normalView as unknown as V3; const alb = diffuseColor.rgb as unknown as V3; const nl = N.dot(L); const lit = nl.mul(0.78).add(0.22).saturate().toConst(); out.directDiffuse.addAssign(lit.mul(lit).mul(alb).mul(C).mul(INV_PI));
    const T = fibre(); const H = L.add(V).normalize(); const j = lock.sub(0.5).mul(0.62).add(one.sub(0.5).mul(0.30)).toConst(); const s = (shift: F): F => { const t = T.add(N.mul(shift)).normalize().dot(H); return float(1).sub(t.mul(t)).max(0).sqrt() as unknown as F; };
    const few = smoothstep(0.46, 0.80, one).mul(smoothstep(0.30, 0.72, lock).mul(0.85).add(0.15)).toConst(); const open = ao.mul(ao).mul(gloss).mul(lit);
    out.directDiffuse.addAssign(vec3(0.115, 0.102, 0.090).mul(s(j.sub(0.07) as unknown as F).pow(110)).mul(few).add(vec3(0.023, 0.0165, 0.012).mul(s(j.add(0.14) as unknown as F).pow(46)).mul(one.mul(0.8).add(0.2))).mul(open).mul(C));
    const edge = float(1).sub(N.dot(V).abs()).pow(4); const through = V.dot(L.add(N.mul(0.3)).normalize().negate()).saturate().pow(6); out.directDiffuse.addAssign(through.mul(edge).mul(few).mul(vec3(0.30, 0.19, 0.11)).mul(C).mul(ao).mul(0.10));
  }
  /** Peau vue de près. La lumière s'enfonce d'autant plus que la forme est fine : nez, lèvres et oreilles s'adoucissent, front et joues gardent leur modelé. */
  #close(L: V3, C: V3, out: Light): void {
    const { thin, ao } = this.#k; const V = positionViewDirection as unknown as V3; const N = normalView as unknown as V3; const G = normalViewGeometry as unknown as V3; const alb = diffuseColor.rgb as unknown as V3;
    // Courbure en 1/m : une joue vaut environ 12, une aile de nez plus de 60.
    const bend = fwidth(G).length().div(fwidth(positionView).length().max(1e-5)).clamp(0, 90); const k = smoothstep(8, 75, bend).mul(1.3).add(0.75);
    // Chaque couleur lit sa propre normale : le rouge ignore les pores, le bleu les suit.
    const n3 = vec3(mix(N, G, 0.82).normalize().dot(L), mix(N, G, 0.5).normalize().dot(L), mix(N, G, 0.3).normalize().dot(L)); const w = vec3(0.125, 0.082, 0.062).mul(k); const lit = n3.add(w).div(w.add(1)).saturate(); const soft = lit.mul(lit).mul(w.div(w.add(0.6))).add(lit.mul(float(1).sub(w.div(w.add(0.6)))));
    out.directDiffuse.addAssign(soft.mul(alb).mul(C).mul(INV_PI));
    // Deux reflets : le film gras, large, et l'eau de surface, étroite. Même quantité de lumière au total.
    const H = L.add(V).normalize(); const nh = N.dot(H).saturate(); const nl = N.dot(L).saturate(); const nv = N.dot(V).abs().max(0.05); const r = roughness as unknown as F;
    const lobe = (q: F): F => { const a = q.mul(q).max(0.02).toConst(); const a2 = a.mul(a); const d = nh.mul(nh).mul(a2.sub(1)).add(1); return a2.div(d.mul(d)).mul(INV_PI).mul(0.5).div(mix(nl.mul(nv).mul(2), nl.add(nv), a).max(0.02)) as unknown as F; };
    const fres = float(1).sub(V.dot(H).saturate()).pow(5).mul(0.972).add(0.028); out.directSpecular.addAssign(C.mul(lobe(r.mul(1.15).min(1) as unknown as F).mul(0.86).add(lobe(r.mul(0.66) as unknown as F).mul(0.14)).mul(fres).mul(nl).mul(ao.mul(0.7).add(0.3))));
    // Oreilles et ailes du nez : la lumière venue de derrière ressort rouge, sans passer par les pores.
    const through = V.dot(L.add(G.mul(0.35)).normalize().negate()).saturate(); const back = G.dot(L).negate().mul(0.6).add(0.4).saturate();
    out.directDiffuse.addAssign(through.pow(2.5).mul(0.75).add(back.mul(0.25)).mul(thin.mul(thin)).mul(vec3(1.0, 0.36, 0.20)).mul(alb.sqrt()).mul(C).mul(ao).mul(0.17));
    const rim = float(1).sub(G.dot(V).saturate()).pow(4); out.directDiffuse.addAssign(rim.mul(ao.mul(ao)).mul(nl.mul(0.85).add(0.15)).mul(C).mul(alb.add(0.05)).mul(0.2));
  }
  /** Torche et ciel de l'affiche, calculés comme de vraies lumières. */
  #lamps(builder: THREE.NodeBuilder): void {
    const out = (builder.context as unknown as { reflectedLight: THREE.LightingModelDirectInput['reflectedLight'] }).reflectedLight;
    // Au bord de l'ombre, la peau laisse filer un peu de rouge.
    const dark = cast as unknown as F; const veil = (this.#k.kind === 'skin' ? vec3(dark.pow(0.86), dark, dark.pow(1.06)) : vec3(dark)).mul(mix(flag.z, float(1), smoothstep(flag.x, flag.y, positionWorld.y))).toConst() as unknown as V3;
    for (const s of studio) {
      const to = s.at.sub(positionWorld).toConst(); const d2 = to.dot(to); const beat = s.flick ? time.mul(9.1).sin().mul(0.045).add(time.mul(5.3).add(1.7).sin().mul(0.05)).add(time.mul(21).sin().mul(0.02)).add(1) : float(1);
      const C = (s.tint as unknown as V3).mul(beat).div(d2.add(0.2)).mul(this.#k.kind === 'eye' ? this.#k.ao : this.#k.ao.mul(this.#k.ao).mul(0.94).add(0.06)).mul(this.#k.kind === 'hair' ? 0.5 : 1).mul(s.flick ? veil : vec3(1)).toConst();
      this.direct({ lightDirection: cameraViewMatrix.mul(vec4(to.normalize(), 0)).xyz.normalize().toConst(), lightColor: C, reflectedLight: out } as unknown as THREE.LightingModelDirectInput, builder);
    }
  }
  override indirect(builder: THREE.NodeBuilder): void {
    if (this.#k.hero) this.#lamps(builder);
    super.indirect(builder); const { kind } = this.#k; if (kind === 'eye') return; const r = (builder.context as { reflectedLight: { indirectDiffuse: { mulAssign(n: V3): void }; indirectSpecular: { mulAssign(n: F): void } } }).reflectedLight; const f = float(1).sub((normalView as unknown as V3).dot(positionViewDirection as unknown as V3).saturate()).pow(3);
    // Une chevelure n'est pas un miroir : le sol clair ne doit pas la griser.
    if (kind === 'hair') r.indirectSpecular.mulAssign(this.#k.ao.mul(this.#k.ao).mul(this.#k.hair ? smoothstep(0.35, 0.85, this.#k.hair.one).mul(0.75).add(0.12) : float(0.42)) as unknown as F);
    // À contre-jour, seul le ciel éclaire : on garde la peau chaude et lisible.
    if (this.#k.hero && kind === 'skin') { r.indirectDiffuse.mulAssign(vec3(0.60, 0.565, 0.52).add(f.mul(0.35))); return; }
    r.indirectDiffuse.mulAssign(kind === 'skin' ? vec3(1.24, 1.21, 1.18).add(f.mul(0.9)) : kind === 'cloth' ? vec3(1.22).add(f.mul(0.55)) : vec3(1.25, 1.06, 0.90).add(f.mul(1.0)).mul(this.#k.ao.mul(0.75).add(0.25)));
  }
}
interface Light { directDiffuse: { addAssign(n: unknown): void }; directSpecular: { addAssign(n: unknown): void } }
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
  /** Part du liseré de soleil gardée par cette matière (voir fx-light.ts). */
  edge: F | null = null;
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

/** Hasard étiré le long des cheveux, raccordable. R : cheveu par cheveu. G : mèche par mèche, plus large et plus lent. */
let threads: THREE.DataTexture | null = null;
function strandNoise(): THREE.DataTexture {
  if (threads) return threads; const W = 512; const H = 64; let s = 23; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const d = new Uint8Array(W * H * 4).fill(255);
  const lay = (ch: number, cols: number, knots: number): void => {
    const v = Array.from({ length: cols * knots }, rnd); const ease = (t: number): number => t * t * (3 - 2 * t);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x / W) * cols; const i = Math.floor(u); const k = (y / H) * knots; const n = Math.floor(k); const f = ease(k - n); const g = ease(u - i); const at = (a: number, b: number): number => v[(b % knots) * cols + (a % cols)]; const m = (a: number): number => at(a, n) * (1 - f) + at(a, n + 1) * f; d[(y * W + x) * 4 + ch] = 255 * (m(i) * (1 - g) + m(i + 1) * g); }
  };
  lay(0, 256, 5); lay(1, 40, 3); threads = new THREE.DataTexture(d, W, H); threads.wrapS = threads.wrapT = THREE.RepeatWrapping; threads.generateMipmaps = true; threads.minFilter = THREE.LinearMipmapLinearFilter; threads.magFilter = THREE.LinearFilter; threads.anisotropy = 8; threads.needsUpdate = true; return threads;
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
export interface Dress { team?: 0 | 1; /** Rayures et points pour daltoniens ; sinon rayures pour tous. */ patterns?: boolean; mask?: THREE.Texture | null; /** Même peinture, sur la planche de la tête. */ faceMask?: THREE.Texture | null; /** Matières de gros plan, pour le héros de l'affiche. */ hero?: boolean }

/** Matière du moteur pour un matériau de personnage exporté (`…_skin`, `…_gear`, `…_hair`, `…_eye`). */
export function bodyMaterial(src: THREE.MeshStandardMaterial, d: Dress = {}): THREE.Material {
  const n = src.name; const hero = d.hero === true; if (hero && /tear/i.test(n)) return tear(src); if (hero && /lash/i.test(n)) return lash(src); if (/eye/i.test(n)) return hero ? closeEye(src) : eye(src);
  const face = /face/i.test(n); const kind: Look['kind'] = /skin|face/i.test(n) ? 'skin' : /hair/i.test(n) ? 'hair' : 'cloth';
  const m = new BodyMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, src); m.name = n; m.metalness = 0; m.metalnessMap = null;
  // La face éclairée porte l'ombre : sinon la diffusion ferait apparaître le grain de la carte d'ombre sur le côté sombre.
  if (kind !== 'cloth' || src.side === THREE.FrontSide) m.shadowSide = THREE.FrontSide; if (!src.map) { m.look = { ...m.look, kind, hero }; return m; }
  src.map.anisotropy = 8; const base = texture(src.map, uv()); const orm = src.roughnessMap ? texture(src.roughnessMap, uv()) : null; const thin = (orm ? orm.b : float(0)) as unknown as F; m.look = { kind, hero, thin, ao: (orm ? orm.r : float(1)) as unknown as F, gloss: smoothstep(0.805, 0.795, uv().x).mul(0.9).add(0.1) as unknown as F };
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
    const calm = hero ? float(1) : face ? wet.mul(0.9).saturate().oneMinus().mul(0.55).add(0.25) : float(1);
    if (hero) {
      // Deux tailles de grain. Là où l'écran ne peut plus montrer un pore, son relief devient un reflet plus large : ni scintillement, ni plastique.
      const fine = texture(pores(), px.mul(2.63).add(0.37)); const len = g.xyz.mul(2).sub(1).length().clamp(0.3, 1); rough = rough.mul(rough).add(len.oneMinus().mul(0.9)).add(0.02).sqrt().clamp(0.32, 1) as unknown as F;
      m.normalNode = normalMap(vec3(base0.xy.add(g.xy.sub(0.5).mul(flat).mul(0.85)).add(fine.xy.sub(0.5).mul(flat).mul(0.55)), base0.z));
    } else m.normalNode = normalMap(vec3(base0.xy.sub(0.5).mul(calm).add(0.5).add(g.xy.sub(0.5).mul(flat).mul(face ? 0.44 : 0.36)), base0.z));
  }
  if (kind === 'cloth' && orm) {
    // Trame du coton : le canal de finesse désigne les étoffes tissées (0,2 à 0,85) ; cuir, jade et plumes n'en ont pas.
    const w = smoothstep(0.2, 0.27, thin).mul(smoothstep(0.88, 0.82, thin)); const t = texture(weave(), uv().mul(105)); const b0 = src.normalMap ? texture(src.normalMap, uv()).xyz : vec3(0.5, 0.5, 1);
    m.normalMap = null; m.normalNode = normalMap(vec3(b0.xy.add(t.xy.sub(0.5).mul(w).mul(0.8)), b0.z)); rgb = rgb.mul(t.a.sub(0.6).mul(w).mul(0.55).add(1)) as unknown as V3;
  }
  if (kind === 'hair' && hero) {
    const n = texture(strandNoise(), uv().mul(vec2(2.3, 1.1))); const l = texture(strandNoise(), uv().mul(vec2(1.0, 0.8)).add(vec2(0.31, 0.17))); m.look.hair = { one: n.r as unknown as F, lock: l.g as unknown as F };
    // Noir à brun très sombre ; le liseré du soleil ne garde que quelques fibres.
    rgb = mix(vec3(rgb.dot(vec3(0.3, 0.5, 0.2))), rgb, 0.55).mul(n.r.mul(0.9).add(0.55)) as unknown as V3; m.edge = smoothstep(0.55, 0.85, n.r).mul(0.22).add(0.02) as unknown as F;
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

/** Centre et rayon de l'iris sur la planche des yeux, commune à tous les personnages. */
const IRIS = vec2(0.5, 0.34); const IRIS_R = 0.146;
/** Oeil de près : cornée bombée, iris en retrait vu à travers elle, blanc jamais blanc, ombre de la paupière. */
function closeEye(src: THREE.MeshStandardMaterial): THREE.Material {
  const m = new BodyMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, src); m.name = src.name; m.metalness = 0; m.metalnessMap = m.roughnessMap = m.normalMap = null; m.envMapIntensity = 0.9;
  const at = uv(); const ball = smoothstep(0.72, 0.69, at.y); const N = normalViewGeometry as unknown as V3; const V = positionViewDirection as unknown as V3;
  // Repère de la planche à la surface de l'oeil, tiré de l'image.
  const px = dFdx(positionView) as unknown as V3; const py = dFdy(positionView) as unknown as V3; const ux = dFdx(at); const uy = dFdy(at); const side = ux.x.mul(uy.y).sub(uy.x.mul(ux.y)).sign(); const T = px.mul(uy.y).sub(py.mul(ux.y)).mul(side).normalize().toConst() as unknown as V3; const B = py.mul(ux.x).sub(px.mul(uy.x)).mul(side).normalize().toConst() as unknown as V3;
  const d = at.sub(IRIS); const dome = smoothstep(1.08, 0.55, d.length().div(IRIS_R)).mul(ball); const cornea = N.add(T.mul(d.x).add(B.mul(d.y)).div(IRIS_R).mul(0.24).mul(dome)).normalize() as unknown as V3;
  // L'iris est un disque plat au fond de la cornée : il glisse sous le regard.
  const deep = vec2(V.dot(T), V.dot(B)).div(V.dot(N).max(0.45)).mul(-0.034).mul(dome); const q = d.add(deep); const r = q.length().div(IRIS_R).toConst();
  const raw = (src.map ? texture(src.map, IRIS.add(q)).rgb : vec3(0.05)) as unknown as V3; const inIris = smoothstep(1.02, 0.94, r).mul(ball);
  const L = cameraViewMatrix.mul(vec4(studio[0].at.sub(positionWorld).normalize(), 0)).xyz; const pool = q.div(IRIS_R).dot(vec2(L.dot(T), L.dot(B))).negate().mul(0.9).add(0.95).max(0.35);
  const lum = raw.dot(vec3(0.3, 0.5, 0.2)); const iris = mix(raw, vec3(lum), 0.22).mul(vec3(0.92, 0.86, 0.84)).mul(pool).mul(smoothstep(1.02, 0.72, r).mul(0.75).add(0.25)); const white = mix(raw, vec3(lum), 0.25).mul(vec3(0.90, 0.83, 0.785)).mul(smoothstep(0.98, 1.3, r).mul(0.4).add(0.6));
  // Ombre de la paupière et des cils sur le haut de l'oeil.
  const lid = smoothstep(-0.20, -0.02, d.y).mul(0.58).add(0.42); const wide = smoothstep(0.30, 0.16, d.x.abs()).mul(0.5).add(0.5);
  m.colorNode = mix(raw.mul(0.22), mix(white, iris, inIris).mul(lid).mul(wide), ball); m.normalNode = mix(N, cornea, ball).normalize(); m.roughnessNode = mix(float(0.8), mix(float(0.16), float(0.055), dome), ball); m.aoNode = mix(float(0.22), lid.mul(wide), ball);
  // Tête penchée, le vrai reflet passe sous la paupière : un éclat discret reste attaché à l'iris.
  const front = smoothstep(0.35, 0.75, N.dot(V)); const spot = smoothstep(0.024, 0.010, d.sub(vec2(0.050, -0.030)).length()).mul(0.75).add(smoothstep(0.040, 0.012, d.sub(vec2(-0.055, 0.045)).length()).mul(0.022));
  m.emissiveNode = vec3(1, 0.93, 0.82).mul(spot).mul(front).add(iris.mul(inIris).mul(0.16)).mul(ball); m.look = { ...m.look, kind: 'eye', hero: true, ao: mix(float(0), lid.mul(wide), ball) as unknown as F }; return m;
}
/** Cils : bruns presque noirs, découpés par la planche. */
function lash(src: THREE.MeshStandardMaterial): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, src); m.name = src.name; m.metalness = 0; m.metalnessMap = m.roughnessMap = null; m.roughness = 0.62; m.side = THREE.DoubleSide; m.transparent = false; m.alphaTest = src.alphaTest || 0.35; m.envMapIntensity = 0.25; m.color.multiplyScalar(src.map ? 0.55 : 1); if (!src.map) m.color.setRGB(0.012, 0.008, 0.006); return m;
}
/** Film humide au bord des paupières : on n'en voit que les reflets. */
function tear(src: THREE.MeshStandardMaterial): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = src.name; m.color.setRGB(0.30, 0.20, 0.17); m.roughness = 0.05; m.metalness = 0; m.envMapIntensity = 2.2; m.transparent = true; m.depthWrite = false;
  m.opacityNode = float(1).sub((normalView as unknown as V3).dot(positionViewDirection as unknown as V3).saturate()).pow(2).mul(0.55).add(0.16); return m;
}

/** Habille un personnage entier. `cache` évite de recompiler la même matière pour deux copies. */
export function dress(root: THREE.Object3D, d: Dress = {}, cache = new Map<string, THREE.Material>()): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const src = m.material as THREE.MeshStandardMaterial; const team = /skin|face|gear/i.test(src.name) ? d.team : undefined; const key = `${src.uuid}${team ?? ''}${d.patterns ?? true}${d.hero ? 'h' : ''}`; let p = cache.get(key); if (!p) cache.set(key, (p = bodyMaterial(src, { ...d, team }))); m.material = p;
    if (/hair/i.test(src.name)) tangents(m.geometry);
    if (/hair|gear/i.test(src.name) && m.geometry.getAttribute('uv1') && (m as THREE.SkinnedMesh).isSkinnedMesh) (p as THREE.MeshStandardNodeMaterial).positionNode ??= flutter();
    if (/eye|hair|lash|tear/i.test(src.name)) m.castShadow = /hair/i.test(src.name);
  });
}
