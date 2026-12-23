/**
 * Ouverture : la vallée, la cité, les tambours, le peuple, le roi, puis le jeu et ses règles, jouées par le vrai moteur
 * au moment où le texte les énonce. Large, moyen et détail alternent ; deux plans voisins ne se ressemblent jamais.
 */
import { MACAWS, slopeHeight } from '@pitz/game-core';
import type { Cue, Move, Scene, Shot } from './director.ts';
import { pair, people, rail, type Lens, type P3, type Subject } from './moves.ts';
import { HIPS, MACAW, PASS, POINT, SLOPE, type Play } from './plays.ts';
import { NORTH, SOUTH, setMarks, type Set } from './set.ts';
import { say } from './texts.ts';

/** Plan sur pied qui accompagne la balle : le point visé glisse vers elle, `k` de 0 (fixe) à 1 (collé). */
function follow(eye: readonly P3[], aim: readonly P3[], ball: Subject, k: number, l: Lens): Move {
  const base = rail(eye, aim, l); let last = 0; let ox = 0; let oy = 0; let oz = 0;
  return (v, u, t) => {
    base(v, u, t); const dt = t < last ? 1 : t - last; last = t; const e = 1 - Math.exp(-7 * dt); const clamp = (n: number, m: number): number => Math.max(-m, Math.min(m, n));
    ox += (clamp((ball.x - v.tx) * k, 1.6) - ox) * e; oy += (clamp((ball.y - v.ty) * k, 0.7) - oy) * e; oz += (clamp((ball.z - v.tz) * k, 1.6) - oz) * e; v.tx += ox; v.ty += oy; v.tz += oz;
  };
}

