// Parcours d'interface par-dessus le vrai jeu, avec vraies touches, vrais clics et vrais doigts (serveur 5180).
// node tests/e2e-ui.ts [dossier de captures]. Moins d'une minute.
import { chromium, type BrowserContext, type Page } from '@playwright/test';
const shots = process.argv[2]; const bad: string[] = []; const errors: string[] = []; let steps = 0;
const ok = (v: unknown, what: string): void => { steps++; if (!v) { bad.push(what); console.log('ÉCHEC', what); } };
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });

async function open(w: number, h: number, touch: boolean, store: Record<string, unknown> = {}): Promise<{ c: BrowserContext; p: Page }> {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, locale: 'fr-FR' });
  await c.addInitScript((s: Record<string, unknown>) => { if (localStorage.getItem('e2e')) return; localStorage.setItem('e2e', '1'); for (const k in s) localStorage.setItem(k, JSON.stringify(s[k])); }, store);
  // Sans la liaison de Vite, une modification faite ailleurs ne recharge pas la page en plein test.
  await c.addInitScript(() => { const W = window.WebSocket; window.WebSocket = new Proxy(W, { construct: (t, a: [string, string?]) => (String(a[1]).startsWith('vite') ? Object.assign(new EventTarget(), { readyState: 0, send() {}, close() {} }) : new t(...a)) }); });
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await ready(p, true); return { c, p };
}
async function ready(p: Page, go = false): Promise<void> {
  if (go) await p.goto('http://localhost:5180/'); else await p.reload();
  await p.waitForFunction('window.pitz?.stage && document.querySelector(".pz-book")?.hidden === false', undefined, { timeout: 25000 });
}
const js = <T>(p: Page, code: string): Promise<T> => p.evaluate(code);
const key = (k: string): string => `[data-key="${k}"]`;
const shot = async (p: Page, n: string): Promise<void> => { if (shots) await p.screenshot({ path: `${shots}/${n}.jpg`, type: 'jpeg', quality: 70 }); };
const playing = (p: Page): Promise<unknown> => p.waitForFunction('pitz.session && !document.querySelector(".pz-hud").hidden && document.querySelector(".pz-book").hidden', undefined, { timeout: 8000 });
/** Amène le score à un point de la fin, puis envoie la balle au fond d'un camp : le jeu conclut lui-même. */
const finish = async (p: Page, won: boolean): Promise<void> => {
  await js(p, `(()=>{const m=pitz.session.match,t=${won ? 0 : 1};m.state.score[t]=m.pointsToWin-1;m.setRally({x:0,y:1,z:t?17:-17,vy:1,vz:t?9:-9},t)})()`);
  await p.waitForFunction('document.querySelector(".pz-book").dataset.mode==="end"', undefined, { timeout: 6000 });
};
/** Rien ne se couvre, rien ne sort de l'écran, zones tactiles d'au moins 44 px, joueur dégagé. */
const layout = async (p: Page, where: string): Promise<void> => {
  const r = await js<string[]>(p, `(()=>{const out=[];const box=(s)=>[...document.querySelectorAll(s)].filter(e=>e.offsetParent!==null||getComputedStyle(e).position==='fixed'&&!e.hidden).map(e=>[s,e.getBoundingClientRect()]).filter(([,r])=>r.width>0);
    const all=['.pz-board','.pz-lesson','.pz-stamina','.pz-turn','.pz-banner','.pz-prompt','.pz-sub','.pz-tb.strike','.pz-tb.dive','.pz-tb.call','.pz-tb.pause','.pz-stick'].flatMap(box);
    all.forEach(([n,a],i)=>{if(a.left<-1||a.top<-1||a.right>innerWidth+1||a.bottom>innerHeight+1)out.push(n+' hors écran');for(const [m,c] of all.slice(i+1))if(a.left<c.right-1&&c.left<a.right-1&&a.top<c.bottom-1&&c.top<a.bottom-1)out.push(n+' couvre '+m);
      if(n!=='.pz-stick'&&n.startsWith('.pz-tb')&&(a.width<44||a.height<44))out.push(n+' trop petit')});
    // Du dessus de la tête à la taille, dans les limites où la caméra place le joueur.
    const P={l:innerWidth/2-innerHeight*.09,r:innerWidth/2+innerHeight*.09,t:innerHeight*.56,b:innerHeight*.8};
    for(const [n,a] of all)if(!n.startsWith('.pz-tb')&&n!=='.pz-stick'&&a.left<P.r&&a.right>P.l&&a.top<P.b&&a.bottom>P.t)out.push(n+' cache le joueur');return out})()`);
  ok(r.length === 0, `${where} : ${r.join(', ')}`);
};
const small = (p: Page): Promise<string[]> => js(p, `Promise.all(document.querySelector('.pz-page').getAnimations().map(a=>a.finished)).then(()=>[...document.querySelectorAll('.pz-book button,.pz-book input')].filter(e=>e.offsetParent).map(e=>[e.dataset.key,e.getBoundingClientRect()]).filter(([,r])=>r.width<43.5||r.height<43.5||r.right>innerWidth+1).map(([k])=>k))`);

