// Parcours d'interface par-dessus le vrai jeu, avec vraies touches et vrais clics (serveur 5180).
// node tests/e2e-ui.ts [dossier de captures]           parcours, moins d'une minute
// node tests/e2e-ui.ts [dossier de captures | ""] tailles   écrans de 1280x720 à 3840x2160 et scènes, une minute
// node tests/e2e-ui.ts "" manette                       tout le jeu à la manette seule, et chaque bouton atteignable aux flèches
// node tests/e2e-ui.ts "" salon                         double appui sur un défi, salon quitté quand on joue ailleurs
// node tests/e2e-ui.ts [dossier de captures | ""] defauts   défauts d'une relecture : pause filmée, mises, Échap, manette, didacticiel
// node tests/e2e-ui.ts "" ligne                         partie publique : messages tenus, liaison perdue au chargement, sortie à la fin
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { RULES, msToTicks } from '@pitz/game-core';
const shots = process.argv[2]; const mode = process.argv[3] ?? 'parcours'; const sizes = mode === 'tailles'; const bad: string[] = []; const errors: string[] = []; let steps = 0;
const ok = (v: unknown, what: string): void => { steps++; if (!v) { bad.push(what); console.log('ÉCHEC', what); } };
const hold = msToTicks(RULES.serve.minHoldMs);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });

