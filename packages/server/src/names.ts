/** Pseudos : longueur, caractères, et une petite liste de mots refusés (FR/EN). */
const ANYWHERE = [
  'encule', 'connard', 'connasse', 'salope', 'putain', 'nique', 'negro', 'negre', 'bougnoul', 'youpin', 'tapette',
  'pedophile', 'hitler', 'nazi', 'fuck', 'nigger', 'nigga', 'faggot', 'bitch', 'cunt', 'whore', 'asshole', 'rapist',
];
const WHOLE = ['pute', 'putes', 'pd', 'pede', 'con', 'cons', 'conne', 'cul', 'bite', 'viol', 'fdp', 'ntm', 'tg', 'ss', 'kkk', 'fag', 'rape', 'dick', 'cock', 'shit', 'slut'];
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

export const DEFAULT_NAME = 'Joueur';

/** Pseudo nettoyé, ou null s'il est refusé. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (name === '') return DEFAULT_NAME;
  if ([...name].length > 16 || !/^[\p{L}\p{M}\p{N} _.'-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  // Pas plus de deux signes combinés d'affilée.
  if (/\p{M}{3}/u.test(name)) return null;
  const plain = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[013457]/g, (c) => LEET[c]);
  const words = plain.split(/[^\p{L}\p{N}]+/u);
  const joined = words.join('').replace(/(.)\1{2,}/gu, '$1');
  if (ANYWHERE.some((w) => joined.includes(w))) return null;
  if (words.some((w) => WHOLE.includes(w)) || WHOLE.includes(joined)) return null;
  return name;
}
