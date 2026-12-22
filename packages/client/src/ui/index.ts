/**
 * Interface : menus en « codex dépliant » (une feuille de navigation, une feuille de contenu) et affichage en match.
 *
 * L'interface se relie seule aux commandes (`activeControls`), au son (`activeAudio`) et au didacticiel
 * (`activeTutorial`). `showPause()` s'ajoute au contrat `Ui` ; elle sert de `controls.onPause` si rien d'autre n'est posé.
 */
import { BOT_LEVELS, type MatchEvent } from '@pitz/game-core';
import type { AppApi, Controls, GameSession, MatchRequest, Ui } from '../app/contracts.ts';
import { Career, type Settlement } from '../solo/career.ts';
import { activeTutorial, resetTutorial, tutorialProgress } from '../solo/tutorial.ts';
import { activeAudio } from '../audio/index.ts';
import { activeControls } from './controls.ts';
import { button, h, wordmark } from './dom.ts';
import { createHud } from './hud.ts';
import { setLang, t } from './i18n/index.ts';
import { initKeyLabels } from './keys.ts';
import { QUICK_MESSAGES, type QuickMessage } from './lobby.ts';
import { createNav } from './nav.ts';
import type { Ctx, Page, Sound } from './screens/context.ts';
import { creditsPage, historyPage } from './screens/info.ts';
import { currentLobby, leaveLobby, messages, onlinePage } from './screens/online.ts';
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
  const book = h('div', { class: 'pz-book', hidden: true }, nav, page);
  const bar = h('i', null); const barLabel = h('span', null);
  const loading = h('div', { class: 'pz-loading', hidden: true, attrs: { role: 'status' } }, wordmark() as unknown as Node, h('div', { class: 'bar' }, bar), barLabel);
  const alert = h('div', { class: 'pz-alert', hidden: true, attrs: { role: 'alert' } });
  root.classList.add('pz');
  root.append(hud.el, book, loading, alert);

  let mode: Mode = 'main'; let current: Page | null = null;
  let request: MatchRequest | null = null; let session: GameSession | null = null;
  let stats = new Stats(); let result: Settlement | null = null; let won = false; let records: ReadonlySet<RecordName> = new Set(); let endIn = 0; let confirmQuit = false; let starting = false;
  let capturing: ((code: string | null) => void) | null = null;

  const sound = (s: Sound): void => { activeAudio()?.ui(s); };

  // --- Construction ---------------------------------------------------------

  const ctx: Ctx = {
    app, career,
    refresh: () => { if (current) renderPage(false); },
    refreshAll: () => { applySettings(); render(false); },
    play: (r) => { void play(r); },
    capture: (take) => { capturing = take; },
  };

  function applySettings(): void {
    setLang(app.settings.language);
    document.documentElement.lang = app.settings.language;
    document.documentElement.style.setProperty('--text-scale', String(app.settings.textScale));
    hud.relabel();
  }

  async function play(r: MatchRequest): Promise<void> {
    if (starting) return;
    starting = true;
    try { await app.start(r); } catch (e) {
      career.cancel(); console.error(e); ui.hideLoading(); ui.showMenu(); ui.error(t('err.start'));
    } finally { starting = false; }
  }

  const item = (label: string, act: () => void, key: string, note?: string): HTMLButtonElement => button(label, act, { class: 'pz-item', key, note });
  const link = (p: Page, label: string): HTMLButtonElement => {
    const b = item(label, () => open(p), `nav.${p}`);
    if (current === p) b.setAttribute('aria-current', 'page');
    return b;
  };

  function renderNav(): void {
    const items = h('div', { class: 'pz-items' });
    nav.replaceChildren();
    if (mode === 'main') {
      const p = tutorialProgress();
      nav.append(h('header', null, h('h1', null, wordmark() as unknown as Node, h('span', null, t('game.subtitle')))), items);
      const learn = item(t(p.done ? 'menu.tutorial' : p.step > 0 ? 'menu.tutorial.resume' : 'menu.tutorial.first'), () => { void play({ kind: 'tutorial' }); }, 'tutorial', p.done ? undefined : t('menu.tutorial.note'));
      if (!p.done) items.append(learn);
      items.append(link('quick', t('menu.quick')), link('solo', t('menu.solo')), link('online', t('menu.online')));
      if (p.done) items.append(learn);
      items.append(link('history', t('menu.history')), link('settings', t('menu.settings')), link('credits', t('menu.credits')));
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
      if (l) nav.append(messages(l));
    } else if (mode === 'end') {
      const again = request; const next = won && again?.kind === 'local' && !again.rival ? BOT_LEVELS[BOT_LEVELS.indexOf(again.foeLevel) + 1] : undefined;
      nav.append(h('header', null, h('h2', null, t(again?.kind === 'tutorial' ? 'end.tutorial' : won ? 'end.won' : 'end.lost')), endScore()), items);
      if (again?.kind === 'tutorial') items.append(item(t('end.toQuick'), () => { suggestLevel('villager'); toMenu('quick'); }, 'quick'), item(t('menu.tutorial'), () => { resetTutorial(); void play({ kind: 'tutorial' }); }, 'again'));
      else if (again?.kind === 'local' && again.rival) items.append(
        item(t('end.rematch'), () => { void play(career.begin(again.rival!, null, again.names)); }, 'again', t('end.rematch.note')),
        item(t('end.rivals'), () => { toMenu('solo'); }, 'rivals'));
      else if (again?.kind === 'local') items.append(...(next ? [item(t('end.harder'), () => { suggestLevel(next); void play({ ...again, foeLevel: next }); }, 'harder', t(`level.${next}`))] : []), item(t('end.again'), () => { void play(again); }, 'again'), item(t('end.change'), () => { toMenu('quick'); }, 'change'));
      else items.append(item(t('end.online'), () => { toMenu('online'); }, 'online'));
      items.append(item(t('end.menu'), () => { toMenu(null); }, 'menu'));
      const l = session?.online ? currentLobby() : null;
      if (l) nav.append(messages(l));
    }
  }

  function endScore(): HTMLElement | null {
    if (!session || request?.kind === 'tutorial') return null;
    const s = session.match.state; const team = s.players[session.localId].team;
    return h('p', { class: 'pz-final' }, String(s.score[team]), h('span', null, t('end.to')), String(s.score[team === 0 ? 1 : 0]));
  }

  function statsPage(): HTMLElement {
    if (request?.kind === 'tutorial') return h('div', { class: 'pz-prose' }, h('h2', null, t('end.tutorial.next')), h('p', { class: 'lead' }, t('end.tutorial.text')));
    const row = (label: string, value: string, name?: RecordName): HTMLElement => h('div', null, h('dt', null, label), h('dd', null, value, name && records.has(name) ? h('small', null, t('stat.record')) : null));
    const q = stats.quality; const n = stats.strikes; const max = Math.max(1, q.perfect, q.good, q.poor, q.dig);
    const team = session ? session.match.state.players[session.localId].team : 0;
    const box = h('div', null, h('h2', null, t('end.stats')));
    if (result && request?.kind === 'local' && request.rival) {
      const r = result;
      box.append(h('blockquote', null, h('p', null, t(r.line)), h('footer', null, t(`rival.${request.rival}.name`))),
        h('ul', { class: 'pz-gains' },
          r.reputation !== 0 ? h('li', null, t('gain.reputation', { n: r.reputation > 0 ? `+${r.reputation}` : `−${-r.reputation}` })) : null,
          r.stake ? h('li', null, t(r.won ? 'gain.stake' : 'loss.stake', { n: r.stake.amount, good: t(`good.${r.stake.good}`) })) : r.won ? h('li', null, t('gain.present')) : null,
          r.gift ? h('li', null, t('gain.gift', { n: r.gift })) : null,
          r.changed ? h('li', null, t('gain.changed')) : null));
    }
    box.append(h('p', { class: 'pz-advice' }, t(stats.advice(won))));
    if (n === 0) box.append(h('p', null, t('end.noStrikes')));
    else {
      box.append(h('h3', null, t('stat.strikes')), h('div', { class: 'pz-bars', attrs: { role: 'group', 'aria-label': t('stat.strikes') } }, ...(['perfect', 'good', 'poor', 'dig'] as const).map((k) =>
        h('div', { class: k }, h('span', null, t(`quality.${k}`)), h('i', { attrs: { style: `--w:${(q[k] / max) * 100}%` } }), h('b', null, String(q[k]))))));
    }
    box.append(h('dl', { class: 'pz-stats' },
      row(t('stat.misses'), String(stats.misses)), row(t('stat.dives'), String(stats.dives)), row(t('stat.longest'), String(stats.longest), 'longest'),
      row(t('stat.speed'), stats.topSpeed ? t('stat.speed.value', { v: Math.round(stats.topSpeed * 3.6) }) : t('stat.none'), 'topSpeed'),
      row(t('stat.macaws'), String(stats.macaws[team])), row(t('stat.time'), clock(stats.seconds))));
    return box;
  }

  function renderPage(fresh: boolean): void {
    page.hidden = current === null;
    book.classList.toggle('open', current !== null);
    if (!current) { page.replaceChildren(); return; }
    const key = keepFocus(page); const scroll = page.scrollTop;
    const body = current === 'quick' ? quickPage(ctx) : current === 'solo' ? soloPage(ctx) : current === 'online' ? onlinePage(ctx, toast)
      : current === 'settings' ? settingsPage(ctx) : current === 'history' ? historyPage() : current === 'credits' ? creditsPage() : statsPage();
    const back = h('button', { type: 'button', class: 'pz-back', key: 'back', on: { click: () => { goBack(); } } }, t('nav.back'));
    page.replaceChildren(current === 'stats' ? '' : back, body);
    page.scrollTop = fresh ? 0 : scroll;
    if (fresh) { page.classList.remove('unfold'); void page.offsetWidth; page.classList.add('unfold'); }
    if (key) focus(page, key);
  }

  function render(fresh: boolean): void {
    book.hidden = mode === 'hidden'; book.dataset.mode = mode;
    if (mode === 'hidden') return;
    const key = keepFocus(nav);
    renderNav(); renderPage(fresh);
    if (key) focus(nav, key);
  }
  function keepFocus(within: HTMLElement): string | null {
    const a = document.activeElement; return a instanceof HTMLElement && within.contains(a) ? a.dataset.key ?? null : null;
  }
  function focus(within: HTMLElement, key: string): void { within.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }
  const focusFirst = (within: HTMLElement): void => {
    const target = within.querySelector<HTMLElement>('[aria-checked="true"], .pz-item') ?? within.querySelector<HTMLElement>('button:not(.pz-back), input');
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
      current = mode === 'end' ? 'stats' : null; render(false); focus(nav, `nav.${from}`);
    } else if (mode === 'pause') resume();
    else if (mode === 'end') toMenu(null);
  }
  function resume(): void { mode = 'hidden'; current = null; confirmQuit = false; render(false); app.pause(false); }
  function leave(): void { leaveLobby(); app.quit(); if (mode !== 'main') ui.showMenu(); }
  function toMenu(p: Page | null): void { leave(); if (p) open(p); }
  function toast(from: string, m: QuickMessage): void { if (session) hud.say(`${from} : ${t(`msg.${m}`)}`); }

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (b && !b.classList.contains('pz-back')) sound('click');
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
    if (session?.online && /^Digit[1-6]$/.test(e.code) && !(e.target instanceof HTMLInputElement)) currentLobby()?.send(QUICK_MESSAGES[Number(e.code[5]) - 1]);
    // Sans élément actif, les flèches et Échap doivent tout de même agir.
    if (mode !== 'hidden' && !root.contains(document.activeElement)) {
      if (e.key === 'Escape') { e.preventDefault(); goBack(); } else if (e.key.startsWith('Arrow')) { e.preventDefault(); focusFirst(nav); }
    }
  });
  window.addEventListener('mousedown', (e) => { if (capturing) take(`Mouse${e.button}`)(e); }, true);
  window.addEventListener('contextmenu', (e) => { if (mode === 'hidden') e.preventDefault(); });

  function showEnd(): void {
    endIn = 0; records = request?.kind === 'tutorial' ? new Set() : stats.records();
    hud.stop(); mode = 'end'; current = 'stats'; render(true); focusFirst(nav);
  }
  const skipEnd = (e: Event): void => { if (endIn > 0 && endIn < END_DELAY - 0.6) { e.preventDefault(); e.stopImmediatePropagation(); showEnd(); } };
  window.addEventListener('keydown', skipEnd, true); window.addEventListener('mousedown', skipEnd, true);

  const menuNav = createNav(book, () => mode !== 'hidden' && !capturing, goBack, () => sound('hover'));
  let alertTimer = 0;
  const device = (): Controls['device'] => activeControls()?.device ?? 'keyboard';

  const ui: PitzUi = {
    frame(dt, s, hints) {
      menuNav.frame(dt);
      if (!s || !session) return;
      if (s.paused && mode === 'hidden') ui.showPause();
      watchCharge(s.match.state, s.localId); hud.frame(dt, s, hints, device());
      if (endIn > 0 && (endIn -= dt) <= 0) showEnd();
    },
    events(events: readonly MatchEvent[], s) {
      for (const e of events) stats.add(e, s.localId, s.match.state);
      hud.events(events, s);
      // Le dernier point peut arriver après `matchEnded` : les chiffres affichés suivent.
      if (mode === 'end' && current === 'stats') ctx.refresh();
    },
    showLoading(progress, label) {
      loading.hidden = false; book.hidden = true;
      bar.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
      barLabel.textContent = label ?? t('loading');
    },
    hideLoading() { loading.hidden = true; book.hidden = mode === 'hidden'; },
    showMenu() {
      session = null; request = null; result = null; endIn = 0; hud.stop();
      mode = 'main'; current = null; render(false); focusFirst(nav);
    },
    matchStarted(r, s) {
      const c = activeControls(); if (c && !c.onPause) c.onPause = () => ui.showPause();
      request = r; session = s; stats = new Stats(); result = null; endIn = 0; mode = 'hidden'; current = null; confirmQuit = false;
      render(false); hud.start(r, s);
      (document.activeElement as HTMLElement | null)?.blur();
    },
    matchEnded(r, s) {
      request = r; session = s;
      const { winner, players } = s.match.state;
      won = winner === players[s.localId].team;
      if (r.kind === 'local' && r.rival) result = career.settle(won);
      // Le dernier point et la joie des joueurs restent visibles un instant ; un appui passe à la suite.
      if (r.kind === 'tutorial') showEnd(); else endIn = END_DELAY;
      sound(won || r.kind === 'tutorial' ? 'win' : 'lose');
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
