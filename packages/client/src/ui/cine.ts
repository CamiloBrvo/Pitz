/** Habillage des cinématiques : bandes, titre, sous-titre, présentation d'un joueur, invitation à passer. */
import type { CineView, Controls } from '../app/contracts.ts';
import { h } from './dom.ts';
import { macaw, stroke, title as logo } from './art.ts';
import { t } from './i18n/index.ts';

export interface CineLayer { readonly el: HTMLElement; show(view: CineView | null, device: Controls['device']): void }

export function createCine(): CineLayer {
  const top = h('i', { class: 'bar top' }); const bottom = h('i', { class: 'bar bottom' });
  const title = h('strong', null); const subtitle = h('span', null);
  const words = h('div', { class: 'words', attrs: { role: 'status' } }, logo(), macaw() as unknown as Node, title, stroke() as unknown as Node, subtitle);
  const name = h('strong', null); const role = h('span', null);
  const card = h('div', { class: 'card', attrs: { role: 'status' } }, h('i', { class: 'swatch' }), name, role);
  const skip = h('div', { class: 'skip' });
  const el = h('div', { class: 'pz-cine', hidden: true }, top, bottom, words, card, skip);
  let shown = ''; let who = ''; let leave = 0;
  /** Rejoue l'entrée d'un bloc dont le texte change. */
  const enter = (e: HTMLElement, on: boolean): void => { e.classList.remove('on'); if (on) { void e.offsetWidth; e.classList.add('on'); } };
  return {
    el,
    show(v, device) {
      clearTimeout(leave);
      if (!v) {
        el.style.setProperty('--bars', '0'); shown = who = ''; words.classList.remove('on'); card.classList.remove('on'); skip.classList.remove('on');
        leave = window.setTimeout(() => { el.hidden = true; }, 450); return;
      }
      if (el.hidden) { el.hidden = false; void el.offsetWidth; }
      el.dataset.kind = v.kind; el.style.setProperty('--bars', String(Math.min(1, Math.max(0, v.bars))));
      const key = `${v.title ?? ''}\n${v.subtitle ?? ''}`;
      if (key !== shown) { shown = key; title.textContent = v.title ?? ''; subtitle.textContent = v.subtitle ?? ''; enter(words, key !== '\n'); words.classList.remove('said'); words.classList.toggle('small', !v.title); words.classList.toggle('logo', v.kind === 'opening' && v.title === 'Pitz'); }
      // Une réplique dite pendant la présentation garde sa place dans la bande, même si la carte part avant elle.
      const c = v.card; if (c && v.subtitle && !v.title) words.classList.add('said'); const id = c ? `${c.name}\n${c.role}\n${c.team}` : '';
      if (id !== who) { who = id; if (c) { name.textContent = c.name; role.textContent = c.role; card.dataset.team = String(c.team); } enter(card, !!c); }
      skip.textContent = t(device === 'gamepad' ? 'cine.skip.pad' : 'cine.skip'); skip.classList.toggle('on', v.skippable);
    },
  };
}
