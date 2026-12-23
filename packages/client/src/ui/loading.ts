/** Chargement : le premier cadre du menu en image fixe, et la balle qui suit le profil du terrain. Le fondu vers le menu ne déplace rien. */
import { asset, title } from './art.ts';
import { h, svg } from './dom.ts';
import { t, type Key } from './i18n/index.ts';

const TIPS: readonly Key[] = ['tip.hip', 'tip.perfect', 'tip.slope', 'tip.macaw', 'tip.dive', 'tip.shots', 'tip.pass', 'tip.upper'];
/** Coupe du terrain : gradin, pente, allée, pente, gradin. */
const LINE = [[10, 26], [104, 26], [184, 82], [336, 82], [416, 26], [510, 26]] as const;
const R = 13; const WIDE = 520; const HIGH = 100;
/** Longueur parcourue à chaque angle du profil. */
const AT = LINE.reduce<number[]>((a, [x, y], i) => { a.push(i ? a[i - 1] + Math.hypot(x - LINE[i - 1][0], y - LINE[i - 1][1]) : 0); return a; }, []);
const TOTAL = AT[AT.length - 1];

/**
 * Fait rouler la balle selon l'avancement réel. Elle ne recule jamais et ne s'arrête jamais : entre deux nouvelles du jeu, elle glisse
 * de plus en plus lentement vers la fin de l'étape en cours. Le mouvement est confié d'avance au navigateur (transformations seules),
 * il continue donc quand la page est figée par la carte graphique.
 */
function roll(ball: HTMLElement, spin: HTMLElement, fill: HTMLElement, gold: Element): { reset(): void; step(v: number): void; part(v: number): void; end(): void } {
  let goal = 0; let low = 0; let high = 0; let last = 0; let start = 0; let live: Animation[] = [];
  let run = (_: number): number => 0;
  const now = (): number => performance.now(); const shown = (): number => run((now() - start) / 1000);
  function go(ease: number, seconds: number): void {
    const a = shown(); start = now(); const g = Math.max(goal, a); const top = Math.max(high, g);
    run = (s) => { const k = Math.min(1, s / ease); return s <= 0 ? a : a + (g - a) * (1 - (1 - k) ** 3) + (top - g) * (1 - Math.exp(-s / 5)); };
    const B: Keyframe[] = []; const S: Keyframe[] = []; const F: Keyframe[] = []; const G: Keyframe[] = [];
    for (let i = 0; i <= STEPS; i++) {
      // Images clés serrées au début, où la balle va vite.
      const offset = (i / STEPS) ** 2; const d = Math.min(1, run(offset * seconds)) * TOTAL; let n = 1; while (n < AT.length - 1 && AT[n] < d) n++;
      const [x0, y0] = LINE[n - 1]; const [x1, y1] = LINE[n]; const k = (d - AT[n - 1]) / (AT[n] - AT[n - 1]); const x = ((x0 + (x1 - x0) * k) / WIDE) * 100; const y = ((y0 + (y1 - y0) * k - R - 1.5) / HIGH) * 100;
      B.push({ offset, transform: `translate(${x}%, ${y}%)` }); S.push({ offset, transform: `rotate(${d / R}rad)` }); F.push({ offset, transform: `translateX(${x - 100}%)` }); G.push({ offset, transform: `translateX(${100 - x}%)` });
    }
    const old = live; live = ([[ball, B], [spin, S], [fill, F], [gold, G]] as const).map(([e, frames]) => { const m = e.animate(frames, { duration: seconds * 1000, fill: 'both' }); m.startTime = start; return m; });
    for (const m of old) m.cancel();
  }
  const near = (v: number): void => { if (v > goal + 0.012) { goal = v; go(0.7, 60); } };
  return {
    reset() { goal = low = high = last = 0; run = () => 0; },
    step(v) { low = Math.max(goal, Math.min(1, Math.max(0, v)) * 0.6); high = low + (0.985 - low) * 0.45; last = 0; goal = Math.max(goal, low); go(0.7, 60); },
    part(v) {
      // Nouvelle passe : elle se partage la moitié de ce qui reste.
      if (v < last - 0.05) { low = Math.max(goal, shown()); high = low + (0.985 - low) * 0.5; } last = v; near(low + (high - low) * v);
    },
    end() { goal = high = 1; go(0.3, 1); },
  };
}
const STEPS = 72;
const MOTES = 22;

