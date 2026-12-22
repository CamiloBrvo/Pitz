import { expect, it } from 'vitest';
import { analyse, type Report } from '../packages/client/src/audio/dsp.ts';
import { RECIPES, type SoundName } from '../packages/client/src/audio/sounds.ts';

it('tous les sons : crête sûre, durée finie, aucune valeur invalide ; la frappe est grave et ses qualités se distinguent', () => {
  const t0 = performance.now(); const r = {} as Record<SoundName, Report>;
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
    expect(p.centroid).toBeGreaterThan(g.centroid * 1.15); expect(b.centroid).toBeGreaterThan(p.centroid * 1.4); expect(b.low).toBeLessThan(0.78);
    expect(p.rms).toBeGreaterThan(b.rms * 1.8); expect(p.rms).toBeGreaterThan(g.rms * 1.5); expect(p.peak).toBeGreaterThan(g.peak * 1.4);
    expect(p.seconds).toBeGreaterThan(b.seconds); expect(p.seconds).toBeLessThan(0.8);
  }
  expect(r.macaw.centroid).toBeGreaterThan(r.perfect0.centroid);
});
