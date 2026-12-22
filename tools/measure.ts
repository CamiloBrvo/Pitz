// Mesure chaque préréglage dans Chrome : node tools/measure.ts [low|medium|high] [webgl]. Serveur de développement requis.
import { chromium } from '@playwright/test';
const [q = 'high', gl = '', w = '1280', h = '720', out = ''] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 }); const err: string[] = []; p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
await p.addInitScript(`localStorage.setItem('pitz.settings.v1', JSON.stringify({ quality: '${q}', dynamicResolution: false }))`);
await p.goto(`http://localhost:5180/?auto=1&stats=1${gl === 'webgl' ? '&webgl=1' : ''}`); await p.waitForTimeout(9000);
const r = await p.evaluate(`new Promise((ok)=>{const t=[];let l=performance.now();const f=(n)=>{t.push(n-l);l=n;t.length<480?requestAnimationFrame(f):ok(t.sort((a,b)=>a-b))};requestAnimationFrame(f)})`) as number[];
console.log(`${q} ${w}x${h} : médiane ${r[240].toFixed(1)} ms, 95 % ${r[456].toFixed(1)} ms, 99 % ${r[475].toFixed(1)} ms`); console.log(await p.evaluate(`document.querySelector('pre').textContent`)); console.log(err.join('\n') || 'console propre'); if (out) await p.screenshot({ path: out }); await b.close();
