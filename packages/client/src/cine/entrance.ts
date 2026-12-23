/** Entrée des joueurs : l'allée, les quatre cartons, le salut au roi, le face-à-face. Chaque rival a son arrivée. */
import type { RivalId } from '../app/contracts.ts';
import type { LineMoment } from '../solo/career.ts';
import { hasKey, t } from '../ui/i18n/index.ts';
import type { Cue, Move, Scene, Shot } from './director.ts';
import { around, pair, rail } from './moves.ts';
import { EAST, NORTH, SOUTH, WEST, setMarks, type Mark, type Set } from './set.ts';
import { person, say } from './texts.ts';

/** Réplique du rival : lue dans la sauvegarde sans la modifier, comme le fait l'écran des rivaux. */
function line(id: RivalId): string {
  let moment: LineMoment = 'first';
  try {
    const r = (JSON.parse(localStorage.getItem('pitz.career') ?? '{}') as { rivals?: Record<string, { wins: number; losses: number; streak: number }> }).rivals?.[id];
    if (r && r.wins + r.losses > 0) moment = r.streak > 0 ? 'avenge' : 'proud';
  } catch { /* première rencontre */ }
  const k = `rival.${id}.${moment}`; return hasKey(k) ? t(k) : '';
}

const PACE = 1.35;

