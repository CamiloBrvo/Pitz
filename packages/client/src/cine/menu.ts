/**
 * Affiche du menu, face au nord : le soleil se lève derrière le joueur et dessine sa silhouette, une torche le réchauffe par la droite,
 * le ciel garde sa gauche froide. Balle au premier plan ; derrière lui, le rival nous attend et le partenaire lui fait face ;
 * au fond, le peuple dans la brume. La gauche reste calme et sombre : c'est la place du texte.
 */
import type { Move } from './director.ts';
import { rail } from './moves.ts';
import { SOUTH, setMarks, type SceneMaker } from './set.ts';

/** Ce que regarde le joueur, en boucle : au loin, la balle, au loin, puis nous. Secondes, puis point visé. */
const GAZE: readonly (readonly [number, number, number, number])[] = [[4.6, -1.7, 1.5, 6.4], [1.5, -0.35, 1.2, 5.3], [3.8, -2.4, 1.45, 5.2], [3.4, 0, 0, 0]];
const LOOP = GAZE.reduce((n, g) => n + g[0], 0);

/** `close` : le héros détaillé est là. Sans lui, le plan reste large : les modèles de jeu ne sont pas faits pour être vus de si près. */
export const menuScene = (fade: number, close: boolean): SceneMaker => (s, end) => {
  const eyes = { x: -1.7, y: 1.5, z: 6.4 }; let last = 0;
  // Héros coupé à la taille : tête et plume entières, balle visible aux deux tiers au moins sur toute la boucle.
  const frame = !close ? rail([[-0.2, 0.8, 6.3], [-0.12, 0.84, 6.12]], [[-0.3, 1.17, 4.3], [-0.27, 1.19, 4.3]], { fov: 48, blur: 0.45, focus: [1.72, 1.56], exposure: 1.14 }) : rail([[0.0, 1.0, 5.86], [0.03, 1.02, 5.8]], [[0.04, 1.223, 4.3], [0.06, 1.228, 4.3]], { fov: 36.2, blur: 0.45, focus: [1.55, 1.5], exposure: 1.14 });
  const move: Move = (v, u, t) => {
    frame(v, u, t);
    // Tous les écrans partent du cadre de l'image de chargement, puis la caméra trouve sa place une fois le fondu passé.
    // Écran plus étroit : la caméra glisse vers la droite, le héros reste entier et la balle avec lui. Plus large : il s'éloigne du texte.
    if (close) { const k = Math.max(0, Math.min(1, (t - 1.6) / 6)); const d = 0.04 + Math.max(-0.18, Math.min(0.11, (1.777 - v.aspect) * 0.35)) * k * k * (3 - 2 * k); v.x += d; v.tx += d; }
    v.x += Math.sin(t * 0.17) * 0.05; v.y += Math.sin(t * 0.23 + 1) * 0.02;
    const dt = Math.max(0, Math.min(0.1, t - last)); last = t; let k = (t + 1) % LOOP; let i = 0; while (k > GAZE[i][0]) k -= GAZE[i++][0];
    const g = GAZE[i]; const us = i === 3; const e = 1 - Math.exp(-4.5 * dt); eyes.x += ((us ? v.x : g[1]) - eyes.x) * e; eyes.y += ((us ? v.y + 0.25 : g[2]) - eyes.y) * e; eyes.z += ((us ? v.z : g[3]) - eyes.z) * e;
  };
  return {
    kind: 'opening', hold: true, skippable: false, end,
    // Départ lent : l'image de chargement montre ce premier cadre et s'y fond sans décalage.
    shots: [{
      time: 16, sway: 1.2, preroll: 1.2, fadeIn: fade, move,
      start: () => {
        setMarks(s.p, [[0.25, 4.3, SOUTH + 0.62], [-1.2, 1.9, 1.0], [-0.45, 0.8, SOUTH + 0.2], [0.5, -2.4, SOUTH + 0.2]]);
        s.free(); s.p.give(0); s.p.look(-0.4, 1.4, 3);
        s.act(0, 'ball-hands', { loop: true, lookAt: eyes }); s.act(1, 'at-ease', { loop: true, lookAt: s.heads[2] }); s.act(2, 'stare-down', { loop: true, lookAt: s.heads[0] }); s.act(3, 'warm-up', { loop: true, speed: 0.9 });
      },
    }],
  };
};
