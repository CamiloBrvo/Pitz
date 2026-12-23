/** Chargement : l'aube sur le terrain de Copán, et la balle qui en suit le profil. Puis fondu continu vers le jeu. */
import { asset, title } from './art.ts';
import { h, svg } from './dom.ts';
import { t, type Key } from './i18n/index.ts';

const TIPS: readonly Key[] = ['tip.hip', 'tip.perfect', 'tip.slope', 'tip.macaw', 'tip.dive'];
/** Coupe du terrain : gradin, pente, allée, pente, gradin. */
const LINE = [[10, 26], [104, 26], [184, 82], [336, 82], [416, 26], [510, 26]] as const;
const R = 13;
const MOTES = 22;

export interface Loading {
  readonly el: HTMLElement;
  set(progress: number, label?: string): void;
  /** Le jeu est prêt. L'image reste `hold` secondes, le temps que les premières images soient justes, puis s'efface. */
  leave(hold: () => number): void;
  /** À appeler à chaque image du jeu. */
  frame(dt: number): void;
}

/** L'image est déjà dans la page (`index.html`) : elle s'affiche avant le code. Le banc d'essai, lui, la crée. */
function backdrop(): HTMLElement {
  const boot = document.getElementById('boot') ?? h('div', { id: 'boot' }, h('img', { attrs: { src: asset('accueil.webp'), alt: '', style: 'opacity:1' } }));
  if (!boot.isConnected) document.body.prepend(boot);
  const air = h('div', { class: 'air' }, h('i', { class: 'mist' }), h('i', { class: 'mist low' }));
  for (let i = 0; i < MOTES; i++) {
    const r = (n: number): number => { const v = Math.sin((i + 1) * n) * 1e4; return v - Math.floor(v); };
    air.append(h('i', { class: 'mote', attrs: { style: `left:${(28 + r(12.9) * 70).toFixed(1)}%;top:${(18 + r(78.2) * 70).toFixed(1)}%;--s:${(2 + r(3.7) * 4).toFixed(1)}px;--t:${(9 + r(5.1) * 12).toFixed(1)}s;--d:${(-r(9.3) * 20).toFixed(1)}s;--x:${(r(2.3) * 90 - 20).toFixed(0)}px` } }));
  }
  boot.append(air); return boot;
}

export function createLoading(): Loading {
  const boot = backdrop();
  const total = LINE.slice(1).reduce((a, [x, y], i) => a + Math.hypot(x - LINE[i][0], y - LINE[i][1]), 0);
  const path = (dy: number): string => `M${LINE.map(([x, y]) => `${x} ${y + dy}`).join('L')}`;
  const trail = svg('path', { d: path(0), class: 'trail', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
  const spin = svg('g', { class: 'spin' }, svg('circle', { r: R, fill: 'url(#pz-ball)' }), svg('path', { d: 'M-9 -5C-4 -9.6 4 -9.6 9 -5M-9.6 4.6C-4 8.8 4 8.8 9.6 4.6M-2 -12C2 -5 2 5 -2 12' }));
  const ball = svg('g', { class: 'ball', style: `offset-path:path('${path(-R - 1.5)}')` }, spin, svg('circle', { r: R, fill: 'url(#pz-shine)' }));
  const stop = (offset: number, color: string, a = 1): SVGElement => svg('stop', { offset, 'stop-color': color, 'stop-opacity': a });
  const profile = svg('svg', { viewBox: '0 0 520 100', class: 'profile', 'aria-hidden': 'true' },
    svg('defs', {}, svg('radialGradient', { id: 'pz-ball', cx: 0.36, cy: 0.3, r: 0.8 }, stop(0, '#a4785a'), stop(0.5, '#4d3024'), stop(1, '#1b100b')), svg('radialGradient', { id: 'pz-shine', cx: 0.34, cy: 0.24, r: 0.42 }, stop(0, '#ffe2b0', 0.6), stop(1, '#ffe2b0', 0))),
    svg('path', { class: 'under', d: path(7) }), svg('path', { d: path(0), class: 'rail' }), trail, ball);
  const sub = h('span', null); const label = h('p', { class: 'label' }); const tip = h('p', { class: 'tip' });
  const el = h('div', { class: 'pz-loading', hidden: true, attrs: { role: 'status' } }, h('header', null, title(), sub),
    h('footer', null, tip, h('div', { class: 'way' }, profile as unknown as Node, label)));
  let wait: (() => number) | null = null; let since = 0; let frames = 0; let gone = 0; let fallback = 0;
  function away(): void {
    wait = null; clearTimeout(fallback); el.classList.add('leave'); boot.classList.add('leave');
    gone = window.setTimeout(() => { el.hidden = true; boot.hidden = true; el.classList.remove('leave', 'ready'); boot.classList.remove('leave', 'ready'); }, 1150);
  }
  return {
    el,
    set(progress, text) {
      clearTimeout(gone); clearTimeout(fallback); wait = null; el.classList.remove('leave', 'ready'); boot.classList.remove('leave', 'ready');
      const k = Math.min(1, Math.max(0, progress));
      if (el.hidden) { tip.textContent = t(TIPS[Math.floor(Math.random() * TIPS.length)]); sub.textContent = t('game.subtitle'); }
      el.hidden = boot.hidden = false; boot.querySelector('.title')?.remove();
      // Dernière étape, sans mesure possible : la balle continue doucement au lieu de se figer.
      el.classList.toggle('last', k >= 0.9);
      ball.style.setProperty('offset-distance', `${Math.min(k, 0.985) * 100}%`); spin.style.transform = `rotate(${(k * total) / R}rad)`;
      trail.setAttribute('stroke-dashoffset', String(1 - k)); label.textContent = text ?? t('loading');
    },
    leave(hold) {
      if (el.hidden || wait || el.classList.contains('leave')) { if (el.hidden) boot.hidden = true; return; }
      el.classList.remove('last'); el.classList.add('ready'); boot.classList.add('ready'); ball.style.setProperty('offset-distance', '100%'); trail.setAttribute('stroke-dashoffset', '0');
      since = frames = 0; wait = hold; fallback = window.setTimeout(away, 4000);
    },
    frame(dt) { if (wait && ++frames > 6 && (since += dt) >= wait()) away(); },
  };
}
