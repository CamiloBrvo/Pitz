/**
 * Décor du menu, face au sud : le joueur au soleil à droite, l'allée, les escaliers, la forêt et le ciel derrière lui.
 * La gauche tombe dans l'ombre du bâtiment est : le texte s'y lit sans que l'image soit vide.
 */
import type { Move } from './director.ts';
import { rail } from './moves.ts';
import { NORTH, SOUTH, setMarks, type SceneMaker } from './set.ts';

/** Ce que regarde le joueur, en boucle : la balle, le terrain, la balle, puis nous. Secondes, puis point visé. */
const GAZE: readonly (readonly [number, number, number, number])[] = [[3.4, -1.45, 0.95, 3.3], [4.4, 3.2, 1.7, -5], [2.2, -1.45, 0.95, 3.3], [3.6, 0, 0, 0]];
const LOOP = GAZE.reduce((n, g) => n + g[0], 0);

export const menuScene = (fade: number): SceneMaker => (s, end) => {
  const eyes = { x: -1.45, y: 0.95, z: 3.3 }; let last = 0;
  const frame = rail([[-0.9, 1.2, 1.75], [-1.2, 1.32, 2.08]], [[-0.96, 1.56, 5.2], [-1.13, 1.5, 5.2]], { fov: [45, 47], blur: 0.45, focus: [2.2, 1.85] });
  const move: Move = (v, u, t) => {
    frame(v, u, t); v.x += Math.sin(t * 0.17) * 0.05; v.y += Math.sin(t * 0.23 + 1) * 0.02;
    const dt = Math.max(0, Math.min(0.1, t - last)); last = t; let k = (t + 1) % LOOP; let i = 0; while (k > GAZE[i][0]) k -= GAZE[i++][0];
    const g = GAZE[i]; const us = i === 3; const e = 1 - Math.exp(-4.5 * dt); eyes.x += ((us ? v.x : g[1]) - eyes.x) * e; eyes.y += ((us ? v.y : g[2]) - eyes.y) * e; eyes.z += ((us ? v.z : g[3]) - eyes.z) * e;
  };
  return {
    kind: 'opening', hold: true, skippable: false, end,
    // Départ lent : l'image de chargement montre ce premier cadre et s'y fond sans décalage.
    shots: [{
      time: 16, sway: 1.2, preroll: 1.2, fadeIn: fade, move,
      start: () => {
        setMarks(s.p, [[-1.5, 3.9, NORTH + 0.12], [0.55, 8.4, NORTH - 0.5], [-0.75, 12.2, SOUTH + 0.7], [2.55, 9.6, NORTH + 0.6]]);
        s.free(); s.p.give(0); s.p.look(0.4, 1.5, 0); s.act(0, 'ball-hands', { loop: true, lookAt: eyes }); s.act(1, 'warm-up', { loop: true }); s.act(2, 'stretch', { loop: true }); s.act(3, 'warm-up', { loop: true, speed: 0.9 });
      },
    }],
  };
};
