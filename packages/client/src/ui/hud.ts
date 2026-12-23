import { BACK_Z, PLAYERS, RULES, msToTicks } from '@pitz/game-core';
import type { MatchEvent } from '@pitz/game-core';
import type { AppApi, Controls, GameSession, HudHints, MatchRequest } from '../app/contracts.ts';
import { TUTORIAL_STEPS, activeTutorial } from '../solo/tutorial.ts';
import { macaw } from './art.ts';
import { h, svg } from './dom.ts';
import { t, type Key } from './i18n/index.ts';
import { actionLabel, moveLabel } from './keys.ts';
import { timing } from './timing.ts';
import { MATCH_TICKS_PER_SECOND, clock } from './time.ts';

/** Deux crochets autour du joueur : ils se lisent du coin de l'œil sans le couvrir, ni lui ni l'allée. */
const BRACKETS = ['M-74 52A90.4 90.4 0 0 1-74-52', 'M74 52A90.4 90.4 0 0 0 74-52'] as const;
const GEMS = ['M-62-76-54-66-62-56-70-66Z', 'M62-76 70-66 62-56 54-66Z'] as const;
/** Avant ce délai, le jeu ignore l'appui : la consigne attend donc qu'il compte. */
const HOLD = msToTicks(RULES.serve.minHoldMs);

/** Traits de pinceau qui jaillissent derrière l'annonce d'un point marqué : fuseaux en ellipse, de longueurs inégales. */
const RAYS = Array.from({ length: 34 }, (_, i) => {
  const a = (i / 34) * Math.PI * 2 + ((i * 7) % 5) * 0.03; const c = Math.cos(a); const s = Math.sin(a); const long = 0.8 + ((i * 11) % 7) / 28; const w = 2.6 + (i % 3) * 1.3;
  const at = (r: number, side: number): string => `${(c * 300 * r - s * side).toFixed(1)} ${(s * 128 * r + c * side).toFixed(1)}`;
  // Rien vers le haut : le score et le temps y restent lisibles.
  if (s < -0.3) return '';
  return `M${at(0.56, 0)}L${at(long - 0.1, w)}L${at(long, 0)}L${at(long - 0.1, -w)}Z`;
}).join('');

export interface Hud {
  readonly el: HTMLElement;
  start(request: MatchRequest, session: GameSession): void;
  stop(): void;
  frame(dt: number, session: GameSession, hints: HudHints, device: Controls['device']): void;
  events(events: readonly MatchEvent[], session: GameSession): void;
  say(text: string, seconds?: number): void;
  /** Liaison coupée : reste affiché jusqu'au retour. */
  link(lost: boolean): void;
  /** Réécrit les libellés fixes après un changement de langue. */
  relabel(): void;
}

/** N'écrit dans le DOM que si la valeur a changé. */
function text(el: HTMLElement): (v: string) => void {
  let last = '';
  return (v) => { if (v !== last) { last = v; el.textContent = v; } };
}

