import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fwidth, length, max, mix, modelWorldMatrix, normalMap, normalWorldGeometry, positionGeometry, positionWorld, smoothstep, texture, transpose, uv, vec2, vec3, vec4 } from 'three/tsl';
import { WALL_Y } from '@pitz/game-core';
import { swayNode } from './wind.ts';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

type F = THREE.Node<'float'>; type V2 = THREE.Node<'vec2'>; type V3 = THREE.Node<'vec3'>;
interface Sheet { map: THREE.Texture; nrm: THREE.Texture | null; orm: THREE.Texture | null }
type SheetName = 'stucco' | 'stone' | 'trim' | 'wood' | 'thatch' | 'earth' | 'cloth';
/** Côté de la tuile d'enduit, en texels puis en mètres (voir env_tex.py et STUC_TILE). */
const TEXELS = 1024; const TILE = 2.5;

const sheets: Partial<Record<SheetName, Sheet>> = {};
const done = new Map<string, THREE.Material>();

/** Retient les textures communes de surfaces.glb. À appeler avant d'habiller les autres décors. */
export function useSheets(g: GLTF): void {
  g.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; const n = m && /^SRF_(\w+)$/.exec(m.name)?.[1]; if (!m?.map || !n) return;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; }
    sheets[n as SheetName] = { map: m.map, nrm: m.normalMap, orm: m.roughnessMap };
  });
}

const rgb = (hex: number): V3 => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
/** Pente lue dans une texture de normales glTF : son axe vert monte, alors que v descend. */
const slope = (t: THREE.Texture, at: V2): V2 => texture(t, at).xy.mul(2).sub(1).mul(vec2(1, -1));
/** Coordonnées d'enduit tirées du monde, pour les pièces dont les UV servent à autre chose. */
function worldUv(): V2 { const p = positionWorld; const n = normalWorldGeometry; const flat = n.y.abs().greaterThan(0.72); const along = n.x.abs().greaterThan(n.z.abs()).select(p.z, p.x); return vec2(flat.select(p.x, along), flat.select(p.z, p.y.negate())).div(TILE); }

interface Paint {
  /** Dernière couche peinte. */ paint: V3;
  /** Coordonnées de la tuile d'enduit. */ at: V2;
  /** Part de peinture partie, 0..1. */ wear: F;
  /** Enduit nu sous la peinture. */ under?: V3;
  /** Pente de l'enduit déjà lue à `at`, pour ne pas la relire. */ grain?: V2;
  /** Relief propre à la pièce. */ relief?: V2;
  rough?: F; dirt?: F; ao?: F;
  /** Éclats en relief : une lecture de plus. */ chips?: boolean;
  /** Tuf gris-vert au fond des éclats profonds. */ stone?: boolean;
  /** Variation à grande échelle : à couper sur une pièce ronde, où elle dessinerait une couture. */ broad?: boolean;
  /** Force des coulures, 0 = aucune. */ drips?: number;
}
/**
 * Enduit peint : la peinture s'écaille selon un ordre d'usure et laisse voir une couche plus ancienne,
 * puis le stuc nu, puis la teinte du tuf. Les bords d'éclats restent nets de très près.
 */
