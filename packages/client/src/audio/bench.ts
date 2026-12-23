/** Banc de mesure : le vrai moteur sonore rendu hors temps réel, sur de vraies parties entre bots. N'entre pas dans la version construite. */
import { Bot, Match, NO_INPUT, DT, type MatchEvent, type Quality } from '@pitz/game-core';
import { DEFAULT_SETTINGS, type GameSession } from '../app/contracts.ts';
import { steps } from '../render/actors.ts';
import { rng, type Samples } from './dsp.ts';
import { createAudio, usage } from './index.ts';
import { RECIPES, type SoundName } from './sounds.ts';

const RATE = 48000; const HOP = 768; const FRAME = HOP / RATE;
export type Scenario = 'match' | 'long' | 'tension' | 'ours' | 'theirs' | 'macaw' | 'launch' | 'victory' | 'defeat' | 'opening' | 'strikes' | 'bounces' | 'moves' | 'jingles' | 'entrance' | 'menu' | 'crowd' | 'cues';
interface Mark { t: number; what: string }
let bank: Map<SoundName, Samples> | null = null;
const db = (v: number): number => Math.round(200 * Math.log10(Math.max(1e-6, v))) / 10;

export async function mixdown(kind: Scenario, seconds: number, volume: Partial<typeof DEFAULT_SETTINGS.volume> = {}, seed = 7, level: ConstructorParameters<typeof Bot>[1] = 'champion', local = 0): Promise<{ wav: string; stats: Record<string, unknown>; left: Float32Array; right: Float32Array; marks: Mark[] }> {
  bank ??= new Map((Object.keys(RECIPES) as SoundName[]).map((n) => [n, RECIPES[n].make()]));
  usage.full = usage.refused = usage.effects = 0; const random = Math.random; const dice = rng(seed); Math.random = dice;
  try {
    const settings = structuredClone(DEFAULT_SETTINGS); Object.assign(settings.volume, volume);
    const oc = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE); const audio = createAudio(settings, { context: oc, samples: bank });
    const m = new Match({ mode: 'quick' }, seed); const st = m.state; const n = st.players.length; const bots = st.players.map((p) => new Bot(p.id, level, seed + p.id));
    const names = st.players.map(() => ''); const session = { match: m, localId: local, alpha: 0, ballOffset: { x: 0, y: 0, z: 0 }, online: false, names, paused: false, timeScale: 1, advance() { /* mené ici */ }, dispose() { m.dispose(); } } as GameSession;
    const quiet = kind === 'menu' || kind === 'opening'; const marks: Mark[] = []; const walked = new Float32Array(8); let acc = 0; let tension = 0; const live = kind === 'match' || kind === 'long'; let done = 0;
    const mark = (t: number, e: MatchEvent): void => { if (e.type === 'strike') marks.push({ t, what: `${e.player === local ? 'moi' : 'autre'} ${e.quality}` }); else if (e.type === 'point') marks.push({ t, what: `point ${e.reason}` }); };
    const emit = (t: number, e: MatchEvent): void => { mark(t, e); audio.events([e], session); };
    const each = (t: number, every: number, from = 1): number => { const i = Math.floor((t - from) / every); if (t < from || i < done) return -1; done = i + 1; return i; };
    const frame = (t: number): void => {
      if (live) {
        acc += FRAME; while (acc >= DT) { acc -= DT; m.step(bots.map((b) => b.think(m) ?? NO_INPUT)); if (m.events.length) { for (const e of m.events) mark(t, e); audio.events(m.events, session); } }
        // Longue durée : la partie repart de zéro dès qu'elle est finie.
        if (kind === 'long' && st.phase === 'over' && st.tick - st.phaseTick > 480) { st.score[0] = st.score[1] = 0; st.winner = null; st.golden = false; st.clockTicks = 0; st.phase = 'pause'; st.phaseTick = st.tick; }
        const near = Math.max(st.score[0], st.score[1]) >= m.pointsToWin - 1 || st.golden; const want = Math.min(1, st.rallyTouches * 0.085 + (near ? 0.35 : 0)); tension += (want - tension) * Math.min(1, FRAME * 1.6);
      } else if (kind === 'tension') {
        // Une manche égale, montée à la main : service, vingt touches au rythme réel, puis la même chose en balle de match.
        const u = t < 44 ? t : t - 44; const last = t >= 44; st.phase = u < 5 ? 'serve' : 'rally'; const at = u - 5; const n2 = at < 0 ? 0 : Math.min(20, Math.floor(at / 1.75)); const want = Math.min(1, n2 * 0.085 + (last ? 0.35 : 0)); tension += (want - tension) * Math.min(1, FRAME * 1.6);
        if (last && done < 1000) { done = 1000; st.phase = 'pause'; st.score[0] = st.score[1] = m.pointsToWin - 1; st.phase = 'serve'; emit(t, { type: 'serve', tick: 0, player: 0 }); }
        if (st.rallyTouches !== n2) { st.rallyTouches = n2; if (n2) { const o = n2 % 4; const b = st.ball; b.x = 0; b.y = 0.9; b.z = o < 2 ? 7 : -7; st.lastTouchTeam = o < 2 ? 0 : 1; emit(t, { type: 'strike', tick: 0, player: o, quality: n2 % 3 ? 'good' : 'perfect', kind: 'normal', charge: n2 % 3 ? 0.4 : 0.9, speed: 12, atMacaw: false, shot: 'flat', boosted: false }); } }
      } else if (kind === 'ours' || kind === 'theirs' || kind === 'macaw') {
        // De plus en plus important : l'égalité du début, l'échange long, puis la balle de match à venir.
        st.phase = 'pause'; const i = each(t, 5, 3); if (i >= 0 && i < 4) { const team = kind === 'theirs' ? 1 : 0; st.rallyTouches = [2, 8, 14, 20][i]; st.score[team] = Math.min(m.pointsToWin - 1, i + 1); st.score[1 - team] = Math.min(m.pointsToWin - 1, i); const macaw = kind === 'macaw'; if (macaw) { st.ball.x = 4; st.ball.y = 3; st.ball.z = 0; audio.events([{ type: 'surface', tick: 0, what: 'macaw', index: 1, speed: 11 }, { type: 'point', tick: 0, team, points: 2, reason: 'macaw', player: 0, macaw: 1 }], session); mark(t, { type: 'point', tick: 0, team, points: 2, reason: 'macaw', player: 0, macaw: 1 }); } else emit(t, { type: 'point', tick: 0, team, points: 1, reason: 'secondBounce', player: 0, macaw: -1 }); }
      } else if (kind === 'victory' || kind === 'defeat') { if (each(t, 99, 0.5) === 0) { st.phase = 'over'; const team = kind === 'victory' ? 0 : 1; audio.events([{ type: 'point', tick: 0, team, points: 1, reason: 'backLine', player: 0, macaw: -1 }, { type: 'over', tick: 0, winner: team }], session); } } else if (kind === 'opening') { const i = done; if ([0.1, 19.5, 34][i] < t) { done++; audio.cue!((['wind', 'trumpets', 'drum'] as const)[i]); }
      } else if (kind === 'strikes') {
        const i = each(t, 0.75); if (i >= 0) { const q = (['perfect', 'good', 'poor', 'dig'] as Quality[])[Math.floor(i / 6) % 4]; emit(t, { type: 'strike', tick: 0, player: 0, quality: q, kind: 'normal', charge: q === 'perfect' ? 0.9 : 0.55, speed: q === 'poor' ? 7 : 13, atMacaw: false, shot: 'flat', boosted: false }); }
      } else if (kind === 'bounces') {
        const i = each(t, 0.7); if (i >= 0) { const speed = [3, 5, 8, 12][i % 4]; const w = Math.floor(i / 4); if (w < 1) emit(t, { type: 'bounce', tick: 0, x: 0, z: 4, speed, count: 1 }); else if (w < 2) emit(t, { type: 'bounce', tick: 0, x: 0, z: 40, speed, count: 1 }); else emit(t, { type: 'surface', tick: 0, what: w < 3 ? 'slope' : w < 4 ? 'wall' : 'macaw', index: 0, speed }); }
      } else if (kind === 'moves') {
        // Marche, course, sprint, freinage, demi-tour, puis la même chose sur la terre.
        const u = t % 7; const p = st.players[0]; const dir = u < 5.2 ? -1 : 1; const want = u < 1.6 ? 1.4 : u < 3 ? 4.2 : u < 4.6 ? 6.4 : u < 5.2 ? 0 : u < 6.4 ? 5 : 0;
        p.vz += Math.max(-24 * FRAME, Math.min(24 * FRAME, dir * want - p.vz)); p.z += p.vz * FRAME; if (Math.abs(p.z) > 14) p.z = 0; p.stamina = Math.max(15, 100 - t * 6);
        for (const o of st.players) if (o !== p) o.x = 60;
      } else if (kind === 'jingles') {
        const i = each(t, 5); if (i === 0) emit(t, { type: 'point', tick: 0, team: 0, points: 1, reason: 'secondBounce', player: 0, macaw: -1 }); else if (i === 1) emit(t, { type: 'point', tick: 0, team: 1, points: 1, reason: 'out', player: 1, macaw: -1 }); else if (i === 2) emit(t, { type: 'point', tick: 0, team: 0, points: 2, reason: 'macaw', player: 0, macaw: 1 });
        else if (i === 3) { st.score[0] = m.pointsToWin - 1; emit(t, { type: 'serve', tick: 0, player: 0 }); } else if (i === 4) emit(t, { type: 'over', tick: 0, winner: 0 }); else if (i === 5) emit(t, { type: 'over', tick: 0, winner: 1 });
      } else if (kind === 'entrance') { if (each(t, 9, 0.3) === 0) audio.cue!('trumpets'); else if (t > 9.6 && done === 1) { done = 2; audio.cue!('drum'); } } else if (kind === 'cues') { const i = each(t, 4, 0.5); if (i >= 0 && i < 5) audio.cue!((['wind', 'gasp', 'cheer', 'drum', 'trumpets'] as const)[i]); } else if (kind === 'crowd') { st.phase = 'rally'; tension = Math.min(1, t / 12); st.lastTouchTeam = Math.floor(t / 2) % 2 ? 1 : 0; }
      if (live || kind === 'moves') for (let i = 0; i < n; i++) { const p = st.players[i]; const v = Math.hypot(p.vx, p.vz); walked[i] += v * FRAME; if (p.action !== 'dive' && v > 0.3 && walked[i] > 0.62 + v * 0.155) { walked[i] = 0; const q = steps.ring[steps.count % 16]; q.n = steps.count++; q.player = i; q.foot = steps.count % 2; q.x = p.x; q.z = p.z; q.speed = v; } }
      const p = st.players[local]; audio.frame(FRAME, quiet ? null : session, tension, quiet ? { x: 0, y: 3, z: 6, yaw: 0 } : { x: p.x, y: 2.2, z: p.z + 4.5, yaw: 0 });
    };
    audio.unlock(); audio.setScene(quiet ? 'menu' : 'match', 'copan', 'dawn');
    for (let i = 1; i * HOP < oc.length; i++) void oc.suspend(i * FRAME).then(() => { frame(i * FRAME); void oc.resume(); });
    const out = await oc.startRendering(); const L = out.getChannelData(0); const R = out.getChannelData(1); m.dispose();
    return { wav: wav(L, R), stats: { ...measure(L, R, marks), voixPleines: usage.full, refuses: usage.refused, effetsRefuses: usage.effects }, left: L, right: R, marks };
  } finally { Math.random = random; }
}