export function openingScene(s: Set, arrive: (on: boolean) => void, end: (k: boolean) => void): Scene {
  const h = s.heads; const p = s.p; const shots: Shot[] = []; const cues: Cue[] = []; let at = 0;
  const text = (t: number, subtitle?: string, title?: string): void => { cues.push({ at: t, run: () => { s.show({ title, subtitle }); } }); };
  const shot = (o: Shot, ...add: (readonly [number, () => void])[]): void => { shots.push(o); for (const [t, run] of add) cues.push({ at: at + t, run }); at += o.time; };
  /** Échange joué ; `slow` : moments, en secondes de plan, où le temps change de vitesse. */
  const rule = (play: Play, time: number, preroll: number, move: Move, slow: readonly (readonly [number, number])[], ...add: (readonly [number, () => void])[]): void => {
    shot({ time, preroll, start: () => { s.free(); p.play(play); }, move, sway: 0.7 }, ...slow.map(([t, rate]) => [t, (): void => { p.rate = rate; }] as const), ...add);
  };

  // --- La cité ---
  text(1.1, say('open.place.sub'), say('open.place'));
  shot({ time: 4.6, fadeIn: 1.6, start: () => { p.give(-1); setMarks(p, [[-1.5, 12, NORTH], [1.5, 12.5, NORTH], [-1.5, -11, SOUTH], [1.5, -11.5, SOUTH]]); p.ball.y = -5; s.act(0, 'warm-up', { loop: true }); s.act(1, 'stretch', { loop: true }); s.act(2, 'warm-up', { loop: true }); },
    move: rail([[1.6, 12.0, 42], [0, 11.4, 37]], [[-5, 23, -60], [-1, 9, -60]], { fov: [39, 42] }), sway: 0.5 }, [0, () => { s.sound('wind'); }]);
  text(at + 0.4, say('open.past'));
  shot({ time: 3.8, move: rail([[-6.4, 9.2, -26], [-3.6, 8.4, -24]], [[13, 8.6, 40], [10.5, 7.8, 40]], { fov: [36, 34], blur: 0.15, focus: 60 }), sway: 0.5 }, [3.2, () => { s.ask('joy', { zone: { x: -3.4, z: 22.4, r: 3.5 }, time: 6 }); }]);
  const d = s.drummer;
  shot({ time: 2.4, move: rail([[d.x + 1.25, d.y + 0.05, d.z - 1.75], [d.x + 0.95, d.y - 0.08, d.z - 1.5]], [[d.x, d.y - 0.42, d.z - 0.1], [d.x, d.y - 0.32, d.z - 0.1]], { fov: [38, 34], blur: 0.7 }) }, [0, () => { s.sound('drum'); }], [1.2, () => { s.sound('drum'); }]);
  text(at + 0.4, say('open.stairs'));
  shot({ time: 3.6, start: () => { arrive(true); }, move: rail([[0.5, 1.75, -46.5], [0.1, 1.95, -44]], [[0, 1.9, -36], [0, 2.6, -30]], { fov: [42, 38], blur: 0.5, focus: [4, 6] }) });
  text(at, undefined); text(at + 0.4, say('open.king.sub'), say('open.king'));
  shot({ time: 3.4, start: () => { arrive(false); }, move: rail([[4.8, 4.65, 1.2], [5.6, 4.9, 0.3]], [[s.king.x, s.king.y + 0.05, -1.35], [s.king.x, s.king.y, -1.2]], { fov: [32, 27], blur: 0.6, exposure: 2.3 }) }, [0, () => { s.sound('trumpets'); }], [3.2, () => { s.show({}); }]);

  // --- Le jeu ---
  const eyes = { x: -0.2, y: 1, z: 6 };
  text(at + 0.3, say('open.ball'));
  shot({ time: 2.9, preroll: 1.2, start: () => { s.free(); setMarks(p, [[-0.2, 7, NORTH + 0.15], [1.7, 10, NORTH - 0.3], [-1.7, -9, SOUTH], [1.5, -10, SOUTH]]); p.give(0); s.act(0, 'ball-hands', { loop: true, lookAt: eyes }); s.act(1, 'warm-up', { loop: true }); },
    move: rail([[0.65, 0.85, 5.35], [0.35, 0.95, 5.6]], p.ball, { fov: [30, 26], blur: 0.8 }) });

  text(at + 0.1, say('open.hip'));
  rule(HIPS, 3.5, 0.35, follow([[1.75, 0.8, 4.35], [1.55, 0.92, 4.75]], [[0.15, 0.98, 6.1], [0.12, 1.0, 6.05]], p.ball, 0.07, { fov: [50, 42], blur: 0.35, focus: 2 }), [[0.7, 0.35], [0.82, 0.2], [1.75, 0.5], [2.1, 1]]);
  text(at + 0.1, say('open.slope'));
  rule(SLOPE, 3.5, 0.3, follow([[-0.3, 1.45, 4.5], [0.1, 1.3, 5.0]], [[3.4, 1.15, 5.5], [2.7, 1.0, 7.0]], p.ball, 0.2, { fov: [54, 46], blur: 0.2, focus: [5, 3.6], exposure: 1.35 }), [[1.85, 0.55], [2.6, 1]]);
  text(at + 0.1, say('open.touches'));
  rule(PASS, 3.6, 0.55, follow([[2.4, 1.2, 2.5], [2.0, 1.3, 1.6]], [[0.2, 1.1, 6.2], [-1.3, 1.0, 4.6]], p.ball, 0.18, { fov: [50, 47], blur: 0.15, focus: 5.5 }), [[1.9, 0.6], [2.7, 1]]);
  text(at + 0.1, say('open.point'));
  rule(POINT, 3.0, 0.5, follow([[3.0, 0.75, -5.2], [2.7, 0.6, -5.9]], [[0.4, 0.8, -7.8], [0.2, 0.5, -8.7]], p.ball, 0.35, { fov: [50, 46], blur: 0.2, focus: 3.6, exposure: 1.35 }), [[1.35, 0.45], [2.1, 0.8]], [1.6, () => { s.ask('joy', { power: 1.2, time: 3, z: -20 }); }]);
  shot({ time: 1.6, move: people(s.dawn) }, [0, () => { s.show({}); s.sound('cheer'); }]);

  const m = MACAWS[4]; const beak: P3 = [m.x - 0.42, m.y + 0.04, m.z];
  text(at + 0.1, say('open.macaw'));
  rule(MACAW, 2.5, 0.3, follow([[-3.0, 0.85, 3.5], [-2.8, 0.95, 3.7]], [[-1.15, 1.05, 5.7], [-0.95, 1.1, 5.5]], p.ball, 0.08, { fov: [50, 45], blur: 0.3, focus: 2.6 }), [[0.75, 0.4], [1.3, 0.25], [1.9, 0.55]]);
  shot({ time: 2.6, ease: 'out', move: rail([[m.x - 1.7, Math.max(m.y + 0.3, slopeHeight(m.x - 1.5) + 0.5), m.z + 3.0], [m.x - 1.15, m.y + 0.2, m.z + 2.3]], [beak], { fov: [38, 33], blur: 0.7, exposure: s.dawn ? 2.1 : 1 }) }, [0, () => { p.rate = 0.45; }], [1.3, () => { p.rate = 0.25; s.ask('awe', { power: 1.5, time: 4 }); }]);

  // --- Le titre ---
  shot({ time: 5, fadeOut: 0.8, start: () => { s.free(); s.hush(true); setMarks(p, [[0, 0.65, NORTH], [1.6, 2, NORTH - 0.2], [0, -0.65, SOUTH], [1.5, -2, SOUTH + 0.2]]); p.look(0, 1.5, 0); for (const i of [0, 2]) { s.act(i, 'stand-proud'); s.act(i, 'stare-down', { lookAt: h[2 - i] }); } },
    move: pair(h[0], h[2], { dist: [2.4, 3.4], az: [84, 92], up: [-0.1, -0.15], aim: [-0.1, 0.12], fov: 36, blur: 0.7 }) }, [0, () => { s.show({}); s.sound('drum'); }], [0.9, () => { s.show({ title: say('open.title'), subtitle: say('open.title.sub') }); }]);
  cues.sort((a, b) => a.at - b.at);
  return { kind: 'opening', skippable: true, shots, cues, end: (k) => { arrive(false); s.free(); s.hush(false); end(k); } };
}
