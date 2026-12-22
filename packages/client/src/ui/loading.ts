/** Chargement : la balle suit le profil du terrain, d'un mur à l'autre. */
import { title } from './art.ts';
import { h, svg } from './dom.ts';
import { t, type Key } from './i18n/index.ts';

const TIPS: readonly Key[] = ['tip.hip', 'tip.perfect', 'tip.slope', 'tip.macaw', 'tip.dive'];
/** Coupe du terrain : gradin, pente, allée, pente, gradin. */
const LINE = [[8, 22], [92, 22], [168, 78], [292, 78], [368, 22], [452, 22]] as const;
const R = 9;

export interface Loading { readonly el: HTMLElement; set(progress: number, label?: string): void }
export function createLoading(): Loading {
  const lengths = LINE.slice(1).map(([x, y], i) => Math.hypot(x - LINE[i][0], y - LINE[i][1])); const total = lengths.reduce((a, b) => a + b, 0);
  const d = `M${LINE.map((p) => p.join(' ')).join('L')}`;
  const trail = svg('path', { d, class: 'trail', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
  const ball = svg('g', { class: 'ball' }, svg('circle', { r: R }), svg('path', { d: 'M-5 -3C-2 -6 3 -6 5 -3' }));
  const label = h('p', null); const tip = h('p', { class: 'tip' });
  const el = h('div', { class: 'pz-loading', hidden: true, attrs: { role: 'status' } }, title() as unknown as Node, h('p', { class: 'sub' }, t('game.subtitle')),
    svg('svg', { viewBox: '0 0 460 92', class: 'profile', 'aria-hidden': 'true' }, svg('path', { d, class: 'rail' }), trail, ball) as unknown as Node, label, tip);
  return {
    el,
    set(progress, text) {
      const k = Math.min(1, Math.max(0, progress)); let left = k * total; let i = 0;
      while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
      const [ax, ay] = LINE[i]; const [bx, by] = LINE[i + 1]; const u = left / lengths[i];
      ball.style.transform = `translate(${ax + (bx - ax) * u}px, ${ay + (by - ay) * u - R - 2}px) rotate(${(k * total) / R}rad)`;
      trail.setAttribute('stroke-dashoffset', String(1 - k)); label.textContent = text ?? t('loading');
      if (el.hidden || !tip.textContent) { tip.textContent = t(TIPS[Math.floor(Math.random() * TIPS.length)]); (el.children[1] as HTMLElement).textContent = t('game.subtitle'); }
      el.hidden = false;
    },
  };
}
