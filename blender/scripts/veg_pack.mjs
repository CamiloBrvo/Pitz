// Compression de la végétation : meshopt + webp. usage : node veg_pack.mjs entrée.glb sortie.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder, quantize, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';
const [, , src, dst] = process.argv; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }); const doc = await io.read(src);
await doc.transform(weld(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86, slots: /baseColor/, effort: 6 }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, slots: /normal/, effort: 6 }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 13, quantizeColor: 8 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(dst, doc);
console.log(dst.split('/').pop(), (statSync(dst).size / 1e6).toFixed(2), 'Mo ;', doc.getRoot().listTextures().map((t) => `${t.getName()} ${t.getSize()?.join('x')} ${(t.getImage().byteLength / 1024) | 0} Ko`).join(', '));
