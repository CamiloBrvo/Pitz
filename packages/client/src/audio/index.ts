/**
 * Moteur sonore. Les sons sont calculés au démarrage par `sounds.ts`, puis joués par des voix réutilisées.
 * Mixage : la frappe creuse un instant la foule et la musique ; la musique s'efface pendant l'échange.
 * Musique ROUGE : tambours, trompes, carapace et hochets, sans mélodie, faute de source.
 */
import { BACK_Z, type Team } from '@pitz/game-core';
import type { Ambience, AudioEngine, CueSound, GameSession, Settings, Venue } from '../app/contracts.ts';
import { steps } from '../render/actors.ts';
import type { Samples } from './dsp.ts';
import { RECIPES, variants, type SoundName } from './sounds.ts';

const VOICES = 40;
/** Niveau de la musique pendant l'échange, et de la foule ou de la musique au moment d'une frappe. */
const RALLY_MUSIC = 0.45; const DIP = 0.42;
const HUSH = 0.07;
type Bus = 'effects' | 'crowd' | 'music';
interface Slot { gain: GainNode; pan: PannerNode; bus: Bus | null; source: AudioBufferSourceNode | null; end: number; level: number }
interface Bed { gain: GainNode; level: number }

/** Limiteur commun au jeu et à la page de mesure. */
export function masterChain(ac: BaseAudioContext): { input: GainNode; level: GainNode } {
  const input = ac.createGain(); const comp = ac.createDynamicsCompressor(); const level = ac.createGain();
  comp.threshold.value = -4; comp.knee.value = 4; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
  // Le compresseur ajoute son propre gain : on le retire, puis une courbe douce garantit une crête sous 1.
  const trim = ac.createGain(); trim.gain.value = 0.82;
  const clip = ac.createWaveShaper(); const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; const a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }
  clip.curve = curve;
  input.connect(comp).connect(trim).connect(clip).connect(level).connect(ac.destination);
  return { input, level };
}

/** Seize pas par mesure. Chaque palier ajoute des instruments. Deux mesures alternent. */
type Line = readonly [SoundName, number, string];
const PATTERNS: readonly Line[] = [
  ['drumLow', 1, 'x.......x.......x.......x..x....'], ['drumHigh', 0.6, '....x.......x.x.....x.....x.x...'], ['slitLow', 0.5, '..x...x...x.......x...x..x......'],
  ['shell0', 0.5, '......x.......x.......x...x...x.'], ['slitHigh', 0.45, '...x..x....x..x....x..x..x.x..x.'], ['rattle0', 0.55, 'x.x.x.x.x.x.x.x.x.x.x.x.x.xxx.x.'], ['shell1', 0.4, '..x..x..x..x..x...x..x..x..x..xx'],
];
/** Menu : un tambour lointain, du bois, beaucoup de vide. */
const CALM: readonly Line[] = [['drumLow', 0.7, 'x...............x.....x.........'], ['slitLow', 0.5, '......x.............x.......x...'], ['shell0', 0.3, '..............x...............x.'], ['slitHigh', 0.35, '..........x.................x...']];
/** Entrée des joueurs : le pas d'une marche, qui se remplit. */
const MARCH: readonly Line[] = [['drumLow', 1, 'x...x...x...x...x...x...x...x...'], ['rattle0', 0.7, '..x...x...x...x...x...x...x...x.'], ['drumHigh', 0.65, '......x.......xx......x.....x.xx'], ['slitLow', 0.5, 'x..x..x.x..x..x.x..x..x.x..x..x.'], ['shell1', 0.45, '..xx..xx..xx..xx..xx..xx..xxxxxx']];

let active: AudioEngine | null = null;
/** Moteur créé en dernier : l'interface s'y relie seule. */
export const activeAudio = (): AudioEngine | null => active;

