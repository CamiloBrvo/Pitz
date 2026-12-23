import type { ModeName } from '@pitz/game-core';
import { portrait } from '../art.ts';
import { button, choice, h } from '../dom.ts';
import { hasKey, t } from '../i18n/index.ts';
import { QUICK_MESSAGES, loadLobby, type Lobby, type QuickMessage } from '../lobby.ts';
import type { Ctx } from './context.ts';

const NAME = 'pitz.name';
const TIMEOUT = 8000;
const FACES = ['warrior', 'noble', 'champion', 'villager'] as const;
let lobby: Lobby | null = null;
let failure: string | null = null;
let loading = false;
let mode: ModeName = 'quick';
let code = '';
let name = '';
let timer = 0;
let unread = '';

const randomName = (): string => t('online.nick', { n: 10 + Math.floor(Math.random() * 90) });
function readName(): string {
  if (name) return name;
  try { name = localStorage.getItem(NAME) ?? ''; } catch { /* pas de stockage */ }
  return (name ||= randomName());
}
const clean = (s: string): string => s.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);

export const currentLobby = (): Lobby | null => lobby;
/** État de la liaison, à relire quand un match vient de se charger. */
export const linkState = (): 'ok' | 'retry' | { lost: string } | null =>
  !lobby ? null : lobby.status === 'error' ? { lost: lobby.error ?? '' } : lobby.status === 'connecting' ? 'retry' : 'ok';

/** Écart entre deux messages : le serveur renvoie qui lui écrit plus de quatre fois par seconde. */
const SAY_MS = 350;
let said = -SAY_MS;
export function say(m: QuickMessage): void {
  const now = performance.now(); if (!lobby || now - said < SAY_MS) return;
  said = now; lobby.send(m);
}
/** Affiche une erreur au prochain passage sur l'écran. */
export function fail(code: string): void { leaveLobby(); failure = code; }

let again = false;
/** Un match a commencé dans le salon ouvert. */
let played = false;
/** Revanche en salon privé : on reste assis, et on se déclare prêt dès que le serveur rouvre le salon. */
export function rematch(): void { again = true; if (lobby?.status === 'waiting') { again = false; lobby.ready(true); } }
/** Quitte le salon. Appelé en sortant de l'écran ou du match. */
export function leaveLobby(): void {
  clearTimeout(timer);
  again = played = false;
  const l = lobby; lobby = null; failure = null; unread = '';
  if (l) { l.onChange = l.onMatch = l.onMessage = null; l.leave(); }
}

async function open(ctx: Ctx, toast: (from: string, m: QuickMessage) => void, act: (l: Lobby) => void): Promise<void> {
  if (loading) return;
  leaveLobby(); loading = true; ctx.refresh();
  try {
    const l = await loadLobby();
    lobby = l;
    l.onChange = () => {
      if (l.status === 'waiting' || l.status === 'playing') clearTimeout(timer);
      if (lobby !== l) return;
      if (l.status === 'error') { failure = l.error ?? ''; ctx.link({ lost: failure }); } else ctx.link(l.status === 'connecting' ? 'retry' : 'ok');
      // Le salon public relance une partie sans prévenir : on le quitte dès que la nôtre est rangée.
      if (played && l.status === 'waiting' && l.code === null) { leaveLobby(); ctx.refreshAll(); return; }
      if (again && l.status === 'waiting') { again = false; l.ready(true); }
      if (l.status !== 'playing') ctx.refresh();
    };
    l.onMatch = (session) => {
      // Revenu d'une coupure alors que le salon public jouait déjà la partie suivante.
      if (played && l.code === null) { ctx.link({ lost: 'expired' }); if (lobby === l) { leaveLobby(); ctx.refreshAll(); } return; }
      played = true; ctx.play({ kind: 'online', session, ambience: 'dawn' });
    };
    l.onMessage = (from, m) => { unread = `${from} : ${t(`msg.${m}`)}`; toast(from, m); if (l.status === 'waiting') ctx.refresh(); };
    timer = window.setTimeout(() => { if (l.status === 'connecting' || l.status === 'idle') { leaveLobby(); failure = 'timeout'; ctx.refresh(); } }, TIMEOUT);
    act(l);
  } catch { failure = 'unreachable'; }
  loading = false; ctx.refresh();
}

function errorText(e: string): string {
  const k = `online.err.${e}`;
  return hasKey(k) ? t(k) : e || t('online.err.unreachable');
}

