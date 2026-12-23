import { BOT_LEVELS, type BotLevel, type ModeName } from '@pitz/game-core';
import type { Ambience, RivalId, Venue } from '../../app/contracts.ts';
import { GOODS, RIVALS, type Good } from '../../solo/career.ts';
import { goodIcon, place, portrait } from '../art.ts';
import { button, choice, h, pictures } from '../dom.ts';
import { t } from '../i18n/index.ts';
import type { Ctx } from './context.ts';

/** Choix gardés d'une ouverture à l'autre. */
const setup: { mode: ModeName; venue: Venue; ambience: Ambience; foe: BotLevel; mate: BotLevel } = {
  mode: 'quick', venue: 'copan', ambience: 'dawn', foe: 'villager', mate: 'warrior',
};
/** Prochain adversaire conseillé, après le didacticiel ou une victoire. */
export function suggestLevel(foe: BotLevel): void { setup.foe = foe; }
const levels = () => BOT_LEVELS.map((v) => ({ value: v, label: t(`level.${v}`), note: t(`level.${v}.note`) }));

const VENUES: readonly Venue[] = ['copan', 'village'];

export function quickPage(ctx: Ctx): HTMLElement {
  const mate = choice(t('quick.mate'), 'mate', levels().map((l) => ({ value: l.value, label: l.label })), setup.mate, (v) => { setup.mate = v; });
  mate.hidden = setup.mode === 'duel';
  const venue = pictures(t('quick.venue'), 'venue', VENUES.map((v) => ({ value: v, label: t(`venue.${v}`), note: t(`venue.${v}.note`), art: place(v, setup.ambience) })), setup.venue, (v) => { setup.venue = v; }, 'wide');
  /** Les vues changent de ciel avec la lumière choisie. */
  const light = (a: Ambience): void => { setup.ambience = a; venue.querySelectorAll('.frame').forEach((f, i) => { f.replaceChildren(place(VENUES[i], a)); }); };
  return h('div', { class: 'pz-quick' },
    h('h2', null, t('menu.quick')),
    h('div', { class: 'pz-two' },
      h('div', null,
        pictures(t('quick.foe'), 'foe', levels().map((l) => ({ ...l, art: portrait(l.value) })), setup.foe, (v) => { setup.foe = v; }),
        choice(t('quick.mode'), 'mode', (['quick', 'normal', 'duel'] as const).map((v) => ({ value: v, label: t(`mode.${v}`), note: t(`mode.${v}.note`) })),
          setup.mode, (v) => { setup.mode = v; mate.hidden = v === 'duel'; }),
        mate),
      h('div', null, venue,
        choice(t('quick.ambience'), 'amb', (['dawn', 'noon', 'dusk'] as const).map((v) => ({ value: v, label: t(`ambience.${v}`) })), setup.ambience, light),
        h('div', { class: 'pz-actions' }, button(t('quick.start'), () => ctx.play({
          kind: 'local', mode: setup.mode, venue: setup.venue, ambience: setup.ambience, foeLevel: setup.foe, mateLevel: setup.mate,
          names: setup.mode === 'duel' ? [t('name.you'), t('name.foe')] : [t('name.you'), t('name.mate'), t('name.foe1'), t('name.foe2')],
        }), { class: 'pz-btn main', key: 'start' })))));
}

let chosen: RivalId = 'weaver';
let good: Good = 'cacao';
let amount = 0;

export function soloPage(ctx: Ctx): HTMLElement {
  const c = ctx.career; const d = c.data;
  amount = Math.min(amount, c.maxStake(good));
  const r = d.rivals[chosen];
  const list = h('div', { class: 'pz-rivals', attrs: { role: 'radiogroup', 'aria-label': t('solo.choose') } });
  for (const id of RIVALS) {
    const x = d.rivals[id];
    list.append(h('button', {
      type: 'button', key: `rival.${id}`, class: 'pz-card pz-rival', attrs: { role: 'radio', 'aria-checked': String(id === chosen) },
      on: { click: () => { chosen = id; ctx.refresh(); } },
    }, h('span', { class: 'frame' }, portrait(id) as unknown as Node), h('span', { class: 'cap' }, h('strong', null, t(`rival.${id}.name`)),
      h('small', null, `${t(`level.${c.level(id)}`)}, ${x.wins + x.losses === 0 ? t('solo.never').toLowerCase() : t('solo.record', { w: x.wins, l: x.losses })}`))));
  }
  const max = c.maxStake(good);
  const steps = [...new Set([0, 1, Math.ceil(max / 2), max])].filter((v) => v <= max).sort((a, b) => a - b);
  /** La mise posée sur la natte, bien par bien. */
  const pile = h('div', { class: 'pz-pile', attrs: { 'aria-hidden': 'true' } });
  const lay = (): void => { pile.replaceChildren(...Array.from({ length: amount }, () => goodIcon(good) as unknown as Node)); };
  lay();
  const goods = h('div', { class: 'pz-seg goods', attrs: { role: 'radiogroup', 'aria-label': t('solo.stakeGood') } }, ...GOODS.map((g) => h('button', {
    type: 'button', key: `good.${g}`, disabled: d.goods[g] === 0, attrs: { role: 'radio', 'aria-checked': String(g === good) }, on: { click: () => { good = g; amount = 0; ctx.refresh(); } },
  }, goodIcon(g) as unknown as Node, h('span', null, t(`good.${g}`), h('small', null, t('solo.owned', { n: d.goods[g] }))))));
  return h('div', { class: 'pz-solo' },
    h('div', { class: 'pz-heading' }, h('h2', null, t('menu.solo')), h('p', { class: 'pz-fame' }, t('solo.reputation'), ' ', h('b', null, String(d.reputation)), ' ', h('em', null, t(c.title)))),
    list,
    h('div', { class: 'pz-two' },
      h('div', null, h('blockquote', null, h('p', null, t(c.greeting(chosen))), h('footer', null, t(`rival.${chosen}.about`), ' ', t(`tactic.${c.style(chosen)}`),
        r.streak >= 1 ? ` ${t('solo.adapted')}` : null)), h('p', { class: 'pz-hint fiction' }, t('solo.fiction'))),
      h('div', null, h('h3', null, t('solo.stake')), goods,
        h('div', { class: 'pz-mat' }, choice(t('solo.amount'), 'stake', steps.map((v) => ({ value: v, label: v === 0 ? t('solo.none') : String(v), note: t(v === 0 ? 'solo.none.note' : 'solo.stake.note') })), amount, (v) => { amount = v; lay(); }), pile),
        h('div', { class: 'pz-actions' }, button(t('solo.start'), () => ctx.play(() => {
          const name = t(`rival.${chosen}.name`);
          const m = c.begin(chosen, amount > 0 ? { good, amount } : null, [t('name.you'), t('name.mate'), name, t('name.foeMate')]);
          amount = 0; return m;
        }), { class: 'pz-btn main', key: 'start' })))),
  );
}
