/** Plans brefs pendant le match, toujours dans la pause qui suit un point. */
import { MACAWS } from '@pitz/game-core';
import type { ClipName } from '../app/contracts.ts';
import type { Scene } from './director.ts';
import { around, people, rail, type Subject } from './moves.ts';
import type { Set } from './set.ts';
import { say } from './texts.ts';

const CHEERS: readonly ClipName[] = ['cheer-arms', 'cheer-chest', 'cheer-jump', 'cheer-kneel'];
/** Durée, en secondes, de l'approche de la balle rejouée avant le choc sur un ara (jeu local). */
export const REPLAY = 0.7;
let turn = 0;
const near = (d: number): number => Math.max(-1, Math.min(1, d));

export function pointScene(s: Set, hero: number, time: number, last: { rival: number; golden: boolean } | null, end: (k: boolean) => void): Scene {
  const h = s.heads; turn++; const side = turn % 2 ? 1 : -1; const cut = last ? time * 0.5 : time;
  // Trois regards à tour de rôle : en pied et de bas, de trois quarts serré, large avec les gradins derrière.
  // Toujours à droite du bandeau « Point ! », qui occupe le haut du centre.
  const style = turn % 3; const lit = s.dawn ? (hero >= h.length / 2 ? 1.4 : 1) : s.facing > 1 ? 1.4 : 1;
  const celebrate = around(h[hero], style === 1 ? { dist: [2.9, 2.45], az: [34 * side, 20 * side], up: [-0.45, -0.32], aim: [-0.2, -0.12], shift: 0.5, fov: 40, blur: 0.8, exposure: lit, crew: h }
    : style === 2 ? { dist: [2.2, 1.8], az: [-12 * side, -28 * side], up: [-0.12, -0.05], aim: [-0.1, -0.06], shift: 0.62, fov: 42, blur: 1, exposure: lit, crew: h }
      : { dist: [3.3, 3.7], az: [48 * side, 30 * side], up: [-0.95, -0.8], aim: [-0.3, -0.22], shift: 0.7, fov: 44, blur: 0.5, exposure: lit, crew: h });
  // Une fois sur trois, à Copán, la fin du plan va au public debout (au village, la tribune est trop clairsemée) ; jamais pour un point adverse, où il soupire.
  const stands = !last && s.venue === 'copan' && style === 0 && hero < h.length / 2 && time > 1.6 ? 0.75 : 0;
  s.act(hero, last ? 'cheer-chest' : CHEERS[turn % CHEERS.length]); if (last) s.act(last.rival, 'stand-proud', { loop: true });
  return {
    kind: 'point', end, cues: [{ at: 0, run: () => { s.show({}); } }, ...(last ? [{ at: cut, run: () => { s.show({ title: say(last.golden ? 'match.golden' : 'match.point') }); s.sound('drum'); s.hush(true); } }] : [])],
    shots: [{ time: cut - stands, move: celebrate }, ...(stands ? [{ time: stands, move: people(s.facing) }] : []),
      // Balle de match : celui qui n'a plus droit à l'erreur.
      ...(last ? [{ time: time - cut, move: around(h[last.rival], { dist: [1.7, 1.5], az: [-24 * side, -18 * side], up: -0.05, aim: -0.12, shift: 0.3, fov: 32, blur: 1, exposure: s.dawn && last.rival >= h.length / 2 ? 1.5 : 1, crew: h }) }] : [])],
  };
}

/** Tête d'ara touchée : gros plan sur la pierre, puis sur le joueur. `slow` : le premier plan est ralenti. */
export function macawScene(s: Set, hero: number, index: number, ball: Subject, slow: boolean, pause: number, end: (k: boolean) => void): Scene {
  const h = s.heads; const m = MACAWS[index]; const sx = Math.sign(m.x); const zs = m.z > 0 ? -1 : 1; const first = slow ? 1.75 : pause * 0.42; const aim: Subject = { x: m.x, y: m.y, z: m.z, yaw: 0 };
  // De profil : l'œil et le bec d'un côté, la balle qui arrive de l'allée de l'autre.
  const beak: Subject = { x: m.x - sx * 0.42, y: m.y + 0.04, z: m.z, yaw: 0 };
  const track = rail([[m.x - sx * 1.5, m.y + 0.3, m.z + zs * 3.0], [m.x - sx * 1.05, m.y + 0.16, m.z + zs * 2.3]], beak, { fov: [38, 33], blur: 0.9, exposure: s.dawn ? (sx > 0 ? 2.1 : 1.3) : 1 });
  s.act(hero, 'point-at-macaw', { lookAt: aim });
  return {
    kind: 'macaw', end,
    cues: [{ at: 0, run: () => { s.show({}); } }, { at: slow ? REPLAY : 0.02, run: () => { s.show({ title: say('macaw'), subtitle: say('macaw.sub') }); s.cheer(1.6, -20); } }, { at: first, run: () => { s.show({}); } }, { at: first + (slow ? 0.85 : 0.1), run: () => { s.act(hero, 'cheer-jump'); } }],
    shots: [
      // Le regard penche un peu vers la balle qui repart, sans quitter la pierre.
      { time: first, ease: 'out', move: (v, u, t) => { track(v, u, t); const k = 0.1; v.tx += near(ball.x - m.x) * k; v.ty += near(ball.y - m.y) * k; v.tz += near(ball.z - m.z) * k; } },
      ...(slow && s.venue === 'copan' ? [{ time: 0.95, move: people(s.facing) }] : []),
      { time: (slow ? (s.venue === 'copan' ? 1.35 : 2.3) : pause * 0.58), move: around(h[hero], { dist: [2.7, 2.5], az: [-26, 12], up: [-0.7, -0.45], aim: [-0.02, -0.05], shift: 0.6, fov: 42, blur: 0.6, exposure: !s.dawn && s.facing > 1 ? 1.4 : 1, crew: h }) },
    ],
  };
}
