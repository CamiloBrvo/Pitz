import type * as THREE from 'three/webgpu';
import { COURT, DT, PHYSICS, RULES, SLOPE_X, WALL_Y, type Match } from '@pitz/game-core';
import { carry } from './performance.ts';

/** Ce que la remise demande à un corps. */
export interface Porter {
  readonly root: THREE.Object3D;
  /** Tenu par une cinématique ou par un geste à deux. */
  readonly tied: boolean;
  /** Court vers la balle. */
  fetch(x: number, z: number): void;
  /** Se baisse maintenant ; temps écoulé depuis, en secondes, ou -1. */
  stoop(): void; readonly stooped: number;
  /** Fin de la corvée. */
  free(): void;
  /** La balle vient vers lui : temps restant, ou -1. */
  await(left: number): void;
  /** Il a la balle en mains. */
  has: boolean;
  /** Centre de la balle entre ses deux mains, dans le monde. */
  palms(out: THREE.Vector3): THREE.Vector3;
}

/** Instants du ramassage : mains sur la balle, puis lâcher. */
export const GRAB = 0.26; export const LET = 0.7;
export const PAUSE = Math.round((RULES.pauseAfterPointMs / 1000) / DT); const MAX = PAUSE + 4; const R = PHYSICS.ball.radius;
/** Arrivée de la balle dans les mains, en secondes après la remise en jeu : avant que le lancer soit permis, et avant que les bots lancent. */
const MINE = 0.4; const THEIRS = 0.95;
/** Une balle ramassée sur le terrain a droit à un peu plus : on la voit arriver. */
const GRACE = 0.6;
/** Durée du vol depuis le haut des banquettes, et vitesse de course du porteur. */
const LOB = 0.95; const RUN = 6;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Joueur au service après le point : même règle que `match.ts`, connue dès le début de la pause. */
export const nextServer = (m: Match): number => { const s = m.state; const n = m.playersPerTeam; return s.phase === 'serve' ? s.server : s.serving * n + (s.serveCount[s.serving] % n); };

/**
 * Remise de la balle entre deux échanges, affichage seul. Un joueur libre va la chercher, la ramasse et la lance au serveur, ou la
 * rapporte si c'est lui qui sert. Sortie du terrain ou hors d'atteinte, elle revient du haut des banquettes, lancée par le public.
 * Le joueur local n'y va que s'il ne touche à rien, en dernier recours ; la première touche le libère. Un lancer impatient passe avant tout :
 * la balle rejoint alors celle de la partie en un instant.
 */
export class Handover {
  /** 0 rien, 1 libre, 2 dans les mains du porteur, 3 en vol, 4 rendue. */
  stage = 0;
  /** Provenance de la dernière remise, pour les mesures : porteur, ou -1 depuis les banquettes. */
  from = -2;
  /** Course de la balle pendant la pause, pas par pas. */
  readonly #at = new Float32Array(MAX * 3); #n = 0; #t = 0; #roll = 0; #slow = false;
  #who = -1; #held = 0; #fly = 0; #span = 1; #x = 0; #y = 0; #z = 0; #tick = -1; #turn = 0; #rush = 0; #ox = 0; #oy = 0; #oz = 0; #lx = 0; #ly = 0; #lz = 0;

