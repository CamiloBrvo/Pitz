/** Ouverture : la vallée à l'aube, la cité, la foule, le roi, la balle, les joueurs. */
import type { Scene } from './director.ts';
import { around, pair, rail } from './moves.ts';
import { NORTH, SOUTH, setMarks, type Set } from './set.ts';
import { say } from './texts.ts';

export function openingScene(s: Set, arrive: (on: boolean) => void, end: (skipped: boolean) => void): Scene {
  const h = s.heads; const p = s.p; const text = (at: number, subtitle?: string, title?: string) => ({ at, run: () => { s.show({ title, subtitle }); } });
  return {
    kind: 'opening', skippable: true, end: (k) => { arrive(false); s.free(); s.hush(false); end(k); },
    shots: [
      { time: 7, fadeIn: 2.2, start: () => { setMarks(p, [[-1.5, 12, NORTH], [1.5, 12.5, NORTH], [-1.5, -11, SOUTH], [1.5, -11.5, SOUTH]]); p.give(-1); p.ball.y = -5; }, move: rail([[2, 12.2, 43], [0, 11.5, 36]], [[-6, 26, -60], [-1, 8, -60]], { fov: [38, 42] }), sway: 0.5 },
      { time: 6.5, move: rail([[-7, 9.6, -27], [-3, 8.6, -24]], [[14, 9, 40], [10, 8, 40]], { fov: [36, 33], blur: 0.2, focus: 60 }), sway: 0.5 },
      { time: 6, start: () => { arrive(true); }, move: rail([[0.5, 1.75, -46.5], [0.1, 2.0, -43]], [[0, 1.9, -36], [0, 2.7, -30]], { fov: [42, 38], blur: 0.6, focus: [4, 6] }) },
      { time: 5, start: () => { arrive(false); }, move: rail([[4.8, 4.65, 1.2], [5.6, 4.9, 0.3]], [[s.king.x, s.king.y + 0.05, -1.35], [s.king.x, s.king.y, -1.2]], { fov: [32, 27], blur: 0.8, exposure: 2.3 }) },
      { time: 4.5, start: () => { setMarks(p, [[-0.2, 7, SOUTH], [1.3, 5.2, SOUTH], [-1.7, -9, SOUTH], [1.5, -10, SOUTH]]); p.give(0); p.look(-0.2, 1.05, 8); }, move: rail([[-0.75, 0.95, 8.55], [-0.45, 1.12, 8.3]], p.ball, { fov: [34, 28], blur: 1 }) },
      { time: 5, start: () => { p.give(-1); p.ball.y = -5; setMarks(p, [[-0.6, 9, NORTH], [0.7, 9.6, NORTH], [-0.7, -9, SOUTH], [0.7, -9.6, SOUTH]]); for (let i = 0; i < 4; i++) p.walk(i, i % 2 ? 0.7 : -0.6, i < 2 ? 2 : -2, 1.25); p.look(0, 1.4, 0); }, move: rail([[1.7, 0.6, 4.6], [1.5, 0.95, 2.0]], h[0], { fov: 36, blur: 0.8 }) },
      { time: 5, fadeOut: 0.8, start: () => { s.hush(true); setMarks(p, [[0, 0.65, NORTH], [1.6, 2, NORTH - 0.2], [0, -0.65, SOUTH], [1.5, -2, SOUTH + 0.2]]); p.look(0, 1.5, 0); for (const i of [0, 2]) { s.act(i, 'stand-proud'); s.act(i, 'stare-down', { lookAt: h[2 - i] }); } }, move: pair(h[0], h[2], { dist: [2.4, 3.4], az: [84, 92], up: [-0.1, -0.15], aim: [-0.1, 0.12], fov: 36, blur: 0.8 }) },
    ],
    cues: [
      { at: 0, run: () => { s.sound('wind'); s.show({}); } }, text(1.6, say('open.place.sub'), say('open.place')),
      text(7.3, say('open.past')), text(13.8, say('open.stairs')), { at: 19.5, run: () => { s.show({}); s.sound('trumpets'); } }, text(20.1, say('open.king.sub'), say('open.king')), { at: 24.1, run: () => { s.show({}); } },
      text(24.8, say('open.ball')), text(29.4, say('open.hip')), { at: 34, run: () => { s.show({}); s.sound('drum'); } }, text(34.9, say('open.title.sub'), say('open.title')),
    ],
  };
}
void around;
export type { Scene };
