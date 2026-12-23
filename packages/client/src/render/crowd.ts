// Public du terrain. Le mouvement vient de npc.ts (qui fait quoi) et npc-clips.ts (les gestes) ; ici, on dessine.
// Une seule matière pour tout le monde, trois niveaux de détail relayés en fondu tramé, et les personnes éloignées en UN appel de dessin.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Fn, If, attribute, cameraViewMatrix, diffuseColor, faceDirection, float, int, interleavedGradientNoise, ivec2, mix, mrt, normalView, normalWorld, positionGeometry, positionView, positionViewDirection, screenCoordinate, smoothstep, texture, textureLoad, uv, varying, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { SLOPE_X, WALL_Y, type Match, type MatchEvent } from '@pitz/game-core';
import { LOCAL } from './fx-shadow.ts';
import { Motion, NB, trade, type Frame } from './npc-clips.ts';
import { Society, TEXELS, type Ask, type Cast, type Mood, type Path, type Person } from './npc.ts';
import { still } from './post.ts';
import { air } from './sky.ts';
import { swayNode } from './wind.ts';

export type Role = 'noble' | 'villager' | 'servant' | 'musician' | 'priest' | 'guard' | 'king';
export interface Spot { x: number; y: number; z: number; yaw: number; role: Role; seated: boolean; /** Enfant, placé près d'un adulte. */ child?: boolean; /** Vendeur ou porteur qui circule. */ path?: Path; /** Variante imposée. */ model?: string }
/** Ancien format, encore fourni par loadCrowd. Le public animé charge ses propres fichiers et n'en a plus besoin. */
export interface CrowdModel { near: THREE.BufferGeometry; far: THREE.BufferGeometry; roles: readonly Role[]; seated: boolean; source?: THREE.MeshStandardMaterial }
export type { Ask, Mood } from './npc.ts';

type F = THREE.Node<'float'>; type V2 = THREE.Node<'vec2'>; type V3 = THREE.Node<'vec3'>; type V4 = THREE.Node<'vec4'>;
const DIR = 'models/chars/'; const { min, max, hypot, tan, PI, abs } = Math;

// ---------- fichiers ----------
interface Variant { name: string; frame: Frame; female: boolean; near: THREE.BufferGeometry; mid: THREE.BufferGeometry; farAt: number; dom: string[] }
interface Kit { people: Variant[]; casts: Cast[]; motion: Motion; col: THREE.DataArrayTexture; nrm: THREE.DataArrayTexture; far: THREE.DataTexture; farCount: number; layers: string[]; move: number }
const kits = new Map<number, Promise<Kit | null>>(); const pause = (): Promise<void> => new Promise((ok) => { setTimeout(ok, 0); });