export interface Loading {
  readonly el: HTMLElement;
  /** Étape annoncée par le jeu, de 0 à 1. */
  set(progress: number, label?: string): void;
  /** Avancement réel de la préparation graphique, de 0 à 1. Elle peut se faire en plusieurs passes. */
  part(done: number): void;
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
  const path = (dy: number): string => `M${LINE.map(([x, y]) => `${x} ${y + dy}`).join('L')}`;
  const stop = (offset: number, color: string, a = 1): SVGElement => svg('stop', { offset, 'stop-color': color, 'stop-opacity': a });
  const drawing = (name: string, ...of: SVGElement[]): Element => svg('svg', { viewBox: `0 0 ${WIDE} ${HIGH}`, class: name, 'aria-hidden': 'true' }, ...of);
  const spin = h('div', { class: 'spin' }, svg('svg', { viewBox: '-14 -14 28 28' }, svg('circle', { r: R, fill: 'url(#pz-ball)' }), svg('path', { d: 'M-9 -5C-4 -9.6 4 -9.6 9 -5M-9.6 4.6C-4 8.8 4 8.8 9.6 4.6M-2 -12C2 -5 2 5 -2 12' })) as unknown as Node);
  const ball = h('div', { class: 'ball' }, h('div', { class: 'at' }, spin, svg('svg', { viewBox: '-14 -14 28 28' }, svg('circle', { r: R, fill: 'url(#pz-shine)' })) as unknown as Node));
  const gold = drawing('', svg('path', { d: path(0), class: 'trail' })); const fill = h('div', { class: 'fill' }, gold as unknown as Node);
  const profile = h('div', { class: 'profile' }, drawing('ground',
    svg('defs', {}, svg('radialGradient', { id: 'pz-ball', cx: 0.36, cy: 0.3, r: 0.8 }, stop(0, '#a4785a'), stop(0.5, '#4d3024'), stop(1, '#1b100b')), svg('radialGradient', { id: 'pz-shine', cx: 0.34, cy: 0.24, r: 0.42 }, stop(0, '#ffe2b0', 0.6), stop(1, '#ffe2b0', 0))),
    svg('path', { class: 'under', d: path(7) }), svg('path', { d: path(0), class: 'rail' })) as unknown as Node, fill, ball);
  const way = roll(ball, spin, fill, gold);
  const sub = h('span', null); const label = h('p', { class: 'label' }); const tip = h('p', { class: 'tip' });
  const el = h('div', { class: 'pz-loading', hidden: true, attrs: { role: 'status' } }, h('header', null, title(), sub),
    h('footer', null, tip, h('div', { class: 'way' }, profile, label)));
  let wait: (() => number) | null = null; let since = 0; let frames = 0; let gone = 0; let fallback = 0;
  function away(): void {
    wait = null; clearTimeout(fallback); el.classList.add('leave'); boot.classList.add('leave');
    gone = window.setTimeout(() => { el.hidden = true; boot.hidden = true; el.classList.remove('leave', 'ready'); boot.classList.remove('leave', 'ready'); }, 1150);
  }
  return {
    el,
    set(progress, text) {
      const leaving = wait !== null || el.classList.contains('leave');
      clearTimeout(gone); clearTimeout(fallback); wait = null; el.classList.remove('leave', 'ready'); boot.classList.remove('leave', 'ready');
      if (el.hidden || leaving) { way.reset(); tip.textContent = t(TIPS[Math.floor(Math.random() * TIPS.length)]); sub.textContent = t('game.subtitle'); }
      // Rappelée pour un match, l'image est déjà là : sa vignette floue ne doit plus apparaître.
      if (boot.hidden) boot.classList.add('again');
      el.hidden = boot.hidden = false; boot.querySelector('.title')?.remove();
      way.step(progress); label.textContent = text ?? t('loading');
    },
    part(done) { if (!el.hidden && !wait) way.part(done); },
    leave(hold) {
      if (el.hidden || wait || el.classList.contains('leave')) { if (el.hidden) boot.hidden = true; return; }
      el.classList.add('ready'); boot.classList.add('ready'); way.end();
      since = frames = 0; wait = hold; fallback = window.setTimeout(away, 4000);
    },
    frame(dt) { if (wait && ++frames > 6 && (since += dt) >= wait()) away(); },
  };
}
