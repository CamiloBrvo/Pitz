// Compression des personnages : meshopt + webp. usage : node chr_pack.mjs in.glb out.glb tailleMax qualité
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, weld, reorder, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';
const [, , src, dst, size = '2048', q = '84'] = process.argv; const S = +size;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
for (const m of doc.getRoot().listMaterials()) { m.setMetallicFactor(0); if (/hair|plume/.test(m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(0.42); }
// Version légère : la tête réutilise la planche du corps, dont l'occlusion n'est jamais cuite à cet endroit (zéro, visage noir).
if (/_lod1/.test(dst)) for (const t of doc.getRoot().listTextures()) if (/skin_orm$/.test(t.getName())) {
  const { data, info } = await sharp(t.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) { const x = data[i], k = Math.min(1, Math.max(0, (x - 12) / 50)); data[i] = Math.round(235 * (1 - k) + x * k); }
  t.setImage(await sharp(data, { raw: info }).png().toBuffer()).setMimeType('image/png');
}
const tc = (pattern, max, quality) => textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [Math.min(S, max), Math.min(S, max)], pattern, quality, effort: 6 });
await doc.transform(
  dedup({ propertyTypes: ['Accessor', 'Texture', 'Material'] }), prune({ keepAttributes: true, keepLeaves: true }), weld(),
  // La couleur porte le détail ; relief d'équipement à 1536 et relief de peau du corps à 1024 : invisible à distance de jeu, un Mo de moins.
  tc(/(skin|face)_col$/, 2048, +q + 6), tc(/gear_col$/, 2048, +q - 4), tc(/(?<!skin|face|gear)_col$/, 1024, +q), tc(/face_nrm$/, 1536, +q), tc(/skin_nrm$/, 1024, +q + 6), tc(/(?<!skin|face)_nrm$/, 1536, +q - 14), tc(/_orm$/, 1024, +q - 12),
  reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, quantizeWeight: 8 }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
let tri = 0; for (const m of doc.getRoot().listMeshes()) { let t = 0; for (const p of m.listPrimitives()) t += p.getIndices().getCount() / 3; tri += t; console.log('  maillage', m.getName(), t, 'tris', m.listPrimitives().map((p) => p.getMaterial()?.getName()).join(' ')); }
console.log(`${dst.split('/').pop()} : ${tri} tris, ${(statSync(dst).size / 1e6).toFixed(2)} Mo, os ${doc.getRoot().listSkins().map((s) => s.listJoints().length)}`);
for (const t of doc.getRoot().listTextures()) console.log('  tex', t.getName(), t.getSize()?.join('x'), (t.getImage().byteLength / 1024 | 0) + ' Ko');
