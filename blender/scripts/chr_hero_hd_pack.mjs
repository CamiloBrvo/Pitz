// Compression du héros de l'affiche : maillage meshopt, images AVIF, planches 4096 gardées. usage : node chr_hero_hd_pack.mjs brut.glb dossierSortie dossierPeintures
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureAVIF } from '@gltf-transform/extensions';
import { dedup, prune, weld, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';
const [, , src, out, tmp] = process.argv; await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src); const root = doc.getRoot();
for (const m of root.listMaterials()) { m.setMetallicFactor(0); if (/hair/.test(m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(0.42); if (/lash|tear/.test(m.getName())) m.setDoubleSided(true); }
/** Largeur maximale et qualité. */
const Q = { face_col: [4096, 82], face_nrm: [4096, 80], face_orm: [2048, 66], skin_col: [4096, 76], skin_nrm: [4096, 72], skin_orm: [2048, 60], gear_col: [4096, 58], gear_nrm: [4096, 46], gear_orm: [2048, 46], hair_col: [2048, 60], hair_nrm: [1024, 50], hair_orm: [1024, 48], eye_col: [2048, 64] };
const SKIN = Number(process.env.HD_SKIN_OUT ?? 2048); Q.skin_col = [SKIN, SKIN > 2048 ? 76 : 84]; Q.skin_nrm = [SKIN, SKIN > 2048 ? 72 : 82]; // peau du corps
const GEAR = Number(process.env.HD_GEAR_OUT ?? 2048); Q.gear_col = [GEAR, GEAR > 2048 ? 58 : 76]; Q.gear_nrm = [GEAR, GEAR > 2048 ? 46 : 74]; // parure
await doc.transform(dedup({ propertyTypes: ['Accessor', 'Texture', 'Material'] }), prune({ keepAttributes: true, keepLeaves: true }), weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeWeight: 8 }));
for (const t of root.listTextures()) {
  const n = t.getName().replace(/\.png$/, '').replace(/^hero_/, ''); const [w, q] = Q[n] ?? [2048, 55]; const b = Buffer.from(t.getImage()); const i = await sharp(b).metadata(); let s = sharp(b); if (!i.hasAlpha || n !== 'hair_col') s = s.removeAlpha();
  const o = await s.resize(Math.min(w, i.width), Math.min(w, i.height), { kernel: 'lanczos3' }).avif({ quality: q, effort: 5, chromaSubsampling: /_(nrm|orm)$/.test(n) ? '4:4:4' : '4:2:0' }).toBuffer(); t.setImage(o).setMimeType('image/avif'); console.log(`  ${n} ${Math.min(w, i.width)} ${(o.length / 1024) | 0} Ko`);
}
doc.createExtension(EXTTextureAVIF).setRequired(true); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
const dst = `${out}/hero_hd.glb`; await io.write(dst, doc); let n = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const t = p.getIndices().getCount() / 3; n += t; console.log(`  ${m.getName()} ${p.getMaterial().getName()} ${t} triangles, ${p.getAttribute('POSITION').getCount()} sommets, formes ${p.listTargets().length}`); }
let all = statSync(dst).size; for (const f of ['hero_paint', 'hero_paint_face']) { await sharp(`${tmp}/${f}.png`).removeAlpha().webp({ quality: 82, effort: 6 }).toFile(`${out}/${f}.webp`); all += statSync(`${out}/${f}.webp`).size; }
console.log(`hero_hd.glb ${n} triangles, os ${root.listSkins()[0].listJoints().length}, total hero_* ${(all / 1048576).toFixed(2)} Mo`);
