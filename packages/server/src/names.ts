/** Pseudos : longueur, caractères, et une petite liste de mots refusés (FR/EN). */
const ANYWHERE = [
  'encule', 'connard', 'connasse', 'salope', 'putain', 'bougnoul', 'youpin', 'tapette',
  'pedophile', 'hitler', 'fuck', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'asshole',
];
/** Refusés aussi partout, sauf dans les mots courants décrits à côté : Monique, Montenegro, Nazim… */
const EXCEPT: readonly (readonly [string, RegExp])[] = [
  // « nique » en fin de mot après une syllabe, sauf un pronom ou une insulte collée : jenique, tamerenique.
  ['nique', /^(?!(?:je|jte|jveux|te|on|ta|la|tu|il|elle|nous|vous|va)nique)(?!.*(?:mere|race|nique.*nique))(?=.*[aeiouy].*nique)\p{L}+nique(?:s|tte)?$/u],
  ['negro', /^(?:montenegro|negroni)s?$/], ['negre', /^negre(?:sco|l|t|tte)$/],
  ['nazi', /^(?:nazi(?:a|f|fa|h|ha|k|m|ma|r|ra)|ignazi[ao])$/], ['cunt', /^scunthorpe$/], ['rapist', /therapiste?s?$/],
];
/** Le mot, ses lettres pouvant être réparties sur plusieurs morceaux séparés par « | ». */
const SPLIT = EXCEPT.map(([w, fair]) => ({ find: new RegExp([...w].join('\\|?'), 'gu'), fair }));
const WHOLE = ['pute', 'putes', 'pd', 'pede', 'con', 'cons', 'conne', 'cul', 'bite', 'viol', 'fdp', 'ntm', 'tg', 'ss', 'kkk', 'fag', 'rape', 'dick', 'cock', 'shit', 'slut'];
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

const leet = (s: string): string => s.replace(/[013457]/g, (c) => LEET[c]);
const DIGITS = /^\p{N}+$/u;

/** Mot de EXCEPT présent dans un morceau, ou épelé sur plusieurs. « Ana Zidane » n'est qu'une rencontre de deux noms. */
function hidden(parts: readonly string[]): boolean {
  return SPLIT.some(({ find, fair }) => {
    // Les chiffres de la fin ne comptent pas pour reconnaître un mot courant : Monique75.
    const kept = parts.map((p) => (fair.test(leet(p.replace(/\p{N}+$/u, ''))) ? '#' : leet(p)));
    const line = `|${kept.join('|')}|`.replace(/(\p{L})(?:\|?\1){2,}/gu, '$1');
    for (const m of line.matchAll(find)) {
      const cuts = m[0].split('|').length - 1;
      if (cuts !== 1 || line[m.index - 1] === '|' || line[m.index + m[0].length] === '|') return true;
    }
    return false;
  });
}

export const DEFAULT_NAME = 'Joueur';

/** Pseudo nettoyé, ou null s'il est refusé. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (name === '') return DEFAULT_NAME;
  if ([...name].length > 16 || !/^[\p{L}\p{M}\p{N} _.'-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  // Pas plus de deux signes combinés d'affilée.
  if (/\p{M}{3}/u.test(name)) return null;
  const plain = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const parts = plain.split(/[^\p{L}\p{N}]+/u).filter((p) => p !== '');
  // Un nombre reste un nombre (« Joueur 55 »), sauf s'il sert à épeler un mot avec ses voisins (« c 0 n »).
  if (parts.every((p) => DIGITS.test(p))) return name;
  const words = parts.map((p) => (DIGITS.test(p) ? p : leet(p)));
  const joined = leet(parts.join('')).replace(/(.)\1{2,}/gu, '$1');
  if (ANYWHERE.some((w) => joined.includes(w)) || hidden(parts)) return null;
  if (words.some((w) => WHOLE.includes(w)) || WHOLE.includes(joined)) return null;
  return name;
}
