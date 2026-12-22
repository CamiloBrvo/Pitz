// Captures et mesures réelles dans Chromium : node tools/shot.ts <url> <sortie.png> [largeur] [hauteur] [attente ms] [webgl] [js]
import { chromium } from '@playwright/test';
const [url, out, w = '1280', h = '720', wait = '6000', gl = '', js = ''] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', ...(gl === 'webgl' ? ['--disable-features=WebGPU'] : [])] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const logs: string[] = []; p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text().slice(0, 300)}`); }); p.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await p.goto(url); await p.waitForTimeout(+wait);
if (js) { console.log('js:', JSON.stringify(await p.evaluate(js))); await p.waitForTimeout(700); }
await p.screenshot({ path: out });
console.log((await p.evaluate(() => document.querySelector('pre')?.textContent)) ?? '(pas de panneau)'); console.log(logs.slice(0, 12).join('\n') || 'console propre'); await b.close();