type Bank = Record<'perfect' | 'good' | 'poor' | 'dig' | 'slap' | 'sub' | 'body' | 'bounceHard' | 'bounceSoft' | 'earthHard' | 'earthSoft' | 'slope' | 'wall' | 'macaw' | 'stepStone' | 'stepEarth' | 'scuffStone' | 'scuffEarth' | 'slideStone' | 'slideEarth' | 'cloth' | 'whoosh' | 'breath' | 'huff' | 'shout' | 'cheer' | 'groan' | 'explode' | 'ooh' | 'heckle' | 'bird', { names: SoundName[]; last: number }>;
const bank = Object.fromEntries((['perfect', 'good', 'poor', 'dig', 'slap', 'sub', 'body', 'bounceHard', 'bounceSoft', 'earthHard', 'earthSoft', 'slope', 'wall', 'macaw', 'stepStone', 'stepEarth', 'scuffStone', 'scuffEarth', 'slideStone', 'slideEarth', 'cloth', 'whoosh', 'breath', 'huff', 'shout', 'cheer', 'groan', 'explode', 'ooh', 'heckle', 'bird'] as const).map((k) => [k, { names: variants(k), last: -1 }])) as Bank;
/** Variante au hasard, jamais deux fois la même de suite. */
function pick(k: keyof Bank): SoundName { const b = bank[k]; const n = b.names.length; b.last = b.last < 0 ? Math.floor(Math.random() * n) : (b.last + 1 + Math.floor(Math.random() * (n - 1))) % n; return b.names[b.last]; }

/** Mesure hors ligne : le vrai moteur, dans un contexte que la page de mesure fait avancer elle-même. */
export interface Offline { context: OfflineAudioContext; samples: ReadonlyMap<SoundName, Samples> }
/** Joueur suivi par le moteur : vitesse et geste de l'image précédente. */
interface Trace { vx: number; vz: number; ax: number; az: number; action: string; rest: number }

