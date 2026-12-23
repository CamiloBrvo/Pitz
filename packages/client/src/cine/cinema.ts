/**
 * Chef d'orchestre des cinématiques. L'application lui dit ce qui se passe (menu, entrée, point, fin) ;
 * il choisit la scène selon les réglages, tient la caméra et rend la main. Il n'écrit jamais dans la partie en cours.
 */
import * as THREE from 'three/webgpu';
import { SLOPE_X, WALL_Y, type MatchEvent } from '@pitz/game-core';
import type { Ambience, AudioEngine, CineView, ClipName, GameSession, MatchRequest, PerformOptions, Settings, StageLook, Ui, Venue } from '../app/contracts.ts';
import { Actors, type BodyFactory } from '../render/actors.ts';
import { Crowd, type CrowdModel, type Spot } from '../render/crowd.ts';
import { loadHero, type Hero } from '../render/characters.ts';
import type { FollowCamera } from '../render/follow-camera.ts';
import { Director, type Scene } from './director.ts';
import { endingScene } from './ending.ts';
import { entranceScene } from './entrance.ts';
import { menuScene } from './menu.ts';
import { Torch } from './torch.ts';
import { macawScene, pointScene, REPLAY } from './moments.ts';
import type { Hour } from '../render/sky.ts';
import type { Subject } from './moves.ts';
import { openingScene } from './opening.ts';
import { Puppets, trackHeads, type Performer } from './puppets.ts';
import type { Set } from './set.ts';
import { Skipper } from './skip.ts';

/** Ce que l'application prête aux cinématiques. */
export interface Host {
  readonly settings: Settings;
  readonly follow: FollowCamera;
  readonly parts: { readonly ui: Ui | null; readonly audio: AudioEngine | null };
  readonly root: THREE.Object3D;
  readonly bodies: BodyFactory;
  readonly crowd: Crowd | null;
  readonly crowdModels: readonly CrowdModel[];
  look(l: StageLook): void;
  readonly dawn: boolean;
  /** Charge ce que l'ouverture montre, sous l'écran de chargement ; puis prépare la carte graphique et retire cet écran. */
  readonly stage: { readonly ambience: Ambience; setAmbience(a: Hour): void };
  gather(): Promise<void>; /** `reveal` faux : l'écran de chargement reste devant. */ warm(reveal?: boolean): Promise<void>;
  /** Effets, sons et public d'un échange joué dans une scène. */
  played(ev: readonly MatchEvent[], p: Puppets): void;
}

/** ?cine=0 coupe tout, ?cine=full force tout ; ?cine=opening, menu, entrance, short, point, matchpoint, macaw, victory ou defeat montre une scène. */
const QUERY = new URLSearchParams(location.search);
/** Place du roi au-delà du bord du talus : devant la tenture, pour que sa coiffe ne la traverse pas. */
export const THRONE = 0.6;
export const CINE = QUERY.get('cine');
/** Démonstration et mesures (?auto) : aucune scène, sauf avec ?cine=full. */
const AUTO = QUERY.has('auto') && CINE !== 'full';
/** Délai entre le point et le plan de célébration, puis marge avant la remise en jeu, en secondes. */
const LEAD = 0.55; const PLAN = 2;
const SEEN = 'pitz.opening';
const REST: StageLook = {};

export class Cinema {
  readonly director: Director;
  readonly #host: Host; readonly #skip: Skipper; readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Doublures du menu, avec leurs propres corps. */
  #cast: { p: Puppets; actors: Actors } | null = null;
  /** Torche de l'affiche du menu, allumée seulement là. */
  #torch: Torch | null = null;
  /** Doublures d'une partie : elles prêtent leurs places aux vrais corps. */
  #stand: Puppets | null = null;
  #actors: Actors | null = null; #session: GameSession | null = null; #request: MatchRequest | null = null;
  readonly #live: Subject[] = Array.from({ length: 4 }, () => ({ x: 0, y: 1.5, z: 0, yaw: 0 })); readonly #king: Subject = { x: SLOPE_X + THRONE, y: WALL_Y + 1.35, z: 0, yaw: -Math.PI / 2 }; readonly #ball: Subject = { x: 0, y: 0, z: 0, yaw: 0 };
  #next: Scene | null = null; #wait = 0; #slow = false; #warned: [boolean, boolean] = [false, false]; #used = new globalThis.Set<number>(); #dirty = false;
  #walkers: Crowd | null = null;

