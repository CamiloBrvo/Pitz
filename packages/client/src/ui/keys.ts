/** Noms lisibles des touches, selon la vraie disposition du clavier (AZERTY compris). */
import type { ActionName, Settings } from '../app/contracts.ts';
import { hasKey, t } from './i18n/index.ts';

const STORE = 'pitz.layout';
const AZERTY: Record<string, string> = { KeyQ: 'A', KeyA: 'Q', KeyW: 'Z', KeyZ: 'W', Semicolon: 'M', KeyM: ',' };
const learned = new Map<string, string>();
let onLearn: (() => void) | null = null;

interface KeyboardApi { getLayoutMap(): Promise<ReadonlyMap<string, string>> }

/** Lit la disposition quand le navigateur la donne, sinon l'apprend au fil des frappes. */
export function initKeyLabels(changed: () => void): void {
  onLearn = changed;
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, string>;
    for (const k in saved) if (typeof saved[k] === 'string') learned.set(k, saved[k]);
  } catch { /* stockage indisponible */ }
  const api = (navigator as Navigator & { keyboard?: KeyboardApi }).keyboard;
  api?.getLayoutMap?.().then((map) => {
    for (const [code, key] of map) learned.set(code, key.toUpperCase());
    changed();
  }).catch(() => { /* refusé dans une iframe : on apprend au clavier */ });
  window.addEventListener('keydown', (e) => learnKey(e), true);
}

export function learnKey(e: KeyboardEvent): void {
  if (e.key.length !== 1 || e.key === ' ' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
  const k = e.key.toUpperCase();
  if (learned.get(e.code) === k) return;
  learned.set(e.code, k);
  try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(learned))); } catch { /* rien */ }
  onLearn?.();
}

export function keyLabel(code: string): string {
  const named = `key.${code}`;
  if (hasKey(named)) return t(named);
  const k = learned.get(code);
  if (k) return k;
  if (/^fr(-FR|-BE)?$/.test(navigator.language) && AZERTY[code]) return AZERTY[code];
  return code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}

export const actionLabel = (s: Settings, a: ActionName): string => (s.keys[a].length ? keyLabel(s.keys[a][0]) : '?');
/** « ZQSD » ou « WASD » si les touches sont des lettres, sinon les quatre noms séparés. */
export function moveLabel(s: Settings): string {
  const l = (['up', 'left', 'down', 'right'] as const).map((a) => actionLabel(s, a));
  return l.every((x) => x.length === 1) ? l.join('') : l.join(' ');
}
