import { expect, it } from 'vitest';
import { analyse, type Report } from '../packages/client/src/audio/dsp.ts';
import { Drums, pulse, type Voice } from '../packages/client/src/audio/drums.ts';
import { RECIPES, variants, type SoundName } from '../packages/client/src/audio/sounds.ts';
import type { GameSession } from '../packages/client/src/app/contracts.ts';

it('tous les sons : crête sûre, durée finie, aucune valeur invalide ; la frappe est grave et ses qualités se distinguent', () => {
  const t0 = performance.now(); const r: Record<string, Report> = {};
  for (const k of Object.keys(RECIPES) as SoundName[]) {
    const x = RECIPES[k].make(); expect(x.every(Number.isFinite), k).toBe(true); r[k] = analyse(x, RECIPES[k].rate);
    expect(r[k].peak, k).toBeLessThanOrEqual(0.951); expect(r[k].rms, k).toBeGreaterThan(0.001);
    if ('loop' in RECIPES[k]) { let jump = 0; for (let i = 1; i < 200; i++) jump = Math.max(jump, Math.abs(x[i] - x[i - 1])); expect(Math.abs(x[0] - x[x.length - 1]), k).toBeLessThan(jump * 4 + 0.05); }
  }
  if (process.env.AUDIO_REPORT) { console.log(Math.round(performance.now() - t0), 'ms'); console.table(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { crete: v.peak.toFixed(2), rms: v.rms.toFixed(3), s: v.seconds.toFixed(2), centroide: Math.round(v.centroid), grave: v.low.toFixed(2) }]))); }
  for (const i of [0, 1, 2] as const) {
    const p = r[`perfect${i}`]; const g = r[`good${i}`]; const b = r[`poor${i}`];
    // Du poids sous 150 Hz, mais assez de médium pour exister sur un petit haut-parleur.
    expect(p.low).toBeGreaterThan(0.45); expect(p.low).toBeLessThan(0.85); expect(p.centroid).toBeLessThan(320);
    expect(p.centroid).toBeGreaterThan(g.centroid * 1.02); expect(b.centroid).toBeGreaterThan(p.centroid * 1.4); expect(b.low).toBeLessThan(0.78);
    expect(p.rms).toBeGreaterThan(b.rms * 1.8); expect(p.rms).toBeGreaterThan(g.rms * 1.1); expect(p.peak).toBeGreaterThan(g.peak * 1.4);
    expect(p.seconds).toBeGreaterThan(b.seconds); expect(p.seconds).toBeLessThan(0.8);
  }
  expect(r.macaw0.centroid).toBeGreaterThan(r.perfect0.centroid);
});

it('les variantes d’un même son diffèrent vraiment, et la frappe complète s’écarte nettement de la bonne et de la ratée', () => {
  const alike = (a: Float32Array, b: Float32Array): number => { let ab = 0; let aa = 0; let bb = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; } return ab / Math.sqrt(aa * bb); };
  for (const group of ['perfect', 'good', 'poor', 'slap', 'stepStone', 'stepEarth', 'bounceHard', 'explode', 'heckle']) {
    const all = variants(group).map((n) => RECIPES[n].make()); expect(all.length, group).toBeGreaterThan(2);
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) expect(alike(all[i], all[j]), `${group} ${i} ${j}`).toBeLessThan(0.985);
  }
  // Les mêmes couches et les mêmes dosages que le moteur.
  const layers = (q: string, slap: number, sub: number): Report => { const x = RECIPES[variants(q)[0]].make(); for (const [n, g] of [['slap', slap], ['sub', sub]] as const) { const y = RECIPES[variants(n)[0]].make(); for (let i = 0; i < x.length && i < y.length; i++) x[i] += y[i] * g; } return analyse(x, 44100); };
  const p = layers('perfect', 0.62, 0.75); const g = layers('good', 0.17, 0); const b = layers('poor', 0.1, 0);
  expect(p.rms).toBeGreaterThan(g.rms * 1.8); expect(g.rms).toBeGreaterThan(b.rms * 1.4); expect(p.peak).toBeGreaterThan(g.peak * 1.5); expect(b.centroid).toBeGreaterThan(g.centroid * 2);
});

interface Heard { voice: Voice; gain: number; at: number; close: boolean }
/** Musiciens réels, partie fictive : on avance l'horloge et l'on note chaque coup. */
function band(score: [number, number] = [0, 0]): { heard: Heard[]; drums: Drums; run(seconds: number, phase: string, touches?: number): Heard[]; now(): number } {
  const heard: Heard[] = []; let now = 10; const state = { tick: 0, phase: 'serve', rallyTouches: 0, score, clockTicks: 0, golden: false };
  const session = { paused: false, match: { state, config: { endless: false }, pointsToWin: 5, timeLimitTicks: 28800 } } as unknown as GameSession;
  const drums = new Drums((voice, gain, _seat, _rate, at, close) => { heard.push({ voice, gain, at, close }); });
  return { heard, drums, now: () => now, run(seconds, phase, touches = 0) { const from = heard.length; state.phase = phase; state.rallyTouches = touches; for (let i = 0; i < seconds * 60; i++) { now += 1 / 60; drums.update(now, session, true); } return heard.slice(from); } };
}

