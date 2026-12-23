/**
 * Interface : menus en « codex dépliant » (une feuille de navigation, une feuille de contenu) et affichage en match.
 *
 * L'interface se relie seule aux commandes (`activeControls`), au son (`activeAudio`) et au didacticiel
 * (`activeTutorial`). `showPause()` s'ajoute au contrat `Ui` ; elle sert de `controls.onPause` si rien d'autre n'est posé.
 */
import { BOT_LEVELS, type MatchEvent } from '@pitz/game-core';
import type { AppApi, CineView, Controls, GameSession, MatchRequest, Ui } from '../app/contracts.ts';
import { Career, type Settlement } from '../solo/career.ts';
import { activeTutorial, resetTutorial, tutorialProgress } from '../solo/tutorial.ts';
import { activeAudio } from '../audio/index.ts';
import { activeControls } from './controls.ts';
import { installArt, portrait, stroke, title } from './art.ts';
import { createCine } from './cine.ts';
import { button, h } from './dom.ts';
import { createHud } from './hud.ts';
import { setLang, t } from './i18n/index.ts';
import { initKeyLabels } from './keys.ts';
import { QUICK_MESSAGES, type QuickMessage } from './lobby.ts';
import { createLoading } from './loading.ts';
import { createNav } from './nav.ts';
import { paintSheet } from './paper.ts';
import type { Ctx, Page, Sound } from './screens/context.ts';
import { creditsPage, historyPage } from './screens/info.ts';
import { currentLobby, fail, leaveLobby, linkState, messages, onlinePage, rematch, say } from './screens/online.ts';
import { quickPage, soloPage, suggestLevel } from './screens/play.ts';
import { settingsPage } from './screens/settings.ts';
import { Stats, type RecordName } from './stats.ts';
import { clock } from './time.ts';
import { watchCharge } from './timing.ts';
import './style.css';

export interface PitzUi extends Ui {
  showPause(): void;
}
const END_DELAY = 3;
type Mode = 'hidden' | 'main' | 'pause' | 'end';

