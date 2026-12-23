/**
 * Moteur sonore. Les sons sont calculés au démarrage par `sounds.ts`, puis joués par des voix réutilisées.
 * Mixage : la frappe creuse un instant la foule et la musique ; la musique s'efface pendant l'échange.
 * Musique : `drums.ts` décide de ce que jouent les musiciens. Rythmes ROUGE, sans mélodie, faute de source.
 */
import { BACK_Z, type Team } from '@pitz/game-core';
import type { Ambience, AudioEngine, CueSound, GameSession, Settings, Venue } from '../app/contracts.ts';
import { steps } from '../render/actors.ts';
import type { Samples } from './dsp.ts';
import { Drums, type Strike } from './drums.ts';
import { RECIPES, variants, type SoundName } from './sounds.ts';

/** Trois réserves de voix : un roulement ne prend jamais la voix d'une frappe, et chaque voix reste branchée au même endroit. */
const POOL = { effects: { base: 0, size: 24 }, crowd: { base: 24, size: 22 }, music: { base: 46, size: 38 } } as const;
/** Part renvoyée par la pierre de la cour. */
const ECHO = { effects: 0.34, crowd: 0.22 };
/** Ce qui reste de la foule et des tambours au moment d'une frappe : d'un autre joueur, puis la sienne. */
const DIP = 0.34; const OWN_DIP = 0.16;
const HUSH = 0.07;
type Bus = 'effects' | 'crowd' | 'music';
interface Slot { gain: GainNode; pan: PannerNode; bus: Bus; source: AudioBufferSourceNode | null; start: number; end: number; level: number; /** Signal qui suit l'oreille : décalage à droite, en mètres. */ near: number | null }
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
  // Sous 34 Hz, un haut-parleur s'agite sans qu'on entende rien : on rend cette réserve au reste.
  const floor = ac.createBiquadFilter(); floor.type = 'highpass'; floor.frequency.value = 34; floor.Q.value = 0.7;
  input.connect(floor).connect(comp).connect(trim).connect(clip).connect(level).connect(ac.destination);
  return { input, level };
}

/** Compteurs du banc de mesure : réserve pleine, son refusé. */
export const usage = { full: 0, refused: 0, effects: 0 };
let active: AudioEngine | null = null;
/** Moteur créé en dernier : l'interface s'y relie seule. */
export const activeAudio = (): AudioEngine | null => active;

type Bank = Record<'perfect' | 'good' | 'poor' | 'dig' | 'slap' | 'sub' | 'body' | 'bounceHard' | 'bounceSoft' | 'earthHard' | 'earthSoft' | 'slope' | 'wall' | 'macaw' | 'stepStone' | 'stepEarth' | 'scuffStone' | 'scuffEarth' | 'slideStone' | 'slideEarth' | 'cloth' | 'whoosh' | 'breath' | 'huff' | 'shout' | 'cheer' | 'groan' | 'explode' | 'ooh' | 'heckle' | 'bird' | 'boom' | 'pax' | 'skin' | 'heart' | 'dull' | 'shiver' | 'stab' | 'high' | 'horn' | 'shell' | 'rattle' | 'grunt' | 'effort' | 'beads' | 'creak' | 'grit' | 'aside' | 'far', { names: SoundName[]; last: number }>;
const bank = Object.fromEntries((['perfect', 'good', 'poor', 'dig', 'slap', 'sub', 'body', 'bounceHard', 'bounceSoft', 'earthHard', 'earthSoft', 'slope', 'wall', 'macaw', 'stepStone', 'stepEarth', 'scuffStone', 'scuffEarth', 'slideStone', 'slideEarth', 'cloth', 'whoosh', 'breath', 'huff', 'shout', 'cheer', 'groan', 'explode', 'ooh', 'heckle', 'bird', 'boom', 'pax', 'skin', 'heart', 'dull', 'shiver', 'stab', 'high', 'horn', 'shell', 'rattle', 'grunt', 'effort', 'beads', 'creak', 'grit', 'aside', 'far'] as const).map((k) => [k, { names: variants(k), last: -1 }])) as Bank;
/** Variante au hasard, jamais deux fois la même de suite. */
function pick(k: keyof Bank): SoundName { const b = bank[k]; const n = b.names.length; b.last = b.last < 0 ? Math.floor(Math.random() * n) : (b.last + 1 + Math.floor(Math.random() * (n - 1))) % n; return b.names[b.last]; }

