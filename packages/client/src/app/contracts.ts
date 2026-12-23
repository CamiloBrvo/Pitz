/** Interfaces partagées entre les parties du client. Toute modification passe par l'orchestrateur. */
import type { BotLevel, Match, MatchConfig, MatchEvent, ModeName, PlayerInput, Style } from '@pitz/game-core';

/** Une partie en cours, locale ou en ligne. Le rendu lit `match.state`, sans jamais l'écrire. */
export interface GameSession {
  readonly match: Match;
  /** Joueur commandé par cet appareil. */
  readonly localId: number;
  /** Position dans le pas de simulation en cours, de 0 à 1, pour interpoler l'affichage. */
  readonly alpha: number;
  /** Décalage à ajouter à la balle affichée, pour lisser les corrections du réseau. Nul en local. */
  readonly ballOffset: Readonly<{ x: number; y: number; z: number }>;
  readonly online: boolean;
  names: readonly string[];
  paused: boolean;
  /** 1 normal ; < 1 ralentit la simulation. Ignoré en ligne. */
  timeScale: number;
  /**
   * Avance du temps écoulé (secondes réelles). `read` remplit la commande locale à chaque pas.
   * `onEvents` est appelé après chaque pas simulé ; le tableau est réutilisé, ne pas le garder.
   */
  advance(dt: number, read: (out: PlayerInput) => void, onEvents: (events: readonly MatchEvent[]) => void): void;
  dispose(): void;
}

export type RivalId = 'council' | 'weaver' | 'returned';
export type Venue = 'copan' | 'village';
export type Ambience = 'dawn' | 'noon' | 'dusk';

/** Ce que l'interface demande à l'application de lancer. */
export interface LocalMatchRequest {
  kind: 'local';
  mode: ModeName;
  venue: Venue;
  ambience: Ambience;
  mateLevel: BotLevel;
  foeLevel: BotLevel;
  foeStyle?: Style;
  names: readonly string[];
  config?: Partial<MatchConfig>;
  rival?: RivalId;
}
export interface TutorialRequest { kind: 'tutorial' }
export interface OnlineMatchRequest { kind: 'online'; session: GameSession; ambience: Ambience }
export type MatchRequest = LocalMatchRequest | TutorialRequest | OnlineMatchRequest;

/** Fourni par l'application à l'interface. */
export interface AppApi {
  start(request: MatchRequest): Promise<void>;
  /** Quitte la partie et revient au décor du menu. */
  quit(): void;
  pause(paused: boolean): void;
  readonly session: GameSession | null;
  readonly settings: Settings;
  /** Rejoue l'ouverture depuis le menu, puis revient au menu. */
  playOpening?(): void;
  /** À appeler après toute modification de `settings` : applique et sauvegarde. */
  settingsChanged(): void;
}

export interface HudHints {
  /** Tête d'ara visée par le joueur local, ou -1. */
  aimedMacaw: number;
  /** Écart angulaire balle/caméra pour la flèche hors champ, ou null si visible. Radians, 0 = devant. */
  offscreenBall: number | null;
  /** Hanches du joueur local à l'écran, de 0 à 1 depuis le coin haut gauche. */
  playerX: number;
  playerY: number;
  /** La balle est encore en route vers le serveur. */
  ballComing: boolean;
}

/** Réalisé par packages/client/src/ui/index.ts : `export function createUi(root: HTMLElement, app: AppApi): Ui` */
export interface Ui {
  /** Appelé à chaque image. */
  frame(dt: number, session: GameSession | null, hints: HudHints): void;
  events(events: readonly MatchEvent[], session: GameSession): void;
  showLoading(progress: number, label?: string): void;
  hideLoading(): void;
  showMenu(): void;
  /** Le match vient de commencer : affiche le score, masque les menus. */
  matchStarted(request: MatchRequest, session: GameSession): void;
  /** `staged` : la scène de fin a déjà été jouée, l'écran de fin s'affiche tout de suite. */
  matchEnded(request: MatchRequest, session: GameSession, staged?: boolean): void;
  showPause(): void;
  error(message: string): void;
  /** Habillage d'une cinématique : bandes, titre, sous-titre. `null` rend l'écran au jeu. */
  cine?(view: CineView | null): void;
}

export interface CineView {
  kind: 'opening' | 'entrance' | 'point' | 'macaw' | 'victory' | 'defeat';
  /** Hauteur des bandes noires, de 0 à 1. */
  bars: number;
  title?: string;
  subtitle?: string;
  /** Carton de présentation d'un joueur. */
  card?: { name: string; role: string; team: 0 | 1 };
  /** Une touche passe la scène. */
  skippable: boolean;
}