/**
 * Chaque frappe contre le fond (foule et musique) qui sonne au même instant, creux compris, puis contre le fond d'avant le creux.
 * Deux rendus du même match : effets seuls, fond seul. Le hasard étant fixé, tout tombe aux mêmes instants.
 */
export async function clearance(seconds: number, seeds: readonly number[], level: ConstructorParameters<typeof Bot>[1] = 'champion', local = 0, raw = false): Promise<Record<string, unknown>> {
  const all: Record<string, { now: number[]; before: number[] }> = {};
  for (const seed of seeds) {
    const hit = await mixdown('match', seconds, { crowd: 0, music: 0 }, seed, level, local); const back = await mixdown('match', seconds, { effects: 0 }, seed, level, local);
    /** Les deux oreilles : un choc à droite n'est pas un choc absent. */
    const rms = (x: { left: Float32Array; right: Float32Array }, a: number, b: number): number => { let s = 0; const i0 = Math.floor(a * RATE); const i1 = Math.min(x.left.length, Math.floor(b * RATE)); for (let i = i0; i < i1; i++) s += (x.left[i] ** 2 + x.right[i] ** 2) / 2; return Math.sqrt(s / Math.max(1, i1 - i0)); };
    for (const m of hit.marks) { if (m.what.startsWith('point') || m.t < 0.5 || m.t > seconds - 0.2 || hit.marks.some((o) => o.what.startsWith('point') && Math.abs(o.t - m.t) < 0.09)) continue; const h = all[m.what] ??= { now: [], before: [] }; const a = db(rms(hit, m.t, m.t + 0.08)); h.now.push(a - db(rms(back, m.t, m.t + 0.08))); h.before.push(a - db(rms(back, m.t - 0.35, m.t - 0.15))); }
  }
  if (raw) return all; const sum = (a: number[]): string => { const s = [...a].sort((x, y) => x - y); return `pire ${s[0].toFixed(1)} médiane ${s[s.length >> 1].toFixed(1)}`; };
  return Object.fromEntries(Object.entries(all).sort().map(([k, v]) => [k, `n=${v.now.length} | pendant : ${sum(v.now)} | avant : ${sum(v.before)}`]));
}