/** Planche de cases -> tableau de textures, par petites tranches pour ne pas figer l'image. */
async function sheet(file: string, n: number, cols: number, px: number, to: number, srgb: boolean): Promise<THREE.DataArrayTexture> {
  const blob = await fetch(DIR + file).then((r) => { if (!r.ok) throw new Error(file); return r.blob(); }); const im = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const cv = new OffscreenCanvas(to, to); const c = cv.getContext('2d', { willReadFrequently: true })!; const out = new Uint8Array(to * to * 4 * n);
  for (let i = 0; i < n; i++) { c.drawImage(im, (i % cols) * px, Math.floor(i / cols) * px, px, px, 0, 0, to, to); out.set(c.getImageData(0, 0, to, to).data, i * to * to * 4); if (i % 4 === 3) await pause(); }
  im.close(); const t = new THREE.DataArrayTexture(out, to, to, n); t.format = THREE.RGBAFormat; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.name = file; t.needsUpdate = true;
  // La copie en mémoire centrale ne sert plus une fois la carte graphique servie.
  t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; }; return t;
}
/** Sommets en flottants simples et en mètres, os et poids en octets normalisés. */
function plain(m: THREE.Mesh): THREE.BufferGeometry {
  const g = m.geometry; const o = new THREE.BufferGeometry(); const v = new THREE.Vector3(); const n = g.attributes.position.count; const P = new Float32Array(n * 3); const N = new Float32Array(n * 3); const U = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(g.attributes.normal, i).normalize().toArray(N, i * 3); U[i * 2] = (g.attributes.uv.getX(i) - 0.5) * 128; U[i * 2 + 1] = (g.attributes.uv.getY(i) - 0.5) * 128; }
  const bytes = (k: string, norm: boolean): THREE.BufferAttribute => { const a = g.attributes[k]; const b = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) b[i * 4 + c] = Math.round(a.getComponent(i, c) * (norm ? 255 : 1)); return new THREE.BufferAttribute(b, 4, true); };
  o.setIndex(g.index); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.BufferAttribute(U, 2)); o.setAttribute('aData', bytes('_data', false)); o.setAttribute('aBone', bytes('_bone', false)); o.setAttribute('aLoad', bytes('_load', true));
  // Visage : déplacement de chaque sommet, bouche ouverte (w > 0) ou paupières closes (w < 0).
  const mv = g.attributes._move; const q = new Int8Array(n * 4); if (mv) for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) q[i * 4 + c] = Math.round(mv.getComponent(i, c) * 127); o.setAttribute('aMove', new THREE.BufferAttribute(q, 4, true)); return o;
}
/** Épaisseur du corps habillé, bras exclus, par tranche de 5 cm. */
function girth(g: THREE.BufferGeometry): { front: Float32Array; side: Float32Array } {
  const front = new Float32Array(40); const side = new Float32Array(40); const P = g.attributes.position.array; const B = g.attributes.aBone.array; for (let i = 0; i < P.length / 3; i++) { const b = B[i * 4]; if ((b > 7 && b < 12) || (b > 15 && b < 20) || b === 23 || b === 0) continue; const k = Math.floor(P[i * 3 + 1] / 0.05); if (k < 0 || k > 39) continue; const x = abs(P[i * 3]); side[k] = max(side[k], x); if (x < 0.13) front[k] = max(front[k], P[i * 3 + 2]); } return { front, side };
}
const FARW = 2048; const FARV = 4;
async function open(small: boolean): Promise<Kit | null> {
  try {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${DIR}crowd_people.glb`); g.scene.updateMatrixWorld(true); const info = g.scene.userData as { layers: string[]; cols: number; px: number; move?: number }; const mesh = new Map<string, THREE.Mesh>(); g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh.set(o.name, o as THREE.Mesh); });
    const people: Variant[] = []; const fars: THREE.BufferGeometry[] = []; let most = 0;
    for (const [k, m] of mesh) { const r = /^CHR_(.+)_LOD0$/.exec(k); if (!r) continue; const u = m.userData as { seat: boolean; female: boolean; H: number; joints: Frame['joints']; ends: Frame['ends']; dom: string[] }; const far = plain(mesh.get(`CHR_${r[1]}_LOD2`)!); most = max(most, far.index!.count); fars.push(far); const near = plain(m); people.push({ name: r[1], frame: { joints: u.joints, ends: u.ends, seat: u.seat, H: u.H, ...girth(near) }, female: u.female, near, mid: plain(mesh.get(`CHR_${r[1]}_LOD1`)!), farAt: 0, dom: u.dom }); await pause(); }
    // Niveau lointain : tous les modèles dans une texture, tirés par numéro de sommet. Les triangles manquants sont repliés sur un point.
    const H = Math.ceil((people.length * most * FARV) / FARW); const T = new Float32Array(FARW * H * 4);
    fars.forEach((f, p) => { const ix = f.index!; people[p].farAt = p * most; const A = f.attributes; for (let i = 0; i < most; i++) { const v = ix.getX(min(i, ix.count - 1)); const o = (p * most + i) * FARV * 4; const L = A.aLoad; const w = L.getX(v) + L.getY(v) || 1; T.set([A.position.getX(v), A.position.getY(v), A.position.getZ(v), A.uv.getX(v), A.normal.getX(v), A.normal.getY(v), A.normal.getZ(v), A.uv.getY(v), A.aData.getX(v) * 255, A.aData.getY(v) * 255, A.aData.getZ(v) * 255, A.aData.getW(v) * 255, A.aBone.getX(v) * 255, A.aBone.getY(v) * 255, L.getX(v) / w, 0], o); } f.dispose(); });
    const far = new THREE.DataTexture(T, FARW, H, THREE.RGBAFormat, THREE.FloatType); far.minFilter = far.magFilter = THREE.NearestFilter; far.needsUpdate = true;
    // Le relief se contente de la moitié : 80 Mo de moins en mémoire graphique, sans différence à la distance du public.
    const to = small ? info.px / 2 : info.px; const [motion, col, nrm] = await Promise.all([Motion.bake(people), sheet('crowd_col.avif', info.layers.length, info.cols, info.px, to, true), sheet('crowd_nrm.avif', info.layers.length, info.cols, info.px, info.px / 2, false)]);
    const casts = people.map((p, i): Cast => { const k = trade(p.name).kit; return { name: p.name, tracks: motion.tracks[i], column: i * NB * 2, H: p.frame.H, neck: p.frame.joints[5], seat: p.frame.seat, free: k.l === 'free' && k.r === 'free' }; });
    return { people, casts, motion, col, nrm, far, farCount: most, layers: info.layers, move: info.move ?? 0.03 };
  } catch (e) { console.warn('Public animé absent', e); return null; }
}
/** Charge une seule fois par finesse de texture. */
export function loadPeople(small = false): Promise<Kit | null> { const k = small ? 1 : 0; let p = kits.get(k); if (!p) kits.set(k, (p = open(small))); return p; }

// ---------- lumière ----------
/** Peau dont l'ombre rougit, étoffes et plumes traversées par le jour, contour ensoleillé. `kind` : 0 étoffe ou objet, 1 peau, 2 plume, 3 cheveux. */
class FolkLight extends THREE.PhysicalLightingModel {
  readonly #skin: F; readonly #thin: F; readonly #hair: F; readonly #ao: F;
  constructor(skin: F, thin: F, hair: F, ao: F) { super(); this.#skin = skin; this.#thin = thin; this.#hair = hair; this.#ao = ao; }
  override direct(input: THREE.LightingModelDirectInput, b: THREE.NodeBuilder): void {
    super.direct(input, b); const L = input.lightDirection as unknown as V3; const C = input.lightColor as unknown as V3; const N = normalView as unknown as V3; const V = positionViewDirection as unknown as V3; const alb = diffuseColor.rgb as unknown as V3; const out = input.reflectedLight.directDiffuse as unknown as { addAssign(n: V3): void }; const nl = N.dot(L);
    const wrap = nl.add(vec3(0.30, 0.13, 0.08)).div(vec3(1.30, 1.13, 1.08)).saturate().sub(nl.saturate()).max(0); out.addAssign(wrap.mul(vec3(1, 0.55, 0.4)).mul(alb).mul(C).mul(this.#skin).mul(0.32).mul(this.#ao) as unknown as V3);
    const through = V.dot(L.add(N.mul(0.3)).normalize().negate()).saturate().pow(3); out.addAssign(nl.negate().saturate().mul(0.5).add(through.mul(0.7)).mul(this.#thin).mul(alb.mul(alb.add(0.6))).mul(C).mul(0.5) as unknown as V3);
    const H = L.add(V).normalize(); out.addAssign(N.dot(H).saturate().pow(26).mul(nl.mul(0.7).add(0.3).saturate()).mul(vec3(0.10, 0.075, 0.055)).mul(C).mul(this.#hair) as unknown as V3);
  }
  override indirect(b: THREE.NodeBuilder): void {
    super.indirect(b); const r = (b.context as unknown as { reflectedLight: { indirectDiffuse: { mulAssign(n: V3): void }; directDiffuse: { addAssign(n: V3): void } } }).reflectedLight; const N = normalView as unknown as V3; const edge = float(1).sub(N.dot(positionViewDirection as unknown as V3).saturate());
    // À contre-jour, seul le ciel éclaire : la peau reste chaude et lisible, comme celle des joueurs.
    r.indirectDiffuse.mulAssign(mix(vec3(1.35), vec3(1.5, 1.42, 1.34), this.#skin).add(edge.pow(3).mul(0.6)) as unknown as V3);
    const S = air.sunDir; const n = normalWorld; const back = n.dot(vec3(S.x, S.y.mul(0.35), S.z).normalize()).mul(0.7).add(0.3).saturate();
    r.directDiffuse.addAssign(air.sun.mul(edge.pow(3.4)).mul(back.mul(back)).mul(0.8).add(air.rimCool.mul(edge.pow(2.6)).mul(n.y.mul(0.5).add(0.5)).mul(0.14)).mul(air.rim).mul((diffuseColor.rgb as unknown as V3).mul(1.2).add(0.08).min(0.7)).mul(this.#ao) as unknown as V3);
  }
}
class FolkMaterial extends THREE.MeshStandardNodeMaterial { light: (() => THREE.PhysicalLightingModel) | null = null; override setupLightingModel(): THREE.PhysicalLightingModel { return this.light!(); } }

const spin = (q: V4, v: V3): V3 => { const u = q.xyz as unknown as V3; return v.add(u.cross(u.cross(v).add(v.mul(q.w))).mul(2)) as unknown as V3; };
const turnY = (p: V3, a: F): V3 => { const c = a.cos(); const s = a.sin(); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))) as unknown as V3; };
const turnX = (p: V3, a: F): V3 => { const c = a.cos(); const s = a.sin(); return vec3(p.x, p.y.mul(c).sub(p.z.mul(s)), p.y.mul(s).add(p.z.mul(c))) as unknown as V3; };

/** Normale du sommet posé, dans le monde, confiée telle quelle au fragment. */
const FACING = varyingProperty('vec3', 'vFolkNormal');
/** Relief dans le repère tangent tiré des dérivées d'écran : marche aussi pour le niveau lointain, qui n'a pas d'attribut `uv`. */
const relief = (at: V2, n: V3): V3 => { const p = positionView; const q0 = p.dFdx(); const q1 = p.dFdy(); const s0 = at.dFdx(); const s1 = at.dFdy(); const N = FACING.transformDirection(cameraViewMatrix).normalize().mul(faceDirection).toVar(); const a = q1.cross(N); const b = N.cross(q0); const T = a.mul(s0.x).add(b.mul(s1.x)); const B = a.mul(s0.y).add(b.mul(s1.y)); const k = T.dot(T).max(B.dot(B)); const m = k.lessThan(1e-20).select(float(0), k.max(1e-20).inverseSqrt()); return T.mul(n.x.mul(m)).add(B.mul(n.y.mul(m))).add(N.mul(n.z)).normalize() as unknown as V3; };

interface Look { near: THREE.Material; far: THREE.Material; shade: THREE.Material }
function materials(k: Kit, data: THREE.DataTexture, cover: boolean): Look {
  const W = k.motion.width; const H = k.motion.height; const FIRM = float((H - 0.5) / H) as unknown as F; const who = attribute<'vec2'>('who', 'vec2'); const cloths = k.layers.indexOf('m_stripe') + 1;
  const make = (pull: boolean, shade: boolean): THREE.Material => {
    const id = int(who.x.add(0.5)); const D = (i: number): V4 => textureLoad(data, ivec2(int(i), id)) as unknown as V4; const m = shade ? new THREE.MeshBasicNodeMaterial() : new FolkMaterial();
    // Sommet : lu dans la géométrie, ou dans la texture commune pour le niveau lointain.
    let P: V3; let N: V3; let UV: V2; let A: V4; let B: V4; let G: V4;
    if (pull) { const base = int(D(6).w.add(positionGeometry.x).add(0.5)).mul(FARV); const R = (i: number): V4 => { const n = base.add(int(i)); return textureLoad(k.far, ivec2(n.mod(int(FARW)), n.div(int(FARW)))) as unknown as V4; }; const a = R(0); const b = R(1); const d = R(3); P = a.xyz as unknown as V3; N = b.xyz as unknown as V3; UV = vec2(a.w, b.w) as unknown as V2; A = R(2); B = d; G = vec4(d.z, d.z.oneMinus(), 0, 0) as unknown as V4; }
    else { P = positionGeometry as unknown as V3; N = attribute<'vec3'>('normal', 'vec3') as unknown as V3; UV = uv() as unknown as V2; A = attribute<'vec4'>('aData', 'vec4').mul(255) as unknown as V4; B = attribute<'vec4'>('aBone', 'vec4').mul(255) as unknown as V4; G = attribute<'vec4'>('aLoad', 'vec4') as unknown as V4; }
    m.positionNode = Fn(() => {
      const d0 = D(0).toVar(); const d1 = D(1).toVar(); const d2 = D(2).toVar(); const p0 = P.toVar(); const n0 = N.toVar(); if (!pull) { const mv = attribute<'vec4'>('aMove', 'vec4'); const life = d2.w; p0.addAssign(mv.xyz.mul(k.move).mul(mv.w.greaterThan(0).select(life.fract(), life.floor().div(31).mul(mv.w.lessThan(-0.5).select(float(1), float(0)))))); } const ya = d1.y.div(H); const yb = d1.z.div(H); const mixed = d1.w;
      const bone = (b: F, p: V3, n: V3 | null): { p: V3; n: V3 | null } => {
        const x = d2.z.add(b.add(0.5).floor().mul(2)).add(0.5); const at = (o: number, y: F): V4 => texture(k.motion.tex, vec2(x.add(o).div(W), y)).level(float(0)) as unknown as V4;
        const qa = at(0, ya as unknown as F); const qb = at(0, yb as unknown as F); const s = qa.dot(qb).lessThan(0).select(float(-1), float(1)); const q = mix(qb.mul(s), qa, mixed).normalize().toVar() as unknown as V4; const t = mix(at(1, yb as unknown as F), at(1, ya as unknown as F), mixed).xyz as unknown as V3;
        const rest = at(0, FIRM).xyz as unknown as V3; const place = t.toVar();
        // En plein fondu, le bras se reconstruit depuis l'épaule : coude et poignet restent attachés même entre deux gestes opposés.
        const k0 = b.add(0.5).floor(); const root = k0.greaterThan(15).select(float(16), float(8)); const rank = k0.sub(root); if (n) If(mixed.lessThan(0.995).and(rank.greaterThan(0.5)).and(rank.lessThan(3.5)), () => {
          const read = (i: number, o: number, y: F): V4 => texture(k.motion.tex, vec2(d2.z.add(root.add(i).mul(2)).add(0.5 + o).div(W), y)).level(float(0)) as unknown as V4; const turnOf = (i: number): V4 => { const a = read(i, 0, ya as unknown as F); const c = read(i, 0, yb as unknown as F); return mix(c.mul(a.dot(c).lessThan(0).select(float(-1), float(1))), a, mixed).normalize() as unknown as V4; };
          const seg = (i: number): V3 => spin(turnOf(i), read(i + 1, 0, FIRM).xyz.sub(read(i, 0, FIRM).xyz) as unknown as V3); place.assign(mix(read(0, 1, yb as unknown as F), read(0, 1, ya as unknown as F), mixed).xyz.add(seg(0))); If(rank.greaterThan(1.5), () => { place.addAssign(seg(1)); }); If(rank.greaterThan(2.5), () => { place.addAssign(seg(2)); });
        });
        return { p: spin(q, p.sub(rest) as unknown as V3).add(place) as unknown as V3, n: n ? spin(q, n) : null };
      };
      const p = vec3(0).toVar(); const n = vec3(0).toVar(); const turn = float(0).toVar(); const list: [F, F][] = [[B.x as unknown as F, G.x as unknown as F], [B.y as unknown as F, G.y as unknown as F]]; if (!pull) list.push([B.z as unknown as F, G.z as unknown as F], [B.w as unknown as F, G.w as unknown as F]);
      for (const [b, g] of list) If(g.greaterThan(0.004), () => { const r = bone(b, p0 as unknown as V3, n0 as unknown as V3); p.addAssign(r.p.mul(g)); n.addAssign(r.n!.mul(g)); turn.addAssign(g.mul(b.sub(6).abs().lessThan(0.5).select(float(1), b.sub(5).abs().lessThan(0.5).select(float(0.5), b.sub(4).abs().lessThan(0.5).select(float(0.10), float(0)))))); });
      // La tête suit ce qu'elle regarde : lacet puis tangage autour du cou posé, amortis le long du cou.
      If(turn.greaterThan(0.01), () => { const c = bone(float(5) as unknown as F, D(6).xyz as unknown as V3, null).p.toVar(); const f = (v: V3): V3 => turnY(turnX(v, d2.y.mul(turn) as unknown as F), d2.x.mul(turn) as unknown as F); p.assign(f(p.sub(c) as unknown as V3).add(c)); n.assign(f(n as unknown as V3)); });
      FACING.assign(turnY(n as unknown as V3, d0.w as unknown as F).normalize()); const w = turnY(p.mul(d1.x) as unknown as V3, d0.w as unknown as F).add(d0.xyz).toVar(); const soft = A.z.div(255) as unknown as F;
      return w.add(swayNode(w as unknown as V3, soft.mul(soft) as unknown as F, 0.075));
    })();
    if (shade) { m.colorNode = vec3(0); return m; }
    const f = m as FolkMaterial; const slot = A.w; const t1 = D(3); const t2 = D(4); const t3 = D(5); const is = (n: number): THREE.Node<'bool'> => slot.sub(n).abs().lessThan(0.5) as unknown as THREE.Node<'bool'>;
    const tint = varying(is(1).select(t1.xyz, is(2).select(t2.xyz, is(3).select(t3.xyz, vec3(1))))) as unknown as V3; const layer = varying(is(1).and(t1.w.greaterThan(-0.5)).select(t1.w, is(2).and(t2.w.greaterThan(-0.5)).select(t2.w, A.x))) as unknown as F; const kind = varying(vec4(is(3).select(float(1), float(0)), is(5).select(float(0.85), is(1).or(is(2)).select(float(0.30), float(0.08))), is(4).select(float(1), float(0)), A.y.div(255))) as unknown as V4; const wet = varying(is(6).select(float(1), float(0))) as unknown as F; const fade = varying(who.y) as unknown as F; const at = varying(UV) as unknown as V2;
    const z = int(layer.add(0.5)); const c = texture(k.col, at).depth(z) as unknown as V4; const nr = texture(k.nrm, at).depth(z) as unknown as V4; const hair = kind.z.greaterThan(0.5); const ao = kind.w as unknown as F;
    const noise = interleavedGradientNoise(screenCoordinate.xy); f.maskNode = fade.greaterThanEqual(0).select(noise.lessThanEqual(fade), noise.greaterThan(fade.negate())) as unknown as THREE.Node<'bool'>;
    // De près, le fil se voit : trame et chaîne de 3 mm, effacées dès qu'un fil passe sous deux pixels.
    const yarn = at.mul(170); const seen = smoothstep(0.75, 0.25, yarn.fwidth().length()).mul(layer.lessThan(cloths - 0.5).select(float(1), float(0))).toVar(); const cell = yarn.fract().sub(0.5); const over = yarn.x.floor().add(yarn.y.floor()).mod(2).abs().greaterThan(0.5); const bump = over.select(cell.x, cell.y); const thread = mix(float(1), float(1).sub(bump.mul(bump).mul(4)).mul(0.30).add(0.80), seen);
    const lean = bump.mul(seen).mul(0.55); const xy = nr.xy.mul(2).sub(1).add(over.select(vec2(lean, 0), vec2(0, lean)));
    // Creux teintés de chaud sur la peau, de froid ailleurs : jamais de brun sale.
    const deep = mix(mix(vec3(0.52, 0.55, 0.62), vec3(0.62, 0.42, 0.36), kind.x), vec3(1), smoothstep(0.12, 0.88, ao)); f.colorNode = vec4(c.rgb.mul(tint).mul(deep).mul(thread), hair.select(nr.b, float(1))); f.alphaTest = 0.42; f.alphaToCoverage = cover; f.side = THREE.DoubleSide; f.shadowSide = THREE.FrontSide;
    f.normalNode = relief(at, vec3(xy, xy.dot(xy).oneMinus().max(0.05).sqrt()) as unknown as V3); f.roughnessNode = mix(hair.select(float(0.52), nr.b), float(0.10), wet.mul(0.9)); f.metalness = 0; f.aoNode = ao.mul(0.85).add(0.15); f.envMapIntensity = 0.8;
    f.mrtNode = mrt({ velocity: vec4((still.get('velocity') as unknown as V4).xy, 1, 1) }); f.light = () => new FolkLight(kind.x as unknown as F, kind.y as unknown as F, kind.z as unknown as F, ao); return f;
  };
  return { near: make(false, false), far: make(true, false), shade: make(true, true) };
}

/** Une liste de personnes dessinées d'un coup : numéro et fondu par instance. */
class Batch {
  readonly mesh: THREE.Mesh; readonly #a: THREE.InstancedBufferAttribute; readonly #g: THREE.InstancedBufferGeometry; n = 0; readonly tris: number; #sum = -1;
  constructor(g: THREE.BufferGeometry, m: THREE.Material, cap: number, name: string) {
    const q = (this.#g = new THREE.InstancedBufferGeometry()); q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); this.#a = new THREE.InstancedBufferAttribute(new Float32Array(max(1, cap) * 2), 2); this.#a.setUsage(THREE.DynamicDrawUsage); q.setAttribute('who', this.#a); q.instanceCount = 0; q.userData.shared = true; this.tris = (g.index?.count ?? g.attributes.position.count) / 3;
    this.mesh = new THREE.Mesh(q, m); this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  push(i: number, fade: number): void { const a = this.#a.array as Float32Array; a[this.n * 2] = i; a[this.n * 2 + 1] = fade; this.n++; }
  flush(): void {
    this.#g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (!this.n) { this.#sum = -1; return; } let s = this.n; const a = this.#a.array; for (let i = 0; i < this.n * 2; i++) s = (s * 31 + a[i] * 97) % 1e9; if (s === this.#sum) return; this.#sum = s; this.#a.clearUpdateRanges(); this.#a.addUpdateRange(0, this.n * 2); this.#a.needsUpdate = true;
  }
  /** Les sommets appartiennent au fichier chargé, commun à tous les matchs : seule la liste des places est libérée. La géométrie reste entière, car son programme peut être encore en préparation. */
  dispose(): void { const g = this.#g; const a = g.attributes; const ix = g.index; g.attributes = { who: this.#a }; g.index = null; g.dispose(); g.attributes = a; g.index = ix; }
}

/** Relais des niveaux, en mètres pour une focale de 60 degrés. Au-delà du second, niveau lointain. */
const REACH = { high: { near: 5.5, mid: 14, budget: 450e3, shade: 24 }, medium: { near: 3.5, mid: 9, budget: 230e3, shade: 16 } }; const BAND = 0.12;
const PLAIN = ['ecru', 'white', 'red', 'rust', 'blue', 'ochre', 'dark', 'green']; const FIGURED = ['patA', 'patB', 'patC'];
/** Étoffes par rang : le peuple porte surtout des tons de coton et de terre, la cour des rouges, des bleus et des motifs. */
const TASTE: Record<string, readonly string[]> = { villager: ['ecru', 'ecru', 'ecru', 'white', 'rust', 'rust', 'ochre', 'red', 'dark', 'green', 'blue'], noble: ['white', 'white', 'red', 'blue', 'green', 'ochre', 'rust'], servant: ['ecru', 'ecru', 'white', 'rust'], musician: ['white', 'ecru', 'red', 'ochre', 'green'], priest: ['dark', 'white', 'ecru', 'red', 'dark', 'ochre'], guard: ['ecru', 'rust'] };
const FR = new THREE.Frustum(); const SP = new THREE.Sphere();

/** Foule animée. Mêmes appels qu'avant (`cheer`, `hush`, `update`), plus `watch`, `events`, `ask`. */
export class Crowd {
  readonly group = new THREE.Group(); count = 0;
  /** Conduite des personnes ; `null` tant que les fichiers arrivent. */
  society: Society | null = null; readonly stats = { triangles: 0, calls: 0, cpu: 0, near: 0, mid: 0, far: 0 };
  #kit: Kit | null = null; #data: THREE.DataTexture | null = null; #near: Batch[] = []; #mid: Batch[] = []; #far: Batch | null = null; #shade: Batch | null = null; #model: Uint8Array = new Uint8Array(0); #look: Look | null = null; #dead = false; #seen = false; #zoom = 1; readonly #view = new THREE.Matrix4(); readonly #eye = new THREE.Vector3(); #scale = 1; #ball: { x: number; y: number; z: number } | null = null; #hush = false; #march = false; readonly #last = new THREE.Vector3(); readonly #reach: (typeof REACH)['high']; readonly #probe: THREE.Mesh; #feet: THREE.BufferGeometry | null = null;

  constructor(_models: readonly CrowdModel[], spots: readonly Spot[], _focus: { x: number; z: number }, seed = 7) {
    this.count = spots.length; const small = spots.length < 400; this.#reach = small ? REACH.medium : REACH.high;
    // Un triangle vide dit quelle caméra filme : le niveau de détail suit l'image, plans rapprochés compris.
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); const probe = (this.#probe = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false }))); probe.name = 'FX_crowd_probe'; probe.frustumCulled = false; probe.onBeforeRender = (_r, _s, cam) => { const c = cam as THREE.PerspectiveCamera; if (c.isPerspectiveCamera) this.#note(c); }; this.group.add(probe);
    void loadPeople(small && spots.length > 60).then((k) => { if (k && !this.#dead) this.#build(k, spots, seed); });
  }

  #build(k: Kit, spots: readonly Spot[], seed: number): void {
    this.#kit = k; const used = new Int16Array(k.people.length); const recent: { x: number; z: number; m: number }[] = []; const models: number[] = []; const role = (n: string): string => n.split('_')[0];
    const cast = (s: Spot, rnd: () => number): Cast | null => {
      const fit: number[] = []; if (s.model) { const i = k.people.findIndex((p) => p.name === s.model); if (i >= 0) { used[i]++; models.push(i); recent.push({ x: s.x, z: s.z, m: i }); return k.casts[i]; } } k.people.forEach((p, i) => { const r = role(p.name); const load = /villager_(m3|f2|f4)$/.test(p.name); if (s.child ? r !== 'child' : r !== (s.role === 'king' ? 'noble' : s.role) || p.frame.seat !== s.seated) return; if (s.path ? !load : load && rnd() < 0.72) return; fit.push(i); }); if (!fit.length) { const any = k.people.findIndex((p) => role(p.name) === s.role); if (any < 0) return null; fit.push(any); }
      // Parmi trois tirages, on garde la variante la moins vue alentour.
      let best = fit[0]; let low = 1e9; for (let t = 0; t < 3; t++) { const c = fit[Math.floor(rnd() * fit.length)]; let n = used[c] * 0.02; for (const q of recent) if (q.m === c) { const d = hypot(q.x - s.x, q.z - s.z); if (d < 3) n += 3 - d; } if (n < low) { low = n; best = c; } }
      used[best]++; recent.push({ x: s.x, z: s.z, m: best }); models.push(best); return k.casts[best];
    };
    const so = (this.society = new Society(spots, cast, seed + 4, { x: SLOPE_X + 1.35, y: WALL_Y + 1.2, z: 0 })); if (this.#ball) so.watch(this.#ball); this.count = so.people.length; const n = max(1, this.count); this.#model = Uint8Array.from(models); this.#dye(so.people, so.data, k, seed);
    const d = (this.#data = new THREE.DataTexture(so.data, TEXELS, n, THREE.RGBAFormat, THREE.FloatType)); d.minFilter = d.magFilter = THREE.NearestFilter; d.needsUpdate = true; const L = (this.#look = materials(k, d, !(this.#reach === REACH.medium)));
    k.people.forEach((p, i) => { this.#near.push(new Batch(p.near, L.near, used[i], `CHR_${p.name}_near`)); this.#mid.push(new Batch(p.mid, L.near, used[i], `CHR_${p.name}_mid`)); });
    const g = (this.#feet = new THREE.BufferGeometry()); const id = new Float32Array(k.farCount * 3); for (let i = 0; i < k.farCount; i++) id[i * 3] = i; g.setAttribute('position', new THREE.BufferAttribute(id, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(k.farCount * 3), 3)); this.#far = new Batch(g, L.far, n, 'CHR_public_far'); const sh = (this.#shade = new Batch(g, L.shade, n, 'CHR_public_shade')); sh.mesh.castShadow = true; sh.mesh.receiveShadow = false; sh.mesh.layers.set(LOCAL);
    for (const b of [...this.#near, ...this.#mid, this.#far, sh]) this.group.add(b.mesh); if (this.#hush) so.ask('hush', { time: 60 });
  }

  /** Couleurs propres à chacun : étoffes, motifs, peau. */
  #dye(people: readonly Person[], d: Float32Array, k: Kit, seed: number): void {
    let s = seed * 31 + 5; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const c = new THREE.Color(); const W = TEXELS * 4;
    people.forEach((p, i) => {
      const v = k.people[this.#model[i]]; const taste = TASTE[p.seat.role] ?? TASTE.noble; const o = i * W; let first = '';
      for (const j of [0, 1]) {
        const from = v.dom[j]; let to = ''; if (from && PLAIN.includes(from)) { do to = taste[Math.floor(rnd() * taste.length)]; while ((to === first && rnd() < 0.8) || (to === 'rust' && (v.female || p.seat.role === 'noble'))); } else if (from && FIGURED.includes(from)) to = FIGURED[Math.floor(rnd() * 3)]; first = to; const at = o + 12 + j * 4; const l = 0.78 + rnd() * 0.36; c.setRGB(l * (0.96 + rnd() * 0.08), l * (0.94 + rnd() * 0.10), l * (0.88 + rnd() * 0.18)); d[at] = c.r; d[at + 1] = c.g; d[at + 2] = c.b; d[at + 3] = to ? k.layers.indexOf(`m_${to}`) : -1;
      }
      const l = 1.0 + rnd() * 0.55; d[o + 20] = l; d[o + 21] = l * (1.02 + rnd() * 0.09); d[o + 22] = l * (1.06 + rnd() * 0.18); d[o + 23] = rnd(); d[o + 27] = v.farAt;
    });
  }

  /** Acclamation générale, ancien appel. Sans effet si le point vient d'être lu par `events`, qui connaît le camp gagnant. */
  cheer(k: number): void { const s = this.society; if (!s || k < 0.3 || s.informed) return; s.ask(k >= 1.15 ? 'awe' : 'joy', { power: k, time: 2.4 + k * 2.4 }); }
  /** Retient ou rend la voix. */
  hush(on: boolean): void { if (on === this.#hush) return; this.#hush = on; if (on) this.society?.ask('hush', { time: 60 }); else for (const p of this.society?.people ?? []) { if (p.mood === 'hush') p.moodEnd = 0; if (p.pend === 'hush') p.pend = null; } }
  /** Demande une réaction : joy acclamer, awe stupeur joyeuse, rise se dresser, tense se figer, grief soupirer, point montrer du doigt, chat bavarder, hush silence, bow s'incliner, calm fin. `Ask` donne force, durée, camp, zone et point à regarder. */
  ask(mood: Mood, o?: Ask): void { this.society?.ask(mood, o); }
  /** Point que les têtes suivent. L'objet est relu à chaque image : un seul appel suffit. */
  watch(ball: { x: number; y: number; z: number }): void { this.#ball = ball; this.society?.watch(ball); }
  /** Événements du pas de simulation : camps, balle de match, ara, plongeon. */
  events(ev: readonly MatchEvent[], m: Match): void { if (ev.length) this.society?.events(ev, m); }
  tempo(bpm: number): void { this.society?.tempo(bpm); }

  #note(c: THREE.PerspectiveCamera): void { this.#seen = true; this.#view.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.#eye.setFromMatrixPosition(c.matrixWorld); this.#zoom = tan((c.fov * PI) / 360) / 0.57735; }
  /** Caméra de l'image à venir. À appeler juste avant `update`, position et focale finales : sans cela le tri suit l'image précédente et les gradins manquent une image après une coupe. */
  see(camera: THREE.PerspectiveCamera): void { camera.updateProjectionMatrix(); camera.updateMatrixWorld(); this.#note(camera); }

  update(dt: number, tension: number): void {
    const so = this.society; const k = this.#kit; if (!so || !k) return; const t0 = performance.now(); const g = this.group.position;
    // Un groupe que l'on déplace est un cortège : tout le monde marche au pas de ce déplacement.
    const vx = g.x - this.#last.x; const vz = g.z - this.#last.z; const v = hypot(vx, vz) / max(dt, 1e-3); this.#last.copy(g); const march = v > 0.15 && v < 6; if (march || this.#march) so.march(march ? v : 0, Math.atan2(vx, vz)); this.#march = march;
    so.update(dt, tension); this.#data!.needsUpdate = true; this.#sort(so, k, g); this.stats.cpu += (performance.now() - t0 - this.stats.cpu) * 0.05;
  }
  #sort(so: Society, k: Kit, g: THREE.Vector3): void {
    const cam = this.#seen; const EYE = this.#eye; const zoom = this.#zoom; const R = this.#reach; const far = this.#far!; const sh = this.#shade!; far.n = sh.n = 0; for (const b of this.#near) b.n = 0; for (const b of this.#mid) b.n = 0; if (cam) FR.setFromProjectionMatrix(this.#view);
    // Le budget commande : trop de monde de près, les relais se rapprochent en douceur.
    const a = R.near * this.#scale; const b = R.mid * this.#scale; const people = so.people; let near = 0; let mid = 0;
    for (let i = 0; i < people.length; i++) {
      const p = people[i]; const x = p.x + g.x; const y = p.y + g.y; const z = p.z + g.z; const real = cam ? hypot(x - EYE.x, y + 1 - EYE.y, z - EYE.z) : 30; if (cam) { SP.center.set(x, y + 0.95, z); SP.radius = 1.5; if (real < R.shade) { SP.radius = 3.2; if (!FR.intersectsSphere(SP)) continue; sh.push(i, 1); SP.radius = 1.5; } if (!FR.intersectsSphere(SP)) continue; }
      const d = real * zoom; const m = this.#model[i]; const N = this.#near[m]; const M = this.#mid[m];
      if (d < a * (1 - BAND)) { N.push(i, 1); near++; } else if (d < a) { const f = (a - d) / (a * BAND); N.push(i, f); M.push(i, -max(1e-3, f)); near++; mid++; } else if (d < b * (1 - BAND)) { M.push(i, 1); mid++; } else if (d < b) { const f = (b - d) / (b * BAND); M.push(i, f); far.push(i, -max(1e-3, f)); mid++; } else far.push(i, 1);
    }
    let tris = 0; let calls = 0; for (const l of [this.#near, this.#mid]) for (const q of l) { q.flush(); tris += q.n * q.tris; if (q.n) calls++; } far.flush(); sh.flush(); tris += far.n * far.tris; calls += far.n ? 1 : 0; const s = this.stats; s.triangles = tris; s.calls = calls + (sh.n ? 2 : 0); s.near = near; s.mid = mid; s.far = far.n;
    this.#scale += tris > R.budget ? -0.02 : tris < R.budget * 0.85 && this.#scale < 1 ? 0.01 : 0; this.#scale = min(1, max(0.35, this.#scale));
  }
  dispose(): void {
    this.#dead = true; this.group.removeFromParent(); const batches = [...this.#near, ...this.#mid, this.#far, this.#shade]; const l = this.#look; const probe = this.#probe;
    // La mémoire se rend plus tard : vider une géométrie ou une matière pendant que son programme se prépare donne des avertissements, et des erreurs en WebGL 2.
    setTimeout(() => { for (const b of batches) b?.dispose(); this.#feet?.dispose(); this.#data?.dispose(); l?.near.dispose(); l?.far.dispose(); l?.shade.dispose(); probe.geometry.dispose(); (probe.material as THREE.Material).dispose(); }, 20000);
  }
}

/** Le public se charge seul et n'apparaît qu'une fois prêt : plus de silhouettes provisoires. Gardé pour `app.ts`. */
export function placeholderCrowd(): CrowdModel[] { return []; }
