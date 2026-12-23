// Compression des décors : meshopt + webp. usage : node env_pack.mjs in.glb out.glb qualité instance(0/1) bitsPosition
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, weld, instance, reorder, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
const [, , src, dst, q = '78', inst = '0', pos = '14', cbits = '12'] = process.argv;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
for (const m of doc.getRoot().listMaterials()) m.setMetallicFactor(0);
// Matières communes : leurs images vivent dans surfaces.glb seulement, render/surfaces.ts les rebranche d'après le nom du matériau.
const SHARED = /^MAT_(stucco|daub|trim3?|wood|thatch|cloth|prop_(earth|thatch|wood|trim|cloth))$/;
for (const m of doc.getRoot().listMaterials()) {
  // Blender ne garde que le canal vert : on remet l'image complète (usure, rugosité, saleté).
  const t = m.getMetallicRoughnessTexture(); const n = t?.getName().replace(/\.png$/, ''); const f = `${dirname(src)}/${n}.png`; if (t && existsSync(f)) t.setImage(readFileSync(f)).setMimeType('image/png');
  if (SHARED.test(m.getName())) m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null);
}
await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepAttributes: true, keepLeaves: true }));
// UV en mètres : ramenées autour de 0,5 pour être codées sur 16 bits ; l'échelle est notée dans le matériau.
// Une couleur de sommet uniformément blanche ne sert à rien : elle est retirée.
for (const h of doc.getRoot().listMeshes()) for (const p of h.listPrimitives()) { const c = p.getAttribute('COLOR_0'); if (c && Array.from({ length: c.getCount() }, (_, i) => c.getElement(i, [])).every((e) => e.every((v) => v > 0.996))) p.setAttribute('COLOR_0', null); }
for (const m of doc.getRoot().listMaterials()) if (SHARED.test(m.getName())) {
  const uv = new Set(); for (const h of doc.getRoot().listMeshes()) for (const p of h.listPrimitives()) if (p.getMaterial() === m && p.getAttribute('TEXCOORD_0')) uv.add(p.getAttribute('TEXCOORD_0'));
  let k = 1; for (const a of uv) for (const v of a.getArray()) k = Math.max(k, Math.abs(v)); k = 2 ** Math.ceil(Math.log2(k)); for (const a of uv) a.setArray(a.getArray().map((v) => v / (2 * k) + 0.5)); m.setExtras({ uvScale: 2 * k });
}
if (inst === '1') await doc.transform(instance({ min: 3 }));
// UV répétées : arrondi au 1/4096 pour mieux se compresser
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const k of ['TEXCOORD_0', 'TEXCOORD_1']) {
  const a = p.getAttribute(k); if (!a) continue; const v = a.getArray().slice(); for (let i = 0; i < v.length; i++) v[i] = Math.round(v[i] * 4096) / 4096; if (k === 'TEXCOORD_0' && !SHARED.test(p.getMaterial()?.getName() ?? '')) a.setArray(v);
}
// Taille et qualité par image : l'usure et les bords d'éclats sont calculés à l'écran, donc une tuile de 1024 px suffit.
const SIZES = { stucco_col: [1024, 76], stucco_nrm: [1024, 70], stucco_orm: [1024, 74], stone_col: [512, 74], stone_nrm: [512, 70], trim_col: [2048, 66], trim_nrm: [1024, 74], trim_orm: [512, 74], wood_col: [1024, 72], wood_nrm: [512, 72], wood_orm: [256, 70], thatch_col: [768, 66], thatch_nrm: [512, 68], earth_col: [512, 72], earth_nrm: [512, 68],
  cloth_col: [1024, 78], cloth_nrm: [512, 70], cloth_orm: [256, 70], bank_col: [4096, 64], bank_nrm: [2048, 58], bank_orm: [1536, 66], floor_col: [3072, 70], floor_nrm: [2048, 56], floor_orm: [1536, 66], marker_col: [512, 78], marker_nrm: [512, 74], macaw_head_col: [2048, 80], macaw_head_nrm: [2048, 78], macaw_head_orm: [1024, 70], marker_orm: [256, 74] };
const compress = doc.getRoot().listTextures().map((t) => { const n = t.getName().replace(/\.png$/, ''); const nrm = /_nrm$/.test(n); const [m, k] = SIZES[n] ?? [/_orm$/.test(n) ? 1024 : 2048, nrm ? 76 : /ao|_orm$/.test(n) ? 74 : +q]; return textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [m, m], quality: k, effort: 6, pattern: new RegExp(`^${t.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }); });
await doc.transform(
  weld(),
  ...compress,
  quantize({ ...(+pos ? { quantizePosition: +pos } : { pattern: /^(?!POSITION)/ }),   // pos=0 : positions flottantes, donc aucun décalage caché dans les nœuds
    quantizeNormal: 10, quantizeTexcoord: 16, quantizeColor: +cbits }),
  weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }),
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
