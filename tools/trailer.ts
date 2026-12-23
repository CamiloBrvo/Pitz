// Filme la bande-annonce dans le vrai jeu (Vite doit tourner), image par image : fluide quelle que soit la machine.
//   node tools/trailer.ts sheet sortie.jpg [plans…]   quelques images de chaque plan, pour juger le cadre (N=4)
//   node tools/trailer.ts film dossier [plans…]       un clip muet par plan
//   node tools/trailer.ts sound dossier [plans… | mix] bruitages du jeu plan par plan, puis mixage avec les tambours
//   node tools/trailer.ts cut dossier sortie.mp4      montage, puis version légère et GIF à côté (OUT=docs : docs/trailer.mp4 et docs/trailer.gif)
//   node tools/trailer.ts find [parties]              belles actions de vraies parties (graine et pas) pour trailer-shots.ts
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { FPS, SHOTS, TOTAL, seconds, shot, starts } from './trailer-shots.ts';

const [mode, out, ...want] = process.argv.slice(2); const list = want.length ? want.flatMap((n) => { const o = shot(n); return o ? [{ ...o, name: n }] : []; }) : [...SHOTS]; const base = process.env.URL ?? 'http://localhost:5180/'; const N = Number(process.env.N ?? 4);
/** Densité d'image au tournage : au-delà de 1, l'image est calculée plus grande puis réduite. */
const DENSITY = Number(process.env.DENSITY ?? (mode === 'film' ? 1.5 : 1));
const ff = (args: string[]): void => { execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); };
/** Rien d'autre que l'image et le son : aucune étiquette de logiciel. */
const CLEAN = ['-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact'];

/** Installée avant la page : minuteries, animations, dates et hasard suivent `tick` quand le temps est retenu. */
const CLOCK = `(() => {
  const w = window, raf = w.requestAnimationFrame.bind(w), caf = w.cancelAnimationFrame.bind(w), st = w.setTimeout.bind(w), ct = w.clearTimeout.bind(w), si = w.setInterval.bind(w), ci = w.clearInterval.bind(w), pn = performance.now.bind(performance), dn = Date.now;
  let held = false, virt = 0, off = 0, id = 1e8, date = null, frames = new Map(), timers = new Map(), seen = new WeakSet(), a = 7;
  const now = () => held ? virt : pn() + off;
  performance.now = now; Date.now = () => date ?? Math.floor(dn() + (now() - pn()));
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const live = (i, f) => raf(() => { if (held) { frames.set(i, f); return; } f(now()); });
  const real = new Map();
  w.requestAnimationFrame = (f) => { const i = ++id; if (held) frames.set(i, f); else real.set(i, live(i, (t) => { real.delete(i); f(t); })); return i; };
  w.cancelAnimationFrame = (i) => { frames.delete(i); if (real.has(i)) { caf(real.get(i)); real.delete(i); } };
  w.setTimeout = (f, ms = 0, ...r) => { if (!held) return st(f, ms, ...r); const i = ++id; timers.set(i, { at: virt + ms, f: () => f(...r) }); return i; };
  w.clearTimeout = (i) => { if (timers.delete(i)) return; ct(i); };
  w.setInterval = si; w.clearInterval = ci;
  w.clock = {
    // L'image déjà demandée au navigateur doit rejoindre la file avant le premier pas.
    hold() { if (!held) { virt = now(); held = true; } return new Promise((ok) => raf(() => raf(ok))); },
    live() { if (!held) return; held = false; off = virt - pn(); for (const [i, t] of timers) { timers.delete(i); st(t.f, Math.max(0, t.at - virt)); } for (const [i, f] of frames) { frames.delete(i); live(i, f); } },
    tick(ms) {
      virt += ms;
      for (;;) { let best = null, k = 0; for (const [i, t] of timers) if (t.at <= virt && (!best || t.at < best.at)) { best = t; k = i; } if (!best) break; timers.delete(k); best.f(); }
      for (const n of document.getAnimations()) { if (!seen.has(n)) { seen.add(n); n.pause(); } const e = n.effect ? n.effect.getComputedTiming().endTime : 0; const t = Number(n.currentTime ?? 0) + ms; if (t >= e) n.finish(); else n.currentTime = t; }
      const run = [...frames.values()]; frames.clear(); for (const f of run) f(virt);
    },
    seed(n) { a = n; }, date(n) { date = n; const r = Math.random; if (n !== null) { w.__r = r; Math.random = () => 0; } else if (w.__r) { Math.random = w.__r; w.__r = null; } },
  };
})()`;

