/** Textes des cinématiques. Faits tirés de docs/HISTOIRE.md ; ce qui vient des règles du jeu est ROUGE et présenté comme tel dans « Histoire ». */
import { getLang } from '../ui/i18n/index.ts';

const T = {
  'open.place': ['Copán, 755', 'Copán, 755'],
  'open.place.sub': ['Une cité maya, dans l’actuel Honduras.', 'A Maya city, in what is now Honduras.'],
  'open.past': ['Dix-sept ans plus tôt, Quiriguá, une cité vassale, a capturé et tué son roi.', 'Seventeen years earlier, Quiriguá, a vassal city, captured and killed its king.'],
  'open.stairs': ['Cette année, le grand escalier est achevé. Copán relève la tête.', 'This year the great stairway is finished. Copán raises its head.'],
  'open.king': ['K’ahk’ Yipyaj Chan K’awiil', 'K’ahk’ Yipyaj Chan K’awiil'],
  'open.king.sub': ['Quinzième roi de Copán, depuis 749.', 'Fifteenth king of Copán, since 749.'],
  'open.ball': ['Une balle de caoutchouc plein. Trois kilos et demi.', 'A ball of solid rubber. Three and a half kilos.'],
  'open.hip': ['On la frappe à la hanche. Jamais avec la main, jamais avec le pied.', 'It is struck with the hip. Never with the hand, never with the foot.'],
  'open.slope': ['Les talus la renvoient. Au sol, un seul rebond dans ton camp.', 'The slopes send it back. On the ground, one bounce only on your side.'],
  'open.touches': ['Trois touches par équipe, jamais deux de suite par le même joueur.', 'Three touches per team, never two in a row by the same player.'],
  'open.point': ['Deux rebonds chez l’adversaire : un point.', 'Two bounces on the other side: one point.'],
  'open.macaw': ['Au centre ou en face, une tête d’ara touchée droit de la hanche : deux points.', 'In the middle or on the far side, a macaw head struck straight from the hip: two points.'],
  'open.title': ['Pitz', 'Pitz'],
  'open.title.sub': ['Les Seigneurs de Copán', 'Lords of Copán'],
  'role.you': ['Équipe rouge, camp du sud', 'Red team, southern side'],
  'role.mate': ['Ton coéquipier', 'Your teammate'],
  'role.foe': ['Équipe bleue, camp du nord', 'Blue team, northern side'],
  'role.foeMate': ['Équipe bleue', 'Blue team'],
  // Visages et parcours : docs/personnages/joueur.md. Des surnoms, comme pour les rivaux : aucun nom maya n'est inventé.
  'who.b': ['Le Trapu', 'The Stocky One'],
  'who.c': ['Le Benjamin', 'The Youngest'],
  'who.d': ['L’Ancien Champion', 'The Old Champion'],
  'match.point': ['Balle de match', 'Match point'],
  'match.golden': ['Point en or', 'Golden point'],
  'macaw': ['L’ara !', 'The macaw!'],
  'macaw.sub': ['Deux points', 'Two points'],
  'end.won': ['Victoire', 'Victory'],
  'end.lost': ['Défaite', 'Defeat'],
} as const satisfies Record<string, readonly [string, string]>;

export type CineKey = keyof typeof T;
/** Nom d'un joueur sur son carton : le sien s'il en a un, sinon le surnom de son personnage. */
export const person = (name: string | undefined, i: number, duel: boolean, rival: boolean): string => { const id = duel && i === 1 ? 2 : i; return id === 0 || (rival && id === 2) ? name ?? '' : say(id === 1 ? 'who.b' : id === 2 ? 'who.c' : 'who.d'); };
export const say = (k: CineKey): string => T[k][getLang() === 'fr' ? 0 : 1];