function plaster(m: THREE.MeshStandardNodeMaterial, k: Paint): void {
  const s = sheets.stucco!; const at = k.at; const o = texture(s.orm!, at); const tone = texture(s.map, at).rgb;
  // Grande échelle : la même tuile, bien plus large, casse la répétition.
  const wide: F = k.broad === false ? float(0.5) : texture(s.orm!, at.mul(0.137).add(vec2(0.31, 0.17))).bias(float(3)).r;
  const wear = k.wear.add(smoothstep(0.55, 0.95, wide).mul(0.12)).clamp(0, 0.97);
  // Quand la tuile s'agrandit à l'écran, un grain sept fois plus fin prend le relais : bords d'éclats et pigment nets en 4K, de très près.
  const px = length(fwidth(at)).mul(TEXELS); const fine = smoothstep(0.6, 0.12, px); const tiny = at.mul(6.7).add(vec2(0.13, 0.41)); const speck = slope(s.nrm!, tiny).mul(fine); const grit = speck.x.add(speck.y).mul(0.7).clamp(-0.5, 0.5); const d = o.r.add(grit.mul(0.09)).sub(wear);
  const lod = smoothstep(0.8, 4, px); const near = lod.oneMinus(); const paint = mix(smoothstep(0, 0.035, d), float(1).sub(wear.mul(0.85)), lod);
  const older = smoothstep(0.03, 0.12, d).oneMinus().mul(near); const upright = smoothstep(0.75, 0.35, normalWorldGeometry.y.abs());
  let bare: V3 = (k.under ?? rgb(0xd9c49a)).mul(tone).mul(0.94); let bump: V2 = (k.grain ?? slope(s.nrm!, at)).mul(0.85);
  if (k.stone) { const deep = smoothstep(0.3, 0.36, wear.sub(o.r)).mul(near); bare = mix(bare, rgb(0x9a9c80).mul(tone), deep); bump = bump.mul(deep.mul(0.6).add(1)); }
  let c: V3 = mix(bare, mix(k.paint, mix(k.paint, rgb(0xc99f7c), 0.34), older).mul(tone), paint);
  c = c.mul(mix(float(1), float(0.74), smoothstep(-0.06, 0, d).mul(paint.oneMinus()).mul(near)));
  if (k.chips !== false) { const step = texture(s.orm!, at.add(vec2(1 / TEXELS))).r.sub(o.r); bump = bump.sub(vec2(step).mul(paint.mul(paint.oneMinus()).mul(4)).mul(near).mul(9).clamp(-1, 1)); }
  c = c.mul(wide.mul(0.36).add(0.82));
  if (k.drips !== 0) { const t = texture(s.orm!, vec2(at.x.mul(1.35), at.y.mul(0.21))).b; c = c.mul(mix(vec3(1), vec3(0.62, 0.64, 0.66), smoothstep(0.45, 0.95, t).mul(upright).mul(0.55 * (k.drips ?? 1)))); }
  // Pied des murs : poussière claire, puis humidité sombre, au niveau du sol et des plateformes.
  const y = positionWorld.y; const g = y.lessThan(WALL_Y - 0.05).select(y, y.sub(WALL_Y)).max(0); const low = smoothstep(0.55, 0, g.add(o.r.sub(0.5).mul(0.35))).mul(upright);
  const dirt = max(k.dirt ?? float(0), low.mul(0.75)).clamp(0, 1); const damp = smoothstep(0.16, 0, g.add(wide.sub(0.5).mul(0.22))).mul(upright);
  c = mix(c, rgb(0xa98459).mul(tone), dirt.mul(0.46)).mul(damp.mul(-0.3).add(1));
  // Creux sombres et froids.
  if (k.ao) c = c.mul(mix(vec3(0.5, 0.55, 0.6), vec3(1), smoothstep(0.1, 0.85, k.ao)));
  if (k.relief) bump = bump.add(k.relief);
  bump = bump.add(speck.mul(0.55)); c = c.mul(grit.mul(0.3).add(1));
  m.colorNode = c; m.normalNode = normalMap(vec3(bump.mul(0.5).add(0.5), 1)); m.roughnessNode = mix(float(0.92), k.rough ?? o.g, paint).add(dirt.mul(0.12)).sub(damp.mul(0.22)).clamp(0.2, 1);
}

