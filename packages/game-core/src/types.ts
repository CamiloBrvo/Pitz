import type { ModeName } from './config.ts';

export type Team = 0 | 1;
export interface Vec3 { x: number; y: number; z: number }

/** Tendue pour attaquer, haute pour passer ou se replacer, amortie pour surprendre un adversaire resté au fond. */
export type Shot = 'flat' | 'high' | 'soft';
export const SHOTS: readonly Shot[] = ['flat', 'high', 'soft'];

export interface PlayerInput {
  tick: number;
  moveX: number;
  moveZ: number;
  aimYaw: number;
  strike: boolean;
  dive: boolean;
  sprint: boolean;
  callBall: boolean;
  /** Frappe voulue ; lue tant que `strike` est tenu. */
  shot: Shot;
}

export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({
  tick: 0, moveX: 0, moveZ: 0, aimYaw: 0, strike: false, dive: false, sprint: false, callBall: false, shot: 'flat',
});

export type Quality = 'perfect' | 'good' | 'poor' | 'dig';
/** Partie du corps et posture : la hanche, sauf `elbow` et `shoulder`, réservées aux balles hautes. */
export type StrikeKind = 'normal' | 'low' | 'jump' | 'dive' | 'elbow' | 'shoulder';
export type Action = 'idle' | 'charge' | 'swing' | 'strike' | 'whiff' | 'dive' | 'getUp' | 'body';

export interface PlayerState {
  id: number;
  team: Team;
  x: number; z: number;
  vx: number; vz: number;
  /** Orientation du corps. yaw 0 regarde le nord (-z). */
  yaw: number;
  stamina: number;
  action: Action;
  /** Tick de début de l'action, pour caler l'animation. */
  actionTick: number;
  /** Ticks restants avant de pouvoir agir. */
  lock: number;
  charge: number;
  shot: Shot;
  swingTick: number;
  /** Côté du corps qui frappe : 1 droite, -1 gauche. */
  side: 1 | -1;
  kind: StrikeKind;
  prevDist: number;
  closestDist: number;
  closestTick: number;
  strikeHeld: boolean;
  diveHeld: boolean;
  diveX: number; diveZ: number;
  calling: number;
}

export interface BallState extends Vec3 { vx: number; vy: number; vz: number; wx: number; wy: number; wz: number }

export type Phase = 'serve' | 'rally' | 'pause' | 'over';
export type PointReason =
  | 'secondBounce' | 'backLine' | 'macaw' | 'out' | 'tooManyTouches' | 'doubleTouch' | 'bodyFault' | 'serveTimeout';

export interface MatchState {
  tick: number;
  phase: Phase;
  phaseTick: number;
  score: [number, number];
  clockTicks: number;
  golden: boolean;
  winner: Team | null;
  serving: Team;
  server: number;
  serveCount: [number, number];
  tossed: boolean;
  /** Le bouton du lancer n'a pas encore été relâché : il ne peut pas armer la frappe de service. */
  tossHeld: boolean;
  players: PlayerState[];
  ball: BallState;
  /** Camp où se trouve la balle, touches et rebonds de la possession en cours. */
  half: Team;
  touches: number;
  bounces: number;
  lastTouchTeam: Team | null;
  lastTouchPlayer: number;
  lastTouchTick: number;
  lastTouchHip: boolean;
  /** La dernière frappe était une passe propre : un partenaire qui enchaîne frappe plus fort et plus juste. */
  setUp: boolean;
  /** Vrai tant que rien n'a touché la balle depuis la dernière frappe à la hanche. */
  direct: boolean;
  lastBounceTick: number;
  /** Surfaces en contact avec la balle au dernier pas, un bit chacune (ordre de `BallWorld`). */
  contacts: number;
  stillTicks: number;
  rallyTouches: number;
  rng: { s: number };
}

export type MatchEvent =
  | { type: 'strike'; tick: number; player: number; quality: Quality; kind: StrikeKind; charge: number; speed: number; atMacaw: boolean; shot: Shot; /** Frappe enchaînée sur une passe propre. */ boosted: boolean }
  | { type: 'whiff'; tick: number; player: number }
  | { type: 'body'; tick: number; player: number; part: string }
  | { type: 'bounce'; tick: number; x: number; z: number; speed: number; count: number }
  | { type: 'surface'; tick: number; what: 'slope' | 'wall' | 'macaw'; index: number; speed: number }
  | { type: 'toss'; tick: number; player: number }
  | { type: 'dive'; tick: number; player: number }
  | { type: 'call'; tick: number; player: number }
  | { type: 'point'; tick: number; team: Team; points: number; reason: PointReason; player: number; macaw: number }
  | { type: 'serve'; tick: number; player: number }
  | { type: 'replay'; tick: number }
  | { type: 'over'; tick: number; winner: Team };

export interface MatchConfig {
  mode: ModeName;
  /** Vrai pour ne jamais arrêter le match (didacticiel). */
  endless?: boolean;
  pointsToWin?: number;
  /** Fenêtre de frappe élargie, par équipe (aide du didacticiel, accessibilité). */
  windowScale?: [number, number];
  assistScale?: [number, number];
  firstServe?: Team;
}
