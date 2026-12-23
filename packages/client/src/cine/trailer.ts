/**
 * Plans et bande-son de la bande-annonce, filmés dans le vrai jeu par tools/trailer.ts. Chargé par cet outil seulement :
 * rien ici n'entre dans la version construite.
 */
import { DT, MACAWS, type MatchEvent } from '@pitz/game-core';
import type { App } from '../app/app.ts';
import type { Ambience, AudioEngine } from '../app/contracts.ts';
import { LocalSession } from '../app/local-session.ts';
import { rng, type Samples } from '../audio/dsp.ts';
import { Drums, type Voice } from '../audio/drums.ts';
import { createAudio } from '../audio/index.ts';
import { RECIPES, type SoundName } from '../audio/sounds.ts';
import { t } from '../ui/i18n/index.ts';
import { BEAT, FPS, GAME, SHOTS, TOTAL, seconds, shot as pickShot, starts, type TrailerShot } from '../../../../tools/trailer-shots.ts';
import type { Cue, Scene, Shot, Move } from './director.ts';
import { around, pair, people, rail, type P3 } from './moves.ts';
import { HIPS, MACAW, SLOPE } from './plays.ts';
import { EAST, NORTH, SOUTH, WEST, setMarks, type Set } from './set.ts';
import { say } from './texts.ts';

/** Horloge posée par l'outil avant le chargement : le temps ne passe plus que par `tick`. */
interface Clock { hold(): Promise<unknown>; live(): void; tick(ms: number): void; seed(n: number): void; date(n: number | null): void }
declare global { interface Window { pitz: App; clock: Clock; film: typeof film } }
const LEAD = 1.2; const RATE = 48000;

// --- Plans ------------------------------------------------------------------------------------------------
interface Take { before?: () => void; shots: Shot[]; cues?: Cue[] }
const cue = (at: number, run: () => void): Cue => ({ at, run });