export function entranceScene(s: Set, brief: boolean, end: (skipped: boolean) => void): Scene {
  const h = s.heads; const p = s.p; p.ball.x = 3.1; p.ball.z = -3.4; const shots: Shot[] = []; const cues: Cue[] = []; let now = 0;
  const mate = s.duel ? -1 : 1; const foe = s.duel ? 1 : 2; const ally = s.duel ? -1 : 3; const id = s.rival;
  const add = (o: Shot, run?: () => void, at = 0.02): void => { if (run) cues.push({ at: now + at, run }); shots.push(o); now += o.time; };
  const card = (i: number, role: string, subtitle?: string) => (): void => { s.show({ card: { name: person(s.names[i], i, s.duel, id !== null), role, team: i < (s.duel ? 1 : 2) ? 0 : 1 }, subtitle }); };
  /** Gestes demandés à chacun : `Actors` alterne ses deux versions, et le face-à-face en a deux : nous, penchés en avant ; l'autre, le menton haut. */
  const done = [0, 0, 0, 0]; const act: Set['act'] = (i, clip, o) => { done[i]++; s.act(i, clip, o); };
  const stare = (i: number, other: number): void => { if ((i + done[i]) % 2 === (i ? 0 : 1)) act(i, 'stand-proud'); act(i, 'stare-down', { lookAt: h[other] }); };
  /** À l'aube et au crépuscule, qui descend du nord a le soleil dans le dos : on ouvre un peu l'objectif. */
  const dusk = !s.dawn && s.facing > 1; const lit = s.dawn ? 1.5 : dusk ? 1.9 : 1.1; const ourLit = s.dawn ? 1 : 1.5;
  const said = id ? line(id) : ''; const about = id ? t(`rival.${id}.about`) : say('role.foe');
  /** Les nôtres montent du sud, les autres descendent du nord. */
  const ours = (z: number): void => { setMarks(p, [[-0.5, z, NORTH]]); p.walk(0, -0.5, z - 9, PACE); if (mate > 0) { p.place(mate, 0.62, z + 0.55, NORTH); p.walk(mate, 0.62, z - 8.4, PACE * 0.99); } p.look(0, 1.5, z - 14); };
  const theirs = (z: number): void => { p.place(foe, 0.45, z, SOUTH); p.walk(foe, 0.45, z + 9, PACE); if (ally > 0) { p.place(ally, -0.75, z - 0.75, SOUTH); p.walk(ally, -0.75, z + 8.2, PACE * 0.98); } p.look(0, 1.5, z + 14); };
  const away = (north: boolean): void => { const z = north ? -11 : 11; const list: Mark[] = [[-1.4, 11, NORTH], [1.4, 11.6, NORTH], [-1.4, -11, SOUTH], [1.4, -11.6, SOUTH]]; if (north) { p.place(foe, list[2][0], z, SOUTH); if (ally > 0) p.place(ally, list[3][0], z - 0.6, SOUTH); } else { p.place(0, list[0][0], z, NORTH); if (mate > 0) p.place(mate, list[1][0], z + 0.6, NORTH); } };

  if (!brief) {
    const walkers: Move = rail([[0.5, 0.26, 15.9], [0.3, 0.32, 14.1]], [[0.05, 0.92, 18.8], [0.05, 1.02, 16.4]], { fov: [38, 42], roll: [2, -0.5], blur: 0.6, exposure: ourLit });
    add({ time: 1.7, fadeIn: 0.5, start: () => { away(true); ours(19.6); }, move: walkers }, () => { s.sound('trumpets'); s.show({}); }, 0);
    add({ time: 1.5, start: () => { ours(14); }, move: around(h[0], { dist: [1.45, 1.25], az: [32, 24], up: [-0.1, -0.06], aim: -0.14, shift: 0.36, fov: 34, blur: 1, exposure: ourLit }) }, card(0, say('role.you')));
    if (mate > 0) add({ time: 1.4, start: () => { ours(11.5); p.place(0, 1.5, 13.4, NORTH); p.walk(0, 1.5, 4, PACE); }, move: around(h[1], { dist: [2.2, 1.85], az: [-52, -38], up: [-0.62, -0.4], aim: [-0.34, -0.24], shift: 0.45, fov: 38, blur: 0.7, exposure: ourLit }) }, card(1, say('role.mate')));
    const other = (): void => { if (ally > 0) add({ time: id ? 1.2 : 1.4, start: () => { away(false); theirs(-13); s.ask('rise', { power: 1.2, time: 3, zone: { x: 0, z: -21, r: 7 } }); }, move: around(h[ally], { dist: [2.5, 2.05], az: [-30, -20], up: [-0.32, -0.2], aim: [-0.42, -0.34], shift: -0.55, fov: 40, blur: 0.7, exposure: lit * 0.93 }) }, card(ally, say('role.foeMate'))); };
    if (id !== 'returned') {
      if (id === 'council') {
        // Contre-plongée, pas compté : il sait qu'on le regarde.
        add({ time: 2.2, start: () => { away(false); theirs(-13.5); p.walk(foe, 0.45, -5, PACE * 0.8); s.cheer(0.5); }, move: around(h[foe], { dist: [2.2, 1.45], az: [-50, -38], up: [-0.5, -0.2], aim: [-0.26, -0.1], shift: -0.34, fov: 36, blur: 0.9, exposure: lit * 1.06 }) }, card(foe, about, said));
      } else if (id === 'weaver') {
        // Elle ne se presse pas : les mains, la ceinture, puis le visage.
        add({ time: 2.3, start: () => { away(false); theirs(-9); p.place(foe, 0.3, -8, SOUTH - 0.4); p.look(0.5, 0.9, -7); if (ally > 0) { p.place(ally, -1.7, -11, SOUTH - 0.3); s.act(ally, 'warm-up', { loop: true }); } s.act(foe, 'tie-belt', { loop: true }); }, move: around(h[foe], { dist: [1.5, 1.65], az: [26, 12], up: [-0.34, -0.06], aim: [-0.3, -0.08], shift: -0.36, fov: 38, blur: 0.9, exposure: s.facing }) }, card(foe, about, said));
      } else { other(); add({ time: 1.6, start: () => { away(false); theirs(-12); }, move: around(h[foe], { dist: [1.35, 1.1], az: [-20, -12], up: [-0.1, -0.05], aim: 0.01, shift: -0.3, fov: 34, blur: 1, exposure: lit }) }, card(foe, about)); }
      if (id) other();
    } else {
      other();
      // Il arrive seul, de loin ; la foule se tait.
      add({ time: 2.5, ease: 'in', start: () => { away(false); theirs(-14); if (ally > 0) p.place(ally, -2.6, -18, SOUTH); s.hush(true); }, move: around(h[foe], { dist: [5.4, 1.75], az: [6, 14], up: [-0.55, -0.12], aim: [-0.4, -0.16], shift: [-0.1, -0.36], fov: 32, blur: 1, exposure: lit }) }, card(foe, about, said));
    }
    if (s.venue === 'copan') { add({ time: 1.1, preroll: 0.75, start: () => {
      s.free(); setMarks(p, s.duel ? [[-0.35, 1.1, EAST], [-0.35, -0.7, EAST]] : [[-0.3, 1.75, EAST], [-0.5, 0.7, EAST], [-0.3, -0.7, EAST], [-0.5, -1.8, EAST]]);
      p.look(s.king.x, s.king.y, s.king.z); for (let i = 0; i < h.length; i++) if (!(id === 'returned' && i === foe)) act(i, 'salute-king', { lookAt: { x: s.king.x, y: s.king.y, z: s.king.z } });
    }, move: rail([[1.5, 0.72, 3.5], [1.35, 0.8, 3.15]], [[-0.45, 1.14, 0.5], [-0.45, 1.16, 0.6]], { fov: [45, 44], blur: 0.35, focus: [2.6, 2.3], exposure: s.facing }) }, () => { s.show({}); s.sound('drum'); s.bow(); });
      // Le roi, de près : c'est à lui qu'ils s'adressent.
      add({ time: 1.25, move: rail([[5.5, 4.8, 1.0], [6.0, 4.95, 0.65]], s.king, { fov: [27, 22], blur: 0.8, exposure: s.dawn ? 2.3 : 1.25 }) });
    }
  }
  add({
    time: brief ? 2.4 : 1.7, preroll: 0.9, fadeIn: brief ? 0.35 : 0, start: () => {
      s.free(); s.hush(true); setMarks(p, s.duel ? [[-0.52, 0, EAST], [0.52, 0, WEST]] : [[-0.52, 0, EAST], [-1.9, -1.7, EAST + 0.2], [0.52, 0, WEST], [1.9, -2.0, WEST - 0.2]]);
      p.look(0, 1.5, 0); stare(0, foe); stare(foe, 0); if (mate > 0) s.act(mate, 'at-ease', { loop: true, lookAt: h[foe] }); if (ally > 0) s.act(ally, 'at-ease', { loop: true, lookAt: h[0] });
    },
    move: pair(h[0], h[foe], { dist: [2.5, 1.95], az: [-102, -92], up: [-0.34, -0.2], aim: [-0.1, -0.06], fov: 36, blur: 0.55, exposure: s.facing }),
  }, brief && id ? card(foe, about, said) : () => { s.show({}); });
  return { kind: 'entrance', shots, cues, end: (k) => { s.hush(false); s.free(); end(k); } };
}