/** Gestes joués hors de l'échange. Réalisés par render/performance.ts. */
export type ClipName =
  | 'stand-proud' | 'walk-in' | 'salute-king' | 'stretch' | 'tie-belt' | 'stare-down'
  | 'cheer-arms' | 'cheer-chest' | 'cheer-jump' | 'cheer-run' | 'cheer-kneel' | 'embrace' | 'lift-mate' | 'dance' | 'point-at-macaw'
  | 'dejected' | 'hands-on-knees' | 'kneel-defeat' | 'console' | 'respect';
export interface PerformOptions {
  /** Position et cap voulus dans le monde ; absents : sur place. */
  x?: number; z?: number; yaw?: number;
  /** Point regardé par la tête. */
  lookAt?: { x: number; y: number; z: number };
  /** Partenaire d'un geste à deux. */
  partner?: number;
  loop?: boolean; speed?: number;
}

/** Réglages d'image momentanés, lus par `Stage.look`. */
export interface StageLook { focus?: number; blur?: number; exposure?: number; fade?: number; /** Gros plan de l'accueil : contours et flou lissés dans le temps. */ portrait?: boolean }

/** Réalisé par packages/client/src/ui/controls.ts : `export function createControls(canvas: HTMLElement, settings: Settings): Controls` */
export interface Controls {
  /** Cap de la caméra et de la visée (radians, 0 = nord). Le rendu le lit, `reset` le fixe. */
  readonly yaw: number;
  readonly device: 'keyboard' | 'gamepad';
  enabled: boolean;
  /** Une fois par image, avant la simulation. */
  poll(dt: number): void;
  /** Remplit la commande du pas courant. Les déplacements sont déjà tournés selon `yaw`. */
  read(out: PlayerInput): void;
  reset(yaw: number): void;
  /** Ramène la vue vers ce cap en douceur ; le moindre geste du joueur l'interrompt. */
  recentre(yaw: number): void;
  rumble(strength: number, ms: number): void;
  onPause: (() => void) | null;
}

/** Réalisé par packages/client/src/audio/index.ts : `export function createAudio(settings: Settings): AudioEngine` */
export interface AudioEngine {
  /** À appeler sur un geste de l'utilisateur. */
  unlock(): void;
  settingsChanged(): void;
  setScene(scene: 'menu' | 'match', venue: Venue, ambience: Ambience): void;
  events(events: readonly MatchEvent[], session: GameSession): void;
  /** `tension` de 0 à 1 règle la foule et les tambours. */
  frame(dt: number, session: GameSession | null, tension: number, listener: { x: number; y: number; z: number; yaw: number }): void;
  ui(sound: 'hover' | 'click' | 'back' | 'win' | 'lose'): void;
  /** Accent sonore d'une cinématique. */
  cue?(sound: CueSound): void;
}
export type CueSound = 'trumpets' | 'drum' | 'cheer' | 'gasp' | 'wind';

export type QualityPreset = 'low' | 'medium' | 'high';
/** 'full' tout ; 'short' entrées et fins brèves, rien pendant l'échange de points ; 'off' aucune scène. */
export type CinematicsMode = 'full' | 'short' | 'off';
export type ActionName = 'up' | 'down' | 'left' | 'right' | 'strike' | 'lob' | 'drop' | 'dive' | 'sprint' | 'call' | 'pause';

export interface Settings {
  language: 'fr' | 'en';
  quality: QualityPreset;
  dynamicResolution: boolean;
  /** 'auto' essaie WebGPU puis WebGL 2. */
  renderer: 'auto' | 'webgl';
  wideCamera: boolean;
  cameraShake: number;
  cinematics: CinematicsMode;
  landingMarker: 'full' | 'discreet' | 'off';
  ballOutline: boolean;
  teamPatterns: boolean;
  textScale: number;
  subtitles: boolean;
  gameSpeed: number;
  placementAssist: number;
  mouseSensitivity: number;
  volume: { master: number; effects: number; crowd: number; music: number };
  /** KeyboardEvent.code ou 'Mouse0', 'Mouse1', 'Mouse2'. */
  keys: Record<ActionName, string[]>;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'fr', quality: 'high', dynamicResolution: true, renderer: 'auto', wideCamera: false, cameraShake: 1, cinematics: 'full',
  landingMarker: 'full', ballOutline: false, teamPatterns: true, textScale: 1, subtitles: true, gameSpeed: 1,
  placementAssist: 1, mouseSensitivity: 1, volume: { master: 0.8, effects: 1, crowd: 0.8, music: 0.6 },
  keys: {
    up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    strike: ['Mouse0'], lob: ['Mouse2', 'KeyR'], drop: ['KeyF', 'KeyC'], dive: ['Space'], sprint: ['ShiftLeft', 'ShiftRight'], call: ['KeyE'], pause: ['Escape'],
  },
};
