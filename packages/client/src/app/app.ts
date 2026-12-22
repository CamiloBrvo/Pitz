import * as THREE from 'three/webgpu';
import { MACAWS, SLOPE_X, WALL_Y, sideOf, type MatchEvent, type PlayerInput } from '@pitz/game-core';
import { Actors, greyBodies, type BodyFactory } from '../render/actors.ts';
import { audience } from '../render/audience.ts';
import { Crowd, placeholderCrowd, type CrowdModel } from '../render/crowd.ts';
import { loadBodies, loadCrowd } from '../render/characters.ts';
import { Effects } from '../render/effects.ts';
import { FollowCamera } from '../render/follow-camera.ts';
import { Scenery } from '../render/scenery.ts';
import { Stage } from '../render/stage.ts';
import type { AppApi, AudioEngine, Controls, GameSession, HudHints, MatchRequest, Settings, Ui, Venue } from './contracts.ts';
import { Tutorial } from '../solo/tutorial.ts';
import { LocalSession } from './local-session.ts';

export interface Parts { ui: Ui | null; controls: Controls | null; audio: AudioEngine | null }

export class App implements AppApi {
  session: GameSession | null = null;
  readonly settings: Settings;
  readonly follow = new FollowCamera();
  readonly scenery = new Scenery();
  readonly parts: Parts = { ui: null, controls: null, audio: null };
  stage!: Stage;
  bodies: BodyFactory = greyBodies;
  request: MatchRequest | null = null;
  #actors: Actors | null = null;
  #tuto: Tutorial | null = null;
  #crowd: Crowd | null = null; #crowdKey = '';
  crowdModels: CrowdModel[] = placeholderCrowd();
  readonly #effects = new Effects();
  readonly #ball = new THREE.Vector3(); readonly #prevBall = new THREE.Vector3(); readonly #curBall = new THREE.Vector3();
  readonly #hints: HudHints = { aimedMacaw: -1, offscreenBall: null, playerX: 0.5, playerY: 0.71 };
  readonly #hip = new THREE.Vector3(); readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
  readonly #listener = { x: 0, y: 1.6, z: 12, yaw: 0 };
  readonly #save: () => void;
  #venue: Venue = 'copan'; readonly #king = new THREE.Group();
  #time = 0; #slowmo = 0; #last = 0; #tension = 0; #yaw = 0; #steps = 0; #ended = false;
  readonly stats = { frame: 0, sim: 0, draw: 0 };
  readonly #read = (o: PlayerInput): void => { this.parts.controls?.read(o); };
  readonly #onEvents = (ev: readonly MatchEvent[]): void => this.#events(ev);