/** Mesure hors ligne : le vrai moteur, dans un contexte que la page de mesure fait avancer elle-même. */
export interface Offline { context: OfflineAudioContext; samples: ReadonlyMap<SoundName, Samples> }
/** Joueur suivi par le moteur : vitesse et geste de l'image précédente. */
interface Trace { vx: number; vz: number; ax: number; az: number; action: string; rest: number }

export function createAudio(settings: Settings, offline?: Offline): AudioEngine {
  let ac: BaseAudioContext | null = null; let samples: Map<SoundName, Samples> | null = new Map(); let waiting = false;
  const live = (): boolean => ac !== null && (offline !== undefined || ac.state === 'running'); let master: GainNode | null = null;
  const buses = {} as Record<Bus, GainNode>; const dips = {} as Record<'crowd' | 'music', GainNode>;
  let court: ConvolverNode | null = null; let wet: GainNode; let dry: AudioNode; const slots: Slot[] = []; const buffers = new Map<SoundName, AudioBuffer>();
  const beds: Partial<Record<'murmurE' | 'murmurW' | 'murmurN' | 'tenseE' | 'tenseW' | 'wind', Bed>> = {};
  let scene: 'menu' | 'match' = 'menu'; let venue: Venue = 'copan'; let ambience: Ambience = 'dawn';
  const turn = { effects: 0, crowd: 0, music: 0 }; let nextBird = 0; let nextBreath = 0; let inhale = false; let nextHeckle = 0; let nextAside = 0; let nextFar = 0; let filmed = -9; let duck = 1; let bedTimer = 0; let hush = false; let excited = 0; let warm = 0;
  let fanfare = -1; let solemn = false; let heard = steps.count; let earYaw = 0; const ear = { x: 1e9, y: 0, z: 0, yaw: 1e9 };
  const strikeDrum: Strike = (voice, gain, seat, rate, at, close) => {
    const name = voice === 'sag' || voice === 'drone' ? voice : pick(voice); const village = venue === 'copan' ? 1 : 0.7;
    // Signal : tout près, à peine étalé. Accompagnement : l'estrade des musiciens, au sud.
    if (close) play(name, 'music', gain * 0.78 * village, 0, 0, 0, rate, at, seat * 1.4); else play(name, 'music', gain * village, seat * 5, 2.5, scene === 'menu' ? -6 : BACK_Z + 4, rate, at);
  };
  const drums = new Drums(strikeDrum);
  const traces: Trace[] = Array.from({ length: 8 }, () => ({ vx: 0, vz: 0, ax: 0, az: 0, action: 'idle', rest: 0 }));

  const vary = (a: number, b: number): number => a + Math.random() * (b - a);

  function play(name: SoundName, bus: Bus, gain: number, x: number, y: number, z: number, rate = 1, when = 0, near: number | null = null): void {
    const b = buffers.get(name);
    if (!ac || !b || gain < 0.004 || !live()) return;
    const now = ac.currentTime;
    // Voix libre, sinon celle à qui il reste le moins à dire. Un son mineur ne coupe jamais un son plus fort.
    const { base, size } = POOL[bus]; const from = turn[bus] = (turn[bus] + 1) % size;
    let s = slots[base + from]; let least = Infinity;
    for (let i = 0; i < size; i++) {
      const c = slots[base + ((from + i) % size)];
      if (c.end <= now) { s = c; least = 0; break; }
      const left = (c.end - now) * c.level; if (left < least) { least = left; s = c; }
    }
    if (least > 0) { usage.full++; if (gain < s.level * 0.5) { usage.refused++; if (bus === 'effects') usage.effects++; return; } }
    if (s.source) { try { s.source.stop(); } catch { /* déjà arrêtée */ } s.source.disconnect(); s.source = null; }
    s.near = near; if (near === null) { s.pan.positionX.value = x; s.pan.positionY.value = y; s.pan.positionZ.value = z; } else follow(s);
    s.gain.gain.value = gain; s.level = gain;
    const src = ac.createBufferSource(); src.buffer = b; src.playbackRate.value = rate; src.connect(s.gain);
    const at = Math.max(now, when); src.start(at); s.source = src; s.start = at; s.end = at + b.duration / rate;
  }
  /** Place un signal devant l'oreille ; rappelé à chaque image, car la caméra peut couper en plein son. */
  function follow(s: Slot): void { const l = ac!.listener; const c = Math.cos(earYaw); const q = Math.sin(earYaw); const n = s.near!; s.pan.positionX.value = (l.positionX?.value ?? 0) + q * 3 + c * n; s.pan.positionY.value = l.positionY?.value ?? 0; s.pan.positionZ.value = (l.positionZ?.value ?? 0) - c * 3 + q * n; }
  /** Oublie les coups déjà programmés : on ne marque pas un point dans le menu. */
  function forget(): void { const now = ac!.currentTime; for (const s of slots) if (s.source && s.start > now && s.bus !== 'effects') { try { s.source.stop(); } catch { /* déjà arrêtée */ } s.source.disconnect(); s.source = null; s.end = 0; } }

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
    if (name === 'echoL' || name === 'echoR') { stone(); return; }
    if (name === 'wind') beds.wind = bed('wind', 0, 9, -10, 0, 1);
    else if (name === 'murmur') { beds.murmurE = bed('murmur', 13, 6, 0, 0, 1); beds.murmurW = bed('murmur', -13, 6, 0, 2.7, 0.95); beds.murmurN = bed('murmur', 0, 4, -27, 5.1, 1.05); } else if (name === 'tense') { beds.tenseE = bed('tense', 13, 6, 2, 0, 1); beds.tenseW = bed('tense', -13, 6, -2, 2.2, 0.94); }
  }
  /** Branche l'écho de la cour quand ses deux oreilles sont prêtes. Le village, en terre et ouvert, n'en a pas. */
  function stone(): void {
    const l = buffers.get('echoL'); const r = buffers.get('echoR'); if (!ac || !l || !r || court) return;
    // La convolution exige la fréquence du contexte, qui dépend de la carte son : on rééchantillonne.
    const both = ac.createBuffer(2, Math.floor(Math.min(l.duration, r.duration) * ac.sampleRate) - 2, ac.sampleRate); const k = l.sampleRate / ac.sampleRate;
    for (let c = 0; c < 2; c++) { const from = (c ? r : l).getChannelData(0); const to = both.getChannelData(c); for (let i = 0; i < to.length; i++) { const p = i * k; const n = Math.floor(p); to[i] = (from[n] + (from[Math.min(from.length - 1, n + 1)] - from[n]) * (p - n)) * Math.sqrt(k); } }
    court = ac.createConvolver(); court.normalize = false; court.buffer = both; wet.connect(court).connect(dry);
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

  /** Hauteur de voix d'un joueur, un peu mouvante. */
  const timbre = (i: number): number => (0.92 + ((i * 0.37) % 1) * 0.2) * vary(0.97, 1.04);
  const crowdSize = (): number => (venue === 'copan' ? 1 : 0.4);
  /** Les partisans de l'équipe du sud sont à l'est, les autres à l'ouest. */
  const stand = (team: Team): number => (team === 0 ? 12 : -12);
  const jingle = (name: SoundName, gain: number, delay = 0): void => { play(name, 'music', gain, 0, 0, 0, 1, ac!.currentTime + delay, 0); };
  /** Une frappe lointaine reste lisible : on rend une partie de ce que la distance enlève. */
  const carry = (x: number, z: number): number => { const l = ac!.listener; return 1 + Math.min(1.6, Math.hypot(x - (l.positionX?.value ?? 0), z - (l.positionZ?.value ?? 0)) * 0.065); };
  /** Creuse la foule et la musique le temps d'un choc, pour qu'il passe devant. */
  function dip(depth: number, hold = 0.09, quick = 0.0025): void {
    if (!ac) return; const t = ac.currentTime;
    for (const b of ['crowd', 'music'] as const) { const g = dips[b].gain; g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, quick); g.setTargetAtTime(1, t + hold, 0.11); }
  }
  function trumpets(gain: number, at: number): void { play('trumpetA', 'music', gain, -4, 2.5, BACK_Z + 4, vary(0.99, 1.01), at); play('trumpetB', 'music', gain * 0.8, 4, 2.5, BACK_Z + 4, vary(0.99, 1.01), at + 0.7); }

  function music(now: number, session: GameSession | null): void {
    // Trompes du début : une cinématique d'entrée les joue à son heure ; sans elle, elles partent seules.
    if (fanfare > 0 && now > fanfare) { fanfare = -1; if (scene === 'match') trumpets(0.8, now); }
    drums.update(now, session, scene === 'match');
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
  function feet(session: GameSession | null): void {
    heard = Math.max(heard, steps.count - 8);
    for (; heard < steps.count; heard++) {
      const q = steps.ring[heard % steps.ring.length]; if (q.player < 0) continue; const mine = session !== null && q.player === session.localId; const v = Math.min(8, q.speed);
      // Marche presque muette, sprint bien posé. Le pied gauche et le droit ne sonnent pas pareil.
      play(pick(soil(q.z) ? 'stepEarth' : 'stepStone'), 'effects', (0.16 + 0.8 * (v / 7) ** 1.5) * (mine ? 1 : 0.75) * vary(0.82, 1.08), q.x, 0, q.z, vary(0.94, 1.05) * (q.foot ? 1.03 : 0.98) * (1.06 - v * 0.018));
      if (v > 2.6) play(pick('cloth'), 'effects', (mine ? 0.1 : 0.05) + (v - 2.6) * (mine ? 0.04 : 0.02), q.x, 0.9, q.z, vary(0.9, 1.12));
      if (v > 2) play(pick('beads'), 'effects', (mine ? 0.12 : 0.07) + v * (mine ? 0.03 : 0.018), q.x, 1.2, q.z, vary(0.88, 1.12));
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
        // La foule se retient dès que l'on arme son geste, juste avant le contact.
        if (mine && p.action === 'swing') dip(0.55, 0.3);
        if (p.action === 'swing') play(pick('whoosh'), 'effects', (mine ? 0.4 : 0.25) + p.charge * 0.25, p.x, 1, p.z, vary(0.92, 1.05) + p.charge * 0.12);
        else if (p.action === 'getUp') { play(pick('cloth'), 'effects', 0.4, p.x, 0.5, p.z, 0.85); play(pick(soil(p.z) ? 'stepEarth' : 'stepStone'), 'effects', 0.3, p.x, 0, p.z, 0.85, now + 0.16); } else if (p.action === 'charge') { play(pick('cloth'), 'effects', mine ? 0.28 : 0.15, p.x, 0.9, p.z, 0.9); play(pick('creak'), 'effects', mine ? 0.5 : 0.25, p.x, 0.95, p.z, vary(0.9, 1.1), now + 0.05); }
        c.action = p.action;
      }
    }
    // Le souffle du joueur suit sa fatigue : inspirer, expirer, de plus en plus court.
    const me = ps[session.localId]; const tired = 1 - me.stamina / 100;
    if (tired > 0.3 && now > nextBreath) { inhale = !inhale; nextBreath = now + (inhale ? 1.35 : 1.7) - tired * 0.85; play(pick('breath'), 'effects', 0.16 + tired * 0.55, me.x, 1.4, me.z, vary(0.95, 1.05) + tired * 0.22); }
  }

  /** Des gens crient dans la foule, plus souvent quand l'échange dure. */
  function hecklers(now: number, heat: number): void {
    if (duck < 1) { nextHeckle = Math.max(nextHeckle, now + 0.4); return; }
    if (now >= nextHeckle) {
      nextHeckle = now + vary(0.5, 1.8) / (0.25 + heat) / crowdSize(); const s = Math.random();
      // Du premier rang au dernier : la distance change le niveau et l'aigu, donc la hauteur du siège aussi.
      const deep = Math.random(); const x = s < 0.42 ? 9 + deep * 7 : s < 0.84 ? -9 - deep * 7 : vary(-8, 8); play(pick('heckle'), 'crowd', (0.34 + heat * 0.7) * vary(0.5, 1), x, 3.5 + deep * 4, s < 0.84 ? vary(-14, 14) : -24 - deep * 5, vary(0.86, 1.16));
    }
    if (now >= nextAside) {
      nextAside = now + vary(1.1, 3.6) * (1 + heat * 1.6) / crowdSize(); const l = ac!.listener; const side = Math.random() < 0.5 ? 1 : -1;
      play(pick('aside'), 'crowd', vary(0.2, 0.4) * (1 - heat * 0.5), side * vary(8, 10), 3.4, (l.positionZ?.value ?? 0) + vary(-7, 4), vary(0.9, 1.12));
    }
    if (now >= nextFar) { nextFar = now + vary(7, 19); if (venue === 'copan') play(pick('far'), 'crowd', vary(0.5, 0.9), vary(-30, 30), 8, Math.random() < 0.6 ? -55 : 48, vary(0.9, 1.08)); }
  }
  /** Houle propre à une tribune : la rumeur n'est jamais étale. */
  const swell = (now: number, k: number): number => 1 + 0.16 * Math.sin(now * (0.23 + k * 0.05) + k * 2.1) + 0.1 * Math.sin(now * (0.61 + k * 0.07) + k * 4.7);

  const engine: AudioEngine = {
    unlock() {
      if (ac) { drums.stopOpening(); if (!offline && ac.state !== 'running') void (ac as AudioContext).resume(); return; }
      const Ctor = globalThis.AudioContext as typeof AudioContext | undefined;
      if (!offline && !Ctor) return;
      ac = offline ? offline.context : new Ctor!({ latencyHint: 'interactive' }); const c = ac;
      const chain = masterChain(c); master = chain.level;
      for (const b of ['effects', 'crowd', 'music'] as const) buses[b] = c.createGain();
      buses.effects.connect(chain.input); dry = chain.input; wet = c.createGain(); wet.gain.value = venue === 'copan' ? 1 : 0; for (const b of ['effects', 'crowd'] as const) { const send = c.createGain(); send.gain.value = ECHO[b]; buses[b].connect(send).connect(wet); }
      for (const b of ['crowd', 'music'] as const) { dips[b] = c.createGain(); dips[b].connect(chain.input); }
      buses.crowd.connect(dips.crowd); buses.music.connect(dips.music);
      for (const bus of ['effects', 'crowd', 'music'] as const) for (let i = 0; i < POOL[bus].size; i++) { const gain = c.createGain(); const pan = panner(c); gain.connect(pan); pan.connect(buses[bus]); slots.push({ gain, pan, bus, source: null, start: 0, end: 0, level: 0, near: null }); }
      volumes(); const ready = samples; samples = null; ready?.forEach((d, n) => { store(n, d); });
      if (scene === 'match') drums.reset(c.currentTime, true); if (fanfare > 0) fanfare = c.currentTime + 0.4; if (waiting) { waiting = false; drums.march(c.currentTime); }
      if (offline) return;
      const own = c as AudioContext; void own.resume();
      document.addEventListener('visibilitychange', () => { if (document.hidden) void own.suspend().catch(() => { /* contexte déjà fermé */ }); else void own.resume().catch(() => { /* le prochain geste relancera le son */ }); });
      if (document.hidden) void own.suspend();
    },
    settingsChanged: volumes,
    setScene(s, v, a) {
      scene = s; venue = v; ambience = a; hush = false; excited = 0; waiting = false; if (ac) { wet.gain.value = v === 'copan' ? 1 : 0; forget(); drums.reset(ac.currentTime, s === 'match'); } heard = steps.count; for (const c of traces) { c.vx = c.vz = c.ax = c.az = c.rest = 0; c.action = 'idle'; }
      fanfare = s === 'match' && v === 'copan' ? (ac ? ac.currentTime + 0.9 : 1) : -1;
    },
    events(events, session) {
      if (!ac) return;
      if (scene === 'menu') filmed = ac.currentTime;
      const m = session.match; const s = m.state; const mine = s.players[session.localId].team;
      for (const e of events) {
        switch (e.type) {
          case 'strike': {
            const p = s.players[e.player]; const local = e.player === session.localId; const b = s.ball;
            const power = 0.72 + 0.28 * Math.min(1, e.speed / 15);
            // Une amortie bien armée reste une frappe douce.
            const force = e.charge * (e.shot === 'soft' ? 0.3 : 1); const q = e.quality; const full = q === 'perfect'; const loud = power * (local ? 1.12 : q === 'poor' ? 1.45 : 0.98) * (q === 'dig' ? 0.72 : q === 'good' ? 1.12 : 1) * carry(b.x, b.z); const rate = vary(0.96, 1.045) * (1.04 - force * 0.09);
            // Trois couches tirées séparément : cœur, claquement, masse. Seule la parfaite a les trois à plein.
            play(pick(q), 'effects', loud, b.x, b.y, b.z, rate);
            if (q !== 'dig') play(pick('slap'), 'effects', loud * (full ? 0.62 : q === 'good' ? 0.17 : 0.1) * vary(0.8, 1.1), b.x, b.y, b.z, vary(0.9, 1.12) * (q === 'poor' ? 0.75 : 1));
            if (full || q === 'good') play(pick('sub'), 'effects', loud * (full ? 0.45 + force * 0.35 : 0.22 + force * 0.16), b.x, b.y, b.z, vary(0.95, 1.05));
            // Ses propres frappes creusent davantage, même manquées : c'est la réponse du jeu au geste.
            if (local) dip(OWN_DIP, 0.13); else dip(DIP);
            if (e.atMacaw) drums.freeze(ac.currentTime); else { drums.thaw(); if (((full && force > 0.6) || (e.boosted && e.shot === 'flat' && q !== 'poor')) && s.phase === 'rally') drums.answer(ac.currentTime, force); }
            play(pick('cloth'), 'effects', 0.3, p.x, 0.9, p.z, vary(0.85, 1));
            // L'effort suit la force ; chaque joueur garde sa voix.
            if (force > 0.3) play(pick(force > 0.72 ? 'effort' : 'grunt'), 'effects', (0.3 + force * 0.3) * (local ? 1 : 0.8), p.x, 1.5, p.z, timbre(e.player), ac.currentTime + 0.012); else play(pick('huff'), 'effects', 0.3, p.x, 1.4, p.z, timbre(e.player));
            play(pick('beads'), 'effects', 0.3 + force * 0.25, p.x, 1.2, p.z, vary(0.92, 1.1), ac.currentTime + 0.02);
            if (full) { excited = Math.min(1, excited + 0.25); if (s.rallyTouches > 3 && Math.random() < 0.6) play(pick('ooh'), 'crowd', 0.5 * crowdSize(), stand(p.team), 5, vary(-8, 8), vary(0.94, 1.06), ac.currentTime + 0.22); }
            break;
          }
          case 'whiff': { const p = s.players[e.player]; play(pick('huff'), 'effects', 0.5, p.x, 1.3, p.z, 1.15 * timbre(e.player)); play(pick('beads'), 'effects', 0.35, p.x, 1.2, p.z, vary(0.95, 1.1)); break; }
          case 'body': { const p = s.players[e.player]; play(pick('body'), 'effects', 0.8, p.x, 1, p.z, vary(0.95, 1.05)); break; }
          case 'bounce': {
            drums.thaw();
            // Un choc lent est rond et mat, un choc rapide claque.
            const h = Math.min(1, Math.max(0, (e.speed - 2.5) / 7)); const g = Math.min(1, (e.speed / 11) ** 1.2); const dirt = soil(e.z); const rate = vary(0.95, 1.05) + Math.min(0.08, e.speed * 0.005);
            if (h > 0.45 && !dirt) play(pick('grit'), 'effects', (h - 0.3) * 0.8, e.x, 0, e.z, vary(0.9, 1.15));
            play(pick(dirt ? 'earthSoft' : 'bounceSoft'), 'effects', g * 1.1 * Math.sqrt(1 - h * 0.8), e.x, 0, e.z, rate); play(pick(dirt ? 'earthHard' : 'bounceHard'), 'effects', g * Math.sqrt(h), e.x, 0, e.z, rate); break;
          }
          case 'surface': {
            drums.thaw();
            const g = Math.min(1, (e.speed / 11) ** 1.2);
            if (e.what === 'macaw') {
              play(pick('macaw'), 'effects', 0.6 + g * 0.6, s.ball.x, s.ball.y, s.ball.z, vary(0.96, 1.04)); dip(0.5);
              // Touché sans marquer : la foule retient son souffle.
              if (!events.some((o) => o.type === 'point')) play('gasp', 'crowd', 0.7 * crowdSize(), Math.sign(s.ball.x) * 12, 5, s.ball.z, vary(0.95, 1.05), ac.currentTime + 0.1);
            } else { play(pick(e.what === 'wall' ? 'wall' : 'slope'), 'effects', g * 0.9, s.ball.x, s.ball.y, s.ball.z, vary(0.94, 1.06)); if (g > 0.4) play(pick('grit'), 'effects', g * 0.4, s.ball.x, s.ball.y, s.ball.z, vary(0.85, 1.05)); }
            break;
          }
          case 'dive': { const p = s.players[e.player]; play(pick(soil(p.z) ? 'slideEarth' : 'slideStone'), 'effects', 0.8, p.x, 0.2, p.z, vary(0.93, 1.08)); play(pick('cloth'), 'effects', 0.5, p.x, 0.5, p.z, 0.9); play(pick('effort'), 'effects', 0.55, p.x, 0.8, p.z, timbre(e.player) * 1.04); play(pick('huff'), 'effects', 0.4, p.x, 0.4, p.z, timbre(e.player), ac.currentTime + 0.42); play(pick('beads'), 'effects', 0.7, p.x, 0.5, p.z, vary(0.9, 1), ac.currentTime + 0.2); break; }
          case 'call': { const p = s.players[e.player]; play(pick('shout'), 'effects', 0.6, p.x, 1.5, p.z, vary(0.94, 1.08)); break; }
          case 'serve': {
            const w = m.pointsToWin - 1; const was = hush; hush = !m.config.endless && (s.score[0] === w || s.score[1] === w || s.golden);
            if (hush && !was) drums.matchPoint(ac.currentTime);
            break;
          }
          case 'point': {
            hush = false; const macaw = e.reason === 'macaw'; const t = ac.currentTime; excited = macaw ? 1 : 0.5; const g = crowdSize(); const ours = e.team === mine;
            const x = stand(e.team); const last = s.phase === 'over' || events.some((o) => o.type === 'over'); const w = m.pointsToWin;
            /** Importance : longueur de l'échange, approche de la fin, score serré. */
            const weight = Math.min(1, Math.min(1, s.rallyTouches / 14) * 0.35 + (Math.max(s.score[0], s.score[1]) / w) * 0.3 + (Math.abs(s.score[0] - s.score[1]) <= 1 ? 0.2 : 0) + (s.score[e.team] >= w - 1 ? 0.25 : 0));
            // Le signal passe devant tout : le creux d'une frappe ne doit pas l'avaler.
            dip(1, 0, 0.012); if (!last && !m.config.endless) drums.point(t, ours ? 'ours' : 'theirs', macaw, weight);
            // Le camp qui marque explose, l'autre soupire.
            if (macaw) { play(pick('explode'), 'crowd', g * 2.1, x, 5, 0, vary(0.97, 1.03)); play(pick('explode'), 'crowd', g * 1.5, -x, 5, 0, vary(0.88, 0.94), t + 0.09); if (g === 1) play(pick('explode'), 'crowd', 1.5, 0, 4, -26, 1.07, t + 0.05); } else {
              const k = 0.8 + weight * 0.45;
              // Pour nous, la clameur entoure ; contre nous, elle est de l'autre côté et le soupir est tout près.
              play(pick('cheer'), 'crowd', g * k * (ours ? 2 : 0.6), x, 5, 0, vary(0.95, 1.05) * (ours ? 1.02 : 0.96), t + 0.015); play(pick('groan'), 'crowd', g * (ours ? 0.4 : 2) * k, -x, 5, 0, vary(0.94, 1.03), t + 0.05);
              if (g === 1) { play(pick(ours ? 'cheer' : 'groan'), 'crowd', (ours ? 1.2 : 1.4) * k, 0, 4, -26, vary(1.02, 1.08), t + 0.06); if (ours && weight > 0.62) play(pick('explode'), 'crowd', 1.1, x, 5, 4, vary(1, 1.05), t + 0.03); }
            }
            break;
          }
          case 'over': hush = false; drums.over(ac.currentTime, e.winner === mine); play(pick('explode'), 'crowd', 1.5 * crowdSize(), stand(e.winner), 5, 0, vary(0.96, 1.03)); play(pick('explode'), 'crowd', crowdSize(), 0, 4, -26, 1.06, ac.currentTime + 0.08); jingle(e.winner === mine ? 'win' : 'lose', 0.95, 0.55); break;
          default:
        }
      }
    },
    frame(dt, session, tension, listener) {
      if (!ac || !live()) return;
      const now = ac.currentTime; const L = ac.listener;
      let moved = false; earYaw = listener.yaw; solemn = scene === 'match' && session?.match.state.phase === 'pause';
      if (L.positionX) {
        // Chaque écriture attend le fil du son : on n'écrit que ce qui a bougé.
        if (Math.abs(ear.x - listener.x) + Math.abs(ear.y - listener.y) + Math.abs(ear.z - listener.z) > 0.01) { L.positionX.value = ear.x = listener.x; L.positionY.value = ear.y = listener.y; L.positionZ.value = ear.z = listener.z; moved = true; }
        if (Math.abs(ear.yaw - listener.yaw) > 0.002) { ear.yaw = listener.yaw; L.forwardX.value = Math.sin(ear.yaw); L.forwardY.value = 0; L.forwardZ.value = -Math.cos(ear.yaw); moved = true; }
      } else { L.setPosition(listener.x, listener.y, listener.z); L.setOrientation(Math.sin(listener.yaw), 0, -Math.cos(listener.yaw), 0, 1, 0); moved = true; }
      if (moved) for (const v of slots) if (v.near !== null && v.end > now) follow(v);
      excited = Math.max(0, excited - dt * 0.22);
      if ((bedTimer -= dt) <= 0) {
        bedTimer = 0.12; const size = crowdSize(); const film = scene === 'menu' && now - filmed < 4; const match = scene === 'match' || film;
        // Silence avant la balle de match, puis la foule remonte avec l'échange.
        const quiet = hush && session?.match.state.phase === 'serve'; duck = quiet ? HUSH : 1; const k = Math.min(1, Math.max(0, tension) * 0.8 + excited * 0.6);
        const low = match ? (0.23 - k * 0.06) * size * duck : 0.13; const high = match ? k ** 1.5 * 0.95 * size * duck * (hush ? 0.6 : 1) : 0;
        // Chaque tribune pousse quand son camp tient la balle.
        const st = session?.match.state; const lead = st && st.phase === 'rally' && st.lastTouchTeam !== null ? (st.lastTouchTeam === 0 ? 1 : -1) : 0;
        setBed(beds.murmurE, low * swell(now, 0), quiet ? 0.18 : 0.6); setBed(beds.murmurW, low * swell(now, 1), quiet ? 0.18 : 0.6); setBed(beds.murmurN, match && venue === 'copan' ? low * 0.9 * swell(now, 2) : 0, quiet ? 0.18 : 0.4);
        setBed(beds.tenseE, high * (1 + lead * 0.3) * swell(now, 3), quiet ? 0.15 : 0.45); setBed(beds.tenseW, high * (1 - lead * 0.3) * swell(now, 4), quiet ? 0.15 : 0.45);
        warm = k; setBed(beds.wind, (match ? 0.11 : 0.26) * (ambience === 'dawn' ? 1 : 0.75), 1);
      }
      nature(now); music(now, session);
      if (scene === 'match' && !session?.paused) hecklers(now, warm);
      if (session && !session.paused) players(now, dt, session); else if (scene === 'menu') feet(null); else heard = steps.count;
    },
    ui(sound) {
      if (!ac || !live()) return;
      drums.stopOpening(); const l = ac.listener; const x = l.positionX?.value ?? 0; const y = l.positionY?.value ?? 0; const z = l.positionZ?.value ?? 0;
      play(sound, sound === 'win' || sound === 'lose' ? 'music' : 'effects', 1, x, y, z);
    },
  };
  engine.cue = (sound: CueSound) => {
    if (sound === 'trumpets' && scene === 'match' && !drums.marching && fanfare > 0) { fanfare = -1; if (ac) drums.march(ac.currentTime); else waiting = true; }
    if (!ac || !live()) return;
    const t = ac.currentTime; const g = crowdSize();
    if (sound === 'trumpets') trumpets(0.9, t);
    // Le coup de tambour ferme la marche. En plein match, il annonce la balle de match : `solemn` ajoute le frisson et le cœur.
    else if (sound === 'drum') { if (!drums.accent(t)) { forget(); drums.close(t, solemn); } } else if (sound === 'cheer') { play(pick('cheer'), 'crowd', 0.9 * g, 12, 5, 0, vary(0.96, 1.04)); play(pick('cheer'), 'crowd', 0.75 * g, -12, 5, 0, vary(0.9, 0.97), t + 0.06); } else if (sound === 'gasp') { play('gasp', 'crowd', g, 12, 5, 0); play('gasp', 'crowd', 0.8 * g, -12, 5, 0, 0.94, t + 0.05); } else { if (scene === 'menu') drums.opening(t); const l = ac.listener; play('gust', 'crowd', 0.9, (l.positionX?.value ?? 0) - 3, l.positionY?.value ?? 0, l.positionZ?.value ?? 0, vary(0.92, 1.05)); }
  };
  compute();
  if (offline) return engine;
  // Les navigateurs n'autorisent le son qu'après un geste.
  const gesture = (): void => engine.unlock();
  window.addEventListener('pointerdown', gesture, true); window.addEventListener('keydown', gesture, true);
  active = engine;
  return engine;
}