it('tambours : la tension monte par paliers, la balle de match a son propre langage', () => {
  const b = band(); const force = (h: Heard[]): number => h.reduce((s, x) => s + x.gain, 0);
  const serve = b.run(10, 'serve'); expect(new Set(serve.map((h) => h.voice))).toEqual(new Set(['heart'])); const rest = pulse.bpm; expect(rest).toBeGreaterThan(40);
  const steps = [2, 5, 8, 12, 18].map((n) => { b.run(1, 'rally', n); return force(b.run(10, 'rally', n)); });
  for (let i = 1; i < steps.length; i++) expect(steps[i], `palier ${i}`).toBeGreaterThan(steps[i - 1] * 1.15);
  expect(pulse.bpm).toBeGreaterThan(rest * 2);
  // Jamais deux fois la même mesure de suite, à la microseconde près : ce n'est pas une boucle.
  const pax = b.run(12, 'rally', 8).filter((h) => h.voice === 'pax').map((h) => h.gain); expect(new Set(pax.map((g) => g.toFixed(4))).size).toBeGreaterThan(pax.length * 0.8);
  const m = band([4, 3]); m.run(3, 'serve'); const t = m.now(); m.heard.length = 0; m.drums.matchPoint(t); m.run(4, 'serve');
  expect(m.heard.filter((h) => h.at > t + 0.05 && h.at < t + 0.7)).toEqual([]); expect(m.heard.some((h) => h.voice === 'shiver')).toBe(true); expect(m.heard.some((h) => h.voice === 'drone')).toBe(true);
  const decisive = m.run(8, 'rally', 3); expect(decisive.some((h) => h.voice === 'pax' || h.voice === 'shell')).toBe(false); expect(decisive.filter((h) => h.voice === 'heart').length).toBeGreaterThan(10);
  // La balle file vers l'ara : les mains restent en l'air.
  m.drums.freeze(m.now()); expect(m.run(1.5, 'rally', 4)).toEqual([]);
});

it('point marqué : trois signatures immédiates et distinctes, qui grandissent sans se répéter', () => {
  const play = (who: 'ours' | 'theirs', macaw: boolean, w: number): { h: Heard[]; end: number } => { const b = band(); const end = b.drums.point(b.now(), who, macaw, w); return { h: b.heard.map((x) => ({ ...x, at: x.at - b.now() })), end }; };
  const ours = play('ours', false, 0.3); const theirs = play('theirs', false, 0.3); const macaw = play('ours', true, 0.3); const big = play('ours', false, 0.9);
  for (const p of [ours, theirs, macaw]) { expect(Math.min(...p.h.map((x) => x.at))).toBeLessThan(0.02); expect(p.h.every((x) => x.close)).toBe(true); }
  expect(theirs.h.some((x) => ['boom', 'stab', 'high', 'skin', 'rattle'].includes(x.voice))).toBe(false); expect(ours.h.some((x) => x.voice === 'dull' || x.voice === 'sag')).toBe(false);
  expect(big.h.length).toBeGreaterThan(ours.h.length * 1.5); expect(macaw.end).toBeGreaterThan(big.end); expect(macaw.h.length).toBeGreaterThan(big.h.length);
  const b = band(); const seen: string[] = []; for (let i = 0; i < 20; i++) { b.heard.length = 0; const t = b.now(); b.drums.point(t, 'ours', false, 0.3); seen.push(b.heard.filter((x) => x.voice === 'skin').map((x) => (x.at - t).toFixed(3)).join()); if (i) expect(seen[i]).not.toBe(seen[i - 1]); }
  expect(new Set(seen).size).toBeGreaterThan(4);
});

it('un tambour ne se confond ni avec une frappe ni avec un rebond : plus grave, plus long, sans claquement', () => {
  const see = (n: SoundName): Report => analyse(RECIPES[n].make(), RECIPES[n].rate); const hits = [...variants('perfect'), ...variants('good'), ...variants('bounceHard')].map(see);
  for (const n of [...variants('boom'), ...variants('pax'), ...variants('heart'), ...variants('dull')]) { const r = see(n); for (const h of hits) { expect(r.centroid, n).toBeLessThan(h.centroid * 0.85); } expect(r.low, n).toBeGreaterThan(0.75); }
});
