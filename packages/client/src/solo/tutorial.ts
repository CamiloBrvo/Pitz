/**
 * Didacticiel en sept étapes (PROMPT §10), sur un match en duel sans fin.
 *
 * Branchement par l'application :
 *   const tuto = new Tutorial(() => controls.device);
 *   const match = new Match(Tutorial.config(), seed);
 *   tuto.start(match);
 *   à chaque pas :  tuto.beforeStep(match);
 *                   match.step([commandeDuJoueur, tuto.think(match)]);   // `think` a la forme de Bot.think
 *                   tuto.afterEvents(match.events, match);
 *   à chaque image : session.timeScale = tuto.timeScale * settings.gameSpeed;
 *                    marqueur au sol sur `tuto.target` s'il n'est pas nul ; aide renforcée si `tuto.help()`.
 *   quand tuto.done : ui.matchEnded({ kind: 'tutorial' }, session) puis tuto.dispose().
 *
 * L'interface affiche seule la consigne grâce à `activeTutorial()`. Elle appelle `skip()` et `restart()`.
 * Le joueur est l'équipe 0 (sud), le maître l'équipe 1. Aucun Math.random : tout est rejouable.
 */
import { BACK_Z, Bot, MACAWS, PHYSICS, yawTo } from '@pitz/game-core';
import type { Match, MatchConfig, MatchEvent, PlayerInput, Vec3 } from '@pitz/game-core';
import type { Controls } from '../app/contracts.ts';
import { t, type Key } from '../ui/i18n/index.ts';

export const TUTORIAL_STEPS = 7;
export interface TutorialProgress { step: number; done: boolean }

type StepId = 'move' | 'strike' | 'shots' | 'dive' | 'slope' | 'score' | 'match';
const STEPS: readonly StepId[] = ['move', 'strike', 'shots', 'dive', 'slope', 'score', 'match'];
/** Moments d'un exercice : attendre avant l'envoi, balle en jeu, bilan. */
type Stage = 'wait' | 'live' | 'after';

const KEY = 'pitz.tutorial';
/** À augmenter quand l'ordre des leçons change. */
const VERSION = 2;
const R = PHYSICS.ball.radius;
const G = PHYSICS.gravity;
const SPOTS: readonly (readonly [number, number])[] = [[2, 7], [-2.2, 4.5], [0.5, 9]];
const FEED_FROM_Z = -5;
const MINI_POINTS = 3;
const secs = (s: number): number => Math.round(s * PHYSICS.tickRate);
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export function tutorialProgress(): TutorialProgress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<TutorialProgress> & { v?: number };
    // Déjà fini : on ne le reprend pas au milieu, il repart de zéro.
    // Une progression d'avant la leçon des trois frappes reprend à cette leçon, au plus loin.
    const at = clamp(Math.floor(Number(p.step) || 0), 0, STEPS.length - 1);
    return { step: p.done === true ? 0 : p.v === VERSION ? at : Math.min(at, STEPS.indexOf('shots')), done: p.done === true };
  } catch { return { step: 0, done: false }; }
}
function save(p: TutorialProgress): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...p, v: VERSION })); } catch { /* sans stockage, on rejouera du début */ }
}
/** Pour « Rejouer » : reprend à l'étape 1 sans oublier que le didacticiel a déjà été fini. */
export function resetTutorial(): void { save({ step: 0, done: tutorialProgress().done }); }

let active: Tutorial | null = null;
export const activeTutorial = (): Tutorial | null => active;

export class Tutorial {
  readonly #device: () => Controls['device'];
  readonly #foe: PlayerInput = { tick: 0, moveX: 0, moveZ: 0, aimYaw: Math.PI, strike: false, dive: false, sprint: false, callBall: false, shot: 'flat' as const };
  readonly #target: Vec3 = { x: 0, y: 0, z: 0 };
  #match: Match | null = null;
  #bot: Bot | null = null;
  #index: number;
  #stage: Stage = 'wait';
  #since = 0;
  #count = 0;
  #fails = 0;
  #feeds = 0;
  #result: Key | null = null;
  #flat = true; #struck = false; #slope = false; #ok = false; #macawTry = false; #lastBounceZ = 0;
  #showTarget = false;
  /** Étape « marquer » : 0 le fond, 1 l'ara. */
  #part = 0;
  done = false;
  /** Vrai si l'étape vient d'être franchie, le temps d'un message. */
  praised = false;