function take(name: string, s: Set, time: number): Take {
  const h = s.heads; const p = s.p; const eyes = { x: 0, y: 1.6, z: 0 };
  const ours = (z: number): void => { setMarks(p, [[-0.5, z, NORTH], [0.62, z + 0.55, NORTH], [-1.4, -11, SOUTH], [1.4, -11.6, SOUTH]]); p.walk(0, -0.5, z - 9, 1.35); p.walk(1, 0.62, z - 8.4, 1.33); p.look(0, 1.5, z - 14); };
  const theirs = (z: number): void => { setMarks(p, [[-1.4, 11, NORTH], [1.4, 11.6, NORTH], [0.45, z, SOUTH], [-0.75, z - 0.75, SOUTH]]); p.walk(2, 0.45, z + 9, 1.35); p.walk(3, -0.75, z + 8.2, 1.32); p.look(0, 1.5, z + 14); };
  switch (name) {
    case 'ville': return {
      before: () => { p.give(-1); setMarks(p, [[-1.5, 12, NORTH], [1.5, 12.5, NORTH], [-1.5, -11, SOUTH], [1.5, -11.5, SOUTH]]); p.ball.y = -5; s.act(0, 'warm-up', { loop: true }); s.act(1, 'stretch', { loop: true }); s.act(2, 'warm-up', { loop: true }); s.sound('wind'); },
      shots: [{ time, fadeIn: 0.45, ease: 'line', move: rail([[4.5, 15.5, 54], [1.6, 11.5, 42], [0, 7.6, 31]], [[-5, 15, -60], [0, 5, -60]], { fov: [38, 44] }), sway: 0.3 }],
    };
    case 'tambour': { const d = s.drummer; return {
      before: () => { s.ask('joy', { zone: { x: d.x, z: d.z, r: 3.5 }, time: 6 }); setMarks(p, [[-1.5, 6, NORTH], [1.5, 6.5, NORTH], [-1.5, -11, SOUTH], [1.5, -11.5, SOUTH]]); },
      shots: [{ time, move: rail([[d.x + 1.25, d.y + 0.05, d.z - 1.75], [d.x + 0.9, d.y - 0.1, d.z - 1.42]], [[d.x, d.y - 0.42, d.z - 0.1], [d.x, d.y - 0.3, d.z - 0.1]], { fov: [38, 34], blur: 0.7 }) }],
    }; }
    case 'marche': return { before: () => { ours(20.6); p.walk(0, -0.5, 8, 1.75); p.walk(1, 0.62, 8.5, 1.72); }, shots: [{ time, ease: 'line', move: rail([[0.35, 0.24, 16.1], [0.2, 0.3, 15.2]], [[0.05, 1.0, 18.5], [0.05, 1.2, 16.9]], { fov: [50, 54], roll: [2.5, -1], blur: 0.5, exposure: 1.6 }) }] };
    case 'heros': return { before: () => { ours(14); }, shots: [{ time, move: around(h[0], { dist: [1.35, 1.1], az: [34, 22], up: [-0.1, -0.05], aim: -0.12, shift: 0.22, fov: 34, blur: 1, exposure: 1.65 }) }] };
    case 'rival': return { before: () => { theirs(-13.5); s.ask('rise', { power: 1.2, time: 4, zone: { x: 0, z: -21, r: 7 } }); }, cues: [cue(0, () => { s.show({ bars: 0, card: { name: t('rival.council.name'), role: t('rival.council.about'), team: 1 } }); })],
      shots: [{ time, move: around(h[2], { dist: [1.7, 1.35], az: [-34, -24], up: [-0.3, -0.12], aim: [-0.16, -0.08], shift: -0.3, fov: 36, blur: 0.9 }) }] };
    case 'face': return {
      before: () => { s.free(); s.hush(true); setMarks(p, [[0, 0.52, NORTH], [1.5, 1.9, NORTH - 0.25], [0, -0.52, SOUTH], [1.4, -1.9, SOUTH + 0.25]]); p.look(0, 1.5, 0); s.act(2, 'stand-proud'); s.act(0, 'stare-down', { lookAt: h[2] }); s.act(2, 'stare-down', { lookAt: h[0] }); },
      shots: [{ time, move: pair(h[0], h[2], { dist: [2.3, 1.65], az: [-78, -90], up: [-0.1, -0.04], aim: [-0.12, -0.06], fov: 32, blur: 0.9, exposure: 1.3 }) }],
    };
    case 'hanche': return { shots: [{ time, preroll: 0.6, start: () => { s.free(); p.play(HIPS); }, move: rail([[-1.95, 0.72, 4.5], [-1.7, 0.85, 4.8]], [[0.0, 1.0, 6.2], [0.05, 1.04, 6.1]], { fov: [48, 40], blur: 0.35, focus: 2.2, exposure: 1.35 }), sway: 0.6 }] };
    case 'talus': return { shots: [{ time, preroll: 1.4, start: () => { s.free(); p.play(SLOPE); }, move: rail([[4.7, 1.9, 4.9], [4.25, 1.65, 5.3]], [[2.3, 1.3, 7.3], [2.15, 1.0, 7.6]], { fov: [46, 38], blur: 0.3, focus: [3.8, 3.3], exposure: 1.3 }), sway: 0.6 }] };
    case 'joie': return {
      before: () => { setMarks(p, [[-0.2, 2, NORTH], [1.1, 3, NORTH - 0.3], [-1.6, -8, SOUTH], [1.8, -9, SOUTH]]); p.look(0, 2, -9); s.cheer(1.4); }, cues: [],
      shots: [{ time, preroll: 0.45, start: () => { s.act(0, 'cheer-chest'); s.act(1, 'cheer-jump'); }, move: around(h[0], { yaw: NORTH, dist: [2.6, 2.1], az: [30, 18], up: [-0.55, -0.4], aim: [-0.1, -0.04], shift: -0.16, fov: 40, blur: 0.6, exposure: 1.45 }) }],
    };
    case 'tension': return {
      before: () => { s.hush(true); setMarks(p, [[0.4, 8, NORTH], [-2.2, 9, NORTH], [-0.3, -6, SOUTH], [1.9, -8, SOUTH]]); p.look(0.4, 1.2, 8); s.act(2, 'stand-proud', { loop: true }); },
      cues: [cue(0, () => { s.show({ bars: 0, title: say('match.point') }); })],
      shots: [{ time, move: around(h[2], { dist: [2.0, 1.35], az: [-24, -14], up: [-0.1, -0.03], aim: [-0.16, -0.05], shift: [0.2, 0.12], fov: 32, blur: 1, exposure: 1.75 }) }],
    };
    case 'ara': {
      const crowdView = people(false); const m = MACAWS[4];
      // De face, près du sol, sur le chemin de la balle : elle vient vers l'objectif, passe au-dessus, et le regard la suit.
      const face = rail([[2.5, 0.62, 3.35], [2.3, 0.7, 3.5]], [[-0.5, 1.15, 5.8], [-0.4, 1.2, 5.7]], { fov: [29, 48], blur: 0.3, focus: 3.6, exposure: 1.7 }); let low = 99; let pull = 0;
      const chase: Move = (v, u, q) => {
        face(v, u, q); const b = p.ball; low = Math.min(low, b.y); if (b.y > low + 0.25) pull = Math.min(1, pull + 1 / 30);
        const k = pull * pull * (3 - 2 * pull) * 0.6; const dx = v.tx - v.x; const dz = v.tz - v.z; const d = Math.hypot(dx, dz);
        const up = Math.min(0.75, Math.atan2(b.y - v.y, Math.max(0.3, Math.hypot(b.x - v.x, b.z - v.z)))); v.ty += (v.y + Math.tan(up) * d - v.ty) * k;
      }; const beak: P3 = [m.x - 0.42, m.y + 0.04, m.z];
      return {
        cues: [cue(0.7, () => { p.rate = 0.35; }), cue(1.15, () => { p.rate = 1; }), cue(1.5, () => { p.rate = 0.6; }), cue(2.0, () => { p.rate = 0.3; s.ask('awe', { power: 1.6, time: 5 }); })],
        shots: [
          { time: 1.25, preroll: 0.55, start: () => { s.free(); p.play(MACAW); }, move: chase, sway: 0.6 },
          { time: 1.35, ease: 'out', move: rail([[m.x - 1.7, m.y + 0.3, m.z + 3.0], [m.x - 1.15, m.y + 0.2, m.z + 2.3]], [beak], { fov: [38, 32], blur: 0.7 }) },
          // Le roi se redresse et lève le bras vers le terrain : sa propre réaction, la même qu'en match.
          { time: 0.9, start: () => { s.ask('awe', { power: 1.6, time: 5, z: -20 }); }, move: rail([[5.2, 4.7, 1.25], [5.8, 4.85, 0.85]], [[s.king.x, s.king.y + 0.12, s.king.z]], { fov: [22, 19], blur: 0.6, exposure: 1.6 }) },
          { time: time - 3.5, move: (v, u, q) => { crowdView(v, u, q); v.exposure = 1.75; } },
        ],
      };
    }
    case 'fete': return {
      before: () => { s.free(); setMarks(p, [[-0.35, 1.5, NORTH], [0.85, 2.0, NORTH - 0.25], [-1.9, 7.5, SOUTH], [2.4, 8.5, SOUTH + 0.4]]); p.look(0, 2.2, -9); s.cheer(1.5); },
      cues: [cue(0.4, () => { s.cheer(1.5, -20); })],
      shots: [{ time, preroll: 0.35, start: () => { s.act(0, 'cheer-arms'); s.act(1, 'cheer-jump'); }, move: around(h[0], { yaw: NORTH, dist: [2.6, 3.1], az: [22, -6], up: [-0.8, -0.55], aim: [-0.08, -0.12], shift: [-0.14, -0.1], fov: 42, blur: 0.5, exposure: 1.25 }) }],
    };
    default: return {
      before: () => { s.free(); s.cheer(0.8); setMarks(p, [[-0.6, 3, EAST - 0.4], [0.62, 3.05, WEST + 0.4], [-2.6, -4, SOUTH], [2.6, -5, SOUTH]]); p.look(0, 1.5, 3); eyes.y = 1.6; },
      cues: [cue(0.0, () => { title(); })],
      shots: [{ time, ease: 'out', fadeOut: 0.6, move: rail([[0, 7.2, 27], [0, 9.6, 33]], [[0, 7.4, -40], [0, 10.5, -40]], { fov: [44, 47], blur: 0.12, focus: 30, exposure: 1.3 }), sway: 0.4 }],
    };
  }
}

