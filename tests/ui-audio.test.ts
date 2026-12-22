import { expect, it } from 'vitest';
import { analyse, type Report } from '../packages/client/src/audio/dsp.ts';
import { RECIPES, variants, type SoundName } from '../packages/client/src/audio/sounds.ts';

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
