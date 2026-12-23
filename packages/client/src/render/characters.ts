import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadSettings } from '../app/settings.ts';
import type { BodyFactory } from './actors.ts';
import type { CrowdModel } from './crowd.ts';
import { TORCH } from './fx-shadow.ts';
import { dress, type Dress } from './skin.ts';

export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const DIR = 'models/chars/';
const load = (f: string): Promise<THREE.Group | null> => gltf.loadAsync(DIR + f).then((g) => g.scene, (e: unknown) => { console.warn(`Personnage absent : ${f}`, e); return null; });

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap'] as const;
/** Une fois sur la carte graphique, l'image décodée en mémoire centrale ne sert plus : on la libère. */
function release(t: THREE.Texture): void {
  t.onUpdate = () => { t.onUpdate = null; queueMicrotask(() => { const i = t.image as ImageBitmap | { width: number; height: number }; if ('close' in i) { t.source.data = { width: i.width, height: i.height }; i.close(); } }); };
}
/** Réduit l'image décodée avant son envoi : `cap` pixels de côté au plus. */
async function shrink(t: THREE.Texture, cap: number): Promise<void> {
  const i = t.image as unknown; if (!(i instanceof ImageBitmap) || Math.max(i.width, i.height) <= cap) return; const k = cap / Math.max(i.width, i.height);
  const o = await createImageBitmap(i, { resizeWidth: Math.round(i.width * k), resizeHeight: Math.round(i.height * k), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.source.data = o; i.close();
}
/** Tous les joueurs ont le même relief de mèches : une seule copie en mémoire. */
const strands = new Map<string, THREE.Texture>();
async function slim(root: THREE.Object3D, cap: number, share = true): Promise<void> {
  const seen = new Set<THREE.Texture>(); const wait: Promise<void>[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m) return;
    if (share && m.normalMap && /player_hair/.test(m.name)) { const i = m.normalMap.image as ImageBitmap; const k = `${Math.min(i.width, cap)}`; const one = strands.get(k); if (!one) strands.set(k, m.normalMap); else if (one !== m.normalMap) { i.close?.(); m.normalMap = one; } }
    // Netteté réglée avant l'envoi : ensuite l'image est libérée et ne peut plus repartir.
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 6;
    for (const s of SLOTS) { const t = m[s]; if (t && !seen.has(t)) { seen.add(t); if (![...strands.values()].includes(t) || !t.userData.slim) { t.userData.slim = true; release(t); wait.push(shrink(t, cap)); } } }
  });
  await Promise.all(wait);
}

/** Pour la planche de postures. */
export async function loadCharacterForDev(url: string): Promise<() => THREE.Object3D> {
  const g = await gltf.loadAsync(url); return () => { const c = clone(g.scene); dress(c); return c; };
}

/** Corps disponibles. Les rivaux ne se chargent que si on les demande. */
export type BodyId = 'player_a' | 'player_b' | 'player_c' | 'player_d' | 'rival_council' | 'rival_weaver' | 'rival_returned';
/** Fabrique des corps, avec choix du modèle par joueur. */
export interface Bodies extends BodyFactory {
  /** Impose un modèle à un joueur (`null` : retour au choix normal). La promesse aboutit quand il est prêt. */
  choose(team: 0 | 1, index: number, id: BodyId | null): Promise<boolean>;
  /** Oublie tous les choix. */
  reset(): void;
  /** Vrai tant qu'un de ses corps est dans une scène. */
  used(): boolean;
  /** Rend toute sa mémoire, y compris ce qui arrive encore du réseau. Définitif : les images sont déjà parties, elles ne peuvent pas repartir. */
  dispose(): void;
}

/** Peinture de guerre propre à chaque corps : une planche pour le corps et l'étoffe, une pour la tête. */
async function masks(id: BodyId | 'hero', light: boolean): Promise<Pick<Dress, 'mask' | 'faceMask'>> {
  const bitmap = new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const get = (f: string): Promise<THREE.Texture | null> => bitmap.loadAsync(DIR + f).then((i) => { const t = new THREE.Texture(i as unknown as HTMLImageElement); t.needsUpdate = true; release(t); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; }, () => null);
  const name = id === 'hero' ? 'hero_paint' : id.startsWith('player') ? id.replace('player_', 'player_paint_') : `${id}_paint`;
  const [mask, faceMask] = await Promise.all([get(`${name}.webp`), light ? null : get(`${name}_face.webp`)]);
  return { mask, faceMask };
}

/** Rend un modèle à la carte graphique et à la mémoire centrale. Le relief de mèches commun reste : tous les autres corps le lisent. */
function free(g: THREE.Object3D, paint?: Pick<Dress, 'mask' | 'faceMask'>): void {
  const t = new Set<THREE.Texture | null | undefined>([paint?.mask, paint?.faceMask]);
  g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); for (const s of SLOTS) t.add((m.material as THREE.MeshStandardMaterial)[s]); });
  for (const s of strands.values()) t.delete(s); for (const x of t) { x?.dispose(); (x?.image as ImageBitmap | undefined)?.close?.(); }
}