  constructor(host: Host) { this.#host = host; this.director = new Director(host.follow.camera); this.#skip = new Skipper(() => { this.skip(); }, () => this.#session?.paused ?? false); this.director.opened = (s) => { this.#pose(s); }; }

  get mode(): Settings['cinematics'] { return CINE === '0' || AUTO ? 'off' : CINE === 'full' ? 'full' : this.#host.settings.cinematics; }
  /** La partie attend tant que les doublures tiennent les corps, écran de fin compris : elle les ramènerait sinon à leurs places. */
  get holds(): boolean { return this.#stand !== null; }
  /** Doublures à afficher à la place de la partie, ou null. */
  get puppets(): Puppets | null { return this.#stand; }
  /** Doublures du menu, ou null pendant une partie. */
  get cast(): Puppets | null { return this.#cast?.p ?? null; }
  /** Vitesse du jeu local pendant la scène : 1, sauf au premier plan d'un ara touché. */
  get rate(): number { return this.replaying ? 0 : this.#slow && this.director.scene?.kind === 'macaw' && this.director.shot <= 0 ? 0.26 : 1; }
  get active(): boolean { return this.director.active; }

  // --- Ara touché : la balle est revue à l'approche, puis le choc a lieu à l'image -------------------
  /** Dernières places de la balle, en temps réel : x, y, z, instant. */
  readonly #track = new Float32Array(48 * 4); #mark = 0; #now = 0; #impact: (() => void) | null = null;
  get replaying(): boolean { return this.#impact !== null && this.#slow; }
  /** Place la balle affichée pendant l'approche rejouée. La partie locale attend ; elle n'est pas modifiée. */
  replay(out: THREE.Vector3): void {
    if (!this.replaying) return; const t = this.#track; const at = this.#now - 0.3 * (1 - Math.min(1, this.director.time / REPLAY));
    for (let n = 1; n < 47; n++) { const b = ((this.#mark - n + 96) % 48) * 4; const a = ((this.#mark - n + 95) % 48) * 4; if (t[a + 3] > at || t[b + 3] <= t[a + 3]) continue; const k = Math.min(1, Math.max(0, (at - t[a + 3]) / (t[b + 3] - t[a + 3]))); out.set(t[a] + (t[b] - t[a]) * k, t[a + 1] + (t[b + 1] - t[a + 1]) * k, t[a + 2] + (t[b + 2] - t[a + 2]) * k); return; }
  }
  #note(x: number, y: number, z: number): void { const i = this.#mark * 4; const t = this.#track; t[i] = x; t[i + 1] = y; t[i + 2] = z; t[i + 3] = this.#now; this.#mark = (this.#mark + 1) % 48; }
  /** Effets, sons et annonce d'un choc : tout de suite, ou à l'image du choc si l'approche est rejouée. */
  onImpact(run: () => void): void { if (this.#slow && this.#next) this.#impact = run; else run(); }
  #strike(): void { const run = this.#impact; this.#impact = null; run?.(); }

  /** Tambourinaire le plus proche de l'axe des musiciens ; sinon leur place habituelle. */
  #drummer(): Subject {
    let best: Subject = { x: -3, y: 1.5, z: 22, yaw: 0 }; let d = 1e9; const c = this.#host.crowd;
    for (const p of c?.society?.people ?? []) { const k = Math.abs(p.x + 3.4); if (p.seat.role === 'musician' && p.cast.tracks.drum && k < d) { d = k; best = { x: p.x, y: p.y + 1.5, z: p.z, yaw: 0 }; } }
    return best;
  }

  // --- Menu et ouverture ---------------------------------------------------

  /** L'affiche du menu est à l'image, et non l'ouverture qui partage son plateau. */
  get poster(): boolean { return this.#affiche !== null && this.director.scene === this.#affiche; }
  #affiche: Scene | null = null;
  /** Héros détaillé de l'affiche, sauf en qualité basse. `#shelf` le garde hors champ pendant l'ouverture : préparé d'avance, il est là dès la première image du menu. */
  #hero: Hero | null = null; #asked: Promise<boolean> | null = null; #absent = false; readonly #shelf = new THREE.Group();
  /** Vrai si l'affiche devrait montrer le héros mais qu'il reste à charger. */
  get wantsHero(): boolean { return this.#host.settings.quality !== 'low' && !this.#absent; }
  get missesHero(): boolean { return this.#host.settings.quality !== 'low' && !this.#hero && !this.#absent; }
  /** Charge le héros. Vrai s'il est prêt. Le menu déjà affiché ne change pas : l'appelant rappelle `menu` sous l'image de chargement. */
  hero(): Promise<boolean> {
    if (this.#hero || this.#absent || this.#host.settings.quality === 'low') return Promise.resolve(this.#hero !== null);
    if (this.#asked) return this.#asked;
    const mine: Promise<boolean> = loadHero().catch(() => null).then((h) => { if (this.#asked !== mine) { h?.dispose(); return false; } this.#asked = null; this.#hero = h; this.#absent = !h; return h !== null; }); return this.#asked = mine;
  }
  /** Une partie commence, ou la qualité baisse : le héros rend sa mémoire. À appeler quand le menu est démonté. */
  dropHero(): void { this.stealHero()?.dispose(); }
  /** Retire le héros sans le détruire : à libérer une fois le menu refait. */
  stealHero(): Hero | null { const h = this.#hero; this.#asked = null; this.#hero = null; this.#clearShelf(); return h; }
  #clearShelf(): void { this.#shelf.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) s.skeleton.dispose(); }); this.#shelf.clear(); this.#shelf.removeFromParent(); }
  /** Pose le héros hors champ, pour que la prochaine préparation compte aussi ses matières. */
  shelve(): void { if (!this.#hero || this.#shelf.children.length) return; this.#shelf.visible = false; this.#shelf.add(this.#hero.body(this.#host.settings.teamPatterns)); this.#host.root.add(this.#shelf); }
  /** Installe le décor vivant du menu. */
  menu(fade = 0.7): void {
    this.leave(); this.#hour(); const set = this.#menuSet(true); this.#clearShelf(); this.#torch ??= new Torch(this.#host.root); this.#torch.light(true, this.#hero !== null); this.#affiche = menuScene(fade, this.#hero !== null)(set, () => { /* tenu */ }); this.#play(this.#affiche, 'off'); this.#host.parts.ui?.cine?.(null); this.#skip.mode = 'off';
  }
  /** Premier lancement seulement, sauf demande. Renvoie faux si l'ouverture n'a pas lieu. */
  opening(asked: boolean): boolean {
    if (!asked) { if (CINE === 'menu' || this.mode !== 'full' || this.#calm.matches) return false; try { if (localStorage.getItem(SEEN)) return false; } catch { return false; } }
    try { localStorage.setItem(SEEN, '1'); } catch { /* rejouée au prochain lancement */ }
    void this.#open(); return true;
  }
  async #open(): Promise<void> {
    this.leave(); const turn = ++this.#turn; const h = this.#host; await h.gather(); if (turn !== this.#turn) return; this.#hour();
    // Le peuple en marche est construit avant l'écran noir : rien ne se prépare pendant les plans.
    const set = this.#menuSet(); this.#arrive(true); this.shelve(); await new Promise((ok) => { setTimeout(ok, 60); }); await h.warm(false); if (turn !== this.#turn) return;
    if (this.#walkers) this.#walkers.group.visible = false;
    this.#play(openingScene(set, (on) => { if (on && this.#walkers) this.#walkers.group.visible = true; else this.#arrive(false); }, () => { this.menu(); h.parts.ui?.showMenu(); }), 'all');
    // Levé une fois la scène lancée : le menu n'apparaît pas entre les deux.
    set.show({}); h.parts.ui?.hideLoading();
  }
  /** Lever du soleil au menu et à l'ouverture ; les matchs remettent leur propre lumière. */
  #hour(): void { if (!this.#rise) this.#host.stage.setAmbience('rise'); this.#rise = true; }
  #rise = false;
  /** Un match a repris la lumière. */
  dimmed(): void { this.#rise = false; }
  /** Change à chaque départ : une ouverture en attente s'annule d'elle-même. */
  #turn = 0;
  /** Les corps ont changé (qualité, motifs) : le menu les montre tout de suite. */
  recast(): void { if (this.#cast && this.director.scene?.kind === 'opening' && this.director.scene.hold) this.menu(); }

  #menuSet(poster = false): Set {
    const h = this.#host; const star = this.#hero; const p = new Puppets(2); p.onPlay = (ev) => { h.played(ev, p); }; const actors = new Actors(p.match, poster && star ? (team, i) => (team === 0 && i === 0 ? star.body(h.settings.teamPatterns) : h.bodies(team, i)) : h.bodies); h.root.add(actors.group); this.#cast = { p, actors };
    return this.#set(p, actors, p.heads, null, 'copan', []);
  }
  /** Peuple en marche vers les gradins, vu depuis la colonne. */
  #arrive(on: boolean): void {
    this.#walkers?.dispose(); this.#walkers = null; if (!on) return;
    let r = 5; const rnd = (): number => { r = (r * 16807) % 2147483647; return r / 2147483647; }; const spots: Spot[] = [];
    for (let i = 0; i < 110; i++) { const x = (rnd() < 0.5 ? -1 : 1) * (0.75 + rnd() * 4.6); const z = -47 + rnd() * 17; if (spots.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 > 0.55)) spots.push({ x, y: 0, z, yaw: Math.PI, role: 'villager', seated: false }); }
    this.#walkers = new Crowd(this.#host.crowdModels, spots, { x: 0, z: -40 }); this.#host.root.add(this.#walkers.group);
  }

  /** Bande-annonce (tools/trailer.ts) : prête le plateau du menu, puis joue un plan écrit ailleurs. */
  studio(hour: Hour): Set { this.leave(); this.#host.stage.setAmbience(hour); this.#rise = hour === 'rise'; return this.#menuSet(); }
  roll(scene: Scene): void { this.#play(scene, 'off'); }

  // --- Partie ----------------------------------------------------------------

  /** Une partie commence. `again` : même adversaire que la précédente. Renvoie vrai si une entrée est jouée. */
  begin(session: GameSession, request: MatchRequest, actors: Actors, again: boolean): boolean {
    this.leave(); this.#session = session; this.#request = request; this.#actors = actors; this.#warned = [false, false];
    if (session.online || request.kind !== 'local' || this.mode === 'off' || (CINE !== null && CINE !== 'entrance' && CINE !== 'short' && CINE !== 'full')) return false;
    const p = this.#standIn(session); const brief = again || this.mode === 'short' || this.#calm.matches;
    this.#play(entranceScene(this.#set(p, actors, p.heads, request.rival ?? null, request.venue, session.names), brief, () => { this.#toGame(); }), 'all'); return true;
  }

  /** Fin de l'entrée : la partie reprend ses corps, la caméra descend derrière le joueur. */
  #toGame(): void {
    this.#clearStand(); this.#rest(); this.#host.follow.arrive(this.#calm.matches ? 0 : 1.15); this.onEnd?.();
  }
  /** La scène d'entrée est finie : l'application relance la partie. */
  onEnd: (() => void) | null = null;

  events(ev: readonly MatchEvent[]): void {
    const s = this.#session; if (!s || this.mode === 'off') return;
    for (const e of ev) {
      if (e.type === 'serve') { this.#next = null; if (this.director.active && !this.#stand) this.#release(); }
      else if (e.type === 'point' && s.match.state.phase === 'pause' && !s.match.config.endless) this.#point(e, s);
    }
  }

  #point(e: Extract<MatchEvent, { type: 'point' }>, s: GameSession): void {
    const m = s.match; const st = m.state; const per = m.playersPerTeam; const me = st.players[s.localId]; const request = this.#request!; const actors = this.#actors!;
    const mine = e.team === me.team; const hero = e.player >= 0 && st.players[e.player]?.team === e.team ? e.player : mine ? s.localId : e.team * per;
    trackHeads(this.#live, m, actors, 9); const set = this.#set(null, actors, this.#live, null, request.kind === 'local' ? request.venue : 'copan', s.names); const pause = Math.max(0.6, 2.55 / (s.online ? 1 : s.timeScale)); const back = (): void => { this.#release(); };
    if (e.macaw >= 0) { this.#slow = !s.online && !this.#calm.matches && this.mode === 'full'; this.#next = macawScene(set, hero, e.macaw, this.#ball, this.#slow, Math.min(pause, 3), back); this.#wait = this.#slow ? 0 : 0.12; if (this.#slow) { this.#now += 0.016; this.#note(st.ball.x, st.ball.y, st.ball.z); } return; }
    if (this.mode === 'short') return;
    // Balle de match : annoncée une fois par équipe.
    const w = m.pointsToWin - 1; let last: { rival: number; golden: boolean } | null = null;
    if (st.score[e.team] === w && !this.#warned[e.team]) { this.#warned[e.team] = true; last = { rival: mine ? per : s.localId, golden: false }; }
    // Une faute adverse ne se fête pas : le jeu garde sa vue.
    if (!last && e.reason !== 'secondBounce' && e.reason !== 'backLine') return;
    this.#next = pointScene(set, hero, Math.min(PLAN, pause - LEAD), last, back); this.#wait = LEAD;
  }

  /**
   * Le match est fini. `done` est appelé quand l'écran de fin peut s'afficher. Renvoie faux si aucune scène n'est jouée.
   * En ligne, l'écran de fin s'affiche presque aussitôt par-dessus la scène : revanche et sortie n'attendent jamais.
   */
  finish(done: () => void, winner: number | null): boolean {
    this.#strike();
    const s = this.#session; const r = this.#request; const actors = this.#actors; this.#next = null;
    if (!s || !r || !actors || r.kind === 'tutorial' || this.mode === 'off') return false;
    this.#release(); const won = CINE === 'victory' || (CINE !== 'defeat' && winner === s.match.state.players[s.localId].team);
    // Vu du joueur local : son équipe entre toujours par le sud.
    const p = this.#standIn(s); p.give(-1); p.ball.x = 2.6; p.ball.y = 0.1; p.ball.z = 5.5;
    const set = this.#set(p, actors, p.heads, null, r.kind === 'local' ? r.venue : 'copan', s.names);
    let told = false; const tell = (): void => { if (told) return; told = true; this.#skip.mode = 'off'; this.#host.parts.ui?.cine?.(null); done(); };
    this.#play(endingScene(set, won, this.mode === 'short' || this.#calm.matches, tell, s.localId, s.online ? tell : null), 'all'); return true;
  }

  // --- Image -------------------------------------------------------------------

  skip(): void { this.director.skip(); this.#host.parts.audio?.unlock(); }

  /** Avant la pose des corps : fait marcher les doublures. */
  before(dt: number): { p: Puppets; actors: Actors } | null {
    this.#skip.poll(); this.#clock += dt;
    // Tissus et cheveux oublient l'élan du plan précédent. Un plan qui déplace les doublures s'en charge dans `#pose`.
    const cut = this.#session?.paused && !this.#stand ? null : this.director.cut(dt); if (cut && !(cut.start && (this.#stand || this.#cast))) (this.#cast?.actors ?? this.#actors)?.settle();
    if (this.#stand && this.#actors) this.#stand.update(dt, this.#actors); else if (this.#cast) this.#cast.p.update(dt, this.#cast.actors);
    return this.#cast;
  }

  /** À la coupe : les doublures vivent `seconds` d'avance, hors image. */
  #pose(seconds: number): void {
    const p = this.#stand ?? this.#cast?.p; const a = this.#stand ? this.#actors : this.#cast?.actors; if (!p || !a) return; a.settle();
    const loud = p.onPlay; p.onPlay = null;
    for (let n = Math.max(2, Math.ceil(seconds * 30)); n > 0; n--) { p.update(1 / 30, a); this.#clock += 1 / 30; const g = p.playing ? p.ball : p.gaze; a.update(p.match, p.alpha, 1 / 30, this.#clock, this.#eyes.set(g.x, g.y, g.z)); }
    p.onPlay = loud;
    a.group.updateMatrixWorld(true); p.after(9, a);
  }
  /** Horloge des corps, commune à l'application et aux coupes. */
  get clock(): number { return this.#clock; }
  #clock = 0; readonly #eyes = new THREE.Vector3();

  /** Après la pose des corps et la caméra de jeu : remplace la vue si une scène est en cours. */
  after(dt: number, ball: Readonly<THREE.Vector3>, session: GameSession | null): boolean {
    this.#ball.x = ball.x; this.#ball.y = ball.y; this.#ball.z = ball.z;
    if (this.#stand && this.#actors) this.#stand.after(dt, this.#actors); else if (this.#cast) this.#cast.p.after(dt, this.#cast.actors);
    else if (session && this.#actors) trackHeads(this.#live, session.match, this.#actors, dt);
    if (this.#walkers?.group.visible) { this.#walkers.group.position.z += dt * 1.05; this.#walkers.update(dt, 0); }
    if (session?.paused) { if (this.director.active) { this.director.update(0); return true; } return false; }
    if (this.#impact && this.director.scene?.kind === 'macaw' && this.director.time >= REPLAY) this.#strike();
    if (session && !this.#stand && !this.director.active && !this.#next) { this.#now += dt; this.#note(ball.x, ball.y, ball.z); }
    if (this.#next && (this.#wait -= dt) <= 0) { const n = this.#next; this.#next = null; if (session?.match.state.phase === 'pause') this.#play(n, 'soft'); }
    this.director.calm = this.#calm.matches;
    if (!this.director.update(dt)) return false;
    const look = this.director.look; look.portrait = this.poster; this.#host.look(look); this.#dirty = true; return true;
  }

  /** Quitte tout : partie, menu ou scène en cours. */
  leave(): void {
    this.#turn++; this.#torch?.light(false, false); this.#impact = null; this.director.stop(); this.#next = null; this.#skip.mode = 'off'; this.#slow = false; this.#arrive(false); this.#rest();
    if (this.#cast) { this.#cast.actors.dispose(); this.#cast.p.dispose(); this.#cast = null; }
    this.#clearStand(); this.#session = null; this.#request = null; this.#actors = null;
  }

  #play(scene: Scene, skip: Skipper['mode']): void { this.#skip.mode = skip; this.director.calm = this.#calm.matches; this.director.play(scene); }
  /** Rend la vue au jeu après un plan bref. */
  #release(): void {
    this.#strike(); const on = this.director.active || this.#dirty; this.director.stop(); this.#skip.mode = 'off'; this.#slow = false; if (!on) return;
    for (const i of this.#used) (this.#actors as Performer | null)?.release?.(i); this.#used.clear(); this.#rest();
    this.#host.crowd?.hush(false);
    if (this.#session?.match.state.phase === 'pause') this.#host.follow.blend(this.#calm.matches ? 0 : 0.5);
  }
  /** Rend l'écran et l'image à leurs réglages normaux. */
  #rest(): void { if (this.#dirty) { this.#host.look(REST); this.#dirty = false; } this.#skip.mode = 'off'; this.#host.parts.ui?.cine?.(null); }
  #standIn(s: GameSession): Puppets { this.#clearStand(); const p = new Puppets(s.match.playersPerTeam, s.localId); this.#stand = p; return p; }
  #clearStand(): void {
    if (!this.#stand) return; for (const i of this.#used) (this.#actors as Performer | null)?.release?.(i); this.#used.clear(); this.#stand.dispose(); this.#stand = null;
  }

  #set(p: Puppets | null, actors: Actors, heads: readonly Subject[], rival: Set['rival'], venue: Venue, names: readonly string[]): Set {
    const h = this.#host; const a = actors as Performer; const used = this.#used; const scene = (): Scene | null => this.director.scene;
    return {
      p: p as Puppets, heads, king: this.#king, names, venue, rival, duel: actors.list.length < 4, dawn: h.dawn, facing: { dawn: 1.35, dusk: 1.55, noon: 1 }[h.stage.ambience],
      act: (i: number, clip: ClipName, o?: PerformOptions) => { used.add(i); a.perform?.(i, clip, o); },
      free: (i?: number) => { if (i !== undefined) { a.release?.(i); used.delete(i); return; } for (const n of used) a.release?.(n); used.clear(); },
      show: (v: Partial<CineView> | null) => { const k = scene(); h.parts.ui?.cine?.(v && k ? { kind: k.kind, bars: k.kind === 'point' ? 0.6 : 1, skippable: k.kind !== 'point', ...v } : null); },
      cheer: (k, z = 0) => { h.crowd?.ask(k >= 1.15 ? 'awe' : 'joy', { power: k, time: 2.4 + k * 2.4, z }); }, ask: (m, o) => { h.crowd?.ask(m, o); }, drummer: this.#drummer(), bow: () => { h.crowd?.ask('bow', { time: 2.5 }); }, hush: (on) => { h.crowd?.hush(on); }, sound: (n) => { h.parts.audio?.cue?.(n); },
    };
  }
}
