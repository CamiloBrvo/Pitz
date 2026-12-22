// Vraies touches et vraie souris, sur le serveur de développement (5180).
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' }); const errors: string[] = []; p.on('pageerror', (e) => errors.push(e.message));
await p.goto('http://localhost:5180/?stats=1&cine=0'); await p.waitForFunction('window.pitz?.stage'); await p.waitForTimeout(2500);
type S = { phase: string; tossed: boolean; server: number; p: { x: number; z: number; yaw: number; action: string }; touches: number; yaw: number };
const state = (): Promise<S> => p.evaluate(`(()=>{const s=pitz.session.match.state,q=s.players[0];return{phase:s.phase,tossed:s.tossed,server:s.server,p:{x:q.x,z:q.z,yaw:q.yaw,action:q.action},touches:s.rallyTouches,yaw:pitz.parts.controls.yaw}})()`);
await p.evaluate(`pitz.start({kind:'local',mode:'duel',venue:'copan',ambience:'dawn',mateLevel:'villager',foeLevel:'villager',names:['Moi','Lui'],config:{firstServe:0}})`); await p.waitForTimeout(1500);
const log: [string, unknown][] = [['départ', await state()]];
await p.mouse.move(640, 360); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(150); log.push(['après lancer', await state()]);
const hit = async (): Promise<void> => { await p.mouse.down(); await p.waitForFunction(`(()=>{const m=pitz.session.match.state,q=m.players[0],b=m.ball;return m.phase!=='serve'||b.vy<0&&b.y<1.25})()`, undefined, { timeout: 4000 }).catch(() => {}); await p.mouse.up(); };
await hit(); await p.waitForTimeout(120); log.push(['après frappe', await state()]);
await p.keyboard.down('KeyD'); await p.waitForTimeout(500); await p.keyboard.up('KeyD'); log.push(['après droite', await state()]);
await p.keyboard.press('Escape'); await p.waitForTimeout(300); log.push(['pause', await p.evaluate('pitz.session.paused')]);
for (const [k, v] of log) console.log(k, JSON.stringify(v)); console.log(errors.join('\n') || 'console propre'); if (process.argv[2]) await p.screenshot({ path: process.argv[2] }); await b.close();