async function stage(density: number): Promise<{ page: Page; close: () => Promise<void> }> {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: density, locale: 'fr-FR' }); page.on('pageerror', (e) => { console.log('ERREUR', e.message.slice(0, 300)); }); page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 200)); });
  // Un fichier modifié pendant le tournage ne recharge pas la page.
  await page.routeWebSocket(/./, () => { /* muet */ }); await page.addInitScript(CLOCK); await page.goto(`${base}?auto&cine=0`); await page.waitForFunction('window.pitz?.session', null, { timeout: 90000 }); await page.evaluate('import("/src/cine/trailer.ts").then(() => undefined)'); return { page, close: () => b.close() };
}

async function sheet(): Promise<void> {
  const s = await stage(DENSITY); const dir = mkdtempSync(join(tmpdir(), 'pitz-')); mkdirSync(dirname(out), { recursive: true }); const files: string[] = [];
  try {
    for (const o of list) {
      const n = Math.round(seconds(o) * FPS); const at = Array.from({ length: N }, (_, i) => Math.round((i / (N - 1)) * (n - 1))); await s.page.evaluate(`film.open('${o.name}')`);
      for (let i = 0; i < n; i++) { if (!at.includes(i)) { await s.page.evaluate(`film.step(${i})`); if (i % 4 === 0) await s.page.evaluate('film.shown()'); continue; } await s.page.evaluate(`film.step(${i}); film.shown()`); await s.page.waitForTimeout(90); const f = join(dir, `${String(files.length).padStart(3, '0')}.jpg`); await s.page.screenshot({ path: f, type: 'jpeg', quality: 92 }); files.push(f); }
      console.log(o.name, `${seconds(o)} s`, await s.page.evaluate(`film.marks().filter((m) => m.t >= -0.3).map((m) => m.t.toFixed(2) + ' ' + m.what).join(' | ')`));
    }
    const w = Number(process.env.W ?? 640); ff(['-framerate', '1', '-i', join(dir, '%03d.jpg'), '-vf', `scale=${w}:-2:flags=area,tile=${N}x${Math.ceil(files.length / N)}`, '-frames:v', '1', '-q:v', '3', out]); console.log(out);
  } finally { rmSync(dir, { recursive: true, force: true }); await s.close(); }
}

async function shoot(): Promise<void> {
  mkdirSync(out, { recursive: true });
  for (const o of list) {
    // Un navigateur neuf par plan : la mémoire est rendue entre deux.
    const s = await stage(DENSITY);
    try {
      const t0 = Date.now(); const n = Math.round(seconds(o) * FPS); let dark = 0; const file = join(out, `${o.name}.mp4`);
      const sink = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos:in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', ...CLEAN, file], { stdio: ['pipe', 'inherit', 'inherit'] }); const done = new Promise((ok) => sink.on('close', ok));
      await s.page.evaluate(`film.open('${o.name}')`);
      for (let i = 0; i < n; i++) { await s.page.evaluate(`film.step(${i}); film.shown()`); const image = await s.page.screenshot({ type: 'jpeg', quality: 97 }); if (image.length < 40000) dark++; if (!sink.stdin.write(image)) await new Promise((ok) => { sink.stdin.once('drain', ok); }); }
      sink.stdin.end(); await done; console.log(o.name, `${n} images`, `${((Date.now() - t0) / 1000).toFixed(0)} s`, dark ? `images presque vides : ${dark}` : '');
    } finally { await s.close(); }
  }
}

