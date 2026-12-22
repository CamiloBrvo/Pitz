/**
 * Moteur sonore. Les sons sont calculés au démarrage par `sounds.ts`, puis joués par des voix réutilisées.
 * Musique ROUGE : tambours, trompes, carapace et hochets, sans mélodie, faute de source.
 */
import { BACK_Z } from '@pitz/game-core';
import type { Ambience, AudioEngine, GameSession, Settings, Venue } from '../app/contracts.ts';
import { RECIPES, type SoundName } from './sounds.ts';

const VOICES = 28;
const STRIDE = 1.15;
const HUSH = 0.07;
type Bus = 'effects' | 'crowd' | 'music';
interface Slot { gain: GainNode; pan: PannerNode; bus: Bus | null; source: AudioBufferSourceNode | null; end: number; level: number }
interface Bed { gain: GainNode; level: number }

/** Limiteur commun au jeu et à la page de mesure. */
export function masterChain(ac: BaseAudioContext): { input: GainNode; level: GainNode } {
  const input = ac.createGain(); const comp = ac.createDynamicsCompressor(); const level = ac.createGain();
  comp.threshold.value = -4; comp.knee.value = 4; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
  // Le compresseur ajoute son propre gain : on le retire, puis une courbe douce garantit une crête sous 1.
  const trim = ac.createGain(); trim.gain.value = 0.72;
  const clip = ac.createWaveShaper(); const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; const a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }
  clip.curve = curve;
  input.connect(comp).connect(trim).connect(clip).connect(level).connect(ac.destination);
  return { input, level };
}

/** Seize pas par mesure. Chaque palier ajoute des instruments. */
const PATTERNS: readonly (readonly [SoundName, number, string])[] = [
  ['drumLow', 1, 'x.......x.......'], ['drumHigh', 0.6, '....x.......x.x.'], ['slitLow', 0.5, '..x...x...x.....'],
  ['shell0', 0.5, '......x.......x.'], ['slitHigh', 0.45, '...x..x....x..x.'], ['rattle0', 0.55, 'x.x.x.x.x.x.x.x.'], ['shell1', 0.4, '..x..x..x..x..x.'],
];

let active: AudioEngine | null = null;
/** Moteur créé en dernier : l'interface s'y relie seule. */
export const activeAudio = (): AudioEngine | null => active;

