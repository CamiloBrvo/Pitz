import { FrameClock } from './frame-clock.ts';
import * as THREE from 'three/webgpu';
import { MACAWS, SLOPE_X, WALL_Y, sideOf, type MatchEvent, type PlayerInput } from '@pitz/game-core';
import { Actors, greyBodies, type BodyFactory } from '../render/actors.ts';
import { audience } from '../render/audience.ts';
import { King } from '../render/king.ts';
import { Crowd, placeholderCrowd, type CrowdModel } from '../render/crowd.ts';
import { loadBodies, loadCrowd, type Bodies, type BodyId } from '../render/characters.ts';
import { Effects } from '../render/effects.ts';
import { FollowCamera } from '../render/follow-camera.ts';
import { Scenery } from '../render/scenery.ts';
import { Stage } from '../render/stage.ts';
import { pulse } from '../audio/drums.ts';
import type { Ambience, AppApi, AudioEngine, Controls, GameSession, HudHints, MatchRequest, Settings, StageLook, Ui, Venue } from './contracts.ts';
import { t } from '../ui/i18n/index.ts';
import { Tutorial } from '../solo/tutorial.ts';
import { LocalSession } from './local-session.ts';
import type { Puppets } from '../cine/puppets.ts';
import { CINE, Cinema, THRONE, type Host } from '../cine/cinema.ts';

/** ?auto=1 : un bot joue à la place de l'humain. */
const AUTO = new URLSearchParams(location.search).has('auto');

export interface Parts { ui: Ui | null; controls: Controls | null; audio: AudioEngine | null }

export class App implements AppApi, Host {
  session: GameSession | null = null;
  readonly settings: Settings;
  readonly follow = new FollowCamera();
  readonly scenery = new Scenery();
  readonly parts: Parts = { ui: null, controls: null, audio: null };
  stage!: Stage;
  bodies: BodyFactory = greyBodies;
  request: MatchRequest | null = null;
  #actors: Actors | null = null;
  readonly cinema: Cinema;
  /** Faux tant que le décor et les corps d'une partie se chargent : rien n'avance en local et l'écran montre le chargement. */
  #ready = false;
  /** Lieu voulu, connu dès la demande : un réglage changé pendant un chargement ne ramène pas l'ancien. */
  #want: Venue = 'copan'; #bodyKey = ''; #last0 = ''; readonly #gaze = new THREE.Vector3(); readonly #seen = new THREE.Vector3();
  #tuto: Tutorial | null = null;
  crowd: Crowd | null = null; #crowdKey = '';
  crowdModels: CrowdModel[] = placeholderCrowd();
  readonly #effects = new Effects();
  readonly #ball = new THREE.Vector3(); readonly #prevBall = new THREE.Vector3(); readonly #curBall = new THREE.Vector3();
  readonly #hints: HudHints = { aimedMacaw: -1, offscreenBall: null, playerX: 0.5, playerY: 0.71, ballComing: false };
  readonly #hip = new THREE.Vector3(); readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
  readonly #listener = { x: 0, y: 1.6, z: 12, yaw: 0 };
  readonly #save: () => void;
  #venue: Venue = 'copan'; readonly #king = new THREE.Group(); #royal: King | null = null;
  #time = 0; #slowmo = 0; readonly #clock = new FrameClock(); #tension = 0; #yaw = 0; #steps = 0; #ended = false;
  readonly stats = { frame: 0, sim: 0, draw: 0 };
  readonly #read = (o: PlayerInput): void => { this.parts.controls?.read(o); };
  readonly #onEvents = (ev: readonly MatchEvent[]): void => this.#events(ev);

