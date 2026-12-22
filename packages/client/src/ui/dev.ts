/** Banc d'essai : vraie partie locale, rendu 2D de contrôle. N'entre pas dans la version construite. */
import { ALLEY_X, ALLEY_Z, BACK_Z, Bot, DT, END_X, MACAWS, Match, NO_INPUT, SLOPE_X, initPhysics, wrap, yawTo, type PlayerInput } from '@pitz/game-core';
import { DEFAULT_SETTINGS, type AppApi, type GameSession, type MatchRequest } from '../app/contracts.ts';
import { analyse } from '../audio/dsp.ts';
import { createAudio, masterChain } from '../audio/index.ts';
import { RECIPES, type SoundName } from '../audio/sounds.ts';
import { Tutorial } from '../solo/tutorial.ts';
import { createControls } from './controls.ts';
import { createUi } from './index.ts';

await initPhysics();
const canvas = document.querySelector('canvas')!; const g = canvas.getContext('2d')!;
const settings = structuredClone(DEFAULT_SETTINGS);
const controls = createControls(canvas, settings); const audio = createAudio(settings);
let session: GameSession | null = null; let request: MatchRequest | null = null; let tutorial: Tutorial | null = null; let ended = false; let autoplay = false;

function local(match: Match, names: readonly string[], foes: ((m: Match) => Readonly<PlayerInput>)[]): GameSession {
  const mine: PlayerInput = { ...NO_INPUT }; const inputs: Readonly<PlayerInput>[] = []; let acc = 0; const me = new Bot(0, 'champion', 3);
  return {
    match, localId: 0, alpha: 0, ballOffset: { x: 0, y: 0, z: 0 }, online: false, names, paused: false, timeScale: 1,
    advance(dt, read, on) {
      if (this.paused) return;
      acc = Math.min(0.1, acc + dt * this.timeScale);
      while (acc >= DT) {
        acc -= DT; tutorial?.beforeStep(match); read(mine); inputs[0] = autoplay ? me.think(match) : mine;
        foes.forEach((f, i) => { inputs[i + 1] = f(match); }); match.step(inputs); tutorial?.afterEvents(match.events, match); on(match.events);
      }
    },
    dispose() { match.dispose(); },
  };
}

const app: AppApi = {
  settings, get session() { return session; }, settingsChanged() { audio.settingsChanged(); },
  pause(p) { if (session) session.paused = p; controls.enabled = !p; },
  quit() { tutorial?.dispose(); tutorial = null; session?.dispose(); session = null; controls.enabled = false; audio.setScene('menu', 'copan', 'dawn'); ui.showMenu(); },
  async start(r) {
    tutorial?.dispose(); tutorial = null; session?.dispose(); request = r; ended = false;
    if (r.kind === 'online') { session = r.session; } else if (r.kind === 'tutorial') {
      const m = new Match(Tutorial.config(), 1); const tuto = tutorial = new Tutorial(() => controls.device); tuto.start(m); session = local(m, ['', ''], [(x) => tuto.think(x)]);
    } else {
      const m = new Match({ mode: r.mode, ...r.config }, Date.now() | 0); const n = m.playersPerTeam;
      session = local(m, r.names, m.state.players.slice(1).map((p) => { const b = new Bot(p.id, p.id < n ? r.mateLevel : r.foeLevel, 9); if (p.id >= n && r.foeStyle) b.style = r.foeStyle; return (x) => b.think(x); }));
    }
    controls.reset(0); controls.enabled = true; ui.matchStarted(r, session); audio.setScene('match', r.kind === 'local' ? r.venue : 'village', 'dawn');
  },
};
const ui = createUi(document.querySelector<HTMLElement>('#ui')!, app);

function draw(): void {
  const w = canvas.width = innerWidth; const h = canvas.height = innerHeight; const k = Math.min(w / 44, h / 20);
  g.fillStyle = '#6d7a63'; g.fillRect(0, 0, w, h); g.translate(w / 2, h / 2); g.scale(k, k);
  const box = (c: string, z0: number, x0: number, l: number, d: number): void => { g.fillStyle = c; g.fillRect(-z0 - l, x0, l, d); };
  // Vue de dessus, nord à droite.
  box('#a4553f', -ALLEY_Z, -SLOPE_X, 2 * ALLEY_Z, 2 * SLOPE_X); box('#cdbf9b', -BACK_Z, -END_X, BACK_Z - ALLEY_Z, 2 * END_X); box('#cdbf9b', ALLEY_Z, -END_X, BACK_Z - ALLEY_Z, 2 * END_X); box('#d8caa6', -ALLEY_Z, -ALLEY_X, 2 * ALLEY_Z, 2 * ALLEY_X);
  for (const m of MACAWS) box('#5e100f', m.z - 0.4, m.x - 0.4, 0.8, 0.8);
  const s = session?.match.state; if (!s) return;
  const dot = (x: number, z: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.arc(-z, x, r, 0, 7); g.fill(); };
  for (const p of s.players) { dot(p.x, p.z, 0.4, p.team ? '#1d6c84' : '#8c1d18'); dot(p.x + Math.sin(p.yaw) * 0.4, p.z - Math.cos(p.yaw) * 0.4, 0.15, '#fff'); }
  if (tutorial?.target) dot(tutorial.target.x, tutorial.target.z, 0.5, '#e9ae3b99');
  dot(s.ball.x, s.ball.z, 0.15 + s.ball.y * 0.08, '#1a110d');
}

let last = performance.now();
function tick(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  controls.poll(dt);
  let off: number | null = null; let aimed = -1;
  if (session) {
    session.timeScale = (tutorial?.timeScale ?? 1) * settings.gameSpeed;
    const s = session;
    s.advance(dt, (o) => controls.read(o), (e) => { ui.events(e, s); audio.events(e, s); });
    const p = s.match.state.players[0]; const b = s.match.state.ball; const a = wrap(yawTo(b.x - p.x, b.z - p.z) - controls.yaw); if (Math.abs(a) > 0.8) off = a;
    if (p.charge > 0.9) aimed = s.match.macawAimed(p, controls.yaw);
    if (!ended && (tutorial?.done || (s.match.state.phase === 'over' && s.match.state.tick - s.match.state.phaseTick > 60))) { ended = true; controls.enabled = false; ui.matchEnded(request!, s); }
    audio.frame(dt, s, Math.min(1, s.match.state.rallyTouches / 10), { x: p.x, y: 1.8, z: p.z + 3, yaw: controls.yaw });
  } else audio.frame(dt, null, 0, { x: 0, y: 3, z: 22, yaw: 0 });
  draw(); ui.frame(dt, session, { aimedMacaw: aimed, offscreenBall: off, playerX: 0.5, playerY: 0.71 });
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
ui.showMenu();

/** Passe les sons par la vraie chaîne maître, hors temps réel, et mesure la sortie. */
async function measure(mix: readonly (readonly [SoundName, number, number])[], seconds: number): Promise<object> {
  const oc = new OfflineAudioContext(1, seconds * 48000, 48000); const { input } = masterChain(oc);
  for (const [name, at, gain] of mix) { const r = RECIPES[name]; const x = r.make(); const b = oc.createBuffer(1, x.length, r.rate); b.copyToChannel(x, 0); const s = oc.createBufferSource(); s.buffer = b; const v = oc.createGain(); v.gain.value = gain; s.connect(v).connect(input); s.start(at); }
  return analyse((await oc.startRendering()).getChannelData(0), 48000);
}
Object.assign(window, { dev: { ui, app, controls, audio, measure, get session() { return session; }, get tutorial() { return tutorial; }, set autoplay(v: boolean) { autoplay = v; } } });