/** Un fichier par plan dans le dossier, puis le mixage dès qu'ils sont tous là : une prise ratée se refait seule. */
async function sound(): Promise<void> {
  mkdirSync(out, { recursive: true }); const file = (n: string): string => join(out, `${n}.son.json`);
  if (want[0] !== 'mix') for (const o of list) { const s = await stage(0.5); try { const t0 = Date.now(); const r = await s.page.evaluate(`film.record('${o.name}')`) as { marks: { t: number; what: string }[]; pcm: string }; writeFileSync(file(o.name), JSON.stringify(r)); console.log(o.name, `${((Date.now() - t0) / 1000).toFixed(0)} s`, r.marks.filter((m) => m.t >= 0).map((m) => `${m.t.toFixed(2)} ${m.what}`).join(' | ')); } finally { await s.close(); } }
  const missing = SHOTS.filter((o) => !existsSync(file(o.name))); if (missing.length) { console.log('manquent :', missing.map((o) => o.name).join(' ')); return; }
  const s = await stage(0.5);
  try {
    for (const o of SHOTS) await s.page.evaluate(([n, d]) => { (window as unknown as { film: { load(n: string, d: unknown): void } }).film.load(n, JSON.parse(d)); }, [o.name, readFileSync(file(o.name), 'utf8')] as const);
    const r = await s.page.evaluate('film.mix()') as { wav: string; stats: unknown }; writeFileSync(join(out, 'son.wav'), Buffer.from(r.wav, 'base64')); console.log(join(out, 'son.wav'), r.stats);
  } finally { await s.close(); }
}

async function find(): Promise<void> { const s = await stage(0.5); try { console.log((await s.page.evaluate(`film.find(${Number(out ?? 40)})`) as string[]).join('\n')); } finally { await s.close(); } }

function cut(): void {
  const file = want[0]; const web = process.env.OUT ?? dirname(file); mkdirSync(dirname(file), { recursive: true }); mkdirSync(web, { recursive: true }); const n = SHOTS.length;
  // Gain fixe vers -15 LUFS, puis un limiteur : rien ne pompe, le creux avant la balle de match reste un creux.
  const heard = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', join(out, 'son.wav'), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const gain = (-15 - Number(/I:\s+(-[\d.]+) LUFS\s+Threshold/.exec(heard)?.[1] ?? -18)).toFixed(1);
  ff([...SHOTS.flatMap((s) => ['-i', join(out, `${s.name}.mp4`)]), '-i', join(out, 'son.wav'), '-filter_complex', `${SHOTS.map((_, i) => `[${i}:v]`).join('')}concat=n=${n}:v=1:a=0,format=yuv420p[v];[${n}:a]volume=${gain}dB,alimiter=limit=0.82:attack=3:release=80:level=false[a]`, '-map', '[v]', '-map', '[a]', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-maxrate', '40M', '-bufsize', '80M', '-c:a', 'aac', '-b:a', '256k', '-t', String(TOTAL), ...CLEAN, '-movflags', '+faststart', file]); console.log(file, size(file));
  const light = join(web, web === dirname(file) ? 'trailer-legere.mp4' : 'trailer.mp4'); const log = join(out, 'passe');
  for (const p of [1, 2]) ff(['-i', file, '-vf', 'fps=30,scale=1280:-2:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-b:v', '2350k', '-pass', String(p), '-passlogfile', log, '-pix_fmt', 'yuv420p', ...CLEAN, ...(p === 1 ? ['-an', '-f', 'null', '/dev/null'] : ['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', light])]); console.log(light, size(light));
  const at = starts(); const gif = join(web, 'trailer.gif'); const bits = GIF.map(([name, a, d]) => [at[name] + a, d]);
  ff(['-i', file, '-filter_complex', `${bits.map(([a, d], i) => `[0:v]trim=${a}:${a + d},setpts=PTS-STARTPTS[b${i}]`).join(';')};${bits.map((_, i) => `[b${i}]`).join('')}concat=n=${bits.length}:v=1,fps=12,scale=560:-2:flags=lanczos,split[p][q];[p]palettegen=max_colors=144:stats_mode=diff[r];[q][r]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, '-map_metadata', '-1', '-loop', '0', gif]); console.log(gif, size(gif));
}
const size = (f: string): string => `${(statSync(f).size / 1e6).toFixed(1)} Mo`;
/** Extraits du GIF : plan, départ, durée. */
const GIF: readonly (readonly [string, number, number])[] = [['ville', 1.2, 1.0], ['face', 0.3, 0.8], ['hanche', 0.2, 1.1], ['pente', 0.4, 1.2], ['ara', 1.5, 1.6], ['fete', 0.2, 0.9], ['titre', 0.3, 1.4]];

if (mode === 'sheet') await sheet(); else if (mode === 'film') await shoot(); else if (mode === 'sound') await sound(); else if (mode === 'cut') cut(); else if (mode === 'find') await find(); else console.log('find | sheet | film | sound | cut : voir l’en-tête');
