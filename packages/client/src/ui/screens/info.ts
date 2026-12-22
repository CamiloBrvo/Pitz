import credits from '../credits.json' with { type: 'json' };
import { h, mark, type Evidence } from '../dom.ts';
import { t } from '../i18n/index.ts';

const FACTS = {
  green: ['court', 'macaws', 'rings', 'floor', 'king', 'stairs'],
  yellow: ['gear', 'dive', 'hand', 'women', 'musicians'],
  red: ['rules', 'macawRole', 'size', 'colors', 'crowd', 'rivals', 'music'],
} as const;

export function historyPage(): HTMLElement {
  const group = <L extends Evidence>(level: L): HTMLElement => h('section', { class: 'pz-facts' },
    h('h3', null, mark(level) as unknown as Node, t(`hist.${level}`)),
    h('p', { class: 'pz-hint' }, t(`hist.${level}.note`)),
    h('ul', null, ...FACTS[level].map((f) => h('li', null, t(`fact.${f}`)))));
  return h('div', { class: 'pz-prose' },
    h('h2', null, t('menu.history')),
    h('p', { class: 'lead' }, t('hist.lead')),
    h('p', null, t('hist.word')),
    h('p', null, t('hist.context')),
    group('green'), group('yellow'), group('red'),
    h('section', null, h('h3', null, t('hist.sacrifice')), h('p', null, t('hist.sacrifice.text'))),
  );
}

export function creditsPage(): HTMLElement {
  return h('div', { class: 'pz-prose' },
    h('h2', null, t('menu.credits')),
    h('p', null, t('cred.lead')),
    h('section', null, h('h3', null, t('cred.tools')), list(credits.libraries)),
    h('section', null, h('h3', null, t('cred.assets')), credits.assets.length ? list(credits.assets) : h('p', null, t('cred.noAssets'))),
    h('section', null, h('h3', null, t('cred.sound')), h('p', null, t('cred.sound.text'))),
    h('section', null, h('h3', null, t('cred.sources')), h('p', null, t('cred.sources.text'))),
  );
}
const list = (items: readonly { name: string; author: string; license: string }[]): HTMLElement =>
  h('ul', { class: 'pz-credits' }, ...items.map((i) => h('li', null, h('strong', null, i.name), ' ', i.author, h('small', null, i.license))));