/** Le titre de pierre du jeu, posé au centre. Son mouvement suit l'horloge de l'outil, comme toute animation de la page. */
function title(): void {
  const e = document.createElement('div'); e.className = 'trailer-title';
  e.innerHTML = `<img src="ui/titre.webp" alt=""><p>${say('open.title.sub')}</p>`;
  Object.assign(e.style, { position: 'fixed', inset: '0', display: 'grid', placeContent: 'center', justifyItems: 'center', zIndex: '60', fontFamily: 'var(--face)', color: '#fff3dc', background: 'radial-gradient(ellipse 62% 56% at 50% 50%, rgb(20 10 6 / .42), transparent)' });
  const [img, sub] = [...e.children] as HTMLElement[]; Object.assign(img.style, { width: '46vw', filter: 'drop-shadow(0 1.2vw 2vw rgb(0 0 0 / .55))' }); Object.assign(sub.style, { margin: '1.2vw 0 0', fontSize: '2.5vw', letterSpacing: '.04em', textShadow: '0 .15vw .8vw rgb(0 0 0 / .8)' });
  document.querySelector('#ui')!.append(e);
  img.animate([{ transform: 'scale(1.22)', opacity: 0 }, { transform: 'scale(1.03)', opacity: 1, offset: 0.09, easing: 'linear' }, { transform: 'scale(1)', opacity: 1 }], { duration: 2600, fill: 'both', easing: 'cubic-bezier(.2,.9,.3,1)' });
  sub.animate([{ opacity: 0, transform: 'translateY(.8vw)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 500, fill: 'both', easing: 'ease-out' });
}

// --- Tournage ----------------------------------------------------------------------------------------------
const app = window.pitz; const clock = window.clock; const own = app.parts.audio; const none = (): void => { /* hors image */ };
interface Mark { t: number; what: string }
let marks: Mark[] = []; let now = 0; let roll = none; let settled = false;

/** Note les moments forts de chaque plan : ils calent la musique et servent à régler les coupes. */
function listen(inner: AudioEngine | null): AudioEngine {
  return {
    unlock: () => inner?.unlock(), settingsChanged: () => inner?.settingsChanged(), setScene: (...a) => inner?.setScene(...a), ui: (n) => inner?.ui(n), cue: (n) => inner?.cue?.(n), frame: (...a) => inner?.frame(...a),
    events: (ev: readonly MatchEvent[], s) => { for (const e of ev) if (e.type !== 'toss' && e.type !== 'whiff') marks.push({ t: Math.round(now * 1000) / 1000, what: e.type === 'strike' ? `strike ${e.player} ${e.quality}` : e.type === 'surface' ? e.what : e.type === 'point' ? `point ${e.team} ${e.reason}` : e.type }); inner?.events(ev, s); },
  };
}

const wait = (ms: number): Promise<void> => new Promise((ok) => { setTimeout(ok, ms); });
async function bodies(): Promise<void> {
  const b = app.bodies as unknown as { reset?(): void; choose?(team: number, i: number, id: string): Promise<boolean> }; b.reset?.();
  await Promise.all(([[0, 0, 'player_a'], [0, 1, 'player_b'], [1, 0, 'rival_council'], [1, 1, 'player_d']] as const).map(([k, i, id]) => b.choose?.(k, i, id)));
}

const hour = (o: TrailerShot): Ambience => (o.light === 'rise' || !o.light ? 'dawn' : o.light);
/** Prépare un plan : décor, corps, lumière, puis `LEAD` secondes de vie avant la première image. */
async function open(name: string, sound: AudioEngine | null): Promise<TrailerShot> {
  const o = pickShot(name)!; document.querySelector('.trailer-title')?.remove(); const root = document.querySelector<HTMLElement>('#ui')!;
  clock.live(); app.parts.audio = null; app.settings.dynamicResolution = false; app.settings.quality = 'high'; app.settings.subtitles = false; roll = none;
  if (!settled) { settled = true; await app.gather(); await wait(1500); }
  root.style.visibility = o.kind === 'cine' && !o.words ? 'hidden' : '';
  if (o.kind === 'game') {
    clock.seed(1); clock.date(o.seed!); const go = app.start({ kind: 'local', mode: GAME.config.mode, venue: o.village ? 'village' : 'copan', ambience: hour(o), mateLevel: GAME.mateLevel, foeLevel: GAME.foeLevel, names: o.village ? [t('name.you'), t('name.mate'), t('name.foe1'), t('name.foe2')] : [...GAME.names], rival: o.village ? undefined : 'council' }); clock.date(null);
    await go; await wait(1400); await clock.hold(); const s = app.session!; const m = s.match; if (m.state.tick > o.from! - LEAD * FPS) throw new Error('la partie a déjà dépassé ce moment');
    while (m.state.tick < o.from! - LEAD * FPS) s.advance(DT + 1e-9, none, none);
    if (o.score) { m.state.score[0] = o.score[0]; m.state.score[1] = o.score[1]; }
  } else if (o.kind === 'menu') {
    await bodies(); app.quit(); app.cinema.menu(0); await wait(50); await app.stage.warm(); app.parts.ui?.hideLoading(); await wait(1400); await clock.hold();
  } else {
    app.quit(); await bodies(); const set = app.cinema.studio(o.light ?? 'noon'); await app.stage.warm(); app.parts.ui?.hideLoading(); await wait(1300); await clock.hold();
    const k = take(name, set, seconds(o)); k.before?.(); roll = () => { app.cinema.roll({ kind: 'opening', hold: true, skippable: false, shots: k.shots, cues: [cue(0, () => { set.show({ bars: 0 }); }), ...(k.cues ?? [])], end: none } satisfies Scene); };
  }
  clock.seed(7); marks = []; now = -LEAD; app.parts.audio = listen(sound);
  if (sound) { sound.unlock(); sound.setScene(o.kind === 'game' ? 'match' : 'menu', o.village ? 'village' : 'copan', hour(o)); }
  return o;
}
/** Une image. La scène démarre exactement à zéro, une fois le décor vivant. */
function step(n: number): void { now = n / FPS; if (n === 0) roll(); clock.tick(1000 / FPS); }
const lead = Math.round(LEAD * FPS);

/** La carte graphique a fini et le navigateur a composé l'image. */
async function shown(): Promise<void> {
  const d = (app.stage.renderer as unknown as { backend: { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } } }).backend.device; await d?.queue.onSubmittedWorkDone();
}

// --- Son ---------------------------------------------------------------------------------------------------
let bank: Map<SoundName, Samples> | null = null; const samples = (): Map<SoundName, Samples> => (bank ??= new Map((Object.keys(RECIPES) as SoundName[]).map((n) => [n, RECIPES[n].make()])));
const TAIL = 0.5; const heard = new Map<string, { L: Float32Array; R: Float32Array; marks: Mark[] }>();

/** Bruitages et foule d'un plan, produits par le moteur sonore du jeu pendant que le plan se rejoue au même pas. Sa musique est coupée : la partition la remplace. */
async function record(name: string): Promise<{ marks: Mark[]; pcm: string }> {
  const o = pickShot(name)!; const frames = lead + Math.round((seconds(o) + TAIL) * FPS); const oc = new OfflineAudioContext(2, Math.ceil((frames / FPS) * RATE), RATE);
  const settings = structuredClone(app.settings); Object.assign(settings.volume, { master: 0.8, effects: 1, crowd: 0.8, music: 0 }); await open(name, createAudio(settings, { context: oc, samples: samples() }));
  step(-lead); for (let i = 1; i < frames; i++) void oc.suspend((i / FPS)).then(() => { step(i - lead); void oc.resume(); });
  const b = await oc.startRendering(); const from = lead * (RATE / FPS); app.parts.audio = own;
  const L = b.getChannelData(0).slice(from); const R = b.getChannelData(1).slice(from); const both = new Float32Array(L.length * 2); both.set(L); both.set(R, L.length); return { marks: [...marks], pcm: pack(new Uint8Array(both.buffer)) };
}

const pack = (u: Uint8Array): string => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
/** Reprend le son d'un plan enregistré plus tôt : chaque plan se refait seul. */
function load(name: string, saved: { marks: Mark[]; pcm: string }): void { const a = new Float32Array(Uint8Array.from(atob(saved.pcm), (c) => c.charCodeAt(0)).buffer); heard.set(name, { L: a.slice(0, a.length / 2), R: a.slice(a.length / 2), marks: saved.marks }); }

/** Une ligne de la partition : voix, niveau, place, puis des mesures de seize pas (`x` fort, `o` léger). */
type Line = readonly [Voice, number, number, string];
const E = '................';
/** Quinze mesures de deux secondes ; les plans changent toujours sur un temps. */
const SCORE: readonly Line[] = [
  // Mesures : 0 ville, 2 ville et tambour, 4 accueil et village, 6 village et marche, 8 héros et rival, 10 face, 12 hanche et pente, 14 pente et talus, 16 talus et point, 18 point et joie, 20 tension et ara, 22 frappe et choc, 24 roi et foule, 26 fête et titre, 28 titre.
  ['boom', 1.0, 0, 'x...............' + '....x.......x...' + 'x.......x.......' + 'x.......x.......' + 'x...x...x...x...' + 'x...............' + 'x...........x...' + 'x.........x.....' + 'x.......x.......' + '........x.......' + 'x...............' + E + '............x...' + 'x.....x.....x...' + E],
  ['pax', 0.85, -0.6, '............o...' + '....x.oox.oox...' + '........x.o.x.o.' + 'x.oox.o.x...x...' + 'x...x...x...x.oo' + E + 'x.o.x.oox.o.x.xx' + 'x.o.x.o.x.oox.o.' + 'x.oox.o.x.o.x.o.' + '........x..x..x.' + E + E + '........x..x..x.' + 'x..x..x.x..x....' + E],
  ['pax', 0.5, 0.3, E + E + '............x...' + '....x.x.........' + E + E + '....x.....x.x...' + '....x.......x...' + '....x.....x.....' + '...........x..x.' + E + E + E + '....x..x....x...' + E],
  ['skin', 0.55, 0.5, E + '......oo..oo..oo' + '........o.x.o.xx' + '..xoo.xx..o...oo' + '..o...oo..o...oo' + '............oxxx' + '..xoo.x...xo.oxx' + '..x.o.x...x.o.xx' + '..xoo.x...x.o.x.' + '..........x..xxo' + E + E + '..........x..xxo' + '..x..xx...x.....' + E],
  ['shell', 0.4, 0.9, E + E + '....x.....x.x..x' + '..x..x..x.x...x.' + '..x...x...x...x.' + E + '..x..x..x..x..xx' + '..x..x..x..x..x.' + '..x..x..x..x..x.' + '..........x...x.' + E + E + E + '..xx..xx..xx....' + E],
  ['rattle', 0.55, 0.7, E + E + '........x.x.x.x.' + 'x.x.x.x.x...x...' + 'x...x...x...x...' + E + 'x.x.x.x.x.x.x.x.' + 'x...x...x...x...' + 'x.x.x.x.x.x.x...' + '........x.x.x.x.' + E + E + '........x.x.x.x.' + 'x.xox.xox.xo....' + E],
  ['heart', 0.95, 0, E + E + E + E + E + '....x..x....x..x' + E + E + E + E + '....x..x....x..x' + E + E + E + E],
  ['horn', 0.6, -0.6, E + E + '........x.......' + '........x.......' + E + E + E + E + E + E + E + E + E + 'x...........x...' + E],
  ['high', 0.4, 0.3, E + E + E + E + E + E + E + E + E + '........x.......' + E + E + E + 'x.......x.......' + E],
];
/** Coups placés à la seconde : bourdons, frissons, roulements. */
const EXTRA: readonly (readonly [Voice, number, number, number])[] = [
  ['drone', 1.25, -0.3, 0.05], ['boom', 0.6, 0.2, 1.0], ['shell', 0.7, 0.7, 1.0], ['horn', 0.6, 0.5, 1.5], ['shell', 0.6, -0.7, 1.75], ['shiver', 0.6, 0.6, 2.1], ['shiver', 0.7, 0.6, 6.7], ['drone', 0.9, -0.3, 10.05], ['shiver', 0.8, 0.5, 11.3], ['shiver', 0.7, 0.5, 14.9],
  ['drone', 1.0, -0.3, 20.05], ['shiver', 0.8, 0.5, 20.8], ['stab', 0.5, 0.5, 27.5], ['drone', 1.2, 0, 27.55], ['boom', 0.8, 0, 28.5], ['heart', 0.8, 0, 28.75], ['shiver', 0.7, 0.5, 28.5], ['shell', 0.5, -0.6, 29.0],
];

/** Tambours, trompes et hochets du jeu, écrits sur le montage ; la signature du point vient du vrai code des musiciens. */
function score(oc: OfflineAudioContext, out: AudioNode): void {
  const r = rng(11); const buf = new Map<SoundName, AudioBuffer>(); const count: Record<string, number> = {};
  const get = (n: SoundName): AudioBuffer => { let b = buf.get(n); if (!b) { const d = samples().get(n)!; b = oc.createBuffer(1, d.length, RECIPES[n].rate); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); buf.set(n, b); } return b; };
  const l = get('echoL'); const e = get('echoR'); const len = Math.floor(Math.min(l.duration, e.duration) * RATE) - 2; const both = oc.createBuffer(2, len, RATE); for (const [c, b] of [l, e].entries()) { const from = b.getChannelData(0); const k = b.sampleRate / RATE; const to = both.getChannelData(c); for (let i = 0; i < len; i++) { const x = i * k; const n = Math.floor(x); to[i] = (from[n] + (from[n + 1] - from[n]) * (x - n)) * Math.sqrt(k); } }
  const room = oc.createConvolver(); room.normalize = false; room.buffer = both; const wet = oc.createGain(); wet.gain.value = 0.32; wet.connect(room).connect(out);
  const hit = (voice: Voice, gain: number, seat: number, rate: number, at: number): void => {
    if (at < 0 || at >= TOTAL) return; const many = voice in RECIPES ? 0 : Object.keys(RECIPES).filter((k) => k.startsWith(voice) && /^\d+$/.test(k.slice(voice.length))).length; const n = (count[voice] = ((count[voice] ?? 0) + 1) % Math.max(1, many)); const name = (many ? `${voice}${n}` : voice) as SoundName;
    const src = oc.createBufferSource(); src.buffer = get(name); src.playbackRate.value = rate * (1 + (r() - 0.5) * 0.02); const g = oc.createGain(); g.gain.value = gain * 0.5; const pan = oc.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, seat * 0.7)); src.connect(g).connect(pan); pan.connect(out); pan.connect(wet); src.start(at);
  };
  for (const [voice, gain, seat, bars] of SCORE) for (let i = 0; i < bars.length; i++) { const c = bars[i]; if (c === '.') continue; hit(voice, gain * (c === 'x' ? 1 : 0.45) * (0.93 + r() * 0.14), seat, 1, i * BEAT / 4 + (voice === 'boom' ? 0 : r() * 0.006)); }
  for (const [voice, gain, seat, at] of EXTRA) hit(voice, gain, seat, 1, at);
  // Roulement qui monte jusqu'à la frappe sur l'ara, puis jusqu'au choc.
  const at = starts(); const find = (shot: string, what: string): number | null => { const m = heard.get(shot)?.marks.find((x) => x.what.startsWith(what) && x.t >= 0); return m ? at[shot] + m.t : null; };
  const blow = find('ara', 'macaw') ?? at.ara + 1.9; const from = at.ara + 0.5; for (let x = from; x < blow - 0.3;) { const k = (x - from) / (blow - from); hit('skin', 0.25 + 0.6 * k * k, Math.sin(x * 9) * 0.5, 1, x); x += 0.25 / (k > 0.66 ? 3 : k > 0.33 ? 2 : 1); }
  const signature = new Drums((v, g, s, rate, t) => { hit(v, g * 0.95, s, rate, t); });
  signature.point(blow, 'ours', true, 1); const point = find('point', 'point'); if (point !== null) signature.point(point, 'ours', false, 0.5);
  hit('boom', 1.25, 0, 0.94, at.titre); hit('horn', 0.8, -0.5, 1, at.titre); hit('high', 0.5, 0.4, 1, at.titre + 0.02);
}