function measure(L: Float32Array, R: Float32Array, marks: readonly Mark[]): Record<string, unknown> {
  let peak = 0; let sum = 0; let hot = 0; for (let i = 0; i < L.length; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); peak = Math.max(peak, a); if (a > 0.96) hot++; sum += (L[i] ** 2 + R[i] ** 2) / 2; }
  const rms = (a: number, b: number): number => { let s = 0; const i0 = Math.max(0, Math.floor(a * RATE)); const i1 = Math.min(L.length, Math.floor(b * RATE)); for (let i = i0; i < i1; i++) s += (L[i] ** 2 + R[i] ** 2) / 2; return Math.sqrt(s / Math.max(1, i1 - i0)); };
  const crest = (a: number, b: number): number => { let v = 0; for (let i = Math.max(0, Math.floor(a * RATE)); i < Math.min(L.length, b * RATE); i++) v = Math.max(v, Math.abs(L[i]), Math.abs(R[i])); return v; };
  const windows: number[] = []; for (let t = 0; t + 0.4 <= L.length / RATE; t += 0.4) windows.push(rms(t, t + 0.4)); windows.sort((a, b) => a - b);
  const hits: Record<string, { n: number; emerge: number[]; peak: number[]; level: number[] }> = {};
  for (const m of marks) { if (m.t < 0.3) continue; const h = hits[m.what] ??= { n: 0, emerge: [], peak: [], level: [] }; const a = rms(m.t, m.t + 0.08); h.n++; h.emerge.push(db(a) - db(rms(m.t - 0.2, m.t - 0.02))); h.peak.push(db(crest(m.t, m.t + 0.08))); h.level.push(db(a)); }
  const mid = (a: number[]): number => Math.round([...a].sort((x, y) => x - y)[a.length >> 1] * 10) / 10; const least = (a: number[]): number => Math.round(Math.min(...a) * 10) / 10;
  return { crete: db(peak), moyen: db(Math.sqrt(sum / L.length)), calme: db(windows[Math.floor(windows.length * 0.1)]), fort: db(windows[Math.floor(windows.length * 0.95)]), auPlafond: hot, evenements: Object.fromEntries(Object.entries(hits).map(([k, h]) => [k, { n: h.n, emergence: mid(h.emerge), pire: least(h.emerge), crete: mid(h.peak), niveau: mid(h.level) }])) };
}

function wav(L: Float32Array, R: Float32Array): string {
  const v = new DataView(new ArrayBuffer(44 + L.length * 4)); const text = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + L.length * 4, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, L.length * 4, true);
  for (let i = 0; i < L.length; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
  const b = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
}
