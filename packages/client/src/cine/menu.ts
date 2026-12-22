/** Décor du menu : un joueur tient la balle au premier plan à droite ; l'allée, floue, reste vivante derrière lui. */
import { around } from './moves.ts';
import { NORTH, setMarks, type SceneMaker } from './set.ts';

export const menuScene: SceneMaker = (s, end) => ({
  kind: 'opening', hold: true, skippable: false, end,
  shots: [{
    time: 14, ease: 'out', sway: 1.6, enter: 0, fadeIn: 0.7,
    start: () => {
setMarks(s.p, [[-1.5, 4, NORTH + 0.5], [1.5, 10.5, NORTH - 0.5], [-1.0, 14, NORTH + 0.6], [0.9, 15.4, NORTH - 0.2]]);
      s.free(); s.p.give(0); s.p.look(0.4, 1.62, -6); s.act(1, 'stretch', { loop: true }); s.act(2, 'tie-belt', { loop: true }); s.act(3, 'stand-proud', { loop: true });
    },
    move: around(s.heads[0], { dist: [2.0, 1.8], az: [52, 40], up: [-0.1, -0.04], aim: [-0.24, -0.21], shift: 0.46, fov: 34, blur: 1, drift: 1 }),
  }],
});
