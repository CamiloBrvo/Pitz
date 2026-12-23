import type { AudioEngine, CineView, PerformOptions, RivalId, Venue } from '../app/contracts.ts';
import type { MoveName } from '../render/performance.ts';
import type { Ask, Mood } from '../render/crowd.ts';
import type { Scene } from './director.ts';
import type { P3, Subject } from './moves.ts';
import type { Puppets } from './puppets.ts';

/** Tout ce dont une scène dispose : les doublures, les gestes, l'image, la foule. */
export interface Set {
  readonly p: Puppets;
  /** Têtes des joueurs, vivantes. */
  readonly heads: readonly Subject[];
  readonly king: Subject;
  readonly names: readonly string[];
  readonly venue: Venue;
  readonly rival: RivalId | null;
  /** Duel : un seul joueur par équipe. */
  readonly duel: boolean;
  /** Lumière rasante du nord : les visages tournés au sud sont à contre-jour. */
  readonly dawn: boolean;
  /** Exposition d'un plan tourné vers le nord : le matin et le soir, le soleil est derrière les personnages. */
  readonly facing: number;
  act(player: number, clip: MoveName, options?: PerformOptions): void;
  free(player?: number): void;
  show(view: Partial<CineView> | null): void;
  /** `z` : d'où part la vague (les gradins nord sont vers -20). */
  cheer(k: number, z?: number): void;
  /** Réaction ciblée du public (voir `Crowd.ask`). À lancer une demi-seconde avant la coupe. */
  ask(mood: Mood, options?: Ask): void;
  /** Un tambourinaire : place de sa tête. */
  readonly drummer: Subject;
  /** Le public s'incline devant le roi. */
  bow(): void;
  hush(on: boolean): void;
  sound(name: Parameters<NonNullable<AudioEngine['cue']>>[0]): void;
}
export type SceneMaker = (s: Set, end: (skipped: boolean) => void) => Scene;

/** Cap vers le sud, le nord, l'est (le roi) et l'ouest. */
export const NORTH = 0; export const EAST = Math.PI / 2; export const SOUTH = Math.PI; export const WEST = -Math.PI / 2;
/** Placement d'un joueur : x, z, cap. */
export type Mark = readonly [number, number, number];
export const setMarks = (p: Puppets, marks: readonly Mark[]): void => { marks.forEach((m, i) => p.place(i, m[0], m[1], m[2])); };
export const pt = (x: number, y: number, z: number): P3 => [x, y, z];
