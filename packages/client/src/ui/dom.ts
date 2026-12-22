/** Petits outils DOM et composants de formulaire communs aux écrans. */
type Child = Node | string | null | undefined | false;
interface Props {
  class?: string; id?: string; type?: string; hidden?: boolean; title?: string; value?: string; disabled?: boolean;
  /** Clé stable pour retrouver le focus après une reconstruction. */
  key?: string;
  attrs?: Record<string, string>;
  on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    if (props.class) el.className = props.class;
    if (props.id) el.id = props.id;
    if (props.title) el.title = props.title;
    if (props.hidden) el.hidden = true;
    if (props.key) el.dataset.key = props.key;
    if (props.type) el.setAttribute('type', props.type);
    if (props.disabled) el.setAttribute('disabled', '');
    if (props.value !== undefined) (el as unknown as HTMLInputElement).value = props.value;
    for (const k in props.attrs) el.setAttribute(k, props.attrs[k]);
    for (const k in props.on) el.addEventListener(k, props.on[k as keyof HTMLElementEventMap] as EventListener);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number>, ...children: SVGElement[]): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  el.append(...children);
  return el;
}

/** Marque historique : une forme par niveau, en plus de la couleur. */
export type Evidence = 'green' | 'yellow' | 'red';
export function mark(level: Evidence): SVGElement {
  const shape = level === 'green' ? svg('circle', { cx: 10, cy: 10, r: 8 })
    : level === 'yellow' ? svg('path', { d: 'M10 1.5 19 18H1z' }) : svg('path', { d: 'M10 .5 19.5 10 10 19.5.5 10z' });
  return svg('svg', { class: `pz-mark ${level}`, viewBox: '0 0 20 20', 'aria-hidden': 'true' }, shape);
}

export function button(label: string, click: () => void, opts: { class?: string; key?: string; disabled?: boolean; note?: string } = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: opts.class ?? 'pz-btn', key: opts.key ?? label, disabled: opts.disabled, on: { click } },
    h('span', null, label), opts.note ? h('small', null, opts.note) : null);
}

export interface Option<T> { value: T; label: string; note?: string; disabled?: boolean }
let uid = 0;

/** Choix en images : cartes peintes, une seule choisie. La note de la carte choisie s'affiche dessous. */
export function pictures<T extends string>(label: string, key: string, options: readonly (Option<T> & { art: SVGElement })[], value: T, change: (v: T) => void, cls = ''): HTMLElement {
  const id = `pz-l${++uid}`; const note = h('p', { class: 'pz-hint' });
  const group = h('div', { class: `pz-cards ${cls}`, attrs: { role: 'radiogroup', 'aria-labelledby': id } });
  const paint = (v: T): void => { options.forEach((o, i) => group.children[i].setAttribute('aria-checked', String(o.value === v))); note.textContent = options.find((o) => o.value === v)?.note ?? ''; note.hidden = !note.textContent; };
  for (const o of options) group.append(h('button', { type: 'button', class: 'pz-card', key: `${key}.${o.value}`, attrs: { role: 'radio' }, on: { click: () => { paint(o.value); change(o.value); } } }, h('span', { class: 'frame' }, o.art as unknown as Node), h('span', { class: 'cap' }, o.label)));
  paint(value);
  return h('div', { class: 'pz-block' }, h('h3', { id }, label), group, note);
}

export function choice<T extends string | number>(label: string, key: string, options: readonly Option<T>[], value: T, change: (v: T) => void): HTMLElement {
  const id = `pz-l${++uid}`;
  const group = h('div', { class: 'pz-seg', attrs: { role: 'radiogroup', 'aria-labelledby': id } });
  const note = h('p', { class: 'pz-hint' });
  const paint = (v: T): void => {
    options.forEach((o, i) => group.children[i].setAttribute('aria-checked', String(o.value === v)));
    note.textContent = options.find((o) => o.value === v)?.note ?? '';
    note.hidden = !note.textContent;
  };
  for (const o of options) {
    group.append(h('button', {
      type: 'button', key: `${key}.${o.value}`, disabled: o.disabled, attrs: { role: 'radio' }, on: { click: () => { paint(o.value); change(o.value); } },
    }, o.label));
  }
  paint(value);
  return h('div', { class: 'pz-field' }, h('span', { class: 'pz-label', id }, label), h('div', null, group, note));
}

export function toggle(label: string, key: string, value: boolean, words: readonly [string, string], change: (v: boolean) => void, hint?: string): HTMLElement {
  let v = value;
  const id = `pz-l${++uid}`;
  const word = h('span', null, words[v ? 1 : 0]);
  const b = h('button', { type: 'button', class: 'pz-switch', key, attrs: { role: 'switch', 'aria-checked': String(v), 'aria-labelledby': id } }, h('i', null), word);
  b.addEventListener('click', () => { v = !v; b.setAttribute('aria-checked', String(v)); word.textContent = words[v ? 1 : 0]; change(v); });
  return h('div', { class: 'pz-field' }, h('span', { class: 'pz-label', id }, label), h('div', null, b, hint ? h('p', { class: 'pz-hint' }, hint) : null));
}

export function slider(label: string, key: string, value: number, min: number, max: number, step: number, show: (v: number) => string, change: (v: number) => void): HTMLElement {
  const id = `pz-l${++uid}`;
  const out = h('output', null, show(value));
  const input = h('input', { type: 'range', key, attrs: { min: String(min), max: String(max), step: String(step), 'aria-labelledby': id } });
  input.value = String(value); input.setAttribute('aria-valuetext', show(value));
  const fill = (): void => { input.style.setProperty('--v', `${((Number(input.value) - min) / (max - min)) * 100}%`); };
  fill();
  input.addEventListener('input', () => {
    const v = Number(input.value); out.textContent = show(v); input.setAttribute('aria-valuetext', show(v)); fill(); change(v);
  });
  return h('div', { class: 'pz-field' }, h('span', { class: 'pz-label', id }, label), h('div', { class: 'pz-range' }, input, out));
}