async function mix(): Promise<{ wav: string; stats: Record<string, unknown> }> {
  const oc = new OfflineAudioContext(2, Math.round(TOTAL * RATE), RATE); const at = starts(); const master = oc.createDynamicsCompressor(); master.threshold.value = -14; master.ratio.value = 3; master.attack.value = 0.004; master.release.value = 0.18;
  const music = oc.createGain(); music.gain.value = 0.62; const court = oc.createGain(); court.gain.value = 0.9; const end = oc.createGain(); end.gain.setValueAtTime(1, TOTAL - 0.7); end.gain.linearRampToValueAtTime(0, TOTAL - 0.02); music.connect(master); court.connect(master); master.connect(end).connect(oc.destination);
  for (const o of SHOTS) {
    const h = heard.get(o.name); if (!h) continue; const b = oc.createBuffer(2, h.L.length, RATE); b.copyToChannel(h.L as Float32Array<ArrayBuffer>, 0); b.copyToChannel(h.R as Float32Array<ArrayBuffer>, 1); const src = oc.createBufferSource(); src.buffer = b; const g = oc.createGain(); const t0 = at[o.name]; const t1 = t0 + seconds(o); const k = o.gain ?? 1;
    // Fondu court à la coupe : la foule d'un plan s'éteint sous le suivant, sans clic.
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(k, t0 + (t0 ? 0.03 : 0.5)); g.gain.setValueAtTime(k, t1 - 0.02); g.gain.linearRampToValueAtTime(0, t1 + TAIL - 0.03); src.connect(g).connect(court); src.start(t0);
  }
  score(oc, music); const out = await oc.startRendering(); const L = out.getChannelData(0); const R = out.getChannelData(1); const db = (v: number): number => Math.round(200 * Math.log10(Math.max(1e-6, v))) / 10;
  let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); const scale = 0.85 / peak; const level: number[] = [];
  for (let i = 0; i + RATE / 2 <= L.length; i += RATE / 2) { let e = 0; for (let j = i; j < i + RATE / 2; j++) e += (L[j] ** 2 + R[j] ** 2) / 2; level.push(db(Math.sqrt(e / (RATE / 2)) * scale)); }
  const v = new DataView(new ArrayBuffer(44 + L.length * 4)); const text = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + L.length * 4, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, L.length * 4, true);
  for (let i = 0; i < L.length; i++) { v.setInt16(44 + i * 4, L[i] * scale * 32767, true); v.setInt16(46 + i * 4, R[i] * scale * 32767, true); }
  return { wav: pack(new Uint8Array(v.buffer)), stats: { creteAvantNormalisation: db(peak), parDemiSeconde: level.join(' ') } };
}

