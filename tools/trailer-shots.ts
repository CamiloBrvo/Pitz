/**
 * Découpage de la bande-annonce. 120 battements par minute : un temps vaut 30 images, donc chaque coupe tombe sur un tambour.
 * Les plans `cine` sont écrits dans packages/client/src/cine/trailer.ts ; les plans `game` sont de vraies parties entre bots,
 * rejouées par leur graine à partir du pas `from` (voir `node tools/trailer.ts find`).
 */
export const FPS = 60; export const BEAT = 0.5;

export interface TrailerShot {
  name: string;
  /** Durée en temps. */
  beats: number;
  kind: 'cine' | 'game' | 'menu';
  /** Partie : graine, et pas de la première image. */
  seed?: number; from?: number;
  /** Score affiché au début du plan : les extraits viennent de parties différentes et racontent un seul match. */
  score?: readonly [number, number];
  light?: 'dawn' | 'noon' | 'rise' | 'dusk';
  /** Partie au village : un autre match, contre un autre adversaire. */
  village?: boolean;
  /** Interface visible (cartons, titre). Toujours vraie en jeu et au menu. */
  words?: boolean;
  /** Niveau des bruitages et de la foule dans le mixage. */
  gain?: number;
}

/** Réglages communs aux parties filmées et à la recherche d'actions. */
export const GAME = { config: { mode: 'normal' as const, assistScale: [1, 1] as [number, number] }, names: ['Toi', 'Coéquipier', 'Fils du Conseil', 'Adversaire'], mateLevel: 'champion' as const, foeLevel: 'champion' as const };

export const SHOTS: readonly TrailerShot[] = [
  { name: 'ville', beats: 5, kind: 'cine', light: 'rise' },
  { name: 'tambour', beats: 2, kind: 'cine', light: 'rise', gain: 0.8 },
  { name: 'accueil', beats: 3, kind: 'menu', light: 'rise', gain: 0.6 },
  { name: 'jeu', beats: 4, kind: 'game', seed: 34, from: 1743 - 30, light: 'dawn', village: true },
  { name: 'marche', beats: 2, kind: 'cine', light: 'noon' },
  { name: 'heros', beats: 2, kind: 'cine', light: 'noon' },
  { name: 'rival', beats: 2, kind: 'cine', light: 'noon', words: true },
  { name: 'face', beats: 4, kind: 'cine', light: 'noon', gain: 0.7 },
  { name: 'hanche', beats: 3, kind: 'cine', light: 'noon', gain: 1.2 },
  { name: 'pente', beats: 4, kind: 'game', seed: 31, from: 7885 - 62, score: [4, 4], light: 'noon' },
  { name: 'talus', beats: 3, kind: 'cine', light: 'noon', gain: 1.2 },
  { name: 'point', beats: 4, kind: 'game', seed: 17, from: 8268 - 66, score: [5, 5], light: 'noon' },
  { name: 'joie', beats: 2, kind: 'cine', light: 'noon' },
  { name: 'tension', beats: 3, kind: 'cine', light: 'dusk', words: true, gain: 0.6 },
  { name: 'ara', beats: 9, kind: 'cine', light: 'dusk', gain: 1.2 },
  { name: 'fete', beats: 3, kind: 'cine', light: 'dusk' },
  { name: 'titre', beats: 5, kind: 'cine', light: 'dusk', words: true, gain: 0.7 },
];
/** Plan du découpage ; `nom@graine:pas` essaie une autre action à sa place. */
export const shot = (name: string): TrailerShot | undefined => { const [id, at] = name.split('@'); const o = SHOTS.find((x) => x.name === id); if (!o || !at) return o; const [seed, from] = at.split(':').map(Number); return { ...o, seed, from }; };
export const seconds = (s: TrailerShot): number => s.beats * BEAT;
export const TOTAL = SHOTS.reduce((n, s) => n + seconds(s), 0);
/** Début de chaque plan dans le montage, en secondes. */
export const starts = (): Record<string, number> => { const o: Record<string, number> = {}; let t = 0; for (const s of SHOTS) { o[s.name] = t; t += seconds(s); } return o; };