/** Remplace un matériau de fichier par sa version détaillée. Un matériau inconnu ressort inchangé. */
export function dress(src: THREE.Material, geo: THREE.BufferGeometry): THREE.Material {
  const o = src as THREE.MeshStandardMaterial; const kind = /^MAT_(?:prop_)?(\w+)$/.exec(o.name)?.[1]; if (!kind || !sheets.stucco) return src;
  const items = geo.attributes.color?.itemSize ?? 0; const key = `${o.uuid}${items}${geo.attributes.uv1 ? 1 : 0}`; const seen = done.get(key); if (seen) return seen;
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: o.side, roughness: 1 }); m.name = o.name;
  // Couleur de sommet : rvb = teinte et ombre, alpha = 1 - usure des arêtes.
  const v = attribute<'vec4'>('color', 'vec4'); const col: V3 = items ? v.rgb : vec3(1); const edge: F = items === 4 ? v.a.oneMinus() : float(0);
  const wide = o.userData.uvScale as number | undefined; const at: V2 = wide ? uv().sub(0.5).mul(wide) : uv();
  if (o.map) o.map.anisotropy = 4;
  let ao: F | undefined; if (o.aoMap && (o.aoMap.channel === 0 ? kind === 'facade' || kind === 'macaw_head' : geo.attributes.uv1)) { ao = texture(o.aoMap, uv(o.aoMap.channel)).r; m.aoNode = ao; }
  const own = (k = 1): V2 | undefined => (o.normalMap ? slope(o.normalMap, at).mul(k) : undefined);
  if (kind === 'stucco') plaster(m, { paint: col, at, wear: edge.mul(0.62).add(0.05), stone: true, ao });
  // Enduit de terre du village : sous la chaux, l'argile et la paille.
  else if (kind === 'daub') plaster(m, { paint: col, at, wear: edge.mul(0.8).add(0.04), under: rgb(0x9c6c41), ao });
  else if (kind === 'court_bank' || kind === 'court_floor' || kind === 'marker') {
    if (!o.map || !o.roughnessMap) return src;
    const w = texture(o.roughnessMap, at); const bank = kind === 'court_bank'; const mark = kind === 'marker'; const size = bank ? vec2(28, 12.53) : mark ? vec2(1.12, 1.12) : vec2(14, 40);
    // Bords peints dispersés de quelques millimètres par le grain de l'enduit : la grande carte ne paraît pas floue de près.
    const t = at.mul(size).div(TILE); const grain = slope(sheets.stucco.nrm!, t); const loose = at.add(grain.mul(0.018).div(size));
    plaster(m, { paint: texture(o.map, loose).rgb.mul(1.06), at: t, grain, wear: mark ? float(0.02) : w.r.mul(bank ? 0.9 : 0.8), under: rgb(bank ? 0xdcc6a0 : 0xb89a6e), relief: own(0.7), rough: w.g, dirt: mark ? float(0) : w.b.mul(0.5), ao, drips: 0, stone: bank });
  } else if (kind === 'trim' || kind === 'trim3') {
    const s = sheets.trim; if (!s) return src;
    plaster(m, { paint: texture(s.map, at).rgb.mul(col), at: worldUv(), wear: edge.mul(0.5).add(0.07), relief: slope(s.nrm!, at).mul(kind === 'trim3' ? 0.5 : 1), rough: texture(s.orm!, at).g, chips: false, ao, drips: 0.8 });
  } else if (kind === 'macaw_head' || kind === 'facade') {
    if (!o.map) return src;
    plaster(m, { paint: texture(o.map, at).rgb, at: worldUv(), wear: float(kind === 'facade' ? 0.06 : 0.015), relief: own(), rough: o.roughnessMap ? texture(o.roughnessMap, at).g : float(0.7), chips: false, ao, drips: kind === 'facade' ? 0.5 : 0, broad: kind === 'facade' });
  } else if (kind === 'wood' || kind === 'thatch' || kind === 'earth' || kind === 'cloth') {
    const s = sheets[kind]; if (!s) return src; const n = texture(sheets.stucco.orm!, worldUv().mul(0.21)).bias(float(2)).r; const c = texture(s.map, at).rgb.mul(col).mul(n.mul(0.34).add(0.83)); const close = smoothstep(26, 7, length(positionWorld.sub(cameraPosition)));
    // Étoffes : alpha de sommet = 1 - souplesse. Le vent commun les pousse ; la lumière du soleil passe un peu au travers.
    // Rotation inverse du modèle, dont l'échelle vient de la compression des positions.
    if (kind === 'cloth' && items === 4) { const turn = modelWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz; const push = swayNode(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz as unknown as V3, edge.mul(edge), 0.3); m.positionNode = positionGeometry.add(transpose(modelWorldMatrix).mul(vec4(push, 0)).xyz.div(turn.dot(turn))); }
    m.colorNode = ao ? c.mul(mix(vec3(0.5, 0.55, 0.6), vec3(1), ao)) : c; m.normalNode = normalMap(vec3(slope(s.nrm!, at).mul(close.mul(0.7).add(0.3)).mul(0.5).add(0.5), 1)); m.roughnessNode = s.orm ? texture(s.orm, at).g : float(0.93);
  } else return src;
  m.shadowSide = o.shadowSide; done.set(key, m); return m;
}