/**
 * Belles actions dans de vraies parties entre bots, par graine, à recopier dans tools/trailer-shots.ts. À chercher dans le navigateur
 * du tournage : d'un moteur JavaScript à l'autre, d'infimes arrondis suffisent à changer une partie. `t` = pas de l'action.
 */
function find(games: number): string[] {
  interface Seen { t: number; e: MatchEvent; x: number; z: number; y: number; v: number }
  const all: Record<string, { k: number; s: string }[]> = {};
  for (let seed = 1; seed <= games; seed++) {
    const s = new LocalSession({ ...GAME, seed, autoplay: true }); const m = s.match; const log: Seen[] = [];
    for (let i = 0; i < 60 * 150 && m.state.phase !== 'over'; i++) s.advance(DT + 1e-9, none, (ev) => { const p = m.state.players[0]; for (const e of ev) log.push({ t: m.state.tick, e, x: p.x, z: p.z, y: m.state.ball.y, v: Math.hypot(p.vx, p.vz) }); });
    s.dispose();
    log.forEach((a) => {
      const e = a.e; const near = log.filter((o) => Math.abs(o.t - a.t) < 110); const before = near.filter((o) => o.t < a.t); const after = near.filter((o) => o.t > a.t);
      const put = (kind: string, k: number): void => { (all[kind] ??= []).push({ k, s: `${kind} ${k.toFixed(1)} graine ${seed} pas ${a.t} x ${a.x.toFixed(1)} z ${a.z.toFixed(1)} v ${a.v.toFixed(1)} : ${near.map((o) => `${((o.t - a.t) / 60).toFixed(2)} ${o.e.type}${'player' in o.e ? o.e.player : ''}${'quality' in o.e ? `/${o.e.quality}` : ''}${'what' in o.e ? `/${o.e.what}` : ''}${'reason' in o.e ? `/${o.e.reason}` : ''}`).join(', ')}` }); };
      if (e.type === 'strike' && e.player === 0 && e.quality === 'perfect' && !near.some((o) => o.e.type === 'point' || o.e.type === 'serve' || o.e.type === 'toss')) {
        const slope = before.some((o) => o.e.type === 'surface' && o.e.what === 'slope' && a.t - o.t < 75);
        put(slope ? 'talus' : 'frappe', e.speed * 0.3 + e.charge * 2 - Math.abs(a.x) * 0.5 + a.v * 0.3 + (after.some((o) => o.e.type === 'strike') ? 2 : 0) + (after.some((o) => o.e.type === 'surface') ? 1 : 0) - (Math.abs(a.y - 1) > 0.25 ? 1 : 0));
      }
      if (e.type === 'point' && e.team === 0 && e.macaw < 0) put('point', (before.some((o) => o.e.type === 'dive') ? 3 : 0) + (before.some((o) => o.e.type === 'strike' && o.e.player === 0) ? 4 : 0) + (e.reason === 'secondBounce' ? 2 : 0));
      if (e.type === 'point' && e.team === 0 && e.macaw >= 0) put('ara', (before.some((o) => o.e.type === 'strike' && o.e.player === 0) ? 4 : 0) + (e.macaw === 1 || e.macaw === 4 ? 1 : 0));
    });
  }
  return Object.values(all).flatMap((l) => l.sort((a, b) => b.k - a.k).slice(0, 9).map((o) => o.s));
}

const film = { open: async (name: string) => { await open(name, null); for (let i = -lead; i < 0; i++) step(i); }, step, shown, marks: () => marks, record, load, mix, find };
window.film = film;
