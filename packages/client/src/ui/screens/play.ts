import { BOT_LEVELS, type BotLevel, type ModeName } from '@pitz/game-core';
import type { Ambience, RivalId, Venue } from '../../app/contracts.ts';
import { GOODS, RIVALS, type Good } from '../../solo/career.ts';
import { button, choice, h } from '../dom.ts';
import { t } from '../i18n/index.ts';
import type { Ctx } from './context.ts';

/** Choix gardés d'une ouverture à l'autre. */
const setup: { mode: ModeName; venue: Venue; ambience: Ambience; foe: BotLevel; mate: BotLevel } = {
  mode: 'quick', venue: 'copan', ambience: 'dawn', foe: 'villager', mate: 'warrior',
};
/** Prochain adversaire conseillé, après le didacticiel ou une victoire. */
export function suggestLevel(foe: BotLevel): void { setup.foe = foe; }
const levels = () => BOT_LEVELS.map((v) => ({ value: v, label: t(`level.${v}`), note: t(`level.${v}.note`) }));

export function quickPage(ctx: Ctx): HTMLElement {
  const mate = choice(t('quick.mate'), 'mate', levels(), setup.mate, (v) => { setup.mate = v; });
  mate.hidden = setup.mode === 'duel';
  return h('div', null,
    h('h2', null, t('menu.quick')),
    choice(t('quick.mode'), 'mode', (['quick', 'normal', 'duel'] as const).map((v) => ({ value: v, label: t(`mode.${v}`), note: t(`mode.${v}.note`) })),
      setup.mode, (v) => { setup.mode = v; mate.hidden = v === 'duel'; }),
    choice(t('quick.foe'), 'foe', levels(), setup.foe, (v) => { setup.foe = v; }),
    mate,
    choice(t('quick.venue'), 'venue', (['copan', 'village'] as const).map((v) => ({ value: v, label: t(`venue.${v}`), note: t(`venue.${v}.note`) })), setup.venue, (v) => { setup.venue = v; }),
    choice(t('quick.ambience'), 'amb', (['dawn', 'noon'] as const).map((v) => ({ value: v, label: t(`ambience.${v}`) })), setup.ambience, (v) => { setup.ambience = v; }),
    h('div', { class: 'pz-actions' }, button(t('quick.start'), () => ctx.play({
      kind: 'local', mode: setup.mode, venue: setup.venue, ambience: setup.ambience, foeLevel: setup.foe, mateLevel: setup.mate,
      names: setup.mode === 'duel' ? [t('name.you'), t('name.foe')] : [t('name.you'), t('name.mate'), t('name.foe1'), t('name.foe2')],
    }), { class: 'pz-btn main', key: 'start' })),
  );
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
      type: 'button', key: `rival.${id}`, class: 'pz-rival', attrs: { role: 'radio', 'aria-checked': String(id === chosen) },
      on: { click: () => { chosen = id; ctx.refresh(); } },
    }, h('strong', null, t(`rival.${id}.name`)), h('span', null, t(`level.${c.level(id)}`)),
    h('span', null, x.wins + x.losses === 0 ? t('solo.never') : t('solo.record', { w: x.wins, l: x.losses }))));
  }
  const max = c.maxStake(good);
  const steps = [...new Set([0, 1, Math.ceil(max / 2), max])].filter((v) => v <= max).sort((a, b) => a - b);
  return h('div', null,
    h('h2', null, t('menu.solo')),
    h('dl', { class: 'pz-purse' },
      h('div', null, h('dt', null, t('solo.reputation')), h('dd', null, `${d.reputation}`, h('small', null, t(c.title)))),
      ...GOODS.map((g) => h('div', null, h('dt', null, t(`good.${g}`)), h('dd', null, String(d.goods[g]))))),
    list,
    h('blockquote', null, h('p', null, t(c.greeting(chosen))), h('footer', null, t(`rival.${chosen}.about`), ' ', t(`tactic.${c.style(chosen)}`),
      r.streak >= 1 ? ` ${t('solo.adapted')}` : null)),
    choice(t('solo.stakeGood'), 'good', GOODS.map((g) => ({ value: g, label: t(`good.${g}`), disabled: d.goods[g] === 0 })), good, (v) => { good = v; amount = 0; ctx.refresh(); }),
    choice(t('solo.stake'), 'stake', steps.map((v) => ({ value: v, label: v === 0 ? t('solo.none') : String(v), note: t(v === 0 ? 'solo.none.note' : 'solo.stake.note') })), amount, (v) => { amount = v; }),
    h('div', { class: 'pz-actions' }, button(t('solo.start'), () => {
      const name = t(`rival.${chosen}.name`);
      ctx.play(c.begin(chosen, amount > 0 ? { good, amount } : null, [t('name.you'), t('name.mate'), name, t('name.foeMate')]));
      amount = 0;
    }, { class: 'pz-btn main', key: 'start' })),
    h('p', { class: 'pz-hint' }, t('solo.fiction')),
  );
}
