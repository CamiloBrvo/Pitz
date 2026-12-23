// Parcours d'interface par-dessus le vrai jeu, avec vraies touches et vrais clics (serveur 5180).
// node tests/e2e-ui.ts [dossier de captures]           parcours, moins d'une minute
// node tests/e2e-ui.ts [dossier de captures | ""] tailles   écrans de 1280x720 à 3840x2160 et scènes, une minute
// node tests/e2e-ui.ts "" salon                         double appui sur un défi, salon quitté quand on joue ailleurs
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { RULES, msToTicks } from '@pitz/game-core';
const shots = process.argv[2]; const mode = process.argv[3] ?? 'parcours'; const sizes = mode === 'tailles'; const bad: string[] = []; const errors: string[] = []; let steps = 0;
const ok = (v: unknown, what: string): void => { steps++; if (!v) { bad.push(what); console.log('ÉCHEC', what); } };
const hold = msToTicks(RULES.serve.minHoldMs);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });

async function open(w: number, h: number, store: Record<string, unknown> = {}): Promise<{ c: BrowserContext; p: Page }> {
  const c = await b.newContext({ viewport: { width: w, height: h }, locale: 'fr-FR' });
  await c.addInitScript((s: Record<string, unknown>) => { if (localStorage.getItem('e2e')) return; localStorage.setItem('e2e', '1'); localStorage.setItem('pitz.opening', '1'); localStorage.setItem('pitz.settings.v1', JSON.stringify({ cinematics: 'off' })); for (const k in s) localStorage.setItem(k, JSON.stringify(s[k])); }, store);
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
/** Rien ne se couvre, rien ne sort de l'écran, joueur dégagé. */
const layout = async (p: Page, where: string): Promise<void> => {
  const r = await js<string[]>(p, `(()=>{const out=[];const box=(s)=>[...document.querySelectorAll(s)].filter(e=>e.offsetParent!==null||getComputedStyle(e).position==='fixed'&&!e.hidden).map(e=>[s,e.getBoundingClientRect()]).filter(([s,r])=>r.width>0&&getComputedStyle(document.querySelector(s)).visibility!=='hidden');
    const all=['.pz-board','.pz-lesson','.pz-stamina','.pz-net','.pz-banner','.pz-prompt','.pz-sub'].flatMap(box);
    all.forEach(([n,a],i)=>{if(a.left<-1||a.top<-1||a.right>innerWidth+1||a.bottom>innerHeight+1)out.push(n+' hors écran '+[a.left,a.top,a.right,a.bottom].map(Math.round));for(const [m,c] of all.slice(i+1))if(a.left<c.right-1&&c.left<a.right-1&&a.top<c.bottom-1&&c.top<a.bottom-1)out.push(n+' couvre '+m)});
    // Du dessus de la tête à la taille, dans les limites où la caméra place le joueur.
    const P={l:innerWidth/2-innerHeight*.09,r:innerWidth/2+innerHeight*.09,t:innerHeight*.56,b:innerHeight*.8};
    for(const [n,a] of all)if(a.left<P.r&&a.right>P.l&&a.top<P.b&&a.bottom>P.t)out.push(n+' cache le joueur');return out})()`);
  ok(r.length === 0, `${where} : ${r.join(', ')}`);
};
const small = (p: Page): Promise<string[]> => js(p, `Promise.all(document.querySelector('.pz-page').getAnimations().map(a=>a.finished)).then(()=>[...document.querySelectorAll('.pz-book button,.pz-book input')].filter(e=>e.offsetParent).map(e=>[e.dataset.key,e.getBoundingClientRect()]).filter(([,r])=>r.width<30||r.height<30||r.right>innerWidth+1).map(([k])=>k))`);

// --- Ordinateur, clavier seul : duel, pause, réglages, abandon --------------------------------------------------
if (mode === 'parcours') {
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } }); const k = p.keyboard;
  const focus = (): Promise<string> => js(p, 'document.activeElement?.dataset?.key ?? ""');
  ok(await focus() === 'nav.quick', 'premier choix prêt au clavier'); await k.press('Enter'); ok(await focus() === 'foe.villager', 'la page prend le focus');
  await k.press('ArrowRight'); await k.press('Enter'); ok(await js(p, `document.querySelector('[data-key="foe.warrior"]').getAttribute('aria-checked')==='true'`), 'adversaire choisi au clavier');
  await k.press('ArrowDown'); for (let i = 0; i < 3 && await focus() !== 'mode.duel'; i++) await k.press('ArrowRight'); ok(await focus() === 'mode.duel', 'format atteint aux flèches'); await k.press('Enter'); await k.press('ArrowRight');
  for (let i = 0; i < 6 && await focus() !== 'start'; i++) await k.press('ArrowDown');
  ok(await focus() === 'start', 'bouton de départ atteint aux flèches'); ok(await js(p, `getComputedStyle(document.activeElement).outlineStyle!=='none'`), 'focus visible');
  await k.press('Enter'); await playing(p); ok(await js(p, 'pitz.session.match.playersPerTeam===1'), 'duel lancé');
  // Le premier match peut figer l'image le temps de préparer les matériaux : on compte en pas de jeu, pas en secondes.
  const hint = await js<number[]>(p, `new Promise(done=>{const s=pitz.session.match.state,start=s.phaseTick=s.tick;s.server=0;let early=0,first=0;const end=performance.now()+12000;const look=()=>{const on=document.querySelector('.pz-prompt').classList.contains('on'),n=s.tick-start;if(on&&n<${hold})early++;if(on&&n>=${hold})first=n;if(first||performance.now()>end)done([early,first]);else requestAnimationFrame(look)};requestAnimationFrame(()=>requestAnimationFrame(look))})`);
  ok(hint[0] === 0, 'consigne muette tant que le jeu ignore l’appui'); ok(hint[1] > 0, 'consigne de service'); await p.waitForTimeout(600); await layout(p, 'service 1280'); await shot(p, 'service-1280');
  // Point marqué : l'annonce est lisible dans les 100 ms, et rien ne couvre le joueur ni le score.
  const said = await js<[string, number]>(p, `new Promise(done=>{const m=pitz.session.match;m.setRally({x:0,y:1,z:-17,vy:1,vz:-9},0);let at=0;const look=()=>{const b=document.querySelector('.pz-banner');if(!at&&m.state.phase!=='rally')at=performance.now();if(at&&b.classList.contains('good')&&getComputedStyle(b.querySelector('strong')).opacity==='1')done([b.querySelector('strong').textContent,performance.now()-at]);else requestAnimationFrame(look)};look()})`);
  ok(/^Point/.test(said[0]) && said[1] < 100, `annonce du point : ${said}`); await p.waitForTimeout(700); await layout(p, 'point marqué'); await js(p, 'pitz.session.match.state.server=0'); await p.waitForTimeout(300);
  await k.press('Escape'); await p.waitForTimeout(150); ok(await js(p, 'pitz.session.paused'), 'pause au clavier');
  await p.click(key('nav.settings')); ok((await small(p)).length === 0, `réglages, trop petit : ${await small(p)}`);
  await p.click(key('lang.en')); ok(await p.locator(key('nav.settings')).innerText() === 'Settings', 'anglais immédiat');
  await p.click(key('text.1.4')); await p.click(key('marker.discreet')); await p.click(key('wideCamera')); await p.click(key('quality.medium'));
  await p.locator(key('gameSpeed')).fill('0.7'); await p.locator(key('vol.master')).fill('0.3'); ok(await js(p, 'pitz.session.timeScale===0.7'), 'vitesse appliquée en match');
  await p.click(key('key.dive')); await k.press('KeyF'); ok(await js(p, `pitz.settings.keys.dive[0]==='KeyF'`), 'touche changée');
  await p.locator(key('nav.settings')).focus(); await k.press('Escape'); await k.press('Escape'); await playing(p); ok(!await js(p, 'pitz.session.paused'), 'reprise');
  ok(await js(p, `document.querySelector('.pz-board .mine .name').textContent==='Us'`), 'score traduit'); await p.waitForTimeout(500); await layout(p, 'texte 140 %'); await shot(p, 'texte140-1280');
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
if (mode === 'parcours') {
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } });
  const goods = (): Promise<number> => js(p, 'JSON.parse(localStorage.getItem("pitz.career")).goods.cacao');
  await js(p, `(()=>{const B=Array.from({length:17},()=>({pressed:false,value:0}));window.pad={connected:true,axes:[0,0,0,0],buttons:B};navigator.getGamepads=()=>[window.pad]})()`);
  const press = async (i: number): Promise<void> => { await js(p, `pad.buttons[${i}].pressed=true`); await p.waitForTimeout(90); await js(p, `pad.buttons[${i}].pressed=false`); await p.waitForTimeout(90); };
  await p.waitForTimeout(150); await press(13); ok(await js(p, `document.activeElement.dataset.key==='nav.solo'`), 'manette : descendre'); await press(0);
  ok(await p.locator('.pz-rivals').isVisible(), 'manette : valider'); ok(await js(p, `getComputedStyle(document.activeElement).outlineStyle!=='none'`), 'manette : focus visible');
  await p.click(key('stake.4')); await p.click(key('start')); await playing(p); ok(await goods() === 4, 'mise engagée');
  await finish(p, true); ok(await goods() === 12, 'mise doublée'); await p.waitForTimeout(shots ? 900 : 0); await shot(p, 'fin-rival-1280'); ok(await p.locator('.pz-advice').isVisible(), 'conseil de fin');
  await p.click(key('again')); await playing(p);
  await js(p, 'pitz.session.match.state.server=0'); await p.waitForTimeout(900); await js(p, 'pad.buttons[7].value=1'); await p.waitForTimeout(250); ok(await p.locator('.pz-arc').isVisible() || await js(p, 'pitz.session.match.state.tossed'), 'manette : gâchette'); await js(p, 'pad.buttons[7].value=0');
  await press(9); ok(await js(p, 'pitz.session.paused'), 'manette : pause'); await press(1); await playing(p); ok(!await js(p, 'pitz.session.paused'), 'manette : reprise'); await finish(p, false); ok(await goods() === 12, 'revanche sans mise');
  await p.click(key('rivals')); await p.click(key('stake.5')); await p.click(key('start')); await playing(p); await finish(p, false); ok(await goods() === 7, 'mise perdue');
  await p.click(key('menu')); ok(await p.locator(key('nav.quick')).isVisible(), 'retour au menu'); await c.close();
}
// --- Tailles d'écran : rien ne sort, rien ne défile en largeur, le texte grandit avec l'image ; puis les scènes ------
if (sizes) {
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } });
  for (const [w, h] of [[3024, 1964], [3840, 2160], [2560, 1440], [1920, 1080], [1280, 720]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const page of ['quick', 'solo', 'online', 'history', 'settings', 'credits']) {
      await p.click(key(`nav.${page}`));
      const out = await js<string[]>(p, `Promise.all(document.querySelector('.pz-book').getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>0))).then(()=>{const P=document.querySelector('.pz-page'),B=document.querySelector('.pz-codex').getBoundingClientRect(),o=[];if(P.scrollWidth>P.clientWidth+1)o.push('défile en largeur');if(B.right>innerWidth||B.bottom>innerHeight||B.top<0)o.push('codex hors écran');
        for(const e of document.querySelectorAll('.pz-book button')){const r=e.getBoundingClientRect();if(e.offsetParent&&(r.right>innerWidth||r.height<innerHeight*.03))o.push(e.dataset.key)}return o})`);
      ok(out.length === 0, `${page} ${w}x${h} : ${out.join(', ')}`); await shot(p, `${page}-${w}`);
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(100); await shot(p, `menu-${w}`);
  }
  await js(p, `pitz.parts.ui.cine({kind:'entrance',bars:1,skippable:true,card:{name:'La Tisseuse',line:'Défend sans se presser',team:1}})`); await p.waitForTimeout(700);
  ok(await p.locator('.pz-cine .card').isVisible() && await p.locator('.pz-cine .skip').isVisible(), 'carton de présentation'); await js(p, 'pitz.parts.ui.cine(null)'); await p.waitForTimeout(600); ok(!await p.locator('.pz-cine').isVisible(), 'fin de scène'); await c.close();
}
// --- Double appui : une seule mise, une seule partie. Salon privé quitté quand on lance un autre jeu ----------------
if (mode === 'salon') {
  const { startServer } = await import('../packages/server/src/server.ts'); const server = await startServer({ port: 5196 });
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } });
  const cacao = (): Promise<number> => js(p, 'JSON.parse(localStorage.getItem("pitz.career")).goods.cacao');
  await js(p, `(()=>{window.starts=0;const f=pitz.start.bind(pitz);pitz.start=(r)=>{window.starts++;return f(r)}})()`);
  await p.click(key('nav.solo')); await p.click(key('stake.4')); await js(p, `(()=>{const b=document.querySelector('[data-key="start"]');b.click();b.click();b.click()})()`); await playing(p);
  ok(await cacao() === 4, `triple appui, une seule mise : ${await cacao()}`); ok(await js(p, 'starts===1'), 'triple appui, un seul lancement');
  await js(p, 'pitz.quit()'); await p.waitForTimeout(300);
  // Le salon passe par un serveur propre à ce test.
  await js(p, `(()=>{const W=window.WebSocket;window.WebSocket=new Proxy(W,{construct:(t,a)=>new t('ws://localhost:5196'+new URL(a[0],location.href).pathname)})})()`);
  await p.click(key('nav.online')); await p.getByRole('button', { name: /créer un salon/i }).click(); await p.locator('.pz-code output').waitFor({ timeout: 6000 }); ok(server.hub.rooms.size === 1, 'salon ouvert');
  // Le didacticiel se lance depuis la page du salon, sans ouvrir d'autre page : seul le lancement peut quitter le salon.
  await p.click(key('tutorial')); await playing(p); await p.waitForTimeout(400);
  ok(server.hub.rooms.size === 0, 'salon quitté'); ok(await js(p, 'pitz.session.online===false'), 'didacticiel lancé'); await c.close(); await server.close();
}
await b.close();
console.log(`${steps - bad.length}/${steps} vérifications`, errors.length ? `\n${errors.join('\n')}` : 'console propre'); process.exitCode = bad.length || errors.length ? 1 : 0;