export function createUi(root: HTMLElement, app: AppApi): PitzUi {
  const career = new Career();
  career.cancel();
  const hud = createHud(app);
  const nav = h('nav', { class: 'pz-leaf pz-nav' });
  const page = h('main', { class: 'pz-leaf pz-page', attrs: { tabindex: '-1' } });
  const sheet = h('canvas', { class: 'pz-sheet', attrs: { 'aria-hidden': 'true' } });
  const codex = h('div', { class: 'pz-codex', hidden: true }, sheet, page);
  const book = h('div', { class: 'pz-book', hidden: true }, h('div', { class: 'pz-shade' }), nav, codex);
  const loading = createLoading(); const cine = createCine();
  const alert = h('div', { class: 'pz-alert', hidden: true, attrs: { role: 'alert' } });
  root.classList.add('pz');
  installArt(root);
  root.append(hud.el, book, cine.el, loading.el, alert);
  new ResizeObserver(([e]) => {
    const { width, height } = e.contentRect; if (width < 40 || (sheet.dataset.size === `${width | 0}x${height | 0}`)) return;
    sheet.dataset.size = `${width | 0}x${height | 0}`; paintSheet(sheet, width, height, 3, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
  }).observe(codex);

  let mode: Mode = 'main'; let current: Page | null = null;
  let request: MatchRequest | null = null; let session: GameSession | null = null;
  let stats = new Stats(); let result: Settlement | null = null; let won = false; let records: ReadonlySet<RecordName> = new Set(); let endIn = 0; /** Match fini : la liaison ne compte plus. */ let over = false; let confirmQuit = false; let starting = false;
  let capturing: ((code: string | null) => void) | null = null;

  const sound = (s: Sound): void => { activeAudio()?.ui(s); };

  // --- Construction ---------------------------------------------------------

  const ctx: Ctx = {
    app, career,
    refresh: () => { if (current) renderPage(false); },
    refreshAll: () => { applySettings(); render(false); },
    play: (r) => { void play(r); },
    capture: (take) => { capturing = take; },
    link: (state) => {
      if (request?.kind !== 'online' || !session || over) return;
      if (typeof state === 'string') { hud.link(state === 'retry'); return; }
      fail(state.lost); app.quit(); if (mode !== 'main') ui.showMenu(); open('online');
    },
  };

  function applySettings(): void {
    setLang(app.settings.language);
    document.documentElement.lang = app.settings.language;
    document.documentElement.style.setProperty('--text-scale', String(app.settings.textScale));
    hud.relabel();
  }

  async function play(what: MatchRequest | (() => MatchRequest)): Promise<void> {
    // Un second appui pendant le chargement ne doit rien lancer ni rien débiter.
    if (starting) return;
    starting = true;
    try {
      const r = typeof what === 'function' ? what() : what;
      if (r.kind !== 'online') leaveLobby();
      await app.start(r);
      // La liaison a pu tomber pendant le chargement, quand personne ne l'écoutait.
      const state = r.kind === 'online' && session === r.session ? linkState() : null; if (state) ctx.link(state); } catch (e) {
      career.cancel(); console.error(e); ui.hideLoading(); ui.showMenu(); ui.error(t('err.start'));
    } finally { starting = false; }
  }

  const item = (label: string, act: () => void, key: string, note?: string): HTMLButtonElement => {
    const b = button(label, act, { class: 'pz-item', key, note }); b.append(stroke()); return b;
  };
  const link = (p: Page, label: string, note?: string): HTMLButtonElement => {
    const b = item(label, () => open(p), `nav.${p}`, note);
    if (current === p) b.setAttribute('aria-current', 'page');
    return b;
  };

  function renderNav(): void {
    const items = h('div', { class: 'pz-items' });
    nav.replaceChildren();
    if (mode === 'main') {
      const p = tutorialProgress();
      nav.append(h('header', null, h('h1', null, title(), h('span', null, t('game.subtitle')))), items);
      const learn = item(t(p.done ? 'menu.tutorial' : p.step > 0 ? 'menu.tutorial.resume' : 'menu.tutorial.first'), () => { void play({ kind: 'tutorial' }); }, 'tutorial', t('menu.tutorial.note'));
      if (!p.done) items.append(learn);
      items.append(link('quick', t('menu.quick'), t('menu.quick.note')), link('solo', t('menu.solo'), t('menu.solo.note')), link('online', t('menu.online'), t('menu.online.note')));
      if (p.done) items.append(learn);
      items.append(link('history', t('menu.history'), t('menu.history.note')), link('settings', t('menu.settings'), t('menu.settings.note')), link('credits', t('menu.credits'), t('menu.credits.note')));
    } else if (mode === 'pause') {
      const tuto = request?.kind === 'tutorial' ? activeTutorial() : null;
      nav.append(h('header', null, h('h2', null, t('pause.title')), session?.online ? h('p', null, t('pause.online')) : null), items);
      items.append(item(t('pause.resume'), resume, 'resume'));
      if (tuto) items.append(
        item(t('pause.skip'), () => { tuto.skip(); resume(); }, 'skip'),
        item(t('pause.replay'), () => { tuto.restart(); resume(); }, 'replay'));
      items.append(link('settings', t('menu.settings')), link('history', t('menu.history')));
      const staked = request?.kind === 'local' && request.rival;
      items.append(item(t(confirmQuit ? 'pause.quit.sure' : 'pause.quit'), () => {
        if (staked && !confirmQuit) { confirmQuit = true; render(false); return; }
        if (staked) career.settle(false);
        leave();
      }, 'quit', staked ? t('pause.forfeit') : undefined));
      const l = session?.online ? currentLobby() : null;
      if (l) nav.append(messages());
    } else if (mode === 'end') {
      const again = request; const next = won && again?.kind === 'local' && !again.rival ? BOT_LEVELS[BOT_LEVELS.indexOf(again.foeLevel) + 1] : undefined;
      nav.append(h('header', null, h('h2', { class: `pz-verdict ${won || again?.kind === 'tutorial' ? 'won' : 'lost'}` }, t(again?.kind === 'tutorial' ? 'end.tutorial' : won ? 'end.won' : 'end.lost'), stroke() as unknown as Node), endScore()), items);
      if (again?.kind === 'tutorial') items.append(item(t('end.toQuick'), () => { suggestLevel('villager'); toMenu('quick'); }, 'quick'), item(t('menu.tutorial'), () => { resetTutorial(); void play({ kind: 'tutorial' }); }, 'again'));
      else if (again?.kind === 'local' && again.rival) items.append(
        item(t('end.rematch'), () => { void play(() => career.begin(again.rival!, null, again.names)); }, 'again', t('end.rematch.note')),
        item(t('end.rivals'), () => { toMenu('solo'); }, 'rivals'));
      else if (again?.kind === 'local') items.append(...(next ? [item(t('end.harder'), () => { suggestLevel(next); void play({ ...again, foeLevel: next }); }, 'harder', t(`level.${next}`))] : []), item(t('end.again'), () => { void play(again); }, 'again'), item(t('end.change'), () => { toMenu('quick'); }, 'change'));
      else {
        // Salon privé : la revanche garde les mêmes places. Le salon public, lui, repart sans prévenir : on le quitte.
        if (currentLobby()?.code) items.append(item(t('end.rematch'), () => { app.quit(); if (mode !== 'main') ui.showMenu(); rematch(); open('online'); }, 'rematch', t('end.rematch.room')));
        items.append(item(t('end.online'), () => { toMenu('online'); }, 'online'));
      }
      items.append(item(t('end.menu'), () => { toMenu(null); }, 'menu'));
      const l = session?.online ? currentLobby() : null;
      if (l) nav.append(messages());
    }
  }

  function endScore(): HTMLElement | null {
    if (!session || request?.kind === 'tutorial') return null;
    const s = session.match.state; const team = s.players[session.localId].team;
    const side = (n: 0 | 1, name: string): HTMLElement => h('span', { class: `side${s.winner === n ? ' top' : ''}`, attrs: { 'data-team': String(n) } }, h('b', null, String(s.score[n])), h('small', null, h('i', { class: 'swatch' }), name));
    return h('p', { class: `pz-final${app.settings.teamPatterns ? ' patterns' : ''}` }, side(team, t('hud.us')), h('span', { class: 'to' }, t('end.to')), side(team === 0 ? 1 : 0, t('hud.them')));
  }

  function statsPage(): HTMLElement {
    if (request?.kind === 'tutorial') return h('div', { class: 'pz-prose' }, h('h2', null, t('end.tutorial.next')), h('p', { class: 'lead' }, t('end.tutorial.text')));
    const row = (label: string, value: string, name?: RecordName): HTMLElement => h('div', null, h('dt', null, label), h('dd', null, value, name && records.has(name) ? h('small', null, t('stat.record')) : null));
    const q = stats.quality; const n = stats.strikes; const max = Math.max(1, q.perfect, q.good, q.poor, q.dig);
    const team = session ? session.match.state.players[session.localId].team : 0;
    // Une bande basse en deux volets : les joueurs filmés au dernier plan restent visibles au-dessus.
    const box = h('div', null); const figures = h('div', null);
    const asked = session?.online ? (currentLobby()?.players ?? []).filter((p) => p.ready && !p.bot && !p.you).map((p) => p.name) : [];
    if (asked.length) box.append(h('p', { class: 'pz-asked', attrs: { role: 'status' } }, t('end.asked', { name: asked.join(', ') })));
    if (result && request?.kind === 'local' && request.rival) {
      const r = result; const { rival } = request;
      box.append(h('div', { class: 'pz-word' }, h('div', { class: 'pz-seal', attrs: { 'aria-hidden': 'true' } }, portrait(rival) as unknown as Node), h('div', null, h('blockquote', null, h('p', null, t(r.line)), h('footer', null, t(`rival.${rival}.name`))),
        h('ul', { class: 'pz-gains' },
          r.reputation !== 0 ? h('li', null, t('gain.reputation', { n: r.reputation > 0 ? `+${r.reputation}` : `−${-r.reputation}` })) : null,
          r.stake ? h('li', null, t(r.won ? 'gain.stake' : 'loss.stake', { n: r.stake.amount, good: t(`good.${r.stake.good}`) })) : r.won ? h('li', null, t('gain.present')) : null,
          r.gift ? h('li', null, t('gain.gift', { n: r.gift })) : null,
          r.changed ? h('li', null, t('gain.changed')) : null))));
    }
    box.append(h('p', { class: 'pz-advice' }, t(stats.advice(won))));
    if (n === 0) box.append(h('p', null, t('end.noStrikes')));
    else {
      figures.append(h('h3', null, t('stat.strikes')), h('div', { class: 'pz-bars', attrs: { role: 'group', 'aria-label': t('stat.strikes') } }, ...(['perfect', 'good', 'poor', 'dig'] as const).map((k) =>
        h('div', { class: k }, h('span', null, t(`quality.${k}`)), h('i', { attrs: { style: `--w:${(q[k] / max) * 100}%` } }), h('b', null, String(q[k]))))));
    }
    figures.append(h('dl', { class: 'pz-stats' },
      row(t('stat.misses'), String(stats.misses)), row(t('stat.dives'), String(stats.dives)), row(t('stat.longest'), String(stats.longest), 'longest'),
      row(t('stat.speed'), stats.topSpeed ? t('stat.speed.value', { v: Math.round(stats.topSpeed * 3.6) }) : t('stat.none'), 'topSpeed'),
      row(t('stat.macaws'), String(stats.macaws[team])), row(t('stat.time'), clock(stats.seconds))));
    return h('div', { class: 'pz-end', attrs: { role: 'group', 'aria-label': t('end.stats') } }, box, figures);
  }

  let folding = 0; let closing = false; const calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Le titre et la liste glissent de leur ancienne place à la nouvelle quand une page s'ouvre ou se ferme. */
  const places = (): (DOMRect | undefined)[] => ['.pz-title', '.pz-items'].map((q) => nav.querySelector(q)?.getBoundingClientRect());
  function glide(from: (DOMRect | undefined)[]): void {
    if (calm.matches) return;
    ['.pz-title', '.pz-items'].forEach((q, i) => {
      const el = nav.querySelector(q); const a = from[i]; const b = el?.getBoundingClientRect(); if (!el || !a || !b || !a.width || !b.width) return;
      const k = i ? a.height / b.height : a.width / b.width; if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) < 2 && Math.abs(k - 1) < 0.01) return;
      el.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${k})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .75, .2, 1)' });
    });
  }

  function renderPage(fresh: boolean): void {
    clearTimeout(folding); codex.classList.remove('fold'); codex.inert = false; const was = !codex.hidden && book.classList.contains('open');
    codex.hidden = current === null && !(closing && was);
    book.classList.toggle('open', current !== null); book.classList.toggle('strip', current === 'stats' && request?.kind !== 'tutorial');
    // Le codex se replie avant de disparaître ; son contenu reste jusque-là.
    if (!current && !codex.hidden) { codex.classList.remove('unfold', 'turn'); codex.classList.add('fold'); codex.inert = true; folding = window.setTimeout(() => { codex.hidden = true; codex.classList.remove('fold'); page.replaceChildren(); }, 200); return; }
    if (!current) { page.replaceChildren(); return; }
    const key = keepFocus(page); const scroll = page.scrollTop;
    const body = current === 'quick' ? quickPage(ctx) : current === 'solo' ? soloPage(ctx) : current === 'online' ? onlinePage(ctx, toast)
      : current === 'settings' ? settingsPage(ctx) : current === 'history' ? historyPage(ctx, mode === 'main') : current === 'credits' ? creditsPage() : statsPage();
    page.replaceChildren(body);
    page.scrollTop = fresh ? 0 : scroll;
    if (fresh) { codex.classList.remove('unfold', 'turn'); void codex.offsetWidth; codex.classList.add(was ? 'turn' : 'unfold'); }
    else codex.classList.remove('unfold', 'turn');
    if (key) focus(page, key);
  }

  let shown = '';
  function render(fresh: boolean): void {
    book.hidden = mode === 'hidden'; book.dataset.mode = mode; layer();
    if (mode === 'hidden') { shown = ''; return; }
    const key = keepFocus(nav); const from = shown === mode ? places() : []; shown = mode;
    renderNav(); renderPage(fresh); if (from.length) book.classList.remove('arrive'); glide(from);
    if (key) focus(nav, key);
  }
  function keepFocus(within: HTMLElement): string | null {
    const a = document.activeElement; return a instanceof HTMLElement && within.contains(a) ? a.dataset.key ?? null : null;
  }
  function focus(within: HTMLElement, key: string): void { within.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }
  const focusFirst = (within: HTMLElement): void => {
    const target = within.querySelector<HTMLElement>('[data-first]') ?? within.querySelector<HTMLElement>('[aria-checked="true"], .pz-item') ?? within.querySelector<HTMLElement>('button, input');
    // Une page de texte prend elle-même le focus : flèches et manette la font défiler.
    (target ?? (within === page ? within : null))?.focus({ preventScroll: true });
  };

  // --- Déplacements ----------------------------------------------------------

  function open(p: Page): void {
    if (current === 'online' && p !== 'online') leaveLobby();
    current = p; confirmQuit = false; render(true); focusFirst(page);
  }
  function goBack(): void {
    if (capturing) { const c = capturing; capturing = null; c(null); return; }
    sound('back');
    if (current && current !== 'stats') {
      const from = current;
      if (from === 'online') leaveLobby();
      current = mode === 'end' ? 'stats' : null; closing = true; render(false); closing = false; focus(nav, `nav.${from}`);
    } else if (mode === 'pause') resume();
    else if (mode === 'end') toMenu(null);
  }
  function resume(): void { mode = 'hidden'; current = null; confirmQuit = false; render(false); app.pause(false); }
  function leave(): void { leaveLobby(); app.quit(); if (mode !== 'main') ui.showMenu(); }
  function toMenu(p: Page | null): void { leave(); if (p) open(p); }
  function toast(from: string, m: QuickMessage): void { if (session) hud.say(`${from} : ${t(`msg.${m}`)}`); }

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (b) sound('click');
  }, true);
  root.addEventListener('pointerover', (e) => {
    if ((e.target as Element).closest('button') && !(e.target as Element).closest('button')!.contains(e.relatedTarget as Node | null)) sound('hover');
  });
  const take = (code: string) => (e: Event): void => {
    if (!capturing) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const c = capturing; capturing = null; c(code);
  };
  window.addEventListener('keydown', (e) => { if (capturing) take(e.code)(e); }, true);
  window.addEventListener('keydown', (e) => {
    if (session?.online && !e.repeat && /^Digit[1-6]$/.test(e.code) && !(e.target instanceof HTMLInputElement)) say(QUICK_MESSAGES[Number(e.code[5]) - 1]);
    // Sans élément actif, les flèches et Échap doivent tout de même agir.
    if (mode !== 'hidden' && !root.contains(document.activeElement)) {
      if (e.key === 'Escape') { e.preventDefault(); goBack(); } else if (e.key.startsWith('Arrow')) { e.preventDefault(); focusFirst(nav); }
    }
  });
  window.addEventListener('mousedown', (e) => { if (capturing) take(`Mouse${e.button}`)(e); }, true);
  // Le clic droit est une touche du jeu : pas de menu du navigateur, sauf sur un champ de texte.
  window.addEventListener('contextmenu', (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });

  function showEnd(): void {
    endIn = 0; records = request?.kind === 'tutorial' ? new Set() : stats.records();
    hud.stop(); mode = 'end'; current = 'stats'; render(true); focusFirst(nav);
  }
  let staging: CineView | null = null;
  const canSkip = (): boolean => !staging && endIn > 0 && endIn < END_DELAY - 0.6;
  const skipEnd = (e: Event): void => { if (canSkip()) { e.preventDefault(); e.stopImmediatePropagation(); showEnd(); } };
  window.addEventListener('keydown', skipEnd, true); window.addEventListener('mousedown', skipEnd, true);

  // Une scène devant le menu : l'appui qui la passe ne doit rien choisir derrière. La pause, elle, reste utilisable.
  const menuNav = createNav(book, () => mode !== 'hidden' && !capturing && !(staging && mode === 'main'), goBack, () => sound('hover'));
  let alertTimer = 0;
  /** Boutons de manette enfoncés depuis l'image précédente, un bit chacun. */
  let padWas = 0;
  function padHits(): number {
    let now = 0; for (const g of navigator.getGamepads?.() ?? []) if (g?.connected) for (let i = 0; i < g.buttons.length; i++) if (g.buttons[i].pressed) now |= 1 << i;
    const hit = now & ~padWas; padWas = now; return hit;
  }
  /** Une pause ouverte pendant une scène passe devant elle. */
  function layer(): void {
    const v = mode === 'pause' ? null : staging;
    root.dataset.cine = v ? (v.title || v.card || v.subtitle ? 'words' : 'bare') : ''; root.dataset.cineKind = v?.kind ?? ''; root.toggleAttribute('data-paused', mode === 'pause');
  }
  /** Règle le match dès le dernier point : une page fermée pendant la scène de fin ne change plus rien. */
  function conclude(r: MatchRequest, s: GameSession, winner = s.match.state.winner): void {
    over = true; if (winner !== null) won = winner === s.match.state.players[s.localId].team;
    if (r.kind === 'local' && r.rival) result ??= career.settle(won);
  }
  const device = (): Controls['device'] => activeControls()?.device ?? 'keyboard';

  /** Choix surligné avant l'image de chargement : une page masquée perd le focus. */
  let held: HTMLElement | null = null;
  const ui: PitzUi = {
    frame(dt, s, hints) {
      loading.frame(dt);
      menuNav.frame(dt);
      const hit = padHits();
      // B ou Start annule la capture d'une touche ; A ou Start abrège l'attente de fin.
      if (capturing && hit & (1 << 1 | 1 << 9)) goBack(); else if (hit & (1 << 0 | 1 << 9) && canSkip()) showEnd();
      if (!s || !session) return;
      if (s.paused && mode === 'hidden') ui.showPause();
      watchCharge(s.match.state, s.localId); hud.frame(dt, s, hints, device());
      if (!staging && endIn > 0 && (endIn -= dt) <= 0) showEnd();
    },
    events(events: readonly MatchEvent[], s) {
      for (const e of events) stats.add(e, s.localId, s.match.state);
      hud.events(events, s);
      if (request) for (const e of events) if (e.type === 'over') conclude(request, s, e.winner);
      // Le dernier point peut arriver après `matchEnded` : les chiffres affichés suivent.
      if (mode === 'end' && current === 'stats') ctx.refresh();
    },
    showLoading(progress, label) {
      const on = document.activeElement; if (on instanceof HTMLElement && book.contains(on)) held = on;
      book.hidden = true; loading.set(progress, label);
      // La scène existe dès la deuxième étape : elle donne ensuite son avancement réel.
      const { stage } = app as AppApi & { stage?: { onWarm: ((part: number) => void) | null } }; if (stage) stage.onWarm = loading.part;
    },
    // Le décor s'installe sous l'image, puis la caméra semble y entrer : jamais d'écran vide entre les deux.
    hideLoading() { book.hidden = mode === 'hidden'; if (!book.hidden && held?.isConnected) held.focus({ preventScroll: true }); held = null; loading.leave(() => (mode === 'main' && !staging ? 0.3 : 0.1)); },
    showMenu() {
      session = null; request = null; result = null; endIn = 0; over = false; hud.stop();
      mode = 'main'; current = null; render(false); focusFirst(nav);
      book.classList.remove('arrive'); void book.offsetWidth; book.classList.add('arrive');
    },
    matchStarted(r, s) {
      const c = activeControls(); if (c && !c.onPause) c.onPause = () => ui.showPause();
      request = r; session = s; stats = new Stats(); result = null; endIn = 0; over = false; mode = 'hidden'; current = null; confirmQuit = false;
      render(false); hud.start(r, s);
      (document.activeElement as HTMLElement | null)?.blur();
    },
    matchEnded(r, s, staged = false) {
      request = r; session = s;
      conclude(r, s);
      // Le dernier point et la joie des joueurs restent visibles un instant ; un appui passe à la suite.
      if (r.kind === 'tutorial' || staged) showEnd(); else endIn = END_DELAY;
      // Le moteur sonore joue lui-même la fin d'un vrai match, avec la foule.
      if (r.kind === 'tutorial') sound('win');
    },
    cine(view) {
      const was = staging; staging = view; layer();
      cine.show(view, device());
      // La scène de fin remplace l'attente.
      if (was && !view && endIn > 0) endIn = Math.min(endIn, 0.1);
    },
    showPause() {
      if (mode !== 'hidden' || !session || endIn > 0) return;
      mode = 'pause'; current = null; app.pause(true); render(false); focusFirst(nav);
    },
    error(message) {
      alert.textContent = message; alert.hidden = false;
      clearTimeout(alertTimer); alertTimer = window.setTimeout(() => { alert.hidden = true; }, 7000);
    },
  };

  applySettings();
  initKeyLabels(() => { if (current === 'settings' && !capturing) ctx.refresh(); });
  render(false);
  return ui;
}
