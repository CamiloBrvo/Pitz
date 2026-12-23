import credits from '../credits.json' with { type: 'json' };
import type { Ctx } from './context.ts';
import { kneeling, macaw } from '../art.ts';
import { button, h, mark, type Evidence } from '../dom.ts';
import { t } from '../i18n/index.ts';

const FACTS = {
  green: ['court', 'macaws', 'rings', 'floor', 'king', 'stairs'],
  yellow: ['gear', 'dive', 'hand', 'women', 'musicians'],
  red: ['rules', 'upper', 'macawRole', 'size', 'colors', 'crowd', 'rivals', 'music'],
} as const;

export function historyPage(ctx: Ctx, atMenu: boolean): HTMLElement {
  const opening = atMenu && ctx.app.playOpening ? button(t('hist.opening'), () => ctx.app.playOpening?.(), { key: 'opening' }) : null;
  const group = <L extends Evidence>(level: L): HTMLElement => h('section', { class: 'pz-facts' },
    h('h3', null, mark(level) as unknown as Node, t(`hist.${level}`)),
    h('p', { class: 'pz-hint' }, t(`hist.${level}.note`)),
    h('ul', null, ...FACTS[level].map((f) => h('li', null, t(`fact.${f}`)))));
  return h('div', { class: 'pz-prose wide' },
    h('div', { class: 'pz-intro' }, h('div', null, h('h2', null, t('menu.history')),
      h('p', { class: 'lead' }, t('hist.lead')), h('p', null, t('hist.word')), h('p', null, t('hist.context')), opening), kneeling() as unknown as Node),
    h('div', { class: 'pz-folds' }, group('green'), group('yellow'), group('red')),
    h('section', null, h('h3', null, t('hist.sacrifice')), h('p', null, t('hist.sacrifice.text'))),
  );
}

export function creditsPage(): HTMLElement {
  return h('div', { class: 'pz-prose wide' },
    h('div', { class: 'pz-intro small' }, h('div', null, h('h2', null, t('menu.credits')), h('p', { class: 'lead' }, t('cred.lead'))), macaw() as unknown as Node),
    h('div', { class: 'pz-two' },
    h('section', null, h('h3', null, t('cred.tools')), list(credits.libraries)),
    h('section', null, h('h3', null, t('cred.assets')), h('p', null, t('cred.noAssets')), list(credits.assets)),
    h('section', null, h('h3', null, t('cred.sound')), h('p', null, t('cred.sound.text'))),
    h('section', null, h('h3', null, t('cred.sources')), h('p', null, t('cred.sources.text')))),
  );
}
const list = (items: readonly { name: string; author: string; license: string }[]): HTMLElement =>
  h('ul', { class: 'pz-credits' }, ...items.map((i) => h('li', null, h('strong', null, i.name), ' ', i.author, h('small', null, i.license))));
