/** Fin de match : la joie ou la peine d'abord, le roi, le coéquipier, puis le respect. Le dernier plan reste derrière l'écran de fin. */
import type { Scene, Shot } from './director.ts';
import { around, pair, people, rail } from './moves.ts';
import { EAST, NORTH, SOUTH, WEST, type Mark, type Set } from './set.ts';

/** En ligne, secondes avant l'écran de fin : le temps de voir le dernier point. */
const EARLY = 0.9;

export function endingScene(s: Set, won: boolean, brief: boolean, end: (skipped: boolean) => void, me: number, early: (() => void) | null): Scene {
  const h = s.heads; const p = s.p; const n = s.duel ? 1 : 2; const team = Math.floor(me / n); const rivals = (1 - team) * n; const mate = s.duel ? -1 : team * n + 1 - (me % n); const foe = rivals; const ally = s.duel ? -1 : rivals + 1; const copan = s.venue === 'copan'; const shots: Shot[] = [];
  /** Places dans l'ordre : le joueur local, son coéquipier, l'adversaire, son coéquipier. En ligne, le joueur local n'est pas toujours le premier. */
  const order = s.duel ? [me, foe] : [me, mate, foe, ally]; const marks = (list: readonly Mark[]): void => { list.forEach((k, i) => { p.place(order[i], k[0], k[1], k[2]); }); };
  /** Un point devant le joueur, à gauche de l'objectif : l'écran de fin garde son visage. */
  const front = { x: -0.6, y: 1.4, z: 9 };
  const kingLook = { x: s.king.x, y: s.king.y, z: s.king.z };
  /** Place finale : le joueur à droite du cadre, l'adversaire face à lui, le soleil et les gradins derrière eux. */
  const settle = (): void => {
    s.free(); marks(s.duel ? [[0.6, 3, WEST - 0.35], [-0.6, 2.9, EAST + 0.35]] : [[0.6, 3, WEST - 0.35], [2.2, 0.7, SOUTH + 0.4], [-0.6, 2.9, EAST + 0.35], [-1.5, 0.0, SOUTH - 0.4]]);
    p.look(0, 1.45, 3); s.act(me, 'respect', { partner: foe }); s.act(foe, 'respect', { partner: me });
    if (mate >= 0) s.act(mate, won ? 'stand-proud' : 'hands-on-knees', { loop: true }); if (ally >= 0) s.act(ally, won ? 'dejected' : 'stand-proud', { loop: true });
  };
  if (!brief) {
    // En ligne : un seul plan de joie ou de peine, le joueur à droite, car l'écran de fin arrive par-dessus.
    const only = early !== null;
    if (won) {
      shots.push({ time: 2.3, start: () => {
        s.free(); marks(s.duel ? [[0, 1.5, SOUTH], [-1.2, -4, SOUTH - 0.3]] : [[0, 1.5, SOUTH], [-1.35, -0.1, SOUTH - 0.2], [1.9, -4.2, SOUTH + 0.3], [-2.4, -5.5, SOUTH - 0.3]]); p.look(0, 2.2, 12);
        s.act(me, 'cheer-arms', { loop: true, speed: 0.8 }); if (mate >= 0) s.act(mate, 'cheer-jump', { loop: true }); if (foe >= 0) s.act(foe, 'dejected', { loop: true }); if (ally >= 0) s.act(ally, 'hands-on-knees', { loop: true }); s.cheer(1.5);
      }, move: around(h[me], { yaw: SOUTH, dist: [2.6, 3.2], az: [26, -8], up: [-0.8, -0.55], aim: only ? [-0.3, -0.38] : [0.02, 0.08], shift: only ? 0.36 : 0, fov: 42, blur: 0.5, exposure: s.facing }) });
      if (copan && !only) shots.push({ time: 1.7, start: () => { s.cheer(1.2); s.sound('trumpets'); }, move: rail([[4.5, 4.1, 0.25], [5.0, 4.3, 0.12]], [[s.king.x, s.king.y + 0.16, 0]], { fov: [38, 32], blur: 0.7, exposure: s.dawn ? 2.3 : 1.3 }) });
      if (copan && !only) shots.push({ time: 1.3, start: () => { s.cheer(1.5, -20); }, move: people(s.facing) });
      if (mate >= 0 && !only) shots.push({ time: 2.3, start: () => {
        s.free(); p.place(me, 0, 1.2, SOUTH); p.place(mate, 0, 1.86, NORTH); s.act(me, 'embrace', { partner: mate }); s.act(mate, 'embrace', { partner: me }); s.cheer(1.2);
      }, move: around(h[me], { yaw: SOUTH, dist: [2.6, 2.1], az: [-46, -30], up: [-0.14, -0.02], aim: -0.15, shift: 0.06, fov: 38, blur: 0.6, exposure: s.facing }) });
    } else {
      shots.push({ time: 2.4, start: () => {
        s.free(); marks(s.duel ? [[0.3, 4, SOUTH + 0.3], [-1.2, -2.5, SOUTH]] : [[0.3, 4, SOUTH + 0.3], [2.1, 6.2, SOUTH], [-1.7, -2.5, SOUTH + 0.2], [-0.4, -3.2, SOUTH]]); p.look(0.2, 0.2, 5.4);
        s.act(me, 'hands-on-knees', { loop: true }); if (mate >= 0) s.act(mate, 'dejected', { loop: true }); s.act(foe, 'cheer-arms', { loop: true }); if (ally >= 0) s.act(ally, 'cheer-jump', { loop: true }); s.cheer(1.1);
      }, move: around(h[me], { yaw: SOUTH, dist: [1.9, 1.6], az: [16, 30], up: [-0.72, -0.62], aim: [-0.08, -0.04], shift: 0.26, fov: 38, blur: 1, exposure: s.dawn ? 1.75 : 1.1 }) });
      // Le roi salue les vainqueurs : la fête est à eux.
      if (!only) shots.push({ time: 1.7, start: () => { s.free(); p.place(foe, -0.4, 0.75, EAST); if (ally >= 0) p.place(ally, -0.6, -0.65, EAST); p.place(me, -2.3, -4.6, SOUTH); s.act(me, 'dejected', { loop: true }); if (mate >= 0) { p.place(mate, -0.9, -6.2, SOUTH + 0.3); s.act(mate, 'hands-on-knees', { loop: true }); } p.look(kingLook.x, kingLook.y, kingLook.z); s.act(foe, 'cheer-chest', { lookAt: kingLook }); if (ally >= 0) s.act(ally, 'cheer-arms', { lookAt: kingLook }); }, move: copan ? rail([[1.7, 0.62, 2.9], [1.5, 0.72, 2.6]], [[-0.5, 1.3, -0.1], [-0.5, 1.35, 0]], { fov: [46, 44], blur: 0.4, focus: 2.9, exposure: s.facing }) : around(h[foe], { dist: [3, 2.6], az: [28, 12], up: -0.5, fov: 40, blur: 0.7 }) });
      if (mate >= 0 && !only) shots.push({ time: 2.3, preroll: 1.6, start: () => { s.free(); p.place(me, 0.3, 4, SOUTH + 0.2); p.place(mate, -0.42, 3.85, SOUTH - 0.5); p.look(0, 0.9, 5.8); s.act(me, 'dejected', { loop: true }); s.act(mate, 'console', { partner: me }); }, move: pair(h[me], h[mate], { dist: [2.5, 2.1], az: [70, 86], up: [-0.3, -0.18], aim: -0.18, fov: 36, blur: 0.7, exposure: s.facing }) });
    }
  }
  shots.push({ time: brief ? 2.6 : 2.4, enter: 0, start: settle, move: around(h[me], { yaw: SOUTH, dist: [3.1, 2.9], az: [-14, -6], up: [-0.4, -0.32], aim: -0.46, shift: 0.42, fov: 38, blur: 0.5, drift: 1, exposure: s.facing }) });
  // Derrière l'écran de fin, plus personne ne se fige : chacun reprend son souffle.
  const rest = shots.reduce((n, o) => n + o.time, 0) + 1.1;
  return { kind: won ? 'victory' : 'defeat', hold: true, shots, end, cues: [{ at: 0, run: () => { s.show({}); } }, ...(early ? [{ at: EARLY, run: early }] : []), { at: rest, run: () => { s.act(me, won ? 'breathe' : 'at-ease', { loop: true, yaw: SOUTH + 0.45, lookAt: front }); s.act(foe, 'at-ease', { loop: true, lookAt: h[me] }); } }] };
}