/** Corps des joueurs. Les modèles légers servent en qualité basse ; planches de 2048 en haute qualité seulement. */
export async function loadBodies(light: boolean, patterns: () => boolean, cap = !light && loadSettings().quality === 'high' ? 2048 : 1024): Promise<Bodies | null> {
  const file = (id: BodyId): string => `${id}${light ? '_lod1' : ''}.glb`; const ready = new Map<BodyId, THREE.Group>(); const asked = new Map<BodyId, Promise<boolean>>(); const paint = new Map<BodyId, Pick<Dress, 'mask' | 'faceMask'>>(); let gone = false; const out = new Set<THREE.Object3D>();
  const live = (o: THREE.Object3D): boolean => { let p: THREE.Object3D | null = o; while (p?.parent) p = p.parent; return (p as THREE.Scene).isScene === true; };
  const get = (id: BodyId): Promise<boolean> => { let p = asked.get(id); if (!p) asked.set(id, (p = load(file(id)).then(async (g) => { if (g) { await slim(g, cap); const k = await masks(id, light); if (gone) { free(g, k); return false; } paint.set(id, k); ready.set(id, g); } else asked.delete(id); return !!g; }))); return p; };
  await Promise.all([get('player_a'), get('player_b')]);
  if (!ready.size) return null;
  // Les deux autres arrivent en arrière-plan : un match lancé avant se joue avec les deux premiers.
  void get('player_c'); void get('player_d');
  const made = new Map<string, THREE.Material>(); const order: readonly BodyId[] = ['player_a', 'player_b', 'player_c', 'player_d']; const chosen = new Map<number, BodyId>();
  const make = (team: 0 | 1, index: number): THREE.Object3D => {
    const list = order.filter((id) => ready.has(id)); const want = chosen.get(team * 8 + index); const id = want && ready.has(want) ? want : list[(team * 2 + index) % list.length];
    const c = clone(ready.get(id)!); dress(c, { team, patterns: patterns(), ...paint.get(id) }, made); for (const o of out) if (!live(o)) out.delete(o); out.add(c); return c;
  };
  return Object.assign(make, {
    choose: async (team: 0 | 1, index: number, id: BodyId | null): Promise<boolean> => { const k = team * 8 + index; if (!id) { chosen.delete(k); return true; } const ok = await get(id); if (ok) chosen.set(k, id); return ok; },
    reset: (): void => chosen.clear(),
    used: (): boolean => { for (const o of out) if (live(o)) return true; return false; },
    dispose: (): void => { gone = true; for (const m of made.values()) m.dispose(); for (const [id, g] of ready) free(g, paint.get(id)); for (const c of [made, ready, paint, asked, chosen, out]) c.clear(); },
  });
}

/** Le héros de l'affiche : même squelette que `player_a`, matières de gros plan. */
export interface Hero { body(patterns: boolean): THREE.Object3D; /** Rend toute sa mémoire graphique. À appeler quand aucun de ses corps n'est plus dans la scène. */ dispose(): void }
/** Charge le modèle détaillé, planches à leur taille d'origine. `null` sans un mot s'il n'existe pas : l'affiche garde le joueur ordinaire. */
export async function loadHero(): Promise<Hero | null> {
  const r = await fetch(`${DIR}hero_hd.glb`).catch(() => null); if (!r?.ok) return null; const b = await r.arrayBuffer().catch(() => null);
  // Le serveur de développement répond par une page quand un fichier manque.
  if (!b || b.byteLength < 12 || new DataView(b).getUint32(0, true) !== 0x46546c67) return null;
  const g = await gltf.parseAsync(b, DIR).then((x) => x.scene, (e: unknown) => { console.warn('Héros illisible', e); return null; }); if (!g) return null;
  await slim(g, Infinity, false); let paint = await masks('hero', false); if (!paint.mask || !paint.faceMask) { const p = await masks('player_a', false); paint = { mask: paint.mask ?? p.mask, faceMask: paint.faceMask ?? p.faceMask }; }
  const made = new Map<string, THREE.Material>();
  return {
    body: (patterns) => { const c = clone(g); dress(c, { team: 0, patterns, ...paint, hero: true }, made); c.traverse((o) => { o.layers.enable(TORCH); o.userData.close = true; }); return c; },
    dispose: () => { for (const m of made.values()) m.dispose(); made.clear(); free(g, paint); },
  };
}

/** Le roi. Le public animé charge ses propres fichiers (voir crowd.ts) : la liste de modèles reste vide. */
export async function loadCrowd(): Promise<{ models: CrowdModel[]; king: THREE.Object3D | null }> {
  const king = await load('king.glb'); if (king) { await slim(king, 1024, false); dress(king); } return { models: [], king };
}