async function open(w: number, h: number, store: Record<string, unknown> = {}): Promise<{ c: BrowserContext; p: Page }> {
  const c = await b.newContext({ viewport: { width: w, height: h }, locale: 'fr-FR' }); c.setDefaultTimeout(12000);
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
  await p.click(key('menu')); ok(await p.locator(key('nav.quick')).waitFor({ timeout: 8000 }).then(() => true, () => false), 'retour au menu'); await c.close();
}
// --- Tailles d'écran : rien ne sort, rien ne défile en largeur, le texte grandit avec l'image ; puis les scènes ------
if (sizes) {
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } });
  for (const [w, h, scale] of [[3024, 1964, 1], [3840, 2160, 1], [2560, 1440, 1], [1920, 1080, 1], [1512, 860, 1], [1280, 720, 1], [1280, 720, 1.4]]) {
    await p.setViewportSize({ width: w, height: h }); await js(p, `document.documentElement.style.setProperty('--text-scale','${scale}')`);
    for (const page of ['quick', 'solo', 'online', 'history', 'settings', 'credits']) {
      await p.click(key(`nav.${page}`));
      const out = await js<string[]>(p, `Promise.all(document.querySelector('.pz-book').getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>0))).then(()=>{const P=document.querySelector('.pz-page'),B=document.querySelector('.pz-codex').getBoundingClientRect(),o=[];if(P.scrollWidth>P.clientWidth+1)o.push('défile en largeur');if(B.right>innerWidth||B.bottom>innerHeight||B.top<0)o.push('codex hors écran');
        for(const e of document.querySelectorAll('.pz-book button')){const r=e.getBoundingClientRect();if(e.offsetParent&&(r.right>innerWidth||r.height<innerHeight*.03))o.push(e.dataset.key);const g=document.createRange();if(e.offsetParent)for(const x of e.querySelectorAll('.cap,.cap *')){g.selectNodeContents(x);const q=g.getBoundingClientRect();if(q.right>r.right+2||q.left<r.left-2)o.push('texte hors de '+e.dataset.key)}}
        const last=[...document.querySelectorAll('.pz-items button')].pop().getBoundingClientRect();if(last.bottom>innerHeight)o.push('dernier choix du menu hors écran');return o})`);
      ok(out.length === 0, `${page} ${w}x${h} texte ${scale} : ${out.join(', ')}`); await shot(p, `${page}-${w}-${scale}`);
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok(await js(p, `[...document.querySelectorAll('.pz-items button')].pop().getBoundingClientRect().bottom<innerHeight-8`), `menu ${w}x${h} texte ${scale}`); await shot(p, `menu-${w}-${scale}`);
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
// --- Manette seule, d'un bout à l'autre ; puis, page par page, tout élément doit pouvoir être atteint et quitté --------
if (mode === 'manette') {
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } });
  await js(p, `(()=>{const B=Array.from({length:17},()=>({pressed:false,value:0}));window.pad={connected:true,axes:[0,0,0,0],buttons:B};navigator.getGamepads=()=>[window.pad]})()`);
  // Un appui dure trois images : sur une machine chargée, une durée fixe pourrait tomber entre deux.
  const images = 'new Promise(ok=>{let n=3;const f=()=>--n?requestAnimationFrame(f):ok();requestAnimationFrame(f)})';
  const press = async (i: number): Promise<void> => { await js(p, `pad.buttons[${i}].pressed=true;${images}`); await js(p, `pad.buttons[${i}].pressed=false;${images}`); };
  const focus = (): Promise<string> => js(p, 'document.activeElement?.dataset?.key ?? ""');
  /** Suit le graphe des flèches depuis l'élément choisi à l'ouverture : renvoie ce qu'aucun chemin n'atteint. */
  const lost = (): Promise<string[]> => js(p, `(()=>{const B=document.querySelector('.pz-book'),all=[...B.querySelectorAll('button:not([disabled]),input,a[href]')].filter(e=>e.offsetParent),first=document.activeElement,seen=new Set([first]),todo=[first];const P=B.querySelector('.pz-page');
    while(todo.length){const e=todo.pop();for(const d of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']){const slide=e.type==='range'&&/Left|Right/.test(d),type=e instanceof HTMLInputElement&&e.type!=='range'&&/Left|Right/.test(d);if(slide||type)continue;e.focus();e.dispatchEvent(new KeyboardEvent('keydown',{key:d,bubbles:true,cancelable:true}));const n=document.activeElement;if(!seen.has(n)&&n!==document.body){seen.add(n);todo.push(n)}}}
    first?.focus();P.scrollTop=0;return all.filter(e=>!seen.has(e)).map(e=>e.dataset.key||e.textContent.slice(0,20))})()`);
  await p.waitForTimeout(300); ok((await lost()).length === 0, `menu : ${await lost()}`);
  for (const page of ['quick', 'solo', 'online', 'history', 'settings', 'credits']) {
    for (let i = 0; i < 9 && await focus() !== `nav.${page}`; i++) await press(13); ok(await focus() === `nav.${page}`, `manette : ${page} atteint`);
    await press(0); await p.waitForTimeout(400); ok(await js(p, `!document.querySelector('.pz-codex').hidden`), `manette : ${page} ouvert`);
    const miss = await lost(); ok(miss.length === 0, `${page}, hors d'atteinte : ${miss}`); await shot(p, `manette-${page}`);
    for (let i = 0; i < 3 && !await js(p, `document.querySelector('.pz-codex').hidden`); i++) { await press(1); await p.waitForTimeout(300); } ok(await js(p, `document.querySelector('.pz-codex').hidden`), `manette : ${page} refermé`);
    for (let i = 0; i < 9 && await focus() !== 'nav.quick'; i++) await press(12);
  }
  await press(0); await p.waitForTimeout(400); for (let i = 0; i < 6 && !(await focus()).startsWith('venue'); i++) await press(15); for (let i = 0; i < 6 && await focus() !== 'start'; i++) await press(13); ok(await focus() === 'start', 'manette : départ atteint'); await press(0); await playing(p); await p.waitForTimeout(500);
  await press(9); await p.waitForTimeout(200); ok(await js(p, 'pitz.session.paused'), 'manette : pause'); ok((await lost()).length === 0, `pause : ${await lost()}`); await press(1); await playing(p); await finish(p, true); await p.waitForTimeout(300);
  ok((await lost()).length === 0, `fin : ${await lost()}`); for (let i = 0; i < 5 && await focus() !== 'menu'; i++) await press(13); ok(await focus() === 'menu', 'manette : retour choisi'); await press(0); await p.waitForTimeout(500); ok(await js(p, 'pitz.session===null') && await js(p, `document.querySelector('.pz-book').dataset.mode==='main'`), 'manette : menu retrouvé');
  // Une pause ouverte pendant une scène de match reste utilisable ; un appui qui passe une scène devant le menu ne choisit rien.
  await js(p, `pitz.parts.ui.cine({kind:'opening',bars:1,skippable:true})`); await p.waitForTimeout(150); await press(0); await p.waitForTimeout(200); ok(await js(p, `pitz.session===null&&document.querySelector('.pz-codex').hidden`), 'appui sans effet derrière une scène'); await js(p, 'pitz.parts.ui.cine(null)');
  await c.close();
}
// --- Défauts trouvés à la relecture : chacun a son scénario ----------------------------------------------------------
const PAD = `(()=>{const B=Array.from({length:17},()=>({pressed:false,value:0}));window.pad={connected:true,axes:[0,0,0,0],buttons:B};navigator.getGamepads=()=>[window.pad]})()`;
const FRAMES = 'new Promise(ok=>{let n=4;const f=()=>--n?requestAnimationFrame(f):ok();requestAnimationFrame(f)})';
const tap = async (p: Page, i: number): Promise<void> => { await js(p, `pad.buttons[${i}].pressed=true;${FRAMES}`); await js(p, `pad.buttons[${i}].pressed=false;${FRAMES}`); };
const career = <T>(p: Page, what: string): Promise<T> => js(p, `JSON.parse(localStorage.getItem("pitz.career")).${what}`);
if (mode === 'defauts') {
  const done = { 'pitz.tutorial': { step: 3, done: true } }; const filmed = 'pitz.cinema.director.scene?.kind==="entrance"&&pitz.cinema.puppets!==null';
  {
    // Changement d'onglet pendant l'entrée filmée : la pause se manie, la scène attend, puis reprend.
    const { c, p } = await open(1280, 720, { ...done, 'pitz.settings.v1': { cinematics: 'full' } }); await js(p, PAD);
    await p.click(key('nav.solo')); await p.click(key('stake.4')); await p.click(key('start')); await p.waitForFunction(filmed, undefined, { timeout: 15000 }); await p.waitForTimeout(500);
    const hide = (on: boolean): Promise<unknown> => js(p, `Object.defineProperty(document,'hidden',{configurable:true,value:${on}});document.dispatchEvent(new Event('visibilitychange'))`);
    await hide(true); await hide(false); await p.waitForTimeout(300); ok(await js(p, `document.querySelector('.pz-book').dataset.mode==='pause'&&pitz.session.paused`), 'pause pendant l’entrée'); await shot(p, 'pause-entree');
    await p.keyboard.press('ArrowDown'); ok(await js(p, filmed), 'une touche du menu ne passe pas la scène'); ok(await js(p, `document.activeElement.dataset.key==='nav.settings'`), 'flèches utilisables en pause filmée');
    await p.click(key('resume')); await p.waitForTimeout(150); ok(await js(p, `${filmed}&&!pitz.session.paused&&!pitz.parts.controls.enabled`), 'reprendre rend la scène, pas les commandes');
    await hide(true); await hide(false); await p.waitForTimeout(200); await tap(p, 0); await p.waitForTimeout(100); ok(await js(p, `${filmed}&&!pitz.session.paused`), 'reprise à la manette sans passer la scène');
    await p.keyboard.press('Space'); await p.waitForTimeout(200); ok(await js(p, `pitz.cinema.puppets===null&&pitz.parts.controls.enabled`), 'la scène se passe toujours');
    // Victoire : réglée dès le dernier point, donc gardée si la page est rechargée pendant la scène de fin.
    const last = async (won: boolean): Promise<void> => { await js(p, `(()=>{const m=pitz.session.match,t=${won ? 0 : 1};m.state.score[t]=m.pointsToWin-1;m.setRally({x:0,y:1,z:t?17:-17,vy:1,vz:t?9:-9},t)})()`); await p.waitForFunction('pitz.session.match.state.phase==="over"', undefined, { timeout: 6000 }); await p.waitForTimeout(100); };
    await last(true); ok(await js(p, `document.querySelector('.pz-book').hidden`), 'la scène de fin joue'); await ready(p); ok(await career<number>(p, 'goods.cacao') === 12 && await career<number>(p, 'rivals.council.wins') + await career<number>(p, 'rivals.weaver.wins') + await career<number>(p, 'rivals.returned.wins') === 1, `victoire gardée après rechargement : ${await career(p, 'goods.cacao')}`);
    await p.click(key('nav.solo')); await p.click(key('stake.5')); await p.click(key('start')); await p.waitForFunction(filmed, undefined, { timeout: 15000 }); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(200);
    await last(false); await ready(p); ok(await career<number>(p, 'goods.cacao') === 7, `défaite gardée après rechargement : ${await career(p, 'goods.cacao')}`); await c.close();
  }
  {
    const { c, p } = await open(1280, 720, done); await js(p, PAD); const k = p.keyboard;
    await p.click(key('nav.quick')); await p.click(key('start')); await playing(p);
    // Échap referme la pause même quand le menu n'a plus le focus.
    await k.press('Escape'); await p.waitForTimeout(450); await js(p, 'document.activeElement.blur()'); await k.press('Escape'); await p.waitForTimeout(150); ok(await js(p, `!pitz.session.paused&&document.querySelector('.pz-book').hidden`), 'Échap referme la pause sans focus');
    // B et Start annulent la capture d'une touche, sans rien fermer d'autre.
    await p.waitForTimeout(350); await k.press('Escape'); await p.waitForTimeout(200); await p.click(key('nav.settings'));
    for (const b of [1, 9]) { const was = await js(p, 'pitz.settings.keys.dive.join()'); await p.click(key('key.dive')); await tap(p, b); await k.press('KeyG'); ok(await js(p, 'pitz.settings.keys.dive.join()') === was && await p.locator(key('key.dive')).isVisible(), `bouton ${b} annule la capture`); }
    await p.locator(key('nav.settings')).focus(); await k.press('Escape'); await k.press('Escape'); await playing(p);
    // A abrège l'attente avant l'écran de fin.
    await js(p, '(()=>{const m=pitz.session.match;m.state.score[0]=m.pointsToWin-1;m.setRally({x:0,y:1,z:-17,vy:1,vz:-9},0)})()'); await p.waitForFunction('pitz.session.match.state.phase==="over"', undefined, { timeout: 6000 }); await p.waitForTimeout(900);
    ok(await js(p, `document.querySelector('.pz-book').hidden`), 'attente avant la fin'); await tap(p, 0); ok(await js(p, `document.querySelector('.pz-book').dataset.mode==='end'&&pitz.session!==null`), 'A abrège l’attente de fin'); await p.click(key('menu'));
    // Didacticiel : au village, et repris de zéro quand il a déjà été fini.
    await p.click(key('tutorial')); await playing(p); ok(await js(p, `JSON.stringify(pitz.scenery.court.children.map(o=>{let s=o.name;o.traverse(x=>{s+=x.name});return s})).includes('VillageCourt')`), 'didacticiel au village'); ok(await js(p, 'pitz.session.match.state.tick>0'), 'didacticiel joue');
    const step = (): Promise<string> => js(p, `document.querySelector('.pz-lesson').innerText.replace(/\\s+/g,' ')`); const first = await step(); await k.press('Escape'); await p.waitForTimeout(200); await p.click(key('skip')); await p.waitForTimeout(300); ok(await step() !== first, 'étape passée'); await p.waitForTimeout(300); await k.press('Escape'); await p.waitForTimeout(200); await p.click(key('quit')); await p.waitForTimeout(300);
    await p.click(key('tutorial')); await playing(p); await p.waitForTimeout(200); ok(await step() === first, `didacticiel fini, relancé, quitté : repart de zéro (${await step()})`); await c.close();
  }
}
if (mode === 'ligne') {
  const { startServer } = await import('../packages/server/src/server.ts'); const server = await startServer({ port: 5196, pointsToWin: 1, quickWaitMs: 300 });
  const { c, p } = await open(1280, 720, { 'pitz.tutorial': { step: 0, done: true } });
  await js(p, `(()=>{window.starts=0;window.port=5196;const f=pitz.start.bind(pitz);pitz.start=async(r)=>{window.starts++;await window.before?.();return f(r)};const W=window.WebSocket;window.WebSocket=new Proxy(W,{construct:(t,a)=>(window.sock=new t('ws://localhost:'+port+new URL(a[0],location.href).pathname))})})()`);
  const enter = async (): Promise<void> => { await p.click(key('nav.online')); await p.waitForTimeout(200); await p.click(key('quick')); await p.waitForFunction('pitz.session?.online', undefined, { timeout: 15000 }); };
  // Le serveur renvoie le joueur pendant que le match se prépare.
  await p.exposeFunction('expel', () => { for (const r of server.hub.rooms.values()) for (const s of r.seats) s.client?.fail('idle'); }); await js(p, 'window.before=async()=>{window.before=null;await expel();await new Promise(k=>setTimeout(k,500))}'); await p.click(key('nav.online')); await p.waitForTimeout(200); await p.click(key('quick')); await p.waitForFunction('starts===1&&window.before===null', undefined, { timeout: 15000 }); await p.waitForTimeout(3000);
  ok(await js(p, 'pitz.session===null') && await p.locator('.pz-error').isVisible(), 'liaison perdue au chargement : retour à l’écran en ligne');
  await js(p, 'pitz.session&&pitz.quit()'); await p.waitForTimeout(300); await p.keyboard.press('Escape');
  // La liaison tombe pendant le chargement et cherche encore : l'écran le dit dès le début du match.
  await js(p, 'window.before=async()=>{window.before=null;port=5999;sock.close();await new Promise(k=>setTimeout(k,300))}'); await enter(); await p.waitForFunction('!document.querySelector(".pz-hud").hidden', undefined, { timeout: 8000 }); await p.waitForTimeout(200); ok(await p.locator('.pz-net').isVisible(), 'liaison coupée au chargement : annoncée'); await js(p, 'port=5196'); await p.waitForFunction('document.querySelector(".pz-net").hidden', undefined, { timeout: 8000 }).catch(() => ok(false, 'liaison retrouvée')); await p.waitForTimeout(350); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.click(key('quit')); await p.waitForTimeout(300);
  await enter(); await p.waitForFunction('!document.querySelector(".pz-hud").hidden', undefined, { timeout: 8000 }); const from = await js<number>(p, 'starts');
  const said: number[] = []; await js(p, `(()=>{window.said=0;const f=sock.send.bind(sock);sock.send=(d)=>{if(typeof d==='string')said++;f(d)}})()`);
  // Trente fois par seconde, comme un clavier : touche tenue, puis martelée.
  for (const held of [true, false]) said.push(await js<number>(p, `(async()=>{said=0;for(let i=0;i<70;i++){window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit1',key:'1',repeat:${held}&&i>0,bubbles:true}));await new Promise(k=>setTimeout(k,30))}return said})()`));
  ok(said[0] === 1 && said[1] > 1 && said[1] <= 9, `messages partis, touche tenue puis martelée : ${said}`); await p.waitForTimeout(300);
  ok(await js(p, 'pitz.session?.online===true') && !await p.locator('.pz-net').isVisible() && server.hub.clients.size === 1, 'message tenu ou martelé : toujours en jeu');
  // Partie finie : le salon public est quitté avant sa partie suivante, l'écran de fin reste.
  await p.waitForFunction('document.querySelector(".pz-book").dataset.mode==="end"', undefined, { timeout: 45000 }); await p.waitForTimeout(7500);
  ok(await js(p, `starts===${from}&&document.querySelector('.pz-book').dataset.mode==='end'`), 'aucun match ne démarre pendant l’écran de fin'); ok(server.hub.clients.size === 0, 'salon public quitté'); ok(await p.locator('.pz-msgs').count() === 0, 'messages retirés avec le salon'); await shot(p, 'fin-ligne');
  await c.close(); await server.close();
}
await b.close();
console.log(`${steps - bad.length}/${steps} vérifications`, errors.length ? `\n${errors.join('\n')}` : 'console propre'); process.exitCode = bad.length || errors.length ? 1 : 0;