  constructor(device: () => Controls['device'], fromStep = tutorialProgress().step) {
    this.#device = device;
    this.#index = clamp(fromStep, 0, STEPS.length - 1);
    active = this;
  }

  static config(): MatchConfig { return { mode: 'duel', endless: true, firstServe: 0, windowScale: [1.3, 1], assistScale: [1, 1] }; }

  /** Étape en cours, de 1 à 7. */
  get step(): number { return this.#index + 1; }
  get stepId(): StepId { return STEPS[this.#index]; }
  /** Avancement dans l'étape, pour les points de l'interface. */
  get count(): number { return this.#count; }
  get goal(): number { return this.stepId === 'move' || this.stepId === 'strike' ? 3 : this.stepId === 'score' || this.stepId === 'shots' ? 2 : 1; }
  /** Vrai après trois échecs : marqueurs plus visibles et fenêtre de frappe élargie. */
  help(): boolean { return this.#fails >= 3; }
  /** Endroit à montrer au sol ou dans le décor, ou null. */
  get target(): Readonly<Vec3> | null { return this.#showTarget ? this.#target : null; }

  get timeScale(): number {
    if (this.stepId === 'strike' && this.#stage !== 'wait') return this.help() ? 0.6 : [0.6, 0.8, 1][Math.min(2, this.#count)];
    if (this.stepId === 'shots' && this.#stage !== 'wait') return this.help() ? 0.6 : 0.8;
    if (this.stepId === 'dive' && this.#stage === 'live') return this.help() ? 0.5 : 0.75;
    return 1;
  }

  start(match: Match): void { this.#match = match; this.#enter(match); }

  /** Passe à l'étape suivante, ou termine à la dernière. Passer n’est pas réussir : la consigne suit aussitôt, sans « Bien ». */
  skip(): void { if (this.#match) { this.#next(this.#match); this.praised = false; } }
  restart(): void {
    this.#index = 0; this.done = false;
    if (this.#match) { save({ step: 0, done: tutorialProgress().done }); this.#enter(this.#match); }
  }
  dispose(): void { if (active === this) active = null; this.#match = null; }

  /** Une phrase au plus, adaptée à l'appareil. */
  text(): string {
    if (this.#result) return t(this.#result);
    const d = this.#device();
    const s = this.stepId;
    if (s === 'move') return t(`tuto.move.${d}`);
    if (s === 'strike') return t(this.help() ? 'tuto.strike.help' : `tuto.strike.${d}`);
    if (s === 'shots') return t(`tuto.${this.#count === 0 ? 'high' : 'soft'}.${d}`);
    if (s === 'dive') return t(this.help() ? 'tuto.dive.help' : `tuto.dive.${d}`);
    if (s === 'slope') return t(this.help() ? 'tuto.slope.help' : 'tuto.slope');
    if (s === 'score') return t(this.#part === 0 ? 'tuto.back' : 'tuto.macaw');
    return t('tuto.match');
  }

  // --- Avant le pas ---------------------------------------------------------

  beforeStep(match: Match): void {
    if (this.done) return;
    const s = match.state; const me = s.players[0]; const age = s.tick - this.#since;
    if (this.stepId === 'move') { this.#holdBall(match); return; }
    if (this.stepId === 'match') return;
    if (this.#stage === 'wait' && age >= secs(1.1)) this.#feed(match);
    else if (this.#stage === 'after' && age >= secs(1.5)) {
      if (this.#ok && this.#count >= this.goal) { this.#next(match); return; }
      this.#result = null; this.#stage = 'wait'; this.#since = s.tick; this.#ok = false;
    }
    if (this.#stage === 'wait') {
      // La balle attend dans les mains du maître.
      const m = s.players[1];
      match.setRally({ x: m.x, y: 1.1, z: m.z + 0.45 }, 1);
    }
    this.#aimTarget(match, me.x);
  }

  #holdBall(match: Match): void {
    const [x, z] = SPOTS[Math.min(this.#count, SPOTS.length - 1)];
    // Juste au-dessus du sol, pour ne pas déclencher de faux rebonds.
    match.setRally({ x, y: R + 0.035, z }, null);
    this.#show(x, 0, z);
  }

  /** Le maître envoie une balle qui rebondit puis monte à hauteur de hanche, là où se trouve le joueur. */
  #feed(match: Match): void {
    const me = match.state.players[0]; const master = match.state.players[1];
    const low = this.stepId === 'dive';
    const side = this.#feeds++ % 2 ? -1 : 1;
    // Large : « ne bouge pas » doit rester vrai où que le joueur se soit arrêté dans l'allée.
    const px = clamp(me.x, -2.8, 2.8); const pz = clamp(me.z, 4, 13.5);
    let tx = px + 0.38 * side;
    if (low) { const s = px > 0.3 ? -1 : px < -0.3 ? 1 : side; tx = clamp(px + s * (this.help() ? 2 : 2.6), -3, 3); }
    const x0 = master.x; const z0 = master.z + 0.45; const y0 = 1.1;
    const vy = low ? 3.4 : 4.1;
    const fall = (vy + Math.sqrt(vy * vy + 2 * G * (y0 - R))) / G;
    const up = Math.sqrt(vy * vy + 2 * G * (y0 - R)) * PHYSICS.ball.restitution;
    const rise = up / G;
    // Après le rebond, la balle garde 5/7 de sa vitesse horizontale. Balle basse : on vise la redescente.
    const span = fall + (5 / 7) * (low ? rise * 1.55 : rise);
    match.setRally({ x: x0, y: y0, z: z0, vx: (tx - x0) / span, vy, vz: (pz + (low ? 0 : 0.1) - z0) / span }, 1);
    this.#stage = 'live'; this.#since = match.state.tick;
    this.#struck = this.#slope = this.#ok = this.#macawTry = false; this.#lastBounceZ = 0;
  }

  #aimTarget(match: Match, x: number): void {
    const id = this.stepId;
    if (id === 'slope') this.#show(x >= 0 ? 4.6 : -4.6, 1.1, 0.5);
    else if (id === 'score' && this.#part === 0) this.#show(0, 0, -BACK_Z + 4);
    else if (id === 'score') { const m = MACAWS[x >= 0 ? 4 : 1]; this.#show(m.x, m.y, m.z); }
    else if (id === 'dive' && this.#stage === 'live') this.#show(match.state.ball.x, 0, match.state.ball.z);
    else this.#showTarget = false;
  }
  #show(x: number, y: number, z: number): void { this.#target.x = x; this.#target.y = y; this.#target.z = z; this.#showTarget = true; }

  // --- Commandes du maître ----------------------------------------------------

  think(match: Match): Readonly<PlayerInput> {
    if (this.stepId === 'match' && this.#bot) return this.#bot.think(match);
    const o = this.#foe; const m = match.state.players[1];
    const dx = -m.x; const dz = FEED_FROM_Z - 0.45 - m.z; const d = Math.hypot(dx, dz);
    const k = d < 0.05 ? 0 : Math.min(1, d / 0.4) / d;
    o.tick = match.state.tick; o.moveX = dx * k; o.moveZ = dz * k; o.aimYaw = Math.PI;
    return o;
  }

  // --- Après le pas ---------------------------------------------------------

  afterEvents(events: readonly MatchEvent[], match: Match): void {
    if (this.done) return;
    const s = match.state; const me = s.players[0]; const id = this.stepId;
    if (this.praised && s.tick - this.#since > secs(1.6)) this.praised = false;

    if (id === 'move') {
      const [x, z] = SPOTS[Math.min(this.#count, SPOTS.length - 1)];
      if (Math.hypot(me.x - x, me.z - z) < 0.95 && ++this.#count >= this.goal) this.#next(match);
      return;
    }
    if (id === 'match') {
      for (const e of events) if (e.type === 'point') this.#count = Math.max(s.score[0], s.score[1]);
      if ((s.score[0] >= MINI_POINTS || s.score[1] >= MINI_POINTS) && s.phase === 'pause' && s.tick - s.phaseTick > secs(1.8)) this.#next(match);
      return;
    }
    if (this.#stage !== 'live') return;

    for (const e of events) {
      if (e.type === 'strike' && e.player === 0) {
        this.#struck = true; this.#macawTry = e.atMacaw; this.#flat = e.shot === 'flat';
        if (id === 'dive' && e.kind === 'dive') this.#succeed(match);
        else if (id === 'shots' && e.kind === 'dive') this.#fail(match);
        else if (id === 'shots') { if (e.shot === (this.#count === 0 ? 'high' : 'soft')) this.#succeed(match, this.#count === 0 ? 'tuto.res.high' : 'tuto.res.soft'); else this.#fail(match, 'tuto.res.button'); }
      } else if (e.type === 'surface' && this.#struck && e.what === 'slope') this.#slope = true;
      else if (e.type === 'bounce') this.#lastBounceZ = e.z;
      else if (e.type === 'point' && this.#stage === 'live') this.#point(e, match);
      if (this.#stage !== 'live') return;
    }
    const over = this.#struck && s.phase === 'rally' && s.ball.z < -1;
    if (id === 'strike' && over) this.#succeed(match);
    else if (id === 'slope' && over && this.#slope) this.#succeed(match);
    else if (s.tick - this.#since > secs(7)) this.#fail(match);
  }

  #point(e: Extract<MatchEvent, { type: 'point' }>, match: Match): void {
    const won = e.team === 0 && this.#struck;
    if (this.stepId === 'slope' && won && this.#slope) this.#succeed(match);
    else if (this.stepId === 'score' && this.#part === 0) {
      if (won && (e.reason === 'backLine' || e.reason === 'macaw' || this.#lastBounceZ < -11)) this.#succeed(match);
      else this.#fail(match, won ? 'tuto.res.short' : undefined);
    } else if (this.stepId === 'score') {
      // L'ara reste un exploit : trois essais suffisent pour continuer.
      if (e.reason === 'macaw' && won) this.#succeed(match, 'tuto.res.macaw');
      else if (this.#fails >= 2 && this.#struck) this.#succeed(match, 'tuto.res.later');
      else this.#fail(match, !this.#struck || this.#macawTry ? undefined : this.#flat ? 'tuto.res.charge' : `tuto.res.flat.${this.#device()}`);
    } else this.#fail(match);
  }

  #succeed(match: Match, message: Key = 'tuto.res.good'): void {
    this.#ok = true; this.#count++; this.#result = message; this.praised = true;
    if (this.stepId === 'score' && this.#part === 0) { this.#part = 1; this.#fails = 0; this.#widen(match); }
    this.#stage = 'after'; this.#since = match.state.tick;
  }
  #fail(match: Match, message: Key = 'tuto.res.again'): void {
    this.#fails++; this.#result = message; this.#widen(match);
    this.#stage = 'after'; this.#since = match.state.tick;
  }
  #widen(match: Match): void {
    const w = match.config.windowScale; const a = match.config.assistScale;
    if (w) w[0] = this.#fails >= 6 ? 2.6 : this.#fails >= 3 ? 2 : 1.3;
    if (a) a[0] = this.#fails >= 3 ? 1.6 : 1;
  }

  // --- Enchaînement -----------------------------------------------------------

  #next(match: Match): void {
    if (this.#index >= STEPS.length - 1) {
      this.done = true; this.#showTarget = false; save({ step: 0, done: true });
      return;
    }
    this.#index++;
    save({ step: this.#index, done: tutorialProgress().done });
    this.#enter(match);
    this.praised = true;
  }

  #enter(match: Match): void {
    const s = match.state;
    this.#stage = 'wait'; this.#since = s.tick; this.#count = 0; this.#fails = 0; this.#part = 0;
    this.#result = null; this.#ok = this.#struck = this.#slope = false; this.#showTarget = false;
    this.#widen(match);
    if (this.stepId !== 'match') { this.#bot = null; return; }
    this.#bot = new Bot(1, 'villager', 755);
    s.score[0] = s.score[1] = 0; s.serving = 0;
    // Fin de pause immédiate : le cœur place lui-même les joueurs et la balle pour le service.
    s.phase = 'pause'; s.phaseTick = s.tick - secs(10);
  }
}

/** Cap conseillé vers la cible depuis un joueur, pour une flèche d'aide. */
export const yawToTarget = (from: { x: number; z: number }, to: { x: number; z: number }): number => yawTo(to.x - from.x, to.z - from.z);