export function createHud(app: AppApi): Hud {
  const side = (cls: string) => {
    const name = h('span', { class: 'name' }); const score = h('b', null); const dots = h('span', { class: 'dots', attrs: { 'aria-hidden': 'true' } });
    return { el: h('div', { class: `side ${cls}` }, h('i', { class: 'swatch' }), name, score, dots), name, score, dots, setScore(v: string) { if (score.textContent === v) return; const first = !score.textContent; score.textContent = v; score.classList.remove('up'); if (!first) { void score.offsetWidth; score.classList.add('up'); } } };
  };
  const mine = side('mine'); const theirs = side('theirs');
  const time = h('div', { class: 'time' }); const setTime = text(time);
  const board = h('div', { class: 'pz-board' }, mine.el, time, theirs.el);
  const big = h('strong', null); const small = h('span', null);
  const banner = h('div', { class: 'pz-banner', attrs: { role: 'status' } }, h('i', { class: 'burst' }, svg('svg', { viewBox: '-300 -128 600 256', 'aria-hidden': 'true' }, svg('path', { d: RAYS }))), macaw() as unknown as Node, h('div', { class: 'in' }, big, small));
  const prompt = h('div', { class: 'pz-prompt', attrs: { role: 'status' } }); let lastPrompt = '';
  /** La touche à presser est dessinée comme une touche. */
  const setPrompt = (line: string, key = ''): void => {
    if (line + key === lastPrompt) return; lastPrompt = line + key;
    const [a, b = ''] = line.split('{key}'); prompt.replaceChildren(a.replace(/\s*:\s*$/, ''), key ? h('kbd', null, key) : '', b);
  };
  const net = h('div', { class: 'pz-net', hidden: true, attrs: { role: 'alert' } });
  const lesson = h('div', { class: 'pz-lesson', attrs: { role: 'status' }, hidden: true });
  const lessonText = h('p', null); const setLesson = text(lessonText);
  const lessonDots = h('div', { class: 'steps', attrs: { 'aria-hidden': 'true' } });
  lesson.append(lessonDots, lessonText);
  const subtitle = h('div', { class: 'pz-sub', attrs: { 'aria-live': 'polite' } });
  const stamina = h('div', { class: 'fill' });
  const staminaBar = h('div', { class: 'pz-stamina', attrs: { role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100' } },
    stamina, h('i', { attrs: { style: `left:${(PLAYERS.stamina.tiredBelow / PLAYERS.stamina.max) * 100}%` } }));
  const arrow = h('div', { class: 'pz-arrow', hidden: true });
  arrow.append(svg('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true' }, svg('path', { d: 'M20 3 34 30H26V37H14V30H6Z' })));
  const fills = BRACKETS.map((d) => svg('path', { class: 'fill', d, pathLength: 1, 'stroke-dasharray': '1 1' }));
  const arc = h('div', { class: 'pz-arc', hidden: true });
  arc.append(svg('svg', { viewBox: '-100 -80 200 160', 'aria-hidden': 'true' },
    ...BRACKETS.map((d) => svg('path', { class: 'rail', d })), ...fills, ...GEMS.map((d) => svg('path', { class: 'gem', d }))));
  const shotName = h('p', null); arc.append(shotName); const setShot = text(shotName);
  const feel = h('div', { class: 'pz-feel', attrs: { role: 'status' } });
  /** Lueur au bord de l'image à l'instant du point : elle se voit sans quitter la balle des yeux. */
  const flash = h('div', { class: 'pz-flash', attrs: { 'aria-hidden': 'true' } });
  const el = h('div', { class: 'pz-hud', hidden: true }, flash, board, net, lesson, banner, prompt, subtitle, staminaBar, arrow, arc, feel);

  let feelLeft = 0; let lastReason = '';
  let bannerLeft = 0; let subLeft = 0; let dotState = -1; let golden = false; let lastStamina = -1; let lastArc = -1; let lessonState = -1;
  let pointsToWin = 0; let matchPoint = false;
  let current: { request: MatchRequest; session: GameSession } | null = null;

  function show(a: string, b = '', seconds = 2.2, tone = ''): void {
    big.textContent = a; small.textContent = b; banner.className = 'pz-banner'; void banner.offsetWidth; banner.className = `pz-banner on ${tone}`; bannerLeft = seconds; matchPoint = false;
  }
  function strike(won: boolean, big = false): void { flash.className = 'pz-flash'; void flash.offsetWidth; flash.className = `pz-flash on ${won ? 'good' : 'bad'}${big ? ' big' : ''}`; }
  function sub(key: Key, vars?: Record<string, string>): void {
    if (!app.settings.subtitles) return;
    subtitle.textContent = t(key, vars); subtitle.classList.add('on'); subLeft = 2.4;
  }
  function dots(into: HTMLElement, n: number, max: number): void {
    while (into.childElementCount < max) into.append(h('i', null));
    while (into.childElementCount > max) into.lastElementChild!.remove();
    for (let i = 0; i < max; i++) into.children[i].classList.toggle('on', i < n);
  }

  function relabel(): void {
    if (!current) return;
    subtitle.classList.remove('on'); flash.className = 'pz-flash';
    const { request, session } = current; const me = session.match.state.players[session.localId]; const n = session.match.playersPerTeam;
    mine.name.textContent = t('hud.us');
    const foe = session.names[(me.team === 0 ? 1 : 0) * n] ?? '';
    theirs.name.textContent = request.kind === 'tutorial' ? t('level.villager') : request.kind === 'local' && request.rival ? t(`rival.${request.rival}.short`)
      : n === 1 && foe && session.online ? foe : t(n === 1 ? 'name.foe' : 'hud.them');
    lastPrompt = ''; net.textContent = t('hud.reconnect');
    staminaBar.setAttribute('aria-label', t('hud.stamina'));
  }

  return {
    el, relabel,
    say: (s, seconds = 2.4) => show(s, '', seconds, 'quiet'),
    link: (lost) => { net.hidden = !lost; },
    start(request, session) {
      const s = session.match.state; const me = s.players[session.localId]; current = { request, session };
      el.hidden = false; net.hidden = true; mine.score.textContent = theirs.score.textContent = ''; golden = s.golden; bannerLeft = subLeft = feelLeft = 0.01; lastReason = ''; dotState = lastStamina = lastArc = lessonState = -1;
      pointsToWin = session.match.pointsToWin;
      const tutorial = request.kind === 'tutorial';
      relabel();
      mine.el.dataset.team = String(me.team); theirs.el.dataset.team = String(me.team === 0 ? 1 : 0);
      el.classList.toggle('patterns', app.settings.teamPatterns);
      board.hidden = tutorial; lesson.hidden = !tutorial;
      if (!tutorial) sub('sub.trumpets');
    },
    stop() { el.hidden = true; current = null; },
    frame(dt, session, hints, device) {
      const m = session.match; const s = m.state; const me = s.players[session.localId]; const foe = me.team === 0 ? 1 : 0;
      el.classList.toggle('patterns', app.settings.teamPatterns);
      if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) banner.classList.remove('on');
      // « Balle de match » s'efface dès que la balle est en l'air.
      if (matchPoint && bannerLeft > 0 && (s.tossed || s.phase === 'rally')) bannerLeft = 0.001;
      if (subLeft > 0 && (subLeft -= dt) <= 0) subtitle.classList.remove('on');

      if (feelLeft > 0 && (feelLeft -= dt) <= 0) feel.className = 'pz-feel';

      const tuto = activeTutorial();
      if (tuto) {
        const state = tuto.step * 1000 + tuto.count * 10 + tuto.goal;
        if (state !== lessonState) { lessonState = state; dots(lessonDots, tuto.count, tuto.stepId === 'match' ? 0 : tuto.goal); lesson.dataset.step = `${tuto.step}/${TUTORIAL_STEPS}`; }
        setLesson(tuto.praised && tuto.count === 0 ? t('tuto.res.good') : tuto.text().replace('{move}', moveLabel(app.settings))
          .replace('{strike}', actionLabel(app.settings, 'strike')).replace('{dive}', actionLabel(app.settings, 'dive')).replace('{lob}', actionLabel(app.settings, 'lob')).replace('{drop}', actionLabel(app.settings, 'drop')));
        board.hidden = tuto.stepId !== 'match';
      }

      mine.setScore(String(Math.min(99, s.score[me.team]))); theirs.setScore(String(Math.min(99, s.score[foe])));
      setTime(s.golden ? t('hud.golden') : m.config.endless ? '' : clock((m.timeLimitTicks - s.clockTicks) / MATCH_TICKS_PER_SECOND));
      // Touches de la possession en cours, du côté de l'équipe qui a la balle.
      const ours = s.lastTouchTeam === me.team; const used = s.phase === 'rally' && s.lastTouchTeam !== null ? s.touches : 0;
      const state = used * 2 + (ours ? 1 : 0);
      if (state !== dotState) { dotState = state; dots(mine.dots, ours ? used : 0, m.maxTouches); dots(theirs.dots, ours ? 0 : used, m.maxTouches); }

      if (s.golden && !golden) { golden = true; show(t('hud.golden'), t('hud.golden.why'), 3); }

      let p = ''; let key = '';
      if (s.phase === 'serve' && s.server === session.localId && (s.tossed || (s.tick - s.phaseTick > HOLD && !hints.ballComing)) && (!tuto || tuto.stepId === 'match')) {
        key = s.tossed ? '' : device === 'gamepad' ? t('pad.strike') : actionLabel(app.settings, 'strike');
        p = t(s.tossed ? 'hud.hit' : 'hud.toss');
      }
      if (p) setPrompt(p, key); prompt.classList.toggle('on', p !== '');

      const st = Math.round((me.stamina / PLAYERS.stamina.max) * 100);
      if (st !== lastStamina) {
        lastStamina = st; stamina.style.transform = `scaleX(${st / 100})`;
        staminaBar.setAttribute('aria-valuenow', String(st)); staminaBar.classList.toggle('tired', me.stamina < PLAYERS.stamina.tiredBelow); staminaBar.classList.toggle('rest', st >= 100);
      }
      const c = me.action === 'charge' ? Math.max(0.01, Math.round(me.charge * 100) / 100) : 0;
      if (c !== lastArc) { lastArc = c; arc.hidden = c === 0; for (const f of fills) f.setAttribute('stroke-dashoffset', String(1 - c)); arc.classList.toggle('full', c >= 1); }
      arc.classList.toggle('aimed', hints.aimedMacaw >= 0);
      // Balle bien servie par le partenaire : la prochaine frappe porte plus fort.
      const served = s.setUp && s.phase === 'rally' && s.lastTouchTeam === me.team && s.lastTouchPlayer !== me.id;
      arc.classList.toggle('served', served); if (c > 0) setShot(me.shot !== 'flat' ? t(`shot.${me.shot}`) : served ? t('hud.served') : '');
      if (c > 0 || feelLeft > 0) feel.style.setProperty('--x', `${(Math.min(0.72, Math.max(0.1, hints.playerX)) * 100).toFixed(1)}%`);
      if (c > 0) { arc.style.left = `${(Math.min(0.82, Math.max(0.18, hints.playerX)) * 100).toFixed(1)}%`; arc.style.top = `${(Math.min(0.8, Math.max(0.35, hints.playerY)) * 100).toFixed(1)}%`; }

      const a = hints.offscreenBall;
      const showArrow = a !== null && (s.phase === 'rally' || s.tossed) && Math.abs(s.ball.z) < BACK_Z;
      if (arrow.hidden === showArrow) arrow.hidden = !showArrow;
      if (showArrow) {
        const w = el.clientWidth; const hh = el.clientHeight;
        const y = Math.max(hh * 0.22, hh / 2 - Math.cos(a) * (hh * 0.5 - 84));
        arrow.style.transform = `translate(${w / 2 + Math.sin(a) * (w * 0.5 - 56)}px, ${y}px) rotate(${a}rad)`;
      }
    },
    events(events, session) {
      const m = session.match; const me = m.state.players[session.localId]; const tuto = activeTutorial();
      for (const e of events) {
        const f = timing(e, m.state, me.id);
        if (f) { feel.textContent = t(`feel.${f}`); feel.dataset.more = e.type !== 'strike' ? '' : e.kind === 'elbow' || e.kind === 'shoulder' ? t(`feel.${e.kind}`) : e.boosted ? t('feel.boosted') : ''; feel.className = 'pz-feel'; void feel.offsetWidth; feel.className = `pz-feel on ${f}`; feelLeft = 1.1; }
        if (e.type === 'point' && (!tuto || tuto.stepId === 'match')) {
          const won = e.team === me.team; lastReason = t(`reason.${e.reason}`);
          strike(won, e.reason === 'macaw');
          show(t(e.points > 1 ? (won ? 'hud.points.us' : 'hud.points.them') : won ? 'hud.point.us' : 'hud.point.them', { n: e.points }), t(`reason.${e.reason}`), e.reason === 'macaw' ? 3.2 : 2.4, `team${e.team} ${won ? 'good' : 'bad'}${e.reason === 'macaw' ? ' macaw' : ''}`);
          sub(e.reason === 'macaw' ? 'sub.explode' : won ? 'sub.cheer' : 'sub.groan');
        } else if (e.type === 'replay' && !tuto) show(t('hud.replay'));
        else if (e.type === 'over') { strike(e.winner === me.team, true); show(t(e.winner === me.team ? 'end.won' : 'end.lost'), lastReason, 9, `team${e.winner} ${e.winner === me.team ? 'good' : 'bad'}`); } else if (e.type === 'call' && e.player !== me.id && m.state.players[e.player].team === me.team) sub('sub.call', { name: session.names[e.player] ?? '' });
        else if (e.type === 'serve' && !tuto) {
          const s = m.state.score; const us = s[me.team] === pointsToWin - 1; const them = s[me.team === 0 ? 1 : 0] === pointsToWin - 1;
          if (us || them) { show(t('hud.matchPoint'), t(us && them ? 'hud.matchPoint.both' : us ? 'hud.matchPoint.us' : 'hud.matchPoint.them'), 2.6); matchPoint = true; sub('sub.hush'); }
        }
      }
    },
  };
}
