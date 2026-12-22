// Compression des décors : meshopt + webp. usage : node env_pack.mjs in.glb out.glb qualité instance(0/1) bitsPosition
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, weld, instance, reorder, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';
const [, , src, dst, q = '78', inst = '0', pos = '14', cbits = '12'] = process.argv;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
for (const m of doc.getRoot().listMaterials()) m.setMetallicFactor(0);
await doc.transform(dedup(), prune({ keepAttributes: false, keepLeaves: true }));
if (inst === '1') await doc.transform(instance({ min: 3 }));
// UV répétées : arrondi au 1/2048 pour mieux se compresser
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const k of ['TEXCOORD_0', 'TEXCOORD_1']) {
  const a = p.getAttribute(k); if (!a) continue; const v = a.getArray().slice(); for (let i = 0; i < v.length; i++) v[i] = Math.round(v[i] * 2048) / 2048; if (k === 'TEXCOORD_0') a.setArray(v);
}
await doc.transform(
  weld(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], pattern: /(trim|thatch)_nrm|_orm$/, quality: 86 }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: +q, slots: /baseColor/, effort: 6 }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, slots: /normal/, effort: 6 }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 76, slots: /occlusion|metallicRoughness/, effort: 6 }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ ...(+pos ? { quantizePosition: +pos } : { pattern: /^(?!POSITION)/ }),   // pos=0 : positions flottantes, donc aucun décalage caché dans les nœuds
    quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: +cbits }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(dst, doc);
// bilan
let tri = 0, draws = 0;
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
scene.traverse((n) => {
  const m = n.getMesh(); if (!m) return; const g = n.getExtension('EXT_mesh_gpu_instancing'); const k = g ? g.listAttributes()[0].getCount() : 1;
  for (const p of m.listPrimitives()) { tri += k * (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3; draws++; }
});
const b = getBounds(scene); const f = (a) => a.map((x) => +x.toFixed(2)).join(',');
console.log(`${dst.split('/').pop()} : ${Math.round(tri)} tris, ${draws} dessins, ${doc.getRoot().listMaterials().length} matériaux, ${(statSync(dst).size / 1e6).toFixed(2)} Mo, bornes [${f(b.min)}] [${f(b.max)}]`);
for (const t of doc.getRoot().listTextures()) console.log('  tex', t.getName() || t.getURI(), t.getSize()?.join('x'), (t.getImage().byteLength / 1024 | 0) + ' Ko');
console.log('  occlusion :', doc.getRoot().listMaterials().map((m) => `${m.getName()}:${m.getOcclusionTexture() ? 'uv' + m.getOcclusionTextureInfo().getTexCoord() : '-'}`).join(' '));
