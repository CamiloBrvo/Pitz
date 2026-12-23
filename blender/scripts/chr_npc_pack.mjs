// Public : trois niveaux de détail, compression, planches de matières. usage : node chr_npc_pack.mjs <dossier de chr_npc.py> <assets/models/chars>
// crowd_people.glb : un maillage par variante et par niveau (CHR_<nom>_LOD0..2), squelette dans `extras`. crowd_col.webp, crowd_nrm.webp : cases de 512 px, ordre dans extras.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { readFileSync, readdirSync, statSync } from 'node:fs';
const [, , dir, out] = process.argv; const MOVE = 0.04; const PX = 512; const COLS = 8; const LOD = [[10500, 0.012, 0.006], [2900, 0.03, 0.006], [760, 0.12, 0.02]];
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const common = JSON.parse(readFileSync(`${dir}/_common.json`, 'utf8')); const people = readdirSync(dir).filter((f) => /^[a-z].*\.json$/.test(f)).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));
const doc = new Document(); const buf = doc.createBuffer(); const scene = doc.createScene('public'); const layers = common.layers.map((m) => `m_${m}`);
for (const p of people) {
  const b = readFileSync(`${dir}/${p.name}.bin`); let at = 0; const take = (T, n) => { const a = new T(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + n * T.BYTES_PER_ELEMENT)); at += n * T.BYTES_PER_ELEMENT; return a; };
  const n = p.n; const P = take(Float32Array, n * 3); const N = take(Float32Array, n * 3); const U = take(Float32Array, n * 2); const D = take(Uint8Array, n * 4); const J = take(Uint8Array, n * 4); const W = take(Uint8Array, n * 4); const Z = take(Float32Array, n * 2); const I = take(Uint32Array, p.f * 3); const M = b.length - at >= n * 16 ? take(Float32Array, n * 4) : new Float32Array(n * 4); const E = new Int8Array(n * 4); for (let i = 0; i < n * 4; i++) E[i] = Math.round(Math.max(-1, Math.min(1, i % 4 === 3 ? M[i] : M[i] / MOVE)) * 127);
  const skin = layers.length; layers.push(`${p.name}_b`, `${p.name}_f`); for (let i = 0; i < n; i++) if (D[i * 4] >= 100) D[i * 4] = skin + D[i * 4] - 100;
  // La tête est agrandie pour la réduction : le visage garde ses triangles, les mains en cèdent un peu.
  const hz = p.joints[6]; const Q = new Float32Array(P); for (let i = 0; i < n; i++) { const k = 1 + 1.3 * Z[i * 2]; for (let c = 0; c < 3; c++) Q[i * 3 + c] = hz[c] + (P[i * 3 + c] - hz[c]) * k; }
  // Attributs surveillés : normale, coordonnées, souplesse, matière.
  const A = new Float32Array(n * 8); for (let i = 0; i < n; i++) A.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1], D[i * 4 + 2] / 255, D[i * 4 + 1] / 255, (M[i * 4 + 3] * Math.hypot(M[i * 4], M[i * 4 + 1], M[i * 4 + 2])) / MOVE], i * 8);
  let base = I; const say = [];
  LOD.forEach(([target, err, prune], l) => {
    const w = l === 2 ? [0.15, 0.15, 0.15, 0.02, 0.02, 0.05, 0, 0] : [0.5, 0.5, 0.5, 2, 2, 0.1, 0.05, 0.6]; let ix = base;
    if (base.length > target * 3) { [ix] = MeshoptSimplifier.simplifyWithAttributes(base, Q, 3, A, 8, w, null, target * 3, err, l ? ['Prune'] : []); if (ix.length > target * 3.6) [ix] = MeshoptSimplifier.simplifyWithAttributes(ix, Q, 3, A, 8, w.map((x) => x * 0.2), null, target * 3, 1, l === 2 ? ['Prune', 'Permissive'] : ['Prune']); }
    void prune; base = l ? ix : base; const map = new Map(); const id = new Uint32Array(ix.length); ix.forEach((v, i) => { let k = map.get(v); if (k === undefined) map.set(v, (k = map.size)); id[i] = k; }); const vs = [...map.keys()]; const m = vs.length;
    const pick = (src, c, T) => { const o = new T(m * c); vs.forEach((v, i) => { for (let j = 0; j < c; j++) o[i * c + j] = src[v * c + j]; }); return o; }; const uv = pick(U, 2, Float32Array).map((x) => x / 128 + 0.5);
    const acc = (type, a, norm = false) => doc.createAccessor().setType(type).setArray(a).setNormalized(norm).setBuffer(buf);
    const pr = doc.createPrimitive().setIndices(acc('SCALAR', m < 65536 ? new Uint16Array(id) : id)).setAttribute('POSITION', acc('VEC3', pick(P, 3, Float32Array))).setAttribute('NORMAL', acc('VEC3', pick(N, 3, Float32Array))).setAttribute('TEXCOORD_0', acc('VEC2', uv)).setAttribute('_DATA', acc('VEC4', pick(D, 4, Uint8Array))).setAttribute('_BONE', acc('VEC4', pick(J, 4, Uint8Array))).setAttribute('_LOAD', acc('VEC4', pick(W, 4, Uint8Array), true));
    if (l < 2) pr.setAttribute('_MOVE', acc('VEC4', pick(E, 4, Int8Array), true)); const nm = `CHR_${p.name}_LOD${l}`; const me = doc.createMesh(nm).addPrimitive(pr); const node = doc.createNode(nm).setMesh(me); if (!l) node.setExtras({ seat: p.seat, female: p.female, H: p.H, joints: p.joints, ends: p.ends, dom: p.dom }); scene.addChild(node); say.push(`${ix.length / 3}t/${m}s`);
  });
  console.log(p.name.padEnd(18), say.join('  '));
}
scene.setExtras({ bones: common.bones, layers, cols: COLS, px: PX, move: MOVE, tiles: common.tiles }); doc.getRoot().setExtras({});
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/, quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 16, quantizationVolume: 'scene' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(`${out}/crowd_people.glb`, doc);
const rows = Math.ceil(layers.length / COLS);
for (const [k, file, q] of [['c', 'crowd_col', 86], ['n', 'crowd_nrm', 84]]) {
  const list = await Promise.all(layers.map(async (l, i) => ({ input: await sharp(`${dir}/${l}${k}.png`).removeAlpha().flip().resize(PX, PX, { kernel: 'lanczos3' }).toBuffer(), left: (i % COLS) * PX, top: Math.floor(i / COLS) * PX })));
  await sharp({ create: { width: COLS * PX, height: rows * PX, channels: 3, background: { r: 128, g: 128, b: 160 } }, limitInputPixels: false }).composite(list).webp({ quality: q, effort: 5, smartSubsample: true }).toFile(`${out}/${file}.webp`);
}
console.log(`${layers.length} matières, ${rows} rangs`, ['crowd_people.glb', 'crowd_col.webp', 'crowd_nrm.webp'].map((f) => `${f} ${(statSync(`${out}/${f}`).size / 1e6).toFixed(2)} Mo`).join(', '));
