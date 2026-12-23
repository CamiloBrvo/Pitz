// Vraies touches et vraie souris, sur le serveur de développement (5180). Chaque étape attend un état du jeu, jamais une durée.
// Sort en erreur si l'échange ne se déroule pas : `node tests/e2e-play.ts [capture.png]`.
import { chromium } from '@playwright/test';

type S = { phase: string; tossed: boolean; server: number; p: { x: number; z: number; yaw: number; action: string }; touches: number; yaw: number };
const STATE = `(()=>{const s=pitz.session.match.state,q=s.players[0];return{phase:s.phase,tossed:s.tossed,server:s.server,p:{x:q.x,z:q.z,yaw:q.yaw,action:q.action},touches:s.rallyTouches,yaw:pitz.parts.controls.yaw}})()`;
const errors: string[] = []; const wrong: string[] = [];
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' }); p.on('pageerror', (e) => errors.push(e.message));
  const state = (): Promise<S> => p.evaluate(STATE);
  const until = async (what: string, cond: string, timeout = 8000): Promise<boolean> => {
    const ok = await p.waitForFunction(`(()=>{const s=window.pitz?.session?.match.state;if(!s)return false;const q=s.players[0],b=s.ball;return ${cond}})()`, undefined, { timeout, polling: 'raf' }).then(() => true, () => false);
    if (!ok) wrong.push(`${what} : jamais atteint`); return ok;
  };
  const check = (what: string, ok: boolean, seen: unknown): void => { console.log(ok ? 'ok ' : 'NON', what, JSON.stringify(seen)); if (!ok) wrong.push(what); };

  await p.goto('http://localhost:5180/?stats=1&cine=0'); await p.waitForFunction('window.pitz?.stage && window.pitz.parts?.controls', undefined, { timeout: 30000 });
  await p.evaluate(`pitz.start({kind:'local',mode:'duel',venue:'copan',ambience:'dawn',mateLevel:'villager',foeLevel:'villager',names:['Moi','Lui'],config:{firstServe:0}})`);
  // Le lancer est refusé pendant les premiers instants du service : on attend que la partie avance vraiment.
  await until('départ', `s.phase==='serve'&&!s.tossed&&s.tick-s.phaseTick>30`, 40000); const start = await state(); check('départ', start.phase === 'serve' && start.server === 0, start);

  await p.mouse.move(640, 360); await p.mouse.down(); await until('lancer', 's.tossed'); await p.mouse.up(); await until('bouton relâché', '!s.tossHeld'); check('après lancer', (await state()).tossed, await state());
  // Appui maintenu pour armer, relâché quand la balle arrive à la hanche, avec 70 ms d'avance : le temps que l'ordre parvienne au jeu.
  await p.mouse.down(); await until('balle à la hanche', `s.phase!=='serve'||(b.vy<0&&b.y+b.vy*0.07<1.25)`); await p.mouse.up();
  await until('frappe', `s.rallyTouches>0||s.phase==='pause'`); const hit = await state(); check('après frappe : une touche', hit.touches === 1 && hit.phase === 'rally', hit);

  const x0 = hit.p.x; await p.keyboard.down('KeyD'); await until('course à droite', `q.x>${x0}+0.5||s.phase!=='rally'`); await p.keyboard.up('KeyD'); const right = await state(); check('après droite', right.p.x > x0 + 0.4, right);
  await p.keyboard.press('Escape'); const paused = await p.waitForFunction('pitz.session.paused', undefined, { timeout: 3000 }).then(() => true, () => false); check('pause', paused, paused);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
} catch (e) { wrong.push(String(e)); } finally { await b.close(); }
console.log(errors.join('\n') || 'console propre');
if (wrong.length || errors.length) { console.error(`ÉCHEC\n${wrong.join('\n')}`); process.exit(1); }
