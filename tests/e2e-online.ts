// Deux navigateurs, un salon privé, même camp, sur la version compilée. Lancer `npm run build` avant.
import { chromium } from '@playwright/test';
import { startServer } from '../packages/server/src/server.ts';
const out = process.argv[2]; const server = await startServer({ port: 5195, static: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const open = async (): Promise<import('@playwright/test').Page> => { const p = await (await b.newContext({ viewport: { width: 1000, height: 600 }, locale: 'fr-FR' })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); await p.goto('http://localhost:5195/?cine=0'); await p.waitForTimeout(500); await p.getByText('Jouer en ligne').first().click({ timeout: 20000 }); return p; };
try {
  const [p1, p2] = await Promise.all([open(), open()]);
  try { await p1.getByRole('button', { name: /créer/i }).first().click({ timeout: 5000 }); } catch (e) { console.log(await p1.locator('#ui').innerText(), errors); if (out) await p1.screenshot({ path: `${out}/echec.png` }); throw e; }
  const code = (await p1.locator('.pz-code output').textContent({ timeout: 8000 }))!;
  await p2.locator('#pz-code').fill(code); await p2.locator('#pz-code').press('Enter');
  await p2.getByRole('button', { name: 'Changer de camp' }).click({ timeout: 8000 });
  await p1.waitForFunction(() => [...document.querySelectorAll('.pz-team')].some((t) => t.querySelectorAll('li').length === 2 && ![...t.querySelectorAll('li')].some((l) => /bot/i.test(l.querySelector('small')?.textContent ?? ''))), undefined, { timeout: 5000 });
  if (out) await p1.screenshot({ path: `${out}/salon.png` });
  for (const p of [p1, p2]) await p.getByRole('button', { name: /je suis prêt/i }).click();
  await p1.waitForTimeout(9000);
  const hud = await Promise.all([p1, p2].map((p) => p.locator('#ui').innerText())); if (out) await Promise.all([p1.screenshot({ path: `${out}/net1.png` }), p2.screenshot({ path: `${out}/net2.png` })]);
  console.log('code', code, '\n1:', hud[0].replace(/\s+/g, ' ').slice(0, 160), '\n2:', hud[1].replace(/\s+/g, ' ').slice(0, 160)); console.log(errors.length ? `ERREURS ${errors.slice(0, 5).join(' | ')}` : 'console propre');
} finally { await b.close(); await server.close(); }
process.exit(errors.length ? 1 : 0);