  /** Un point vient d'être marqué. */
  begin(m: Match, list: readonly Porter[]): void { this.end(list); if (m.config.endless) return; this.stage = 1; this.#n = 0; this.#t = 0; this.#who = -1; this.#slow = false; this.from = -2; this.#tick = m.state.phaseTick; this.#turn++; }
  end(list: readonly Porter[]): void { if (!this.stage) return; this.stage = 0; for (const a of list) { a.free(); a.await(-1); a.has = false; } }
  /** Après chaque pas simulé. */
  note(m: Match): void { const s = m.state; if (!this.stage || s.phase !== 'pause' || this.#n >= MAX) return; const j = this.#n++ * 3; this.#at[j] = s.ball.x; this.#at[j + 1] = s.ball.y; this.#at[j + 2] = s.ball.z; }

  /** Avant la pose des corps : qui va où. La balle affichée quitte celle de la simulation dès que quelqu'un s'en occupe. */
  before(m: Match, list: readonly Porter[], alpha: number, dt: number, ball: THREE.Vector3): void {
    const s = m.state; if (!this.stage) { if (this.#rush > 0) { const e = ease((this.#rush = Math.max(0, this.#rush - dt / 0.22))); ball.x += this.#ox * e; ball.y += this.#oy * e; ball.z += this.#oz * e; carry.on = true; carry.x = ball.x; carry.y = ball.y; carry.z = ball.z; } return; }
    const serving = s.phase === 'serve' && !s.tossed; if (!(s.phase === 'pause' && s.phaseTick === this.#tick) && !serving) { if (s.phase === 'serve' && this.stage > 1 && this.stage < 4) { this.#rush = 1; this.#ox = this.#lx - ball.x; this.#oy = this.#ly - ball.y; this.#oz = this.#lz - ball.z; } this.end(list); if (this.#rush > 0) this.before(m, list, alpha, dt, ball); return; }
    // Temps avant la remise en jeu, négatif ensuite.
    const left = (serving ? s.phaseTick - s.tick - alpha : PAUSE - (s.tick - s.phaseTick) - alpha) * DT; const id = nextServer(m); const to = list[id]; const due = id === carry.me ? -MINE : -THEIRS;
    if (this.stage === 1) {
      // Une fois ralentie, la balle garde son retard, même si le porteur renonce.
      if (this.#slow) this.#follow(alpha, dt, ball);
      if (this.#who < 0 && !serving && s.tick - s.phaseTick > 16) this.#pick(m, list, id, left, due, ball);
      if (this.#who >= 0) {
        if (!this.#slow) { this.#slow = true; this.#follow(alpha, dt, ball); } const f = list[this.#who]; const self = this.#who === id; const r = f.root.position; const late = f.stooped < 0 && left < due - (self ? 0 : id === carry.me ? GRACE + 0.3 : GRACE) + (self ? 0.1 : LET + this.#time(ball, to));
        if (f.tied || late) { f.free(); this.#who = -1; }
        else { f.fetch(ball.x, ball.z); if (f.stooped < 0 && ball.y < 0.95 && Math.hypot(ball.x - r.x, ball.z - r.z) < 0.62) f.stoop(); if (f.stooped >= GRAB) { this.stage = 2; this.#held = 0; this.#x = ball.x; this.#y = ball.y; this.#z = ball.z; } }
      }
      // Personne n'y arrivera à temps : une balle descend des banquettes.
      if (this.stage === 1 && this.#who < 0 && left <= due + LOB) { this.from = -1; this.#launch((this.#turn % 2 ? 1 : -1) * (SLOPE_X + 0.55), WALL_Y + 1.35, (s.serving === 0 ? 0.5 : -0.5) * COURT.serveZ, Math.max(0.35, left - due)); }
    }
    if (this.stage === 3) { this.#fly += dt; to.await(Math.max(0, this.#span - this.#fly)); }
  }

  /** Après la pose des corps : la balle rejoint les mains, ou vole vers celles du serveur. */
  after(m: Match, list: readonly Porter[], dt: number, ball: THREE.Vector3): void {
    if (this.stage === 2) {
      const f = list[this.#who]; const id = nextServer(m); f.palms(ball); this.#held += dt; const e = ease(this.#held / 0.12); this.#show(ball, e);
      if (f.stooped < (this.#who === id ? 0.62 : LET)) return; this.from = this.#who; f.free(); if (this.#who === id) { f.has = true; this.stage = 4; } else this.#launch(ball.x, ball.y, ball.z, this.#time(ball, list[id]));
    } else if (this.stage === 3) {
      const to = list[nextServer(m)]; const u = Math.min(1, this.#fly / this.#span); to.palms(ball); this.#show(ball, u, ((PHYSICS.gravity * this.#span * this.#span) / 2) * u * (1 - u)); if (u >= 1) { this.stage = 4; to.await(-1); to.has = true; }
    }
  }
  #show(b: THREE.Vector3, k: number, up = 0): void { b.set(this.#x + (b.x - this.#x) * k, Math.max(R, this.#y + (b.y - this.#y) * k + up), this.#z + (b.z - this.#z) * k); carry.on = true; carry.x = this.#lx = b.x; carry.y = this.#ly = b.y; carry.z = this.#lz = b.z; }
  #launch(x: number, y: number, z: number, span: number): void { this.#x = x; this.#y = y; this.#z = z; this.#span = span; this.#fly = 0; this.stage = 3; }
  #time(b: Readonly<{ x: number; z: number }>, to: Porter): number { return clamp(Math.hypot(b.x - to.root.position.x, b.z - to.root.position.z) / 12, 0.45, 1.05); }

  /** La balle convoitée finit de rouler sur la même course, de plus en plus lentement ; en l'air, elle garde son allure. */
  #follow(alpha: number, dt: number, out: THREE.Vector3): void {
    const a = this.#at; const end = this.#n - 1; let i = Math.min(end - 1, Math.floor(this.#t)) * 3; const roll = a[i + 1] < 0.45 && Math.abs(a[i + 4] - a[i + 1]) < 0.012; this.#roll = roll ? this.#roll + dt : this.#roll; this.#t = Math.min(end - 1 + alpha, this.#t + (dt / DT) * (roll ? Math.exp(-1.5 * this.#roll) : 1));
    i = Math.min(end - 1, Math.floor(this.#t)) * 3; const k = Math.min(1, this.#t - i / 3); out.set(a[i] + (a[i + 3] - a[i]) * k, a[i + 1] + (a[i + 4] - a[i + 1]) * k, a[i + 2] + (a[i + 5] - a[i + 2]) * k); this.#x = out.x; this.#y = out.y; this.#z = out.z; this.#show(out, 0);
  }

  /** Le plus proche qui a le temps, d'abord dans l'équipe qui sert : l'autre fête son point. */
  #pick(m: Match, list: readonly Porter[], server: number, left: number, due: number, ball: THREE.Vector3): void {
    if (this.#n < 10) return; due -= server === carry.me ? GRACE : 0; const a = this.#at; const e = (this.#n - 1) * 3; const v = 0.6 / (6 * DT); const x = ball.x + (a[e] - a[e - 18]) * v; const z = ball.z + (a[e + 2] - a[e - 16]) * v;
    if (Math.abs(z) > 18.8 || Math.abs(x) > (Math.abs(z) > 14 ? 6.2 : 3.4) || ball.y > 2.4) return; let best = 1e9;
    for (let i = 0; i < list.length; i++) {
      const p = list[i]; if (p.tied) continue; const r = p.root.position; const run = Math.max(0, Math.hypot(x - r.x, z - r.z) - 0.45) / RUN + 0.35; const back = i === server ? 0.5 + Math.max(0, Math.hypot(x, z - (m.state.serving === 0 ? 1 : -1) * COURT.serveZ) - 1) / 6.6 : LET + this.#time(ball, list[server]);
      if (run + back > left - due) continue; const cost = run + (m.state.players[i].team === m.state.serving ? 0 : 0.7) + (i === server ? back * 0.4 : 0) + (i === carry.me ? 1.2 : 0); if (cost < best) { best = cost; this.#who = i; }
    }
    if (this.#who >= 0 && !this.#slow) { this.#roll = 0; this.#t = this.#n - 2; }
  }
}