// --- Ordinateur, clavier seul : duel, pause, réglages, abandon --------------------------------------------------
{
  const { c, p } = await open(1280, 720, false, { 'pitz.tutorial': { step: 0, done: true } }); const k = p.keyboard;
  const focus = (): Promise<string> => js(p, 'document.activeElement?.dataset?.key ?? ""');
  ok(await focus() === 'nav.quick', 'premier choix prêt au clavier'); await k.press('Enter'); ok(await focus() === 'mode.quick', 'la page prend le focus');
  await k.press('ArrowRight'); await k.press('ArrowRight'); await k.press('Enter');
  for (let i = 0; i < 6 && await focus() !== 'start'; i++) await k.press('ArrowDown');
  ok(await focus() === 'start', 'bouton de départ atteint aux flèches'); ok(await js(p, `getComputedStyle(document.activeElement).outlineStyle!=='none'`), 'focus visible');
  await k.press('Enter'); await playing(p); ok(await js(p, 'pitz.session.match.playersPerTeam===1'), 'duel lancé');
  await js(p, 'pitz.session.match.state.server=0'); await p.waitForTimeout(300); ok(await p.locator('.pz-prompt').isVisible(), 'consigne de service'); await layout(p, 'service 1280'); await shot(p, 'service-1280');
  await k.press('Escape'); await p.waitForTimeout(150); ok(await js(p, 'pitz.session.paused'), 'pause au clavier');
  await p.click(key('nav.settings')); ok((await small(p)).length === 0, `réglages, trop petit : ${await small(p)}`);
  await p.click(key('lang.en')); ok(await p.locator(key('nav.settings')).innerText() === 'Settings', 'anglais immédiat');
  await p.click(key('text.1.4')); await p.click(key('marker.discreet')); await p.click(key('wideCamera')); await p.click(key('quality.medium'));
  await p.locator(key('gameSpeed')).fill('0.7'); await p.locator(key('vol.master')).fill('0.3'); ok(await js(p, 'pitz.session.timeScale===0.7'), 'vitesse appliquée en match');
  await p.click(key('key.dive')); await k.press('KeyF'); ok(await js(p, `pitz.settings.keys.dive[0]==='KeyF'`), 'touche changée');
  await p.locator(key('nav.settings')).focus(); await k.press('Escape'); await k.press('Escape'); await playing(p); ok(!await js(p, 'pitz.session.paused'), 'reprise');
  ok(await js(p, `document.querySelector('.pz-board .mine .name').textContent==='Us'`), 'score traduit'); await layout(p, 'texte 140 %'); await shot(p, 'texte140-1280');
  await k.press('Escape'); await p.waitForTimeout(400); await p.click(key('quit')); ok(await js(p, 'pitz.session===null'), 'abandon');
  await ready(p); const s = await js<Record<string, unknown>>(p, 'JSON.parse(JSON.stringify(pitz.settings))');
  ok(s.language === 'en' && s.textScale === 1.4 && s.landingMarker === 'discreet' && s.wideCamera === true && s.quality === 'medium' && s.gameSpeed === 0.7 && (s.volume as { master: number }).master === 0.3 && (s.keys as { dive: string[] }).dive[0] === 'KeyF', 'réglages gardés après rechargement');
  for (const page of ['history', 'credits']) {
    await p.click(key(`nav.${page}`)); await k.press('ArrowDown'); await k.press('ArrowDown'); await k.press('ArrowDown');
    ok(await js(p, 'document.querySelector(".pz-page").scrollTop>50'), `${page} défile au clavier`);
  }
  await c.close();
}
// --- Rival : mise gagnée, revanche, puis mise perdue ; manette simulée dans les menus ----------------------------
{
  const { c, p } = await open(1280, 720, false, { 'pitz.tutorial': { step: 0, done: true } });
  const goods = (): Promise<number> => js(p, 'JSON.parse(localStorage.getItem("pitz.career")).goods.cacao');
  await js(p, `(()=>{const B=Array.from({length:17},()=>({pressed:false,value:0}));window.pad={connected:true,axes:[0,0,0,0],buttons:B};navigator.getGamepads=()=>[window.pad]})()`);
  const press = async (i: number): Promise<void> => { await js(p, `pad.buttons[${i}].pressed=true`); await p.waitForTimeout(90); await js(p, `pad.buttons[${i}].pressed=false`); await p.waitForTimeout(90); };
  await p.waitForTimeout(150); await press(13); ok(await js(p, `document.activeElement.dataset.key==='nav.solo'`), 'manette : descendre'); await press(0);
  ok(await p.locator('.pz-rivals').isVisible(), 'manette : valider'); ok(await js(p, `getComputedStyle(document.activeElement).outlineStyle!=='none'`), 'manette : focus visible');
  await p.click(key('stake.4')); await p.click(key('start')); await playing(p); ok(await goods() === 4, 'mise engagée');
  await finish(p, true); ok(await goods() === 12, 'mise doublée'); await shot(p, 'fin-rival-1280'); ok(await p.locator('.pz-advice').isVisible(), 'conseil de fin');
  await p.click(key('again')); await playing(p);
  await js(p, 'pitz.session.match.state.server=0'); await p.waitForTimeout(900); await js(p, 'pad.buttons[7].value=1'); await p.waitForTimeout(250); ok(await p.locator('.pz-arc').isVisible() || await js(p, 'pitz.session.match.state.tossed'), 'manette : gâchette'); await js(p, 'pad.buttons[7].value=0');
  await press(9); ok(await js(p, 'pitz.session.paused'), 'manette : pause'); await press(1); await playing(p); ok(!await js(p, 'pitz.session.paused'), 'manette : reprise'); await finish(p, false); ok(await goods() === 12, 'revanche sans mise');
  await p.click(key('rivals')); await p.click(key('stake.5')); await p.click(key('start')); await playing(p); await finish(p, false); ok(await goods() === 7, 'mise perdue');
  await p.click(key('menu')); ok(await p.locator(key('nav.quick')).isVisible(), 'retour au menu'); await c.close();
}
// --- Téléphone : vrais appuis, vrai glissé, deux orientations -----------------------------------------------------
{
  const { c, p } = await open(390, 844, true); const cdp = await c.newCDPSession(p);
  const finger = (type: string, ...pts: number[][]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y, id = 0]) => ({ x, y, id })) });
  await p.tap(key('tutorial')); await playing(p); await p.waitForTimeout(300); ok(await p.locator('.pz-turn').isVisible(), 'conseil de rotation'); ok(!await p.locator('.pz-prompt').isVisible(), 'une seule consigne'); await layout(p, 'didacticiel 390'); await shot(p, 'didacticiel-390');
  const z0 = await js<number>(p, 'pitz.session.match.state.players[0].z'); await finger('touchStart', [70, 750]); await finger('touchMove', [70, 690]); await p.waitForTimeout(500);
  await finger('touchStart', [70, 690], [320, 770, 1]); await p.waitForTimeout(350); ok(await js(p, `pitz.session.match.state.players[0].action==='charge'`), 'deux doigts : courir et charger'); ok(await p.locator('.pz-arc').isVisible(), 'arc de charge'); await shot(p, 'charge-390');
  await finger('touchEnd'); ok(await js<number>(p, 'pitz.session.match.state.players[0].z') < z0 - 0.4, 'joystick');
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); ok(!await p.locator('.pz-turn').isVisible(), 'conseil retiré en paysage'); await layout(p, 'didacticiel 844'); await shot(p, 'didacticiel-844');
  const yaw = await js<number>(p, 'pitz.parts.controls.yaw'); await finger('touchStart', [500, 200]); await finger('touchMove', [560, 200]); await finger('touchEnd'); ok(await js<number>(p, 'pitz.parts.controls.yaw') > yaw + 0.2, 'visée au doigt');
  await p.tap('.pz-tb.pause'); ok(await js(p, 'pitz.session.paused'), 'pause au doigt'); await p.tap(key('quit'));
  for (const page of ['quick', 'solo', 'online', 'settings']) { await p.tap(key(`nav.${page}`)); const s = await small(p); ok(s.length === 0, `${page} 844, trop petit : ${s}`); await p.tap(key('back')); }
  await p.tap(key('nav.quick')); await p.tap(key('start')); await playing(p); await js(p, 'pitz.session.match.state.server=0'); await p.waitForTimeout(200); await layout(p, 'service 844'); await shot(p, 'service-844');
  await finish(p, true); await shot(p, 'fin-844'); await p.tap(key('again')); await playing(p); await c.close();
}
await b.close();
console.log(`${steps - bad.length}/${steps} vérifications`, errors.length ? `\n${errors.join('\n')}` : 'console propre'); process.exitCode = bad.length || errors.length ? 1 : 0;
