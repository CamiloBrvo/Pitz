// Dernier passage avant publication : images en AVIF, couleurs et normales au juste nombre de bits, triangles jamais vus retirés.
// usage : node env_squeeze.mjs in.glb out.glb [--png dossier] [--seen liste.json]
//   --png : dossier des images sources (celles de Blender) ; sans lui, l'image du fichier est recompressée.
//   --again : images déjà en AVIF à refaire quand même, séparées par des virgules, après un changement de SIZES.
//   --images : ne touche qu'aux images (corps animés : ni sommets, ni os, ni clips).
//   --seen : triangles gardés, dans l'ordre des maillages (voir fx-sight.ts). Réservé à la cité, qu'on ne voit que du terrain.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureAVIF, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, weld, reorder, quantize, dequantize, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, readFileSync, statSync } from 'node:fs';
const [, , src, dst, ...rest] = process.argv; const opt = (k) => { const i = rest.indexOf(k); return i < 0 ? null : rest[i + 1]; };
const again = (opt('--again') ?? '').split(','); const png = opt('--png'); const seen = opt('--seen') ? JSON.parse(readFileSync(opt('--seen'), 'utf8')) : null;
/** Largeur maximale et qualité AVIF. La densité vient du grain partagé de surfaces.ts : les grandes cartes n'ont pas à tout porter. */
const SIZES = {
  bank_col: [4096, 46], bank_nrm: [2048, 44], bank_orm: [1536, 40], floor_col: [1536, 46], floor_nrm: [1024, 42], floor_orm: [768, 40], court_ao: [1536, 44], marker_col: [512, 55], marker_nrm: [512, 52], marker_orm: [256, 45],
  facade_col: [2048, 50], facade_nrm: [2048, 46], facade_orm: [1024, 42], buildings_ao: [1536, 44], macaw_head_col: [2048, 56], macaw_head_nrm: [2048, 52], macaw_head_orm: [1024, 46],
  stucco_col: [1024, 50], stucco_nrm: [1024, 42], stucco_orm: [768, 46], trim_col: [2048, 45], trim_nrm: [1024, 50], trim_orm: [512, 45], wood_col: [1024, 48], wood_nrm: [512, 50], cloth_col: [1024, 52], cloth_nrm: [512, 50], thatch_col: [768, 46], thatch_nrm: [512, 48], earth_col: [512, 48], earth_nrm: [512, 48], stone_col: [512, 48], stone_nrm: [512, 48],
  ball_col: [1920, 46], ball_nrm: [1920, 34], ball_orm: [960, 38],
  bark_col: [2048, 46], bark_nrm: [2048, 42], atlas_col: [2048, 52], far_col: [2048, 50], far_nrm: [2048, 44],
};
const SHARED = /^MAT_(stucco|daub|trim3?|wood|thatch|cloth|prop_(earth|thatch|wood|trim|cloth))$/;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src); const root = doc.getRoot(); const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
const only = rest.includes('--images'); const loose = !only && !/surfaces/.test(src);                                                 // surfaces.glb est le fichier qui porte les matières communes
if (loose) for (const m of root.listMaterials()) if (SHARED.test(m.getName())) m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null);
// Une seule carte d'occlusion : Blender en écrit une seconde, mêlée à la rugosité, dont le jeu ne lit que le même canal rouge.
if (!only) for (const m of root.listMaterials()) { const t = m.getOcclusionTexture(); const n = t && /^(\w+_ao)-/.exec(t.getName()); const one = n && root.listTextures().find((q) => q.getName() === n[1] || q.getName() === `${n[1]}.png`); if (one) { const i = m.getOcclusionTextureInfo(); const c = i.getTexCoord(); m.setOcclusionTexture(one); m.getOcclusionTextureInfo().setTexCoord(c); } }
if (seen) {                                                                          // un maillage posé plusieurs fois garde l'union de ce qui s'en voit
  const by = new Map(); for (const r of seen) { const k = `${r.mat} ${r.n} ${r.idx}`; if (!by.has(k)) by.set(k, new Set()); const s = by.get(k); for (let i = 0; i < r.seen.length; i += 3) s.add(r.seen.slice(i, i + 3).join()); }
  for (const h of root.listMeshes()) for (const p of h.listPrimitives()) {
    const ix = p.getIndices(); const k = `${p.getMaterial().getName()} ${p.getAttribute('POSITION').getCount()} ${ix.getCount()}`; const s = by.get(k); if (!s) throw new Error(`maillage inconnu : ${k}`);
    const a = ix.getArray(); const out = []; for (let i = 0; i < a.length; i += 3) if (s.has(`${a[i]},${a[i + 1]},${a[i + 2]}`)) out.push(a[i], a[i + 1], a[i + 2]);
    if (out.length !== s.size * 3) throw new Error(`triangles perdus : ${k}`); if (!out.length) { p.dispose(); continue; } p.setIndices(ix.clone().setArray(new Uint32Array(out))); compactPrimitive(p);
  }
}
if (!only) await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepAttributes: true, keepLeaves: true }));
// UV des matières communes, si le fichier date d'avant leur mise à l'échelle.
for (const m of root.listMaterials()) if (loose && SHARED.test(m.getName()) && !m.getExtras().uvScale) {
  const uv = new Set(); for (const h of root.listMeshes()) for (const p of h.listPrimitives()) { const t = p.getAttribute('TEXCOORD_0'); if (p.getMaterial() === m && t) uv.add(t); }
  if ([...uv].some((a) => a.getNormalized())) continue; let k = 1; for (const a of uv) for (const v of a.getArray()) k = Math.max(k, Math.abs(v)); k = 2 ** Math.ceil(Math.log2(k)); for (const a of uv) a.setArray(a.getArray().map((v) => v / (2 * k) + 0.5)); m.setExtras({ uvScale: 2 * k });
}
/** Couleurs : 8 bits en racine carrée suffisent à l'œil ; stockées sur 16 bits linéaires, elles gardent la finesse des tons sombres. */
const TONES = +(process.env.TONES ?? 160);                                             // 72 pour les bâtiments et la cité : leurs couleurs varient doucement d'un sommet à l'autre
const tone = (v) => { const q = Math.round(Math.sqrt(v) * TONES) / TONES; return q * q; };
const once = new Set(); if (!only) for (const h of root.listMeshes()) for (const p of h.listPrimitives()) { const c = p.getAttribute('COLOR_0'); if (!c || once.has(c)) continue; once.add(c); const e = []; for (let i = 0; i < c.getCount(); i++) { c.getElement(i, e); for (let j = 0; j < 3; j++) e[j] = tone(e[j]); if (e.length > 3) e[3] = Math.round(e[3] * 63) / 63; c.setElement(i, e); } }
for (const t of root.listTextures()) {
  const n = t.getName().replace(/\.png$/, ''); const [m, q] = SIZES[n] ?? [2048, /_face_/.test(n) ? 60 : 52]; if (t.getMimeType() === 'image/avif' && !again.includes(n)) continue; const f = png && `${png}/${n}.png`; const from = f && existsSync(f) ? f : Buffer.from(t.getImage());
  const now = await sharp(Buffer.from(t.getImage())).metadata(); const flat = !/_(nrm|orm|ao)$/.test(n); let im = sharp(from); if (/_ao$/.test(n)) im = im.removeAlpha(); if (!now.hasAlpha) im = im.removeAlpha();
  const w = Math.min(m, now.width); const h = Math.round(now.height * w / now.width); const o = await im.resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).avif({ quality: q, effort: 7, chromaSubsampling: flat ? '4:2:0' : '4:4:4' }).toBuffer();
  console.log(`  ${n} ${now.width}x${now.height} ${(t.getImage().byteLength / 1024) | 0} Ko -> ${w}x${h} ${(o.byteLength / 1024) | 0} Ko${from === f ? ' (png)' : ''}`); t.setImage(o).setMimeType('image/avif');
}
root.listExtensionsUsed().find((e) => e.extensionName === EXTTextureWebP.EXTENSION_NAME)?.dispose(); if (root.listTextures().length) doc.createExtension(EXTTextureAVIF).setRequired(true);
if (!only) await doc.transform(weld(), quantize({ pattern: /^(TEXCOORD|NORMAL|COLOR)/, quantizeNormal: 8, quantizeTexcoord: 16, quantizeColor: 16 }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod[process.env.METHOD ?? 'QUANTIZE'] });
await io.write(dst, doc); console.log(`${dst.split('/').pop()} : ${(statSync(src).size / 1048576).toFixed(2)} -> ${(statSync(dst).size / 1048576).toFixed(2)} Mo`);