  constructor(settings: Settings, save: () => void) { this.settings = settings; this.#filmed = Object.create(settings) as Settings; this.#save = save; this.cinema = new Cinema(this); this.cinema.onEnd = () => { this.#go(); }; }
  get root(): THREE.Object3D { return this.stage.scene; }
  get dawn(): boolean { return this.stage.ambience === 'dawn'; }
  look(l: StageLook): void { this.stage.look?.(l); }

  async init(canvas: HTMLCanvasElement, progress: (p: number) => void): Promise<void> {
    this.stage = await Stage.create(canvas, this.follow.camera, this.settings);
    this.#king.position.set(SLOPE_X + THRONE, WALL_Y, 0); this.#king.rotation.y = -Math.PI / 2;
    this.stage.scene.add(this.#king, this.scenery.group, this.#effects.group);
    progress(0.35);
    await this.scenery.loadNear('copan', this.settings.quality);
    progress(0.7);
    await this.#dress();
    progress(0.95);
    this.#seat('copan'); await this.stage.warm().catch(() => { /* préparés à l'affichage */ });
    this.#rest = Promise.all([this.scenery.loadFar(this.settings.quality), loadCrowd().then((c) => { if (!c) return; this.crowdModels = c.models; if (c.king) { this.#king.add(c.king); this.#royal = new King(c.king); } this.reseat(); })]).catch(() => { /* le jeu se passe du lointain */ });
    addEventListener('resize', () => this.stage.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.session && !this.session.online && !this.#ended) this.pause(true); });
    this.stage.renderer.setAnimationLoop((t: number) => this.#frame(t));
  }

  /** Corps du niveau de qualité courant. Les motifs d'équipe, eux, sont lus à la création de chaque corps. */
  #dress(): Promise<void> {
    const key = this.settings.quality; if (this.#bodyKey === key) return this.#dressing; this.#bodyKey = key;
    // Gardée : un match lancé pendant le chargement attend ces corps-là au lieu de choisir dans les anciens.
    // Encore en jeu : repris tel quel, rien à recharger.
    const i = this.#old.findIndex((o) => o.key === key); const back = i < 0 ? null : this.#old.splice(i, 1)[0].b;
    return this.#dressing = (back ? Promise.resolve(back) : loadBodies(key === 'low', () => this.settings.teamPatterns)).then((made) => {
      if (this.#bodyKey !== key) { this.#retire(key, made); return this.#dressing; }
      const was = this.bodies as Partial<Bodies>; this.bodies = made ?? greyBodies; this.#retire(this.#worn, was.dispose ? was as Bodies : null); this.#worn = key;
    });
  }
  /** Anciens corps : ils rendent leur mémoire dès que plus aucun n'est dans la scène. Une partie en cours garde les siens jusqu'au bout. */
  readonly #old: { key: string; b: Bodies; idle: boolean }[] = []; #worn = ''; #broom = 0;
  #retire(key: string, b: Bodies | null): void {
    if (!b) return; this.#old.push({ key, b, idle: false }); if (this.#broom) return;
    // Deux passages à vide de suite : une préparation de programmes encore en cours a le temps de finir.
    this.#broom = window.setInterval(() => {
      for (let i = this.#old.length; i--;) { const o = this.#old[i]; if (o.b.used()) o.idle = false; else if (!o.idle) o.idle = true; else { this.#old.splice(i, 1); o.b.dispose(); } }
      if (!this.#old.length) { clearInterval(this.#broom); this.#broom = 0; }
    }, 1200);
  }
  #dressing: Promise<void> = Promise.resolve();

  /** Ville, vallée et public, chargés après l'écran d'accueil. */
  #rest: Promise<unknown> = Promise.resolve();
  /** Avant l'ouverture : tout ce qu'elle montre doit être là, sous l'écran de chargement. */
  async gather(): Promise<void> {
    this.parts.ui?.showLoading(0.9); const b = this.bodies as Partial<Bodies>; b.reset?.();
    await Promise.all([this.#rest, this.cinema.hero(), b.choose?.(1, 0, 'player_c'), b.choose?.(1, 1, 'player_d')]); await this.#gathered(8000);
  }
  /** Public et ville se construisent en arrière-plan : on les attend un peu, jamais plus de `most` millisecondes. */
  async #gathered(most: number): Promise<void> { const end = performance.now() + most; const f = this.scenery.far; while (((this.crowd && !this.crowd.society) || (f.visible && !f.children.length)) && performance.now() < end) await new Promise((ok) => { setTimeout(ok, 40); }); }
  async warm(reveal = true): Promise<void> { try { await this.stage.warm(); } catch { /* préparés à l'affichage */ } if (reveal) this.parts.ui?.hideLoading(); }

  /** Donne son corps à chaque joueur et attend qu'il soit chargé : personne n'entre avec le visage d'un autre. En ligne, on n'attend pas. */
  async #cast(request: MatchRequest): Promise<void> {
    const b = this.bodies as Partial<Bodies>; b.reset?.(); if (request.kind !== 'local' || !b.choose) return;
    const star = request.rival; const who: [0 | 1, number, BodyId][] = [[0, 0, 'player_a'], [0, 1, 'player_b'], [1, 0, 'player_c'], [1, 1, 'player_d']];
    await Promise.all(who.filter((w) => request.mode !== 'duel' || w[1] === 0).map(async ([team, i, id]) => { if (star && team === 1 && i === 0 && await b.choose!(team, i, `rival_${star}`)) return; await b.choose!(team, i, id); }));
  }

  /** Décor vivant du menu, précédé de l'ouverture au premier lancement. */
  async welcome(): Promise<void> {
    const ui = this.parts.ui; if (this.cinema.opening(CINE === 'opening')) return; ui?.showMenu();
    // Rien n'apparaît avant les vrais corps, la ville et le public : l'écran de chargement reste devant.
    await this.gather(); if (this.session) return; this.cinema.menu(0); await new Promise((ok) => { setTimeout(ok, 60); }); await this.warm();
    // Rouvert une fois visible : le premier choix ne prend le focus que s'il est à l'écran.
    if (!this.session) ui?.showMenu();
  }
  playOpening(): void { if (!this.session) this.cinema.opening(true); }

  /** Lance une partie et y provoque la scène demandée, pour la revoir ou la régler. */
  async demo(kind: string, rival: string | null, ambience: Ambience, venue: Venue, duel: boolean): Promise<void> {
    const id = rival === 'council' || rival === 'weaver' || rival === 'returned' ? rival : undefined; const foe = id ? t(`rival.${id}.name`) : t(duel ? 'name.foe' : 'name.foe1');
    const ask = (): Promise<void> => this.start({ kind: 'local', mode: duel ? 'duel' : 'quick', venue, ambience, mateLevel: 'warrior', foeLevel: 'warrior', rival: id, names: duel ? [t('name.you'), foe] : [t('name.you'), t('name.mate'), foe, t(id ? 'name.foeMate' : 'name.foe2')] });
    await ask(); if (kind === 'short') { this.#last0 = ''; await ask(); await ask(); return; } if (kind === 'entrance') return;
    setTimeout(() => {
      const m = this.session?.match; if (!m) return; const s = m.state; const lost = kind === 'defeat'; if (lost || kind === 'victory') s.score[lost ? 1 : 0] = m.pointsToWin - 1; if (kind === 'matchpoint') s.score[0] = m.pointsToWin - 2;
      if (kind === 'macaw') { const a = MACAWS[4]; m.setRally({ x: a.x - 2.2, y: a.y - 0.1, z: a.z + 0.25, vx: 9, vy: 1, vz: -0.6 }, 0); s.direct = true; s.lastTouchHip = true; s.lastTouchPlayer = 0; }
      else m.setRally({ x: 0, y: 1, z: lost ? 17 : -17, vy: 1, vz: lost ? 9 : -9 }, lost ? 1 : 0);
    }, 1200);
  }

  async start(request: MatchRequest): Promise<void> {
    this.#clear(); this.cinema.dropHero(); this.request = request; this.#ended = false; this.#ready = false;
    const session = request.kind === 'online' ? request.session : request.kind === 'tutorial' ? this.#tutorial() : new LocalSession({
      config: { mode: request.mode, ...request.config, assistScale: [this.settings.placementAssist, 1] },
      seed: (Date.now() ^ (Math.random() * 1e9)) | 0, names: request.names,
      mateLevel: request.mateLevel, foeLevel: request.foeLevel, foeStyle: request.foeStyle,
      autoplay: AUTO,
    });
    session.timeScale = this.settings.gameSpeed;
    this.session = session;
    const venue = venueOf(request); this.#want = venue; this.crowd?.hush(false);
    // Autre terrain : l'image passe devant tout de suite, le décor à moitié posé ne se voit pas.
    const ui = this.parts.ui; const late = setTimeout(() => { if (this.session === session) ui?.showLoading(0.5); }, 120); let shown = false;
    if (venue !== this.#venue && ui) { ui.showLoading(0.5); await this.#shown(); if (this.session !== session) { clearTimeout(late); return; } }
    try { await Promise.all([this.scenery.loadNear(venue, this.settings.quality), this.#dress().then(() => this.#cast(request))]); shown = true; } finally { clearTimeout(late); if (this.session === session && !shown) { this.#clear(); this.cinema.menu(); } }
    if (this.session !== session) return;
    this.#seat(venue);
    this.#actors = new Actors(session.match, this.bodies); this.stage.scene.add(this.#actors.group);
    this.cinema.dimmed(); this.stage.setAmbience(request.kind === 'tutorial' ? 'dawn' : request.ambience);
    // Les programmes graphiques se préparent sous l'écran de chargement : la première image de l'entrée est complète.
    const slow = setTimeout(() => { if (this.session === session) ui?.showLoading(0.9); }, 120); try { if (!session.online) await this.#gathered(4000); await this.stage.warm(); } catch { /* préparés à l'affichage */ } finally { clearTimeout(slow); }
    if (this.session !== session) return;
    ui?.hideLoading();
    this.#captureBall(true); this.#yaw = session.match.state.players[session.localId].team === 0 ? 0 : Math.PI;
    this.follow.reset(); this.parts.controls?.reset(this.#yaw); this.#ready = true;
    this.parts.ui?.matchStarted(request, session);
    this.parts.audio?.setScene('match', venue, this.stage.ambience);
    // Contre le même adversaire, l'entrée est brève.
    const pair = request.kind === 'local' ? `${request.rival ?? request.foeLevel}${request.mode}${request.venue}` : ''; const again = pair !== '' && pair === this.#last0; this.#last0 = pair;
    if (!this.cinema.begin(session, request, this.#actors, again)) this.#go();
  }

  /** La main passe au joueur. */
  #go(): void { if (!this.session) return; this.#captureBall(true); this.parts.controls?.reset(this.#yaw); if (this.parts.controls) this.parts.controls.enabled = !this.session.paused; }

  /** Le public dépend du lieu et de la qualité ; il n'est reconstruit que si l'un des deux change. */
  #seat(venue: Venue): void {
    const n = { low: 120, medium: 260, high: 420 }[this.settings.quality]; const key = `${venue}${n}`;
    if (key === this.#crowdKey) return; this.#crowdKey = key; this.crowd?.dispose();
    this.#venue = venue; this.crowd = new Crowd(this.crowdModels, audience(venue, this.scenery.group, n).filter((s) => s.role !== 'king' || !this.#king.children.length), { x: 0, z: 0 }); this.crowd.watch(this.#ball); this.stage.scene.add(this.crowd.group);
    this.#king.visible = venue === 'copan';
  }
  reseat(): void { this.#crowdKey = ''; this.#seat(this.#venue); }

  #tutorial(): LocalSession {
    const tuto = new Tutorial(() => this.parts.controls?.device ?? 'keyboard'); this.#tuto = tuto;
    const s = new LocalSession({ config: Tutorial.config(), seed: 7, names: ['', ''], mateLevel: 'villager', foeLevel: 'villager', foeInput: (m) => tuto.think(m) });
    s.beforeStep = (m) => tuto.beforeStep(m); tuto.start(s.match); return s;
  }

  quit(): void {
    const played = this.session !== null; this.#clear(); const away = this.#venue !== 'copan'; this.#want = 'copan'; const bare = this.cinema.missesHero || (played && this.cinema.wantsHero);
    this.cinema.menu(); this.parts.audio?.setScene('menu', 'copan', 'dawn'); this.parts.ui?.showMenu(); if (away || bare) void this.#home(away);
  }
  /** Retour au menu : l'image de chargement couvre le changement de décor et l'arrivée du héros détaillé. */
  async #home(away: boolean): Promise<void> {
    const ui = this.parts.ui; ui?.showLoading(0.5); await this.#shown(); if (this.session) return;
    try { const [star] = await Promise.all([this.cinema.hero(), away ? this.scenery.loadNear('copan', this.settings.quality) : null]); if (this.session) return; if (star && this.cinema.poster) this.cinema.menu(0); if (this.#want === 'copan') { if (away) { this.#seat('copan'); await this.#gathered(4000); } await this.stage.warm(); } } catch { /* préparés à l'affichage */ } finally { if (!this.session) ui?.hideLoading(); }
  }
  /** Laisse l'image de chargement s'afficher avant que le travail n'occupe la page ; onglet caché, on n'attend pas. */
  #shown(): Promise<void> { return Promise.race([new Promise<void>((ok) => { requestAnimationFrame(() => requestAnimationFrame(() => ok())); }), new Promise<void>((ok) => { setTimeout(ok, 120); })]); }
  pause(paused: boolean): void {
    if (!this.session) return;
    if (!this.session.online) { this.session.paused = paused; this.stage.idle = paused; }
    if (this.parts.controls) this.parts.controls.enabled = !paused && !this.cinema.holds;
  }
  settingsChanged(): void { this.#save(); this.stage.apply(this.settings); this.#refresh(); this.parts.audio?.settingsChanged(); if (this.session && !this.session.online) { this.session.timeScale = this.settings.gameSpeed; const k = this.session.match.config.assistScale; if (k && !this.#tuto) k[0] = this.settings.placementAssist; } }

  /** Applique qualité et motifs : décor et public tout de suite, corps au menu tout de suite, en partie à la suivante. */
  #refresh(): void {
    const look = `${this.settings.quality}${this.settings.teamPatterns}`; const changed = look !== this.#lookKey; this.#lookKey = look;
    void this.scenery.loadNear(this.#want, this.settings.quality).then(() => { this.#seat(this.#want); });
    // Les adversaires arrivent après les deux premiers corps : sans les attendre, ils prendraient le visage du joueur.
    if (changed) void this.#dress().then(async () => { if (this.session) return; const b = this.bodies as Partial<Bodies>; await Promise.all([b.choose?.(1, 0, 'player_c'), b.choose?.(1, 1, 'player_d')]); if (this.session || b !== this.bodies) return;
      // Le héros détaillé n'existe pas en qualité basse : préparé hors champ avant de prendre sa place, démonté avant de rendre sa mémoire.
      if (this.settings.quality !== 'low') { if (await this.cinema.hero() && !this.session) { this.cinema.shelve(); await this.stage.warm().catch(() => undefined); } if (!this.session) this.cinema.recast(); } else { const h = this.cinema.stealHero(); this.cinema.recast(); h?.dispose(); } });
  }
  #lookKey = '';

  #clear(): void {
    this.stage.idle = false; this.cinema.leave();
    if (this.#actors) { this.#actors.dispose(); this.#actors = null; }
    this.#tuto?.dispose(); this.#tuto = null;
    this.session?.dispose(); this.session = null; if (this.parts.controls) this.parts.controls.enabled = false;
  }

  #captureBall(jump: boolean): void {
    const b = this.session!.match.state.ball;
    if (jump || (b.x - this.#curBall.x) ** 2 + (b.y - this.#curBall.y) ** 2 + (b.z - this.#curBall.z) ** 2 > 4) this.#prevBall.set(b.x, b.y, b.z); else this.#prevBall.copy(this.#curBall);
    this.#curBall.set(b.x, b.y, b.z);
  }

  readonly #ahead = new THREE.Vector3();
  /** Réglages d'image d'une scène : ceux du joueur, sans repère de chute. */
  readonly #filmed: Settings;
  /** Échange joué dans une cinématique : mêmes effets et mêmes sons qu'en match, sans rien compter. */
  played(ev: readonly MatchEvent[], p: Puppets): void {
    const b = p.match.state.ball; const fx = this.#effects.dust;
    for (const e of ev) if (e.type === 'bounce') fx.burst(e.x, 0.06, e.z, Math.min(22, 5 + e.speed * 1.4), 0.7 + e.speed * 0.13, 0.26); else if (e.type === 'surface') fx.burst(b.x, b.y - 0.05, b.z, e.what === 'macaw' ? 30 : Math.min(12, e.speed), e.what === 'macaw' ? 3 : 1, 0.22); else if (e.type === 'dive') { const q = p.match.state.players[e.player]; fx.burst(q.x, 0.08, q.z, 10, 1.6, 0.4); }
    this.crowd?.events(ev, p.match); this.#royal?.events(ev); this.parts.audio?.events(ev, p);
  }

  #events(ev: readonly MatchEvent[]): void {
    const s = this.session!; const m = s.match; this.#steps++;
    if (!this.cinema.puppets) this.#actors!.capture(m); this.#captureBall(false);
    const fx = this.#effects.dust; const b = m.state.ball; let over = false; const stone = ev.some((e) => e.type === 'surface' && e.what === 'macaw'); if (!stone) { this.crowd?.events(ev, m); this.#royal?.events(ev); }
    for (const e of ev) {
      const mine = 'player' in e && e.player === s.localId;
      switch (e.type) {
        case 'strike': {
          const k = e.quality === 'perfect' ? 1 : e.quality === 'good' ? 0.6 : 0.35;
          this.crowd?.hush(e.atMacaw);
          if (mine) { this.follow.push(0.35 + 0.5 * k); this.parts.controls?.rumble(0.3 + 0.7 * k, 60 + 90 * k); if (e.quality === 'perfect' && !s.online && !this.#calm.matches) this.#slowmo = 0.06; }
          break;
        }
        case 'bounce': fx.burst(e.x, 0.06, e.z, Math.min(22, 5 + e.speed * 1.4), 0.7 + e.speed * 0.13, 0.26); break;
        case 'surface': this.crowd?.hush(false); if (e.what !== 'macaw' && e.speed > 2) fx.burst(b.x, b.y - 0.05, b.z, Math.min(12, e.speed), 1, 0.22); break;
        case 'dive': { const p = m.state.players[e.player]; fx.burst(p.x, 0.08, p.z, 10, 1.6, 0.4); break; }
        case 'point': this.crowd?.hush(false); break;
        case 'serve': this.crowd?.hush(false); this.#captureBall(true); this.parts.controls?.recentre(this.#yaw); break;
        case 'over': {
          this.#ended = true; if (this.parts.controls) this.parts.controls.enabled = false; const request = this.request!; over = true;
          // Chargé pendant la scène de fin : le retour au menu n'attend plus que sa préparation.
          void this.cinema.hero();
          if (!this.cinema.finish(() => { if (this.session === s) this.parts.ui?.matchEnded(request, s, true); }, e.winner)) this.parts.ui?.matchEnded(request, s);
          break;
        }
      }
    }
    if (!over && !this.#ended) this.cinema.events(ev);
    const tuto = this.#tuto;
    if (tuto) { tuto.afterEvents(ev, m); if (tuto.done && !this.#ended) { this.#ended = true; s.paused = true; if (this.parts.controls) this.parts.controls.enabled = false; this.parts.ui?.matchEnded(this.request!, s); } }
    if (stone) {
      const kept = ev.slice(); const { x, y, z } = b;
      this.cinema.onImpact(() => { if (this.session !== s) return; fx.burst(x, y - 0.05, z, 30, 3, 0.22); this.follow.shake(0.7); this.crowd?.events(kept, m); this.#royal?.events(kept); this.parts.ui?.events(kept, s); this.parts.audio?.events(kept, s); });
    } else if (ev.length) { this.parts.ui?.events(ev, s); this.parts.audio?.events(ev, s); }
  }

  #frame(now: number): void {
    const dt = this.#clock.tick(now); this.#time += dt;
    this.stats.frame += (dt * 1000 - this.stats.frame) * 0.05;
    const s = this.session; const c = this.parts.controls; const cam = this.follow.camera; const hints = this.#hints;
    const t0 = performance.now();
    // En ligne, le serveur n'attend pas : la partie avance même pendant le chargement.
    if (s && !this.#ready && s.online) s.advance(dt, this.#read, NONE);
    const cine = this.cinema; const cast = cine.before(dt);
    if (s && this.#ready) {
      c?.poll(dt);
      if (this.#tuto) s.timeScale = this.#tuto.timeScale * this.settings.gameSpeed;
      let k = 1; if (this.#slowmo > 0) { this.#slowmo -= dt; k = 0.22; }
      if (!s.online) k = Math.min(k, cine.rate);
      // En ligne, la partie continue d'écouter le serveur sous la scène : score final, départs, revanche.
      if (!cine.holds || s.online) s.advance(dt * k, this.#read, this.#onEvents);
      if (this.session !== s) return;
      const st = s.match.state; this.#ball.lerpVectors(this.#prevBall, this.#curBall, s.alpha).add(s.ballOffset as THREE.Vector3);
      // Pendant une entrée ou une fin, les doublures donnent leur place aux corps ; la partie n'est ni lue ni modifiée.
      const d = cine.puppets; const shown = d ?? s; if (d) this.#ball.set(d.ball.x, d.ball.y, d.ball.z); else cine.replay(this.#ball);
      if (d) this.#actors!.update(d.match, 1, dt, cine.clock, this.#gaze.set(d.gaze.x, d.gaze.y, d.gaze.z)); else this.#actors!.update(s.match, s.alpha, s.paused ? 0 : dt * k, this.#time, this.#ball);
      const stage = this.#actors!.hand.stage; hints.ballComing = stage > 0 && stage < 4;
      const me = st.players[s.localId]; const root = d ? this.#seen.set(me.x, 0, me.z) : this.#actors!.list[s.localId].root.position;
      const yaw = c && !AUTO ? c.yaw : this.#yaw;
      // La caméra suit la course, pas le bassin qui va chercher la balle : le contact ne la bouscule pas.
      const a = this.#actors!.list[s.localId]; const foot = d || s.online ? root : this.#seen.set(a.px + (a.x - a.px) * s.alpha, 0, a.pz + (a.z - a.pz) * s.alpha);
      this.follow.update(dt, this.#time, foot, yaw, this.#ball, this.settings.wideCamera, this.settings.cameraShake);
      const filmed = cine.after(dt, this.#ball, s);
      hints.aimedMacaw = me.action === 'charge' && me.shot === 'flat' && me.charge > 0.55 && !this.#actors!.list[s.localId].tooHigh ? s.match.macawAimed(me, me.yaw) : -1; hints.offscreenBall = filmed ? null : this.follow.offscreen(this.#ball);
      this.#hip.copy(root).setY(root.y + 0.9).project(cam); hints.playerX = (this.#hip.x + 1) / 2; hints.playerY = (1 - this.#hip.y) / 2;
      this.#effects.update(s.paused ? 0 : dt * k, shown, this.#ball, cam, this.settings, hints.aimedMacaw >= 0 ? MACAWS[hints.aimedMacaw] : null, k);
      this.#effects.target(this.#tuto?.target ?? null, this.#tuto?.help() ?? false, this.#time);
      const near = Math.max(st.score[0], st.score[1]) >= s.match.pointsToWin - 1 || st.golden;
      const want = Math.min(1, st.rallyTouches * 0.085 + (near ? 0.35 : 0)); this.#tension += (want - this.#tension) * Math.min(1, dt * 1.6);
    } else {
      this.#effects.target(null, false, 0);
      if (cast) {
        const p = cast.p; this.#ball.set(p.ball.x, p.ball.y, p.ball.z);
        const slow = dt * p.rate; cast.actors.update(p.match, p.alpha, slow, cine.clock, p.playing ? this.#ball : this.#gaze.set(p.gaze.x, p.gaze.y, p.gaze.z));
        this.#filmed.landingMarker = 'off'; this.#effects.update(slow, p, this.#ball, cam, this.#filmed, null, p.rate);
      }
      if (!cine.after(dt, this.#ball, null)) { const a = this.#calm.matches ? 0 : this.#time * 0.03; cam.position.set(Math.sin(a) * 5, 5.2 + Math.sin(a * 1.7), 24 + Math.cos(a) * 2); cam.lookAt(0, 2.2, -4); }
    }
    this.#listener.x = cam.position.x; this.#listener.y = cam.position.y; this.#listener.z = cam.position.z; cam.getWorldDirection(this.#ahead); this.#listener.yaw = Math.atan2(this.#ahead.x, -this.#ahead.z);
    if (pulse.bpm) this.crowd?.tempo(pulse.bpm);
    // Le public se trie avec la caméra de cette image : sans cela, les gradins sont vides une image à chaque coupe.
    this.crowd?.see(cam); this.crowd?.update(dt, this.#tension); if (this.#king.visible) this.#royal?.update(dt, this.#ball, this.#tension);
    this.parts.audio?.frame(dt, this.#ready ? s : null, this.#tension, this.#listener);
    this.parts.ui?.frame(dt, this.#ready ? s : null, hints);
    const t1 = performance.now(); this.stats.sim += (t1 - t0 - this.stats.sim) * 0.05;
    this.stage.render(); this.stats.draw += (performance.now() - t1 - this.stats.draw) * 0.05;
    this.stage.adapt(dt); void sideOf;
  }
  get steps(): number { return this.#steps; }
}
/** Le didacticiel se joue au village, le jeu en ligne à Copán. */
const venueOf = (r: MatchRequest): Venue => (r.kind === 'local' ? r.venue : r.kind === 'tutorial' ? 'village' : 'copan');
const NONE = (): void => { /* rien n'est affiché */ };