export function onlinePage(ctx: Ctx, toast: (from: string, m: QuickMessage) => void): HTMLElement {
  const l = lobby;
  if (l && failure === null && l.status === 'waiting') return waiting(ctx, l);
  if (loading || (l && failure === null && l.status === 'connecting')) {
    return h('div', null, h('h2', null, t('menu.online')), h('p', { class: 'pz-wait', attrs: { role: 'status' } }, h('i', null), t('online.connecting')),
      h('div', { class: 'pz-actions' }, button(t('online.cancel'), () => { leaveLobby(); ctx.refresh(); })));
  }
  if (l && failure === null && l.status === 'playing') {
    return h('div', null, h('h2', null, t('online.room')), h('p', { attrs: { role: 'status' } }, t('online.reopening')), h('div', { class: 'pz-actions' }, button(t('online.leave'), () => { leaveLobby(); ctx.refresh(); }, { key: 'leave' })));
  }
  const nick = h('input', { type: 'text', id: 'pz-nick', key: 'nick', value: readName(), attrs: { maxlength: '16', autocomplete: 'off', spellcheck: 'false' } });
  const store = (): string => {
    name = clean(nick.value) || randomName(); nick.value = name;
    try { localStorage.setItem(NAME, name); } catch { /* rien */ }
    return name;
  };
  nick.addEventListener('change', store);
  const room = h('input', { type: 'text', id: 'pz-code', key: 'code', value: code, class: 'code', attrs: { maxlength: '8', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' } });
  const joinBtn = button(t('online.join'), () => { const n = store(); void open(ctx, toast, (x) => x.join(code, n)); }, { key: 'join', disabled: code.length < 3 });
  room.addEventListener('input', () => { code = room.value = room.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); joinBtn.toggleAttribute('disabled', code.length < 3); });
  room.addEventListener('keydown', (e) => { if (e.key === 'Enter' && code.length >= 3) joinBtn.click(); });
  const go = button(t('online.quick.go'), () => { const n = store(); void open(ctx, toast, (x) => x.quick(n)); }, { class: 'pz-btn main', key: 'quick' }); go.dataset.first = '';
  return h('div', { class: 'pz-online' },
    h('h2', null, t('menu.online')),
    failure !== null ? h('p', { class: 'pz-error', attrs: { role: 'alert' } }, errorText(failure)) : null,
    h('div', { class: 'pz-field' }, h('label', { class: 'pz-label', attrs: { for: 'pz-nick' } }, t('online.name')),
      h('div', { class: 'pz-row' }, nick, button(t('online.reroll'), () => { nick.value = randomName(); store(); }, { key: 'reroll' }))),
    h('div', { class: 'pz-two' }, h('section', null, h('div', { class: 'pz-versus', attrs: { 'aria-hidden': 'true' } }, portrait('warrior') as unknown as Node, portrait('champion') as unknown as Node), h('h3', null, t('online.quick')), h('p', { class: 'pz-hint' }, t('online.quick.note')),
      go),
    h('section', null, h('h3', null, t('online.private')),
      h('div', { class: 'pz-field' }, h('label', { class: 'pz-label', attrs: { for: 'pz-code' } }, t('online.code')), h('div', { class: 'pz-row' }, room, joinBtn)),
      choice(t('quick.mode'), 'mode', (['quick', 'normal', 'duel'] as const).map((v) => ({ value: v, label: t(`mode.${v}`), note: t(`mode.${v}.note`) })), mode, (v) => { mode = v; }),
      button(t('online.host'), () => { const n = store(); void open(ctx, toast, (x) => x.host(n, mode)); }, { key: 'host' }))),
    h('p', { class: 'pz-hint' }, t('online.privacy')),
  );
}

function waiting(ctx: Ctx, l: Lobby): HTMLElement {
  const me = l.players.find((p) => p.you);
  const team = (n: 0 | 1): HTMLElement => h('div', { class: 'pz-team', attrs: { 'data-team': String(n) } }, h('h3', null, t(n === 0 ? 'online.south' : 'online.north')),
    h('ul', null, ...l.players.filter((p) => p.team === n).map((p, i) => h('li', { class: p.bot ? 'bot' : '' }, portrait(FACES[n * 2 + i] ?? 'villager') as unknown as Node, h('span', null, p.you ? t('online.you', { name: p.name }) : p.name,
      h('small', null, p.bot ? t('online.bot') : p.ready ? t('online.ready') : t('online.notReady')))))));
  return h('div', null,
    h('h2', null, t('online.room')),
    l.code ? h('p', { class: 'pz-code' }, h('span', null, t('online.share')), h('output', null, l.code)) : h('p', { class: 'pz-wait', attrs: { role: 'status' } }, h('i', null), t('online.searching')),
    h('div', { class: 'pz-teams' }, team(0), team(1)),
    h('p', { class: 'pz-hint' }, t('online.ping', { ms: Math.round(l.ping) }), unread ? h('span', { class: 'pz-unread', attrs: { role: 'status' } }, unread) : null),
    h('div', { class: 'pz-actions' },
      button(t(me?.ready ? 'online.unready' : 'online.setReady'), () => l.ready(!me?.ready), { class: 'pz-btn main', key: 'ready' }),
      me && l.code && l.players.some((p) => p.team !== me.team && p.bot) ? button(t('online.switch'), () => l.team(me.team === 0 ? 1 : 0), { key: 'switch' }) : null,
      button(t('online.leave'), () => { leaveLobby(); ctx.refresh(); }, { key: 'leave' })),
    messages());
}

/** Messages prédéfinis : pas de discussion libre. */
export function messages(): HTMLElement {
  return h('div', { class: 'pz-msgs' }, ...QUICK_MESSAGES.map((m, i) => button(t(`msg.${m}`), () => say(m), { class: 'pz-btn small', key: `msg.${m}`, note: String(i + 1) })));
}