  constructor(settings: Settings, save: () => void) { this.settings = settings; this.#save = save; }

  async init(canvas: HTMLCanvasElement, progress: (p: number) => void): Promise<void> {
    this.stage = await Stage.create(canvas, this.follow.camera, this.settings);
    this.#king.position.set(SLOPE_X + 1.35, WALL_Y, 0); this.#king.rotation.y = -Math.PI / 2;
    this.stage.scene.add(this.#king, this.scenery.group, this.#effects.group);
    progress(0.35);
    await this.scenery.loadNear('copan', this.settings.quality);
    progress(0.7);
    this.bodies = (await loadBodies(this.settings.quality === 'low', () => this.settings.teamPatterns)) ?? greyBodies;
    progress(0.95);
    this.#seat('copan');
    void this.scenery.loadFar(this.settings.quality);
    void loadCrowd().then((c) => { if (!c) return; this.crowdModels = c.models; if (c.king) this.#king.add(c.king); this.reseat(); });
    addEventListener('resize', () => this.stage.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.session && !this.session.online && !this.#ended) this.pause(true); });
    this.stage.renderer.setAnimationLoop((t: number) => this.#frame(t));
  }

  async start(request: MatchRequest): Promise<void> {
    this.#clear(); this.request = request; this.#ended = false;
    const session = request.kind === 'online' ? request.session : request.kind === 'tutorial' ? this.#tutorial() : new LocalSession({
      config: { mode: request.mode, ...request.config, assistScale: [this.settings.placementAssist, 1] },
      seed: (Date.now() ^ (Math.random() * 1e9)) | 0, names: request.names,
      mateLevel: request.mateLevel, foeLevel: request.foeLevel, foeStyle: request.foeStyle,
      autoplay: new URLSearchParams(location.search).has('auto'),
    });
    session.timeScale = this.settings.gameSpeed;
    this.session = session;
    this.#actors = new Actors(session.match, this.bodies); this.stage.scene.add(this.#actors.group);
    this.stage.setAmbience(request.kind === 'tutorial' ? 'dawn' : request.ambience);
    const venue = request.kind === 'local' ? request.venue : 'copan'; await this.scenery.loadNear(venue, this.settings.quality); this.#venue = venue; this.#seat(venue);
    if (this.session !== session) return;
    this.#captureBall(true); this.#yaw = session.match.state.players[session.localId].team === 0 ? 0 : Math.PI;
    this.follow.reset(); this.parts.controls?.reset(this.#yaw); if (this.parts.controls) this.parts.controls.enabled = true;
    this.parts.ui?.matchStarted(request, session);
    this.parts.audio?.setScene('match', request.kind === 'local' ? request.venue : 'copan', this.stage.ambience);
  }

  /** Le public dépend du lieu et de la qualité ; il n'est reconstruit que si l'un des deux change. */
  #seat(venue: Venue): void {
    const n = { low: 120, medium: 260, high: 420 }[this.settings.quality]; const key = `${venue}${n}`;
    if (key === this.#crowdKey) return; this.#crowdKey = key; this.#crowd?.dispose();
    this.#crowd = new Crowd(this.crowdModels, audience(venue, this.scenery.group, n), { x: 0, z: 0 }); this.stage.scene.add(this.#crowd.group);
    this.#king.visible = venue === 'copan';
  }
  reseat(): void { this.#crowdKey = ''; this.#seat(this.#venue); }

  #tutorial(): LocalSession {
    const tuto = new Tutorial(() => this.parts.controls?.device ?? 'keyboard'); this.#tuto = tuto;
    const s = new LocalSession({ config: Tutorial.config(), seed: 7, names: ['', ''], mateLevel: 'villager', foeLevel: 'villager', foeInput: (m) => tuto.think(m) });
    s.beforeStep = (m) => tuto.beforeStep(m); tuto.start(s.match); return s;
  }

  quit(): void { this.#clear(); this.parts.audio?.setScene('menu', 'copan', 'dawn'); this.parts.ui?.showMenu(); }
  pause(paused: boolean): void {
    if (!this.session) return;
    if (!this.session.online) this.session.paused = paused;
    if (this.parts.controls) this.parts.controls.enabled = !paused;
  }
  settingsChanged(): void { this.#save(); this.stage.apply(this.settings); void this.scenery.loadNear(this.#venue, this.settings.quality).then(() => this.#seat(this.#venue)); this.parts.audio?.settingsChanged(); if (this.session && !this.session.online) { this.session.timeScale = this.settings.gameSpeed; const k = this.session.match.config.assistScale; if (k && !this.#tuto) k[0] = this.settings.placementAssist; } }

  #clear(): void {
    if (this.#actors) { this.stage.scene.remove(this.#actors.group); this.#actors = null; }
    this.#tuto?.dispose(); this.#tuto = null;
    this.session?.dispose(); this.session = null; if (this.parts.controls) this.parts.controls.enabled = false;
  }

  #captureBall(jump: boolean): void {
    const b = this.session!.match.state.ball;
    if (jump || (b.x - this.#curBall.x) ** 2 + (b.y - this.#curBall.y) ** 2 + (b.z - this.#curBall.z) ** 2 > 4) this.#prevBall.set(b.x, b.y, b.z); else this.#prevBall.copy(this.#curBall);
    this.#curBall.set(b.x, b.y, b.z);
  }

  #events(ev: readonly MatchEvent[]): void {
    const s = this.session!; const m = s.match; this.#steps++;
    this.#actors!.capture(m); this.#captureBall(false);
    const fx = this.#effects.dust; const b = m.state.ball;
    for (const e of ev) {
      const mine = 'player' in e && e.player === s.localId;
      switch (e.type) {
        case 'strike': {
          const k = e.quality === 'perfect' ? 1 : e.quality === 'good' ? 0.6 : 0.35;
          this.#crowd?.hush(e.atMacaw);
          fx.burst(b.x, b.y, b.z, Math.round(6 + 14 * k), 1.1 + 1.6 * k, 0.16); fx.burst(m.state.players[e.player].x, 0.05, m.state.players[e.player].z, 6, 1.2, 0.3);
          if (mine) { this.follow.shake(0.35 + 0.5 * k); this.parts.controls?.rumble(0.3 + 0.7 * k, 60 + 90 * k); if (e.quality === 'perfect' && !s.online && !this.#calm.matches) this.#slowmo = 0.06; }
          break;
        }
        case 'bounce': fx.burst(e.x, 0.06, e.z, Math.min(22, 5 + e.speed * 1.4), 0.7 + e.speed * 0.13, 0.26); break;
        case 'surface': this.#crowd?.hush(false); if (e.speed > 2) fx.burst(b.x, b.y - 0.05, b.z, e.what === 'macaw' ? 30 : Math.min(12, e.speed), e.what === 'macaw' ? 3 : 1, 0.22); if (e.what === 'macaw') this.follow.shake(0.7); break;
        case 'dive': { const p = m.state.players[e.player]; fx.burst(p.x, 0.08, p.z, 10, 1.6, 0.4); break; }
        case 'point': this.#crowd?.cheer(e.macaw >= 0 ? 1.3 : 0.6 + Math.min(0.5, this.#tension * 0.6)); this.#crowd?.hush(false); this.#actors!.pointScored(e.team, m, this.#time); break;
        case 'serve': this.#crowd?.hush(false); this.#captureBall(true); if (!s.online || true) this.parts.controls?.reset(this.#yaw); break;
        case 'over': this.#ended = true; this.parts.ui?.matchEnded(this.request!, s); if (this.parts.controls) this.parts.controls.enabled = false; break;
      }
    }
    const tuto = this.#tuto;
    if (tuto) { tuto.afterEvents(ev, m); if (tuto.done && !this.#ended) { this.#ended = true; s.paused = true; if (this.parts.controls) this.parts.controls.enabled = false; this.parts.ui?.matchEnded(this.request!, s); } }
    if (ev.length) { this.parts.ui?.events(ev, s); this.parts.audio?.events(ev, s); }
  }

  #frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0.0005, (now - this.#last) / 1000)); this.#last = now; this.#time += dt;
    this.stats.frame += (dt * 1000 - this.stats.frame) * 0.05;
    const s = this.session; const c = this.parts.controls; const cam = this.follow.camera; const hints = this.#hints;
    const t0 = performance.now();
    if (s) {
      c?.poll(dt);
      if (this.#tuto) s.timeScale = this.#tuto.timeScale * this.settings.gameSpeed;
      let k = 1; if (this.#slowmo > 0) { this.#slowmo -= dt; k = 0.22; }
      s.advance(dt * k, this.#read, this.#onEvents);
      if (this.session !== s) return;
      const st = s.match.state; this.#ball.lerpVectors(this.#prevBall, this.#curBall, s.alpha).add(s.ballOffset as THREE.Vector3);
      this.#actors!.update(s.match, s.alpha, s.paused ? 0 : dt * k, this.#time, this.#ball);
      const me = st.players[s.localId]; const root = this.#actors!.list[s.localId].root.position;
      const yaw = c && !new URLSearchParams(location.search).has('auto') ? c.yaw : this.#yaw;
      this.follow.update(dt, this.#time, root, yaw, this.#ball, this.settings.wideCamera, this.settings.cameraShake);
      hints.aimedMacaw = me.action === 'charge' && me.charge > 0.55 ? s.match.macawAimed(me, me.yaw) : -1; hints.offscreenBall = this.follow.offscreen(this.#ball);
      this.#hip.copy(root).setY(root.y + 0.9).project(cam); hints.playerX = (this.#hip.x + 1) / 2; hints.playerY = (1 - this.#hip.y) / 2;
      this.#effects.update(s.paused ? 0 : dt * k, s, this.#ball, cam, this.settings, hints.aimedMacaw >= 0 ? MACAWS[hints.aimedMacaw] : null, k);
      this.#effects.target(this.#tuto?.target ?? null, this.#tuto?.help() ?? false, this.#time);
      const near = Math.max(st.score[0], st.score[1]) >= s.match.pointsToWin - 1 || st.golden;
      const want = Math.min(1, st.rallyTouches * 0.085 + (near ? 0.35 : 0)); this.#tension += (want - this.#tension) * Math.min(1, dt * 1.6);
    } else {
      this.#effects.target(null, false, 0);
      const a = this.#calm.matches ? 0 : this.#time * 0.03; cam.position.set(Math.sin(a) * 5, 5.2 + Math.sin(a * 1.7), 24 + Math.cos(a) * 2); cam.lookAt(0, 2.2, -4);
    }
    this.#listener.x = cam.position.x; this.#listener.y = cam.position.y; this.#listener.z = cam.position.z; this.#listener.yaw = c?.yaw ?? 0;
    this.#crowd?.update(dt, this.#tension);
    this.parts.audio?.frame(dt, s, this.#tension, this.#listener);
    this.parts.ui?.frame(dt, s, hints);
    const t1 = performance.now(); this.stats.sim += (t1 - t0 - this.stats.sim) * 0.05;
    this.stage.render(); this.stats.draw += (performance.now() - t1 - this.stats.draw) * 0.05;
    this.stage.adapt(dt); void sideOf;
  }
  get steps(): number { return this.#steps; }
}