export function createAudio(settings: Settings, offline?: Offline): AudioEngine {
  let ac: BaseAudioContext | null = null; let samples: Map<SoundName, Samples> | null = new Map(); let waiting = false;
  const live = (): boolean => ac !== null && (offline !== undefined || ac.state === 'running'); let master: GainNode | null = null;
  const buses = {} as Record<Bus, GainNode>; const dips = {} as Record<'crowd' | 'music', GainNode>; let bandGain: GainNode | null = null; let bandLevel = 1;
  const slots: Slot[] = []; const buffers = new Map<SoundName, AudioBuffer>();
  const beds: Partial<Record<'murmurE' | 'murmurW' | 'murmurN' | 'tenseE' | 'tenseW' | 'wind', Bed>> = {};
  let scene: 'menu' | 'match' = 'menu'; let venue: Venue = 'copan'; let ambience: Ambience = 'dawn';
  let next = 0; let beat = 0; let nextBeat = 0; let musicFrom = 0; let nextBird = 0; let nextBreath = 0; let inhale = false; let nextHeckle = 0; let duck = 1; let bedTimer = 0; let hush = false; let excited = 0; let warm = 0;
  /** Marche d'entrée en cours, depuis cet instant ; -1 sinon. */
  let march = -1; let fanfare = -1; let heard = steps.count; let side = 0;
  const traces: Trace[] = Array.from({ length: 8 }, () => ({ vx: 0, vz: 0, ax: 0, az: 0, action: 'idle', rest: 0 }));

  const vary = (a: number, b: number): number => a + Math.random() * (b - a);

  function play(name: SoundName, bus: Bus, gain: number, x: number, y: number, z: number, rate = 1, when = 0): void {
    const b = buffers.get(name);
    if (!ac || !b || gain < 0.004 || !live()) return;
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
  function panner(c: BaseAudioContext): PannerNode {
    const p = c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 5; p.rolloffFactor = 0.75; return p;
  }
  function setBed(b: Bed | undefined, level: number, slow = 0.35): void {
    if (!b || !ac || Math.abs(b.level - level) < 0.004) return;
    b.level = level; b.gain.gain.setTargetAtTime(level, ac.currentTime, slow);
  }

  function store(name: SoundName, data: Samples): void {
    if (!ac) { samples?.set(name, data); return; }
    const b = ac.createBuffer(1, data.length, RECIPES[name].rate); b.copyToChannel(data, 0); buffers.set(name, b);
    if (name === 'wind') beds.wind = bed('wind', 0, 9, -10, 0, 1);
    else if (name === 'murmur') { beds.murmurE = bed('murmur', 13, 6, 0, 0, 1); beds.murmurW = bed('murmur', -13, 6, 0, 2.7, 0.95); beds.murmurN = bed('murmur', 0, 4, -27, 5.1, 1.05); } else if (name === 'tense') { beds.tenseE = bed('tense', 13, 6, 2, 0, 1); beds.tenseW = bed('tense', -13, 6, -2, 2.2, 0.94); }
  }
  /** Calcul dans un fil à part, dès la création : tout est prêt au premier geste. À défaut, par tranches entre deux images. */
  function compute(): void {
    if (offline) { samples = new Map(offline.samples); return; }
    const slowly = async (): Promise<void> => { for (const name of Object.keys(RECIPES) as SoundName[]) { if (!buffers.has(name) && !samples?.has(name)) store(name, RECIPES[name].make()); await new Promise((ok) => { setTimeout(ok, 0); }); } };
    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ name: SoundName; data: Samples } | null>) => { if (e.data) store(e.data.name, e.data.data); else w.terminate(); };
      w.onerror = () => { w.terminate(); void slowly(); };
    } catch { void slowly(); }
  }

  function volumes(): void {
    if (!ac || !master) return;
    const t = ac.currentTime; const v = settings.volume;
    master.gain.setTargetAtTime(v.master, t, 0.03);
    buses.effects.gain.setTargetAtTime(v.effects, t, 0.03); buses.crowd.gain.setTargetAtTime(v.crowd * 1.55, t, 0.03); buses.music.gain.setTargetAtTime(v.music * 1.6, t, 0.03);
  }

  const crowdSize = (): number => (venue === 'copan' ? 1 : 0.4);
  /** Les partisans de l'équipe du sud sont à l'est, les autres à l'ouest. */
  const stand = (team: Team): number => (team === 0 ? 12 : -12);
  const jingle = (name: SoundName, gain: number, delay = 0): void => { const l = ac!.listener; play(name, 'music', gain, l.positionX?.value ?? 0, l.positionY?.value ?? 0, l.positionZ?.value ?? 0, 1, ac!.currentTime + delay); };
  /** Une frappe lointaine reste lisible : on rend une partie de ce que la distance enlève. */
  const carry = (x: number, z: number): number => { const l = ac!.listener; return 1 + Math.min(1.6, Math.hypot(x - (l.positionX?.value ?? 0), z - (l.positionZ?.value ?? 0)) * 0.065); };
  /** Creuse la foule et la musique le temps d'un choc, pour qu'il passe devant. */
  function dip(depth: number): void {
    if (!ac) return; const t = ac.currentTime;
    for (const b of ['crowd', 'music'] as const) { const g = dips[b].gain; g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, 0.004); g.setTargetAtTime(1, t + 0.09, 0.11); }
  }
  function trumpets(gain: number, at: number): void { play('trumpetA', 'music', gain, -4, 2.5, BACK_Z + 4, vary(0.99, 1.01), at); play('trumpetB', 'music', gain * 0.8, 4, 2.5, BACK_Z + 4, vary(0.99, 1.01), at + 0.7); }

  function music(now: number, session: GameSession | null, tension: number): void {
    const s = session?.match.state;
    // Trompes du début : une cinématique d'entrée les joue à son heure ; sans elle, elles partent seules.
    if (fanfare > 0 && now > fanfare) { fanfare = -1; if (scene === 'match') trumpets(0.8, now); }
    const entering = march >= 0; if (entering && ((s && s.tick > 90) || now - march > 22)) march = -1;
    const playing = scene === 'match' && s && !session!.paused && s.phase !== 'over' && !hush;
    if (!playing && !entering && scene === 'match') { nextBeat = 0; return; }
    const want = scene === 'match' && s && s.phase === 'rally' ? RALLY_MUSIC : 1;
    if (bandGain && want !== bandLevel) { bandLevel = want; bandGain.gain.setTargetAtTime(want, now, want < 1 ? 0.25 : 0.6); }
    const progress = playing && !session!.match.config.endless ? Math.min(1, Math.max(s.score[0], s.score[1]) / session!.match.pointsToWin) : 0;
    const since = entering ? now - march : 0;
    const bpm = entering ? 84 + Math.min(34, since * 3) : scene === 'menu' ? 54 : 64 + progress * 44 + tension * 14;
    if (nextBeat < now) nextBeat = now + 0.06;
    if (now < musicFrom && !entering) return;
    const lines = entering ? MARCH : scene === 'menu' ? CALM : PATTERNS;
    const layers = entering ? 1 + Math.floor(since / 1.9) : scene === 'menu' ? CALM.length : 2 + Math.floor(progress * 4 + tension * 1.5);
    const quiet = entering ? Math.min(1, 0.45 + since * 0.07) : scene === 'menu' ? 0.75 : venue === 'copan' ? 0.5 + 0.25 * progress : 0.32;
    // Programmé un peu en avance : le tempo ne dépend pas des images.
    while (nextBeat < now + 0.14) {
      const i = beat % 32;
      for (let k = 0; k < layers && k < lines.length; k++) {
        const [name, g, p] = lines[k];
        if (p[i] === 'x' && (scene === 'match' || beat % 128 < 96)) play(name === 'rattle0' && beat % 3 === 0 ? 'rattle1' : name, 'music', g * quiet * vary(0.72, 1) * (i % 4 ? 0.88 : 1), k % 2 ? 3 : -3, 2.5, scene === 'menu' ? -6 : BACK_Z + 4, vary(0.98, 1.02), nextBeat + vary(0, 0.009));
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
    else play(pick('bird'), 'crowd', (dawn ? 0.75 : 0.4) * (scene === 'match' ? 0.5 : 0.9), Math.cos(a) * d, 9, Math.sin(a) * d, vary(0.9, 1.12));
  }

  const soil = (z: number): boolean => venue !== 'copan' || Math.abs(z) > BACK_Z + 6;

  /** Appuis réels : `Actors` note chaque pied au moment où il se pose. */
  function feet(session: GameSession): void {
    const ps = session.match.state.players; heard = Math.max(heard, steps.count - 8);
    for (; heard < steps.count; heard++) {
      const q = steps.ring[heard % steps.ring.length]; let near = 0; let best = Infinity;
      for (let i = 0; i < ps.length; i++) { const d = (ps[i].x - q.x) ** 2 + (ps[i].z - q.z) ** 2; if (d < best) { best = d; near = i; } }
      const mine = near === session.localId; const v = Math.min(8, q.speed); side = 1 - side;
      // Marche presque muette, sprint bien posé. Le pied gauche et le droit ne sonnent pas pareil.
      play(pick(soil(q.z) ? 'stepEarth' : 'stepStone'), 'effects', (0.16 + 0.8 * (v / 7) ** 1.5) * (mine ? 1 : 0.75) * vary(0.82, 1.08), q.x, 0, q.z, vary(0.94, 1.05) * (side ? 1.03 : 0.98) * (1.06 - v * 0.018));
      if (v > 2.6) play(pick('cloth'), 'effects', (mine ? 0.1 : 0.05) + (v - 2.6) * (mine ? 0.04 : 0.02), q.x, 0.9, q.z, vary(0.9, 1.12));
    }
  }

  function players(now: number, dt: number, session: GameSession): void {
    const ps = session.match.state.players; feet(session); if (dt <= 0) return;
    for (let i = 0; i < ps.length && i < 8; i++) {
      const p = ps[i]; const c = traces[i]; const v = Math.hypot(c.vx, c.vz); const k = Math.min(1, dt * 18); const mine = i === session.localId;
      c.ax += ((p.vx - c.vx) / dt - c.ax) * k; c.az += ((p.vz - c.vz) / dt - c.az) * k; c.vx = p.vx; c.vz = p.vz; c.rest -= dt;
      const ground = p.action !== 'dive' && p.action !== 'getUp';
      // Freinage et changement d'appui : la part de l'accélération qui s'oppose à la course ou la coupe.
      const along = v > 0.5 ? (c.ax * p.vx + c.az * p.vz) / v : 0; const across = v > 0.5 ? Math.abs(c.ax * p.vz - c.az * p.vx) / v : 0; const bite = Math.max(-along, across * 0.8);
      if (ground && v > 2.2 && bite > 11 && c.rest <= 0) { c.rest = 0.28; play(pick(soil(p.z) ? 'scuffEarth' : 'scuffStone'), 'effects', Math.min(0.7, 0.2 + (bite - 11) * 0.018 + v * 0.03) * (mine ? 1 : 0.7), p.x, 0, p.z, vary(0.9, 1.12)); }
      if (p.action !== c.action) {
        if (p.action === 'swing') play(pick('whoosh'), 'effects', (mine ? 0.4 : 0.25) + p.charge * 0.25, p.x, 1, p.z, vary(0.92, 1.05) + p.charge * 0.12);
        else if (p.action === 'getUp') { play(pick('cloth'), 'effects', 0.4, p.x, 0.5, p.z, 0.85); play(pick(soil(p.z) ? 'stepEarth' : 'stepStone'), 'effects', 0.3, p.x, 0, p.z, 0.85, now + 0.16); } else if (p.action === 'charge') play(pick('cloth'), 'effects', mine ? 0.28 : 0.15, p.x, 0.9, p.z, 0.9);
        c.action = p.action;
      }
    }
    // Le souffle du joueur suit sa fatigue : inspirer, expirer, de plus en plus court.
    const me = ps[session.localId]; const tired = 1 - me.stamina / 100;
    if (tired > 0.3 && now > nextBreath) { inhale = !inhale; nextBreath = now + (inhale ? 1.35 : 1.7) - tired * 0.85; play(pick('breath'), 'effects', 0.16 + tired * 0.55, me.x, 1.4, me.z, vary(0.95, 1.05) + tired * 0.22); }
  }

  /** Des gens crient dans la foule, plus souvent quand l'échange dure. */
  function hecklers(now: number, heat: number): void {
    if (now < nextHeckle || duck < 1) return;
    nextHeckle = now + vary(0.6, 2) / (0.22 + heat) / crowdSize(); const s = Math.random();
    const x = s < 0.42 ? 12 : s < 0.84 ? -12 : vary(-7, 7); play(pick('heckle'), 'crowd', (0.3 + heat * 0.65) * vary(0.55, 1), x, 5, s < 0.84 ? vary(-13, 13) : -26, vary(0.88, 1.14));
  }

  const engine: AudioEngine = {
    unlock() {
      if (ac) { if (!offline && ac.state !== 'running') void (ac as AudioContext).resume(); return; }
      const Ctor = globalThis.AudioContext as typeof AudioContext | undefined;
      if (!offline && !Ctor) return;
      ac = offline ? offline.context : new Ctor!({ latencyHint: 'interactive' }); const c = ac;
      const chain = masterChain(c); master = chain.level;
      for (const b of ['effects', 'crowd', 'music'] as const) buses[b] = c.createGain();
      buses.effects.connect(chain.input);
      for (const b of ['crowd', 'music'] as const) { dips[b] = c.createGain(); dips[b].connect(chain.input); }
      buses.crowd.connect(dips.crowd); bandGain = c.createGain(); buses.music.connect(bandGain).connect(dips.music);
      for (let i = 0; i < VOICES; i++) { const gain = c.createGain(); const pan = panner(c); gain.connect(pan); slots.push({ gain, pan, bus: null, source: null, end: 0, level: 0 }); }
      volumes(); musicFrom = c.currentTime + 1.5; const ready = samples; samples = null; ready?.forEach((d, n) => { store(n, d); });
      if (fanfare > 0) fanfare = c.currentTime + 0.4; if (waiting) march = c.currentTime;
      if (offline) return;
      const own = c as AudioContext; void own.resume();
      document.addEventListener('visibilitychange', () => { if (document.hidden) void own.suspend().catch(() => { /* contexte déjà fermé */ }); else void own.resume().catch(() => { /* le prochain geste relancera le son */ }); });
      if (document.hidden) void own.suspend();
    },
    settingsChanged: volumes,
    setScene(s, v, a) {
      scene = s; venue = v; ambience = a; hush = false; excited = 0; beat = 0; nextBeat = 0; march = -1; waiting = false; heard = steps.count; for (const c of traces) { c.vx = c.vz = c.ax = c.az = c.rest = 0; c.action = 'idle'; }
      fanfare = s === 'match' && v === 'copan' ? (ac ? ac.currentTime + 0.4 : 1) : -1;
      if (ac) musicFrom = ac.currentTime + (s === 'match' ? 3 : 1.5);
    },
    events(events, session) {
      if (!ac) return;
      const m = session.match; const s = m.state; const mine = s.players[session.localId].team;
      for (const e of events) {
        switch (e.type) {
          case 'strike': {
            const p = s.players[e.player]; const local = e.player === session.localId; const b = s.ball;
            const power = 0.72 + 0.28 * Math.min(1, e.speed / 15);
            const q = e.quality; const full = q === 'perfect'; const loud = power * (local ? 1.12 : 0.95) * (q === 'dig' ? 0.72 : q === 'good' ? 1.12 : 1) * carry(b.x, b.z); const rate = vary(0.96, 1.045) * (1.04 - e.charge * 0.09);
            // Trois couches tirées séparément : cœur, claquement, masse. Seule la parfaite a les trois à plein.
            play(pick(q), 'effects', loud, b.x, b.y, b.z, rate);
            if (q !== 'dig') play(pick('slap'), 'effects', loud * (full ? 0.62 : q === 'good' ? 0.17 : 0.1) * vary(0.8, 1.1), b.x, b.y, b.z, vary(0.9, 1.12) * (q === 'poor' ? 0.75 : 1));
            if (full) play(pick('sub'), 'effects', loud * (0.45 + e.charge * 0.35), b.x, b.y, b.z, vary(0.95, 1.05));
            dip(full ? DIP : q === 'good' ? 0.5 : 0.65);
            play(pick('cloth'), 'effects', 0.3, p.x, 0.9, p.z, vary(0.85, 1));
            if (e.charge > 0.5) play(pick('huff'), 'effects', 0.35 + e.charge * 0.25, p.x, 1.4, p.z, vary(0.9, 1.1));
            if (full) { excited = Math.min(1, excited + 0.25); if (s.rallyTouches > 3 && Math.random() < 0.6) play(pick('ooh'), 'crowd', 0.5 * crowdSize(), stand(p.team), 5, vary(-8, 8), vary(0.94, 1.06), ac.currentTime + 0.22); }
            break;
          }
          case 'whiff': { const p = s.players[e.player]; play(pick('huff'), 'effects', 0.5, p.x, 1.3, p.z, 1.15); break; }
          case 'body': { const p = s.players[e.player]; play(pick('body'), 'effects', 0.8, p.x, 1, p.z, vary(0.95, 1.05)); break; }
          case 'bounce': {
            // Un choc lent est rond et mat, un choc rapide claque.
            const h = Math.min(1, Math.max(0, (e.speed - 2.5) / 7)); const g = Math.min(1, (e.speed / 11) ** 1.2); const dirt = soil(e.z); const rate = vary(0.95, 1.05) + Math.min(0.08, e.speed * 0.005);
            play(pick(dirt ? 'earthSoft' : 'bounceSoft'), 'effects', g * 1.1 * Math.sqrt(1 - h * 0.8), e.x, 0, e.z, rate); play(pick(dirt ? 'earthHard' : 'bounceHard'), 'effects', g * Math.sqrt(h), e.x, 0, e.z, rate); break;
          }
          case 'surface': {
            const g = Math.min(1, (e.speed / 11) ** 1.2);
            if (e.what === 'macaw') {
              play(pick('macaw'), 'effects', 0.6 + g * 0.6, s.ball.x, s.ball.y, s.ball.z, vary(0.96, 1.04)); dip(0.5);
              // Touché sans marquer : la foule retient son souffle.
              if (!events.some((o) => o.type === 'point')) play('gasp', 'crowd', 0.7 * crowdSize(), Math.sign(s.ball.x) * 12, 5, s.ball.z, vary(0.95, 1.05), ac.currentTime + 0.1);
            } else play(pick(e.what === 'wall' ? 'wall' : 'slope'), 'effects', g * 0.9, s.ball.x, s.ball.y, s.ball.z, vary(0.94, 1.06));
            break;
          }
          case 'dive': { const p = s.players[e.player]; play(pick(soil(p.z) ? 'slideEarth' : 'slideStone'), 'effects', 0.8, p.x, 0.2, p.z, vary(0.93, 1.08)); play(pick('cloth'), 'effects', 0.5, p.x, 0.5, p.z, 0.9); play(pick('huff'), 'effects', 0.5, p.x, 1, p.z); break; }
          case 'call': { const p = s.players[e.player]; play(pick('shout'), 'effects', 0.6, p.x, 1.5, p.z, vary(0.94, 1.08)); break; }
          case 'serve': {
            const w = m.pointsToWin - 1; const was = hush; hush = !m.config.endless && (s.score[0] === w || s.score[1] === w || s.golden);
            if (hush && !was) jingle('matchPoint', 0.8);
            break;
          }
          case 'point': {
            hush = false; const macaw = e.reason === 'macaw'; const t = ac.currentTime; excited = macaw ? 1 : 0.5; musicFrom = t + (macaw ? 3 : 1.9); const g = crowdSize();
            const x = stand(e.team); const last = s.phase === 'over' || events.some((o) => o.type === 'over');
            // Le camp qui marque explose, l'autre soupire.
            if (macaw) { play(pick('explode'), 'crowd', g * 1.5, x, 5, 0, vary(0.97, 1.03)); play(pick('explode'), 'crowd', g * 1.05, -x, 5, 0, vary(0.88, 0.94), t + 0.09); if (g === 1) play(pick('explode'), 'crowd', 1.1, 0, 4, -26, 1.07, t + 0.05); } else { play(pick('cheer'), 'crowd', g * 1.1, x, 5, 0, vary(0.95, 1.05), t + 0.04); play(pick('groan'), 'crowd', g * 0.8, -x, 5, 0, vary(0.95, 1.05), t + 0.12); if (g === 1) play(pick(e.team === mine ? 'cheer' : 'groan'), 'crowd', 0.4, 0, 4, -26, 1.05, t + 0.1); }
            if (!last && !m.config.endless) jingle(macaw && e.team === mine ? 'jackpot' : e.team === mine ? 'point' : 'lost', macaw ? 0.85 : 0.7, 0.28);
            break;
          }
          case 'over': hush = false; play(pick('explode'), 'crowd', 1.5 * crowdSize(), stand(e.winner), 5, 0, vary(0.96, 1.03)); play(pick('explode'), 'crowd', crowdSize(), 0, 4, -26, 1.06, ac.currentTime + 0.08); jingle(e.winner === mine ? 'win' : 'lose', 0.95, 0.55); break;
          default:
        }
      }
    },
    frame(dt, session, tension, listener) {
      if (!ac || !live()) return;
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
        const low = match ? (0.23 - k * 0.06) * size * duck : 0.13; const high = match ? k ** 1.5 * 0.95 * size * duck : 0;
        // Chaque tribune pousse quand son camp tient la balle.
        const st = session?.match.state; const lead = st && st.phase === 'rally' && st.lastTouchTeam !== null ? (st.lastTouchTeam === 0 ? 1 : -1) : 0;
        setBed(beds.murmurE, low, quiet ? 0.18 : 0.4); setBed(beds.murmurW, low, quiet ? 0.18 : 0.4); setBed(beds.murmurN, match && venue === 'copan' ? low * 0.9 : 0, quiet ? 0.18 : 0.4);
        setBed(beds.tenseE, high * (1 + lead * 0.3), quiet ? 0.15 : 0.45); setBed(beds.tenseW, high * (1 - lead * 0.3), quiet ? 0.15 : 0.45);
        warm = k; setBed(beds.wind, (match ? 0.11 : 0.26) * (ambience === 'dawn' ? 1 : 0.75), 1);
      }
      nature(now); music(now, session, tension);
      if (scene === 'match' && !session?.paused) hecklers(now, warm);
      if (session && !session.paused) players(now, dt, session); else heard = steps.count;
    },
    ui(sound) {
      if (!ac || !live()) return;
      const l = ac.listener; const x = l.positionX?.value ?? 0; const y = l.positionY?.value ?? 0; const z = l.positionZ?.value ?? 0;
      play(sound, sound === 'win' || sound === 'lose' ? 'music' : 'effects', 1, x, y, z);
    },
  };
  engine.cue = (sound: CueSound) => {
    if (sound === 'trumpets' && scene === 'match' && march < 0 && fanfare > 0) { fanfare = -1; if (ac) march = ac.currentTime; else waiting = true; beat = 0; nextBeat = 0; }
    if (!ac || !live()) return;
    const t = ac.currentTime; const g = crowdSize();
    if (sound === 'trumpets') trumpets(0.9, t);
    // Le coup de tambour ferme la marche : le silence qui suit appartient au face-à-face.
    else if (sound === 'drum') { march = -1; musicFrom = t + 2; for (const [n, d, k] of [['drumLow', 0, 1], ['drumHigh', 0.01, 0.6], ['drumLow', 0.24, 0.75]] as const) { const l = ac.listener; play(n, 'music', k, l.positionX?.value ?? 0, l.positionY?.value ?? 0, l.positionZ?.value ?? 0, 0.97, t + d); } } else if (sound === 'cheer') { play(pick('cheer'), 'crowd', 0.9 * g, 12, 5, 0, vary(0.96, 1.04)); play(pick('cheer'), 'crowd', 0.75 * g, -12, 5, 0, vary(0.9, 0.97), t + 0.06); } else if (sound === 'gasp') { play('gasp', 'crowd', g, 12, 5, 0); play('gasp', 'crowd', 0.8 * g, -12, 5, 0, 0.94, t + 0.05); } else { const l = ac.listener; play('gust', 'crowd', 0.9, (l.positionX?.value ?? 0) - 3, l.positionY?.value ?? 0, l.positionZ?.value ?? 0, vary(0.92, 1.05)); }
  };
  compute();
  if (offline) return engine;
  // Les navigateurs n'autorisent le son qu'après un geste.
  const gesture = (): void => engine.unlock();
  window.addEventListener('pointerdown', gesture, true); window.addEventListener('keydown', gesture, true);
  active = engine;
  return engine;
}
