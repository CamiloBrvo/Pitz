// Deux navigateurs, un salon privé, même camp, sur la version compilée. Lancer `npm run build` avant.
import { chromium } from '@playwright/test';
import { startServer } from '../packages/server/src/server.ts';
const out = process.argv[2]; const server = await startServer({ port: 5195, static: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const open = async (): Promise<import('@playwright/test').Page> => { const p = await (await b.newContext({ viewport: { width: 1000, height: 600 }, locale: 'fr-FR' })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); await p.addInitScript("localStorage.setItem('pitz.opening','1')"); await p.goto('http://localhost:5195/?cine=full'); await p.waitForTimeout(500); await p.getByText('Jouer en ligne').first().click({ timeout: 20000 }); return p; };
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
  console.log('code', code, '\n1:', hud[0].replace(/\s+/g, ' ').slice(0, 160), '\n2:', hud[1].replace(/\s+/g, ' ').slice(0, 160)); // Fin de partie : le temps du serveur est épuisé, « Nous » mène. Répété, car un retour en arrière du serveur efface la retouche.
  const room = [...server.hub.rooms.values()][0]; const game = room.game!; const rush = setInterval(() => { const s = game.match.state; if (s.phase !== 'over') { s.score[0] = 3; s.score[1] = 1; s.clockTicks = 1e6; } }, 100);
  const end = /revanche/i; const text = (p: import('@playwright/test').Page): Promise<string> => p.locator('#ui').innerText();
  for (const p of [p1, p2]) await p.getByRole('button', { name: end }).first().waitFor({ timeout: 40000 }); clearInterval(rush);
  await p1.waitForTimeout(2500); console.log('fin 1:', (await text(p1)).replace(/\s+/g, ' ').slice(0, 110), '\nfin 2:', (await text(p2)).replace(/\s+/g, ' ').slice(0, 110));
  if (out) await p1.screenshot({ path: `${out}/fin.png` });
  await p1.getByRole('button', { name: end }).first().click(); await p1.waitForTimeout(700); await p2.getByRole('button', { name: end }).first().click(); await p1.waitForTimeout(1500);
  for (const p of [p1, p2]) { const r = p.getByRole('button', { name: /je suis prêt/i }); if (await r.count()) await r.first().click(); }
  for (let i = 0; i < 40 && (!room.game || room.game === game); i++) await p1.waitForTimeout(250);
  const next = room.game; if (!next || next === game) throw new Error('la revanche ne démarre pas'); const from = next.match.state.tick; await p1.waitForTimeout(6000);
  if (out) await p1.screenshot({ path: `${out}/revanche.png` });
  console.log('revanche : pas', from, '→', next.match.state.tick, (await text(p1)).replace(/\s+/g, ' ').slice(0, 60));
  await p2.close(); await p1.waitForTimeout(2000); const mid = next.match.state.tick; await p1.waitForTimeout(1500); if (next.match.state.tick <= mid) throw new Error('la partie se fige après un départ'); console.log('départ de 2 :', (await text(p1)).replace(/\s+/g, ' ').slice(0, 90));
  console.log(errors.length ? `ERREURS ${errors.slice(0, 5).join(' | ')}` : 'console propre');
} finally { await b.close(); await server.close(); }
process.exit(errors.length ? 1 : 0);
