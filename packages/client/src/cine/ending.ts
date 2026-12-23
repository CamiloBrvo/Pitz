/** Fin de match : la joie ou la peine d'abord, le roi, le coéquipier, puis le respect. Le dernier plan reste derrière l'écran de fin. */
import type { Scene, Shot } from './director.ts';
import { around, pair, people, rail } from './moves.ts';
import { EAST, NORTH, SOUTH, WEST, setMarks, type Set } from './set.ts';

export function endingScene(s: Set, won: boolean, brief: boolean, end: (skipped: boolean) => void): Scene {
  const h = s.heads; const p = s.p; const mate = s.duel ? -1 : 1; const foe = s.duel ? 1 : 2; const ally = s.duel ? -1 : 3; const copan = s.venue === 'copan'; const shots: Shot[] = [];
  const kingLook = { x: s.king.x, y: s.king.y, z: s.king.z };
  /** Place finale : le joueur à droite du cadre, l'adversaire face à lui, face au soleil du nord. */
  const settle = (): void => {
    s.free(); setMarks(p, s.duel ? [[-0.6, 3, EAST - 0.35], [0.6, 3.1, WEST + 0.35]] : [[-0.6, 3, EAST - 0.35], [-2.3, 5.4, NORTH + 0.5], [0.6, 3.1, WEST + 0.35], [1.7, 5.9, NORTH - 0.4]]);
    p.look(0, 1.45, 3); s.act(0, 'respect', { partner: foe }); s.act(foe, 'respect', { partner: 0 });
    if (mate > 0) s.act(mate, won ? 'stand-proud' : 'hands-on-knees', { loop: true }); if (ally > 0) s.act(ally, won ? 'dejected' : 'stand-proud', { loop: true });
  };
  if (!brief) {
    if (won) {
      shots.push({ time: 2.3, start: () => {
        s.free(); setMarks(p, s.duel ? [[0, 1.5, NORTH], [1.2, 7, SOUTH + 0.4]] : [[0, 1.5, NORTH], [1.5, 3.4, NORTH - 0.2], [-1.9, 7.5, SOUTH], [2.4, 8.5, SOUTH + 0.4]]); p.look(0, 2.2, -9);
        s.act(0, 'cheer-arms', { loop: true }); if (mate > 0) s.act(mate, 'cheer-jump', { loop: true }); if (foe > 0) s.act(foe, 'dejected', { loop: true }); if (ally > 0) s.act(ally, 'hands-on-knees', { loop: true }); s.cheer(1.5);
      }, move: around(h[0], { yaw: NORTH, dist: [2.6, 3.2], az: [26, -8], up: [-0.8, -0.55], aim: [0.02, 0.08], fov: 42, blur: 0.7 }) });
      if (copan) shots.push({ time: 1.7, start: () => { s.cheer(1.2); s.sound('trumpets'); }, move: rail([[5.5, 4.8, 1.0], [6.1, 4.95, 0.65]], s.king, { fov: [28, 23], blur: 0.7, exposure: s.dawn ? 2.3 : 1.3 }) });
      if (copan) shots.push({ time: 1.3, start: () => { s.cheer(1.5, -20); }, move: people(s.dawn) });
      if (mate > 0) shots.push({ time: 2.3, start: () => {
        s.free(); p.place(0, -0.32, 1.5, EAST); p.place(mate, 0.34, 1.5, WEST); s.act(0, 'embrace', { partner: mate }); s.act(mate, 'embrace', { partner: 0 }); s.cheer(1.2);
      }, move: around(h[0], { yaw: NORTH, dist: [2.7, 2.2], az: [-62, -38], up: [-0.3, -0.2], aim: -0.15, shift: 0.08, fov: 38, blur: 0.8 }) });
    } else {
      shots.push({ time: 2.4, start: () => {
        s.free(); setMarks(p, s.duel ? [[0.3, 4, SOUTH + 0.3], [-1.2, -2.5, SOUTH]] : [[0.3, 4, SOUTH + 0.3], [2.1, 6.2, SOUTH], [-1.7, -2.5, SOUTH + 0.2], [-0.4, -3.2, SOUTH]]); p.look(0.2, 0.2, 5.4);
        s.act(0, 'hands-on-knees', { loop: true }); if (mate > 0) s.act(mate, 'dejected', { loop: true }); s.act(foe, 'cheer-arms', { loop: true }); if (ally > 0) s.act(ally, 'cheer-jump', { loop: true }); s.cheer(1.1);
      }, move: around(h[0], { yaw: SOUTH, dist: [1.9, 1.6], az: [16, 30], up: [-0.72, -0.62], aim: [-0.08, -0.04], shift: 0.26, fov: 38, blur: 1, exposure: s.dawn ? 1.75 : 1.1 }) });
      // Le roi salue les vainqueurs : la fête est à eux.
      shots.push({ time: 1.7, start: () => { s.free(); p.place(foe, -0.4, -0.7, EAST); if (ally > 0) p.place(ally, -0.5, 0.6, EAST); p.place(0, -2.4, 9, NORTH); if (mate > 0) p.place(mate, 1.4, 9.6, NORTH); p.look(kingLook.x, kingLook.y, kingLook.z); s.act(foe, 'cheer-chest', { lookAt: kingLook }); if (ally > 0) s.act(ally, 'cheer-arms', { lookAt: kingLook }); }, move: copan ? rail([[-3.2, 1.0, 1.7], [-3.0, 1.15, 1.2]], [[2.4, 2.2, -0.2]], { fov: 46, blur: 0.4, focus: 3.2, exposure: s.dawn ? 1.5 : 1 }) : around(h[foe], { dist: [3, 2.6], az: [28, 12], up: -0.5, fov: 40, blur: 0.7 }) });
      if (mate > 0) shots.push({ time: 2.3, preroll: 1.6, start: () => { s.free(); p.place(0, -0.3, 4, NORTH + 0.2); p.place(mate, 0.42, 4.15, NORTH - 0.5); p.look(0, 0.9, 2.2); s.act(0, 'dejected', { loop: true }); s.act(mate, 'console', { partner: 0 }); }, move: pair(h[0], h[1], { dist: [2.5, 2.1], az: [70, 86], up: [-0.3, -0.18], aim: -0.18, fov: 36, blur: 1 }) });
    }
  }
  shots.push({ time: brief ? 2.6 : 2.4, enter: 0, start: settle, move: around(h[0], { yaw: NORTH, dist: [3.3, 3.1], az: [14, 6], up: [-0.3, -0.24], aim: -0.52, shift: 0.42, fov: 37, blur: 0.8, drift: 1 }) });
  // Derrière l'écran de fin, plus personne ne se fige : chacun reprend son souffle.
  const rest = shots.reduce((n, o) => n + o.time, 0) + 1.1;
  return { kind: won ? 'victory' : 'defeat', hold: true, shots, end, cues: [{ at: 0, run: () => { s.show({}); } }, { at: rest, run: () => { s.act(0, won ? 'breathe' : 'at-ease', { loop: true }); s.act(foe, 'at-ease', { loop: true }); } }] };
}
