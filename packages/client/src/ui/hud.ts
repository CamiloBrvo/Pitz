import { BACK_Z, PLAYERS } from '@pitz/game-core';
import type { MatchEvent } from '@pitz/game-core';
import type { AppApi, GameSession, HudHints, MatchRequest } from '../app/contracts.ts';
import { activeTutorial } from '../solo/tutorial.ts';
import { h, svg } from './dom.ts';
import { t, type Key } from './i18n/index.ts';
import { actionLabel, moveLabel } from './keys.ts';
import { MATCH_TICKS_PER_SECOND, clock } from './time.ts';

const ARC = 62;
const ARC_LEN = Math.PI * ARC;

export interface Hud {
  readonly el: HTMLElement;
  start(request: MatchRequest, session: GameSession): void;
  stop(): void;
  frame(dt: number, session: GameSession, hints: HudHints, device: 'keyboard' | 'gamepad' | 'touch'): void;
  events(events: readonly MatchEvent[], session: GameSession): void;
  say(text: string, seconds?: number): void;
}

/** N'écrit dans le DOM que si la valeur a changé. */
function text(el: HTMLElement): (v: string) => void {
  let last = '';
  return (v) => { if (v !== last) { last = v; el.textContent = v; } };
}

export function createHud(app: AppApi): Hud {
  const side = (cls: string) => {
    const name = h('span', { class: 'name' }); const score = h('b', null); const dots = h('span', { class: 'dots', attrs: { 'aria-hidden': 'true' } });
    return { el: h('div', { class: `side ${cls}` }, h('i', { class: 'swatch' }), name, score, dots), name, score, dots, setScore: text(score) };
  };
  const mine = side('mine'); const theirs = side('theirs');
  const time = h('div', { class: 'time' }); const setTime = text(time);
  const board = h('div', { class: 'pz-board' }, mine.el, time, theirs.el);
  const big = h('strong', null); const small = h('span', null);
  const banner = h('div', { class: 'pz-banner', attrs: { role: 'status' } }, big, small);
  const prompt = h('div', { class: 'pz-prompt', attrs: { role: 'status' } }); const setPrompt = text(prompt);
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
  const arcFill = svg('path', { class: 'fill', d: `M${70 - ARC} 76a${ARC} ${ARC} 0 0 1 ${ARC * 2} 0`, 'stroke-dasharray': `${ARC_LEN} ${ARC_LEN}` });
  const arc = h('div', { class: 'pz-arc', hidden: true });
  arc.append(svg('svg', { viewBox: '0 0 140 84', 'aria-hidden': 'true' },
    svg('path', { class: 'rail', d: `M${70 - ARC} 76a${ARC} ${ARC} 0 0 1 ${ARC * 2} 0` }), arcFill,
    svg('path', { class: 'gem', d: 'M70 22 80 32 70 42 60 32Z' })));
  const el = h('div', { class: 'pz-hud', hidden: true }, board, banner, prompt, lesson, subtitle, arrow, arc, staminaBar);

  let bannerLeft = 0; let subLeft = 0; let dotState = -1; let golden = false; let lastStamina = -1; let lastArc = -1; let lessonState = -1;
  let pointsToWin = 0;

  function show(a: string, b = '', seconds = 2.2, tone = ''): void {
    big.textContent = a; small.textContent = b; banner.className = `pz-banner on ${tone}`; bannerLeft = seconds;
  }
  function sub(key: Key, vars?: Record<string, string>): void {
    if (!app.settings.subtitles) return;
    subtitle.textContent = t(key, vars); subtitle.classList.add('on'); subLeft = 2.4;
  }
  function dots(into: HTMLElement, n: number, max: number): void {
    while (into.childElementCount < max) into.append(h('i', null));
    while (into.childElementCount > max) into.lastElementChild!.remove();
    for (let i = 0; i < max; i++) into.children[i].classList.toggle('on', i < n);
  }

  return {
    el,
    say: (s, seconds = 2.4) => show(s, '', seconds),
    start(request, session) {
      const s = session.match.state; const me = s.players[session.localId]; const n = session.match.playersPerTeam;
      el.hidden = false; golden = s.golden; bannerLeft = subLeft = 0.01; dotState = lastStamina = lastArc = lessonState = -1;
      pointsToWin = session.match.pointsToWin;
      const tutorial = request.kind === 'tutorial';
      mine.name.textContent = t('hud.us');
      const foe = session.names[(me.team === 0 ? 1 : 0) * n] ?? '';
      theirs.name.textContent = tutorial ? t('level.villager') : request.kind === 'local' && request.rival ? t(`rival.${request.rival}.short`) : n === 1 && foe ? foe : t('hud.them');
      mine.el.dataset.team = String(me.team); theirs.el.dataset.team = String(me.team === 0 ? 1 : 0);
      el.classList.toggle('patterns', app.settings.teamPatterns);
      staminaBar.setAttribute('aria-label', t('hud.stamina'));
      board.hidden = tutorial; lesson.hidden = !tutorial;
      if (!tutorial) sub('sub.trumpets');
    },
    stop() { el.hidden = true; },
    frame(dt, session, hints, device) {
      const m = session.match; const s = m.state; const me = s.players[session.localId]; const foe = me.team === 0 ? 1 : 0;
      el.classList.toggle('patterns', app.settings.teamPatterns);
      if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) banner.classList.remove('on');
      if (subLeft > 0 && (subLeft -= dt) <= 0) subtitle.classList.remove('on');

      const tuto = activeTutorial();
      if (tuto) {
        const state = tuto.step * 1000 + tuto.count * 10 + tuto.goal;
        if (state !== lessonState) { lessonState = state; dots(lessonDots, tuto.count, tuto.goal); lesson.dataset.step = `${tuto.step}/6`; }
        setLesson(tuto.praised && tuto.count === 0 ? t('tuto.res.good') : tuto.text().replace('{move}', moveLabel(app.settings))
          .replace('{strike}', actionLabel(app.settings, 'strike')).replace('{dive}', actionLabel(app.settings, 'dive')));
        board.hidden = tuto.stepId !== 'match';
      }

      mine.setScore(String(Math.min(99, s.score[me.team]))); theirs.setScore(String(Math.min(99, s.score[foe])));
      setTime(s.golden ? t('hud.golden') : m.config.endless ? '' : clock((m.timeLimitTicks - s.clockTicks) / MATCH_TICKS_PER_SECOND));
      // Touches de la possession en cours, du côté de l'équipe qui a la balle.
      const ours = s.lastTouchTeam === me.team; const used = s.phase === 'rally' && s.lastTouchTeam !== null ? s.touches : 0;
      const state = used * 2 + (ours ? 1 : 0);
      if (state !== dotState) { dotState = state; dots(mine.dots, ours ? used : 0, m.maxTouches); dots(theirs.dots, ours ? 0 : used, m.maxTouches); }

      if (s.golden && !golden) { golden = true; show(t('hud.golden'), t('hud.golden.why'), 3); }

      let p = '';
      if (s.phase === 'serve' && s.server === session.localId) {
        const key = device === 'touch' ? t('touch.strike') : device === 'gamepad' ? t('pad.strike') : actionLabel(app.settings, 'strike');
        p = s.tossed ? t('hud.hit') : t('hud.toss', { key });
      }
      setPrompt(p); prompt.classList.toggle('on', p !== '');

      const st = Math.round((me.stamina / PLAYERS.stamina.max) * 100);
      if (st !== lastStamina) {
        lastStamina = st; stamina.style.transform = `scaleX(${st / 100})`;
        staminaBar.setAttribute('aria-valuenow', String(st)); staminaBar.classList.toggle('tired', me.stamina < PLAYERS.stamina.tiredBelow);
      }
      const c = me.action === 'charge' ? Math.max(0.01, Math.round(me.charge * 100) / 100) : 0;
      if (c !== lastArc) { lastArc = c; arc.hidden = c === 0; arcFill.setAttribute('stroke-dashoffset', String(ARC_LEN * (1 - c))); arc.classList.toggle('full', c >= 1); }
      arc.classList.toggle('aimed', hints.aimedMacaw >= 0);

      const a = hints.offscreenBall;
      const showArrow = a !== null && (s.phase === 'rally' || s.tossed) && Math.abs(s.ball.z) < BACK_Z;
      if (arrow.hidden === showArrow) arrow.hidden = !showArrow;
      if (showArrow) {
        const w = el.clientWidth; const hh = el.clientHeight;
        // Au tactile, la flèche reste au-dessus des pouces.
        const y = Math.min(hh / 2 - Math.cos(a) * (hh * 0.5 - 84), device === 'touch' ? hh * 0.56 : hh);
        arrow.style.transform = `translate(${w / 2 + Math.sin(a) * (w * 0.5 - 56)}px, ${y}px) rotate(${a}rad)`;
      }
    },
    events(events, session) {
      const m = session.match; const me = m.state.players[session.localId]; const tuto = activeTutorial();
      for (const e of events) {
        if (e.type === 'point' && (!tuto || tuto.stepId === 'match')) {
          const won = e.team === me.team;
          show(t(won ? 'hud.point.us' : 'hud.point.them', { n: e.points }), t(`reason.${e.reason}`), 2.4, won ? 'good' : 'bad');
          sub(e.reason === 'macaw' ? 'sub.explode' : won ? 'sub.cheer' : 'sub.groan');
        } else if (e.type === 'replay' && !tuto) show(t('hud.replay'));
        else if (e.type === 'call' && e.player !== me.id && m.state.players[e.player].team === me.team) sub('sub.call', { name: session.names[e.player] ?? '' });
        else if (e.type === 'serve' && !tuto) {
          const s = m.state.score; const us = s[me.team] === pointsToWin - 1; const them = s[me.team === 0 ? 1 : 0] === pointsToWin - 1;
          if (us || them) { show(t('hud.matchPoint'), t(us && them ? 'hud.matchPoint.both' : us ? 'hud.matchPoint.us' : 'hud.matchPoint.them'), 2.6); sub('sub.hush'); }
        }
      }
    },
  };
}
