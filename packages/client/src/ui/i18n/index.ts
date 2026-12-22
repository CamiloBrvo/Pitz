/** Textes de l'interface. Aucun texte visible ne doit exister hors de fr.json et en.json. */
import en from './en.json' with { type: 'json' };
import fr from './fr.json' with { type: 'json' };

export type Lang = 'fr' | 'en';
export type Key = keyof typeof fr;

const TABLES: Record<Lang, Record<Key, string>> = { fr, en };
let lang: Lang = 'fr';

export const getLang = (): Lang => lang;
export function setLang(l: Lang): void { lang = l; }
export const hasKey = (k: string): k is Key => k in fr;

/** `{nom}` dans le texte est remplacé par vars.nom. */
export function t(key: Key, vars?: Readonly<Record<string, string | number>>): string {
  const s = TABLES[lang][key];
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : s;
}