export function createAudio(settings: Settings): AudioEngine {
  let ac: AudioContext | null = null; let master: GainNode | null = null;
  const buses = {} as Record<Bus, GainNode>;
  const slots: Slot[] = []; const buffers = new Map<SoundName, AudioBuffer>();
  const beds: Partial<Record<'murmurE' | 'murmurW' | 'murmurN' | 'tenseE' | 'tenseW' | 'wind', Bed>> = {};
  let scene: 'menu' | 'match' = 'menu'; let venue: Venue = 'copan'; let ambience: Ambience = 'dawn';
  let next = 0; let beat = 0; let nextBeat = 0; let musicFrom = 0; let nextBird = 0; let nextBreath = 0; let duck = 1; let bedTimer = 0; let hush = false; let excited = 0;
  let turn = 0;
  const walked = new Float32Array(8); const lastX = new Float32Array(8); const lastZ = new Float32Array(8);

  const vary = (a: number, b: number): number => a + Math.random() * (b - a);
  const pick = <T,>(a: readonly T[]): T => a[turn++ % a.length];

  function play(name: SoundName, bus: Bus, gain: number, x: number, y: number, z: number, rate = 1, when = 0): void {
    const b = buffers.get(name);
    if (!ac || !b || gain < 0.004 || ac.state !== 'running') return;
    const now = ac.currentTime;
    // Voix libre, sinon celle à qui il reste le moins à dire. Un son mineur ne coupe jamais un son plus fort.
    let s = slots[next]; next = (next + 1) % VOICES; let least = Infinity;
    for (let i = 0; i < VOICES; i++) {
      const c = slots[(next + i) % VOICES];
      if (c.end <= now) { s = c; least = 0; break; }
      const left = (c.end - now) * c.level; if (left < least) { least = left; s = c; }
    }
    if (least > 0 && gain < s.level * 0.5) return;
    if (s.source) { try { s.source.stop(); } catch { /* déjà arrêtée */ } s.source.disconnect(); s.source = null; }
    if (s.bus !== bus) { s.pan.disconnect(); s.pan.connect(buses[bus]); s.bus = bus; }
    s.pan.positionX.value = x; s.pan.positionY.value = y; s.pan.positionZ.value = z;
    s.gain.gain.value = gain; s.level = gain;
    const src = ac.createBufferSource(); src.buffer = b; src.playbackRate.value = rate; src.connect(s.gain);
    const at = Math.max(now, when); src.start(at); s.source = src; s.end = at + b.duration / rate;
  }

  function bed(name: 'murmur' | 'tense' | 'wind', x: number, y: number, z: number, offset: number, rate: number): Bed {
    const c = ac!; const src = c.createBufferSource(); src.buffer = buffers.get(name)!; src.loop = true; src.playbackRate.value = rate;
    const gain = c.createGain(); gain.gain.value = 0;
    const pan = panner(c); pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; pan.refDistance = 14; pan.rolloffFactor = 0.5;
    src.connect(gain).connect(pan).connect(buses.crowd); src.start(0, offset);
    return { gain, level: 0 };
  }
  function panner(c: AudioContext): PannerNode {
    const p = c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 5; p.rolloffFactor = 0.75; return p;
  }
  function setBed(b: Bed | undefined, level: number, slow = 0.35): void {
    if (!b || !ac || Math.abs(b.level - level) < 0.004) return;
    b.level = level; b.gain.gain.setTargetAtTime(level, ac.currentTime, slow);
  }

  /** Calcule les sons par petites tranches, les plus utiles d'abord, pour ne pas bloquer l'image. */
  async function build(c: AudioContext): Promise<void> {
    for (const name of Object.keys(RECIPES) as SoundName[]) {
      const r = RECIPES[name]; const data = r.make(); const b = c.createBuffer(1, data.length, r.rate); b.copyToChannel(data, 0); buffers.set(name, b);
      if (name === 'wind') beds.wind = bed('wind', 0, 9, -10, 0, 1);
      else if (name === 'murmur') { beds.murmurE = bed('murmur', 13, 6, 0, 0, 1); beds.murmurW = bed('murmur', -13, 6, 0, 2.7, 0.95); beds.murmurN = bed('murmur', 0, 4, -27, 5.1, 1.05); } else if (name === 'tense') { beds.tenseE = bed('tense', 13, 6, 2, 0, 1); beds.tenseW = bed('tense', -13, 6, -2, 2.2, 0.94); }
      await new Promise((ok) => { setTimeout(ok, 0); });
    }
  }

  function volumes(): void {
    if (!ac || !master) return;
    const t = ac.currentTime; const v = settings.volume;
    master.gain.setTargetAtTime(v.master, t, 0.03);
    buses.effects.gain.setTargetAtTime(v.effects, t, 0.03); buses.crowd.gain.setTargetAtTime(v.crowd, t, 0.03); buses.music.gain.setTargetAtTime(v.music, t, 0.03);
  }

  const crowdSize = (): number => (venue === 'copan' ? 1 : 0.4);
  function shoutCrowd(name: 'explode' | 'cheer' | 'groan', gain: number): void {
    const g = gain * crowdSize();
    play(name, 'crowd', g, 12, 5, 0, vary(0.97, 1.03)); play(name, 'crowd', g * 0.85, -12, 5, 0, vary(0.9, 0.96));
    if (venue === 'copan' && name === 'explode') play(name, 'crowd', g * 0.8, 0, 4, -26, 1.06);
  }

  function music(now: number, session: GameSession | null, tension: number): void {
    const s = session?.match.state;
    const playing = scene === 'match' && s && !session!.paused && s.phase !== 'over' && !hush;
    if (!playing && scene === 'match') { nextBeat = 0; return; }
    const progress = playing && !session!.match.config.endless ? Math.min(1, Math.max(s.score[0], s.score[1]) / session!.match.pointsToWin) : 0;
    const bpm = scene === 'menu' ? 54 : 64 + progress * 44 + tension * 14;
    if (nextBeat < now) nextBeat = now + 0.06;
    if (now < musicFrom) return;
    // Programmé un peu en avance : le tempo ne dépend pas des images.
    while (nextBeat < now + 0.14) {
      const i = beat % 16; const layers = scene === 'menu' ? 2 : 2 + Math.floor(progress * 4 + tension * 1.5);
      const quiet = scene === 'menu' ? 0.3 : venue === 'copan' ? 0.5 + 0.25 * progress : 0.32;
      for (let k = 0; k < layers && k < PATTERNS.length; k++) {
        const [name, g, p] = PATTERNS[k];
        if (p[i] === 'x' && (scene === 'match' || beat % 32 < 16)) play(name, 'music', g * quiet * vary(0.8, 1), k % 2 ? 3 : -3, 2.5, BACK_Z + 4, vary(0.985, 1.015), nextBeat + vary(0, 0.008));
      }
      beat++; nextBeat += 60 / bpm / 4;
    }
  }

  function nature(now: number): void {
    if (now < nextBird) return;
    const dawn = ambience === 'dawn';
    nextBird = now + (dawn ? vary(1.2, 4.5) : vary(6, 15));
    const a = vary(0, Math.PI * 2); const d = vary(18, 34);
    if (Math.random() < (dawn ? 0.12 : 0.3)) play('squawk', 'crowd', 0.55, Math.cos(a) * d, 14, Math.sin(a) * d, vary(0.92, 1.05));
    else play(pick(['bird0', 'bird1', 'bird2', 'bird3'] as const), 'crowd', dawn ? 0.75 : 0.4, Math.cos(a) * d, 9, Math.sin(a) * d, vary(0.9, 1.12));
  }

  function players(now: number, session: GameSession): void {
    const ps = session.match.state.players;
    for (let i = 0; i < ps.length && i < 8; i++) {
      const p = ps[i]; const dx = p.x - lastX[i]; const dz = p.z - lastZ[i]; const d = Math.hypot(dx, dz); lastX[i] = p.x; lastZ[i] = p.z;
      if (d > 1) { walked[i] = 0; continue; }
      if (p.action === 'dive' || p.action === 'getUp') continue;
      walked[i] += d; const v = Math.hypot(p.vx, p.vz);
      if (walked[i] > STRIDE * (0.7 + v * 0.07)) { walked[i] = 0; play(pick(['step0', 'step1', 'step2', 'step3'] as const), 'effects', Math.min(0.5, 0.07 + v * 0.06), p.x, 0, p.z, vary(0.92, 1.1)); }
    }
    const me = ps[session.localId]; const tired = 1 - me.stamina / 100;
    if (tired > 0.35 && now > nextBreath) { nextBreath = now + 1.9 - tired; play(pick(['breath0', 'breath1'] as const), 'effects', 0.25 + tired * 0.5, me.x, 1.4, me.z, vary(0.95, 1.05) + tired * 0.12); }
  }

  const engine: AudioEngine = {
    unlock() {
      if (ac) { if (ac.state !== 'running') void ac.resume(); return; }
      const Ctor = globalThis.AudioContext as typeof AudioContext | undefined;
      if (!Ctor) return;
      ac = new Ctor({ latencyHint: 'interactive' });
      const chain = masterChain(ac); master = chain.level;
      for (const b of ['effects', 'crowd', 'music'] as const) { buses[b] = ac.createGain(); buses[b].connect(chain.input); }
      for (let i = 0; i < VOICES; i++) { const gain = ac.createGain(); const pan = panner(ac); gain.connect(pan); slots.push({ gain, pan, bus: null, source: null, end: 0, level: 0 }); }
      volumes(); void ac.resume(); musicFrom = ac.currentTime + 1.5; void build(ac);
      document.addEventListener('visibilitychange', () => { if (document.hidden) void ac?.suspend().catch(() => { /* contexte déjà fermé */ }); else void ac?.resume().catch(() => { /* le prochain geste relancera le son */ }); });
      if (document.hidden) void ac.suspend();
    },
    settingsChanged: volumes,
    setScene(s, v, a) {
      scene = s; venue = v; ambience = a; hush = false; excited = 0; beat = 0; nextBeat = 0; walked.fill(0);
      if (!ac) return;
      musicFrom = ac.currentTime + (s === 'match' ? 3 : 1.5);
      if (s === 'match' && v === 'copan') { play('trumpetA', 'music', 0.8, -4, 2.5, BACK_Z + 4); play('trumpetB', 'music', 0.65, 4, 2.5, BACK_Z + 4, 1, ac.currentTime + 0.7); }
    },
    events(events, session) {
      if (!ac) return;
      const m = session.match; const s = m.state; const mine = s.players[session.localId].team;
      for (const e of events) {
        switch (e.type) {
          case 'strike': {
            const p = s.players[e.player]; const local = e.player === session.localId; const b = s.ball;
            const power = 0.72 + 0.28 * Math.min(1, e.speed / 15);
            const names = e.quality === 'perfect' ? (['perfect0', 'perfect1', 'perfect2'] as const) : e.quality === 'good' ? (['good0', 'good1', 'good2'] as const) : e.quality === 'poor' ? (['poor0', 'poor1', 'poor2'] as const) : (['dig0', 'dig1'] as const);
            play(pick<SoundName>(names), 'effects', power * (local ? 1.15 : 0.95), b.x, b.y, b.z, vary(0.97, 1.03) * (1.04 - e.charge * 0.07));
            if (e.charge > 0.5) play(pick(['huff0', 'huff1'] as const), 'effects', 0.5, p.x, 1.4, p.z, vary(0.9, 1.1));
            if (e.quality === 'perfect') excited = Math.min(1, excited + 0.25);
            break;
          }
          case 'whiff': { const p = s.players[e.player]; play(pick(['huff0', 'huff1'] as const), 'effects', 0.6, p.x, 1.3, p.z, 1.15); break; }
          case 'body': { const p = s.players[e.player]; play(pick(['body0', 'body1'] as const), 'effects', 0.8, p.x, 1, p.z, vary(0.95, 1.05)); break; }
          case 'bounce': play(pick(['bounce0', 'bounce1', 'bounce2'] as const), 'effects', Math.min(1, (e.speed / 11) ** 1.3), e.x, 0, e.z, vary(0.96, 1.03) + Math.min(0.1, e.speed * 0.006)); break;
          case 'surface': {
            const g = Math.min(1, (e.speed / 11) ** 1.2);
            if (e.what === 'macaw') play('macaw', 'effects', 0.6 + g * 0.6, s.ball.x, s.ball.y, s.ball.z, vary(0.97, 1.03));
            else play(pick(['slope0', 'slope1'] as const), 'effects', g * 0.9, s.ball.x, s.ball.y, s.ball.z, e.what === 'wall' ? 1.12 : vary(0.95, 1.05));
            break;
          }
          case 'dive': { const p = s.players[e.player]; play('slide', 'effects', 0.8, p.x, 0.2, p.z, vary(0.95, 1.08)); play(pick(['huff0', 'huff1'] as const), 'effects', 0.5, p.x, 1, p.z); break; }
          case 'call': { const p = s.players[e.player]; play(pick(['shout0', 'shout1'] as const), 'effects', 0.6, p.x, 1.5, p.z, vary(0.94, 1.08)); break; }
          case 'serve': {
            const w = m.pointsToWin - 1; const was = hush; hush = !m.config.endless && (s.score[0] === w || s.score[1] === w || s.golden);
            if (hush && !was) play('trumpetB', 'music', 0.4, 0, 2.5, BACK_Z + 4, 0.9);
            break;
          }
          case 'point': {
            hush = false; excited = e.reason === 'macaw' ? 1 : 0.5; musicFrom = ac.currentTime + 1.2;
            if (e.reason === 'macaw') { shoutCrowd('explode', 1); play('trumpetA', 'music', 0.7, -4, 2.5, BACK_Z + 4, 1.12, ac.currentTime + 0.5); } else shoutCrowd(e.team === mine ? 'cheer' : 'groan', 0.65);
            break;
          }
          case 'over': hush = false; shoutCrowd('explode', 0.9); break;
          default:
        }
      }
    },
    frame(dt, session, tension, listener) {
      if (!ac || ac.state !== 'running') return;
      const now = ac.currentTime; const L = ac.listener;
      if (L.positionX) {
        L.positionX.value = listener.x; L.positionY.value = listener.y; L.positionZ.value = listener.z;
        L.forwardX.value = Math.sin(listener.yaw); L.forwardY.value = 0; L.forwardZ.value = -Math.cos(listener.yaw); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
      } else { L.setPosition(listener.x, listener.y, listener.z); L.setOrientation(Math.sin(listener.yaw), 0, -Math.cos(listener.yaw), 0, 1, 0); }
      excited = Math.max(0, excited - dt * 0.22);
      if ((bedTimer -= dt) <= 0) {
        bedTimer = 0.12; const size = crowdSize(); const match = scene === 'match';
        // Silence avant la balle de match, puis la foule remonte avec l'échange.
        const quiet = hush && session?.match.state.phase === 'serve'; duck = quiet ? HUSH : 1; const k = Math.min(1, Math.max(0, tension) * 0.8 + excited * 0.6);
        const low = match ? (0.34 - k * 0.12) * size * duck : 0.1; const high = match ? k * k * 0.62 * size * duck : 0;
        setBed(beds.murmurE, low, quiet ? 0.18 : 0.4); setBed(beds.murmurW, low, quiet ? 0.18 : 0.4); setBed(beds.murmurN, match && venue === 'copan' ? low * 0.9 : 0, quiet ? 0.18 : 0.4);
        setBed(beds.tenseE, high, quiet ? 0.15 : 0.5); setBed(beds.tenseW, high, quiet ? 0.15 : 0.5); setBed(beds.wind, ambience === 'dawn' ? 0.28 : 0.2, 1);
      }
      nature(now); music(now, session, tension);
      if (session && !session.paused) players(now, session);
    },
    ui(sound) {
      if (!ac || ac.state !== 'running') return;
      const l = ac.listener; const x = l.positionX?.value ?? 0; const y = l.positionY?.value ?? 0; const z = l.positionZ?.value ?? 0;
      play(sound, sound === 'win' || sound === 'lose' ? 'music' : 'effects', 1, x, y, z);
    },
  };
  // Les navigateurs n'autorisent le son qu'après un geste.
  const gesture = (): void => engine.unlock();
  window.addEventListener('pointerdown', gesture, true); window.addEventListener('keydown', gesture, true);
  active = engine;
  return engine;
}
