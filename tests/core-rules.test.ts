// docs/REGLES.md, cas par cas.
import { beforeAll, describe, expect, it } from 'vitest';
import { MACAWS, Match, NO_INPUT, PLAYERS, RULES, initPhysics, type MatchEvent, type ModeName, type PlayerInput, type Team } from '@pitz/game-core';

beforeAll(() => initPhysics());

const neutral = (m: Match): PlayerInput[] => m.state.players.map((p) => ({ ...NO_INPUT, aimYaw: p.team === 0 ? 0 : Math.PI }));
const make = (mode: ModeName = 'normal', firstServe: Team = 0): Match => new Match({ mode, firstServe }, 1);
function until(m: Match, ticks: number, type?: MatchEvent['type'], inputs = neutral(m)): MatchEvent[] {
  const all: MatchEvent[] = [];
  for (let i = 0; i < ticks; i++) { m.step(inputs); all.push(...m.events); if (type && m.events.some((e) => e.type === type)) break; }
  return all;
}
/** Écarte tout le monde de la balle. */
const clear = (m: Match): void => { for (const p of m.state.players) { p.x = p.id % 2 ? -3.1 : 3.1; p.z = (p.team === 0 ? 1 : -1) * (p.id % 2 ? 4 : 2); } };
/** Le joueur est prêt : il vient de relâcher, la balle est sur sa hanche. */
function swing(m: Match, id: number): void { const p = m.state.players[id]; p.action = 'swing'; p.swingTick = m.state.tick; p.charge = 0.5; }
const points = (e: MatchEvent[]) => e.filter((x) => x.type === 'point');

describe('modes', () => {
  it('reprend les valeurs de REGLES.md', () => {
    const v = (['normal', 'quick', 'duel'] as const).map((k) => { const m = make(k); return [m.pointsToWin, m.timeLimitTicks / 3600, m.state.players.length, m.maxTouches]; });
    expect(v).toEqual([[8, 15, 4, 3], [5, 8, 4, 3], [8, 15, 2, 1]]);
  });
  it.each(['normal', 'quick', 'duel'] as const)('%s : le dernier point termine le match, un ara peut dépasser', (mode) => {
    const m = make(mode); m.state.score[0] = m.pointsToWin - 1;
    const c = MACAWS.find((x) => x.owner === null && x.x > 0)!;
    m.setRally({ x: c.x - 1.5, y: c.y, z: 0, vx: 12 }, 0); clear(m); m.state.direct = true;
    const e = until(m, 60, 'over');
    expect(points(e)).toMatchObject([{ reason: 'macaw', points: 2, macaw: c.index }]);
    expect(m.state).toMatchObject({ phase: 'over', winner: 0, score: [m.pointsToWin + 1, 0] });
  });
});

describe('touches', () => {
  const ready = (mode: ModeName, touches: number, last: number): Match => {
    const m = make(mode); m.setRally({ x: 0, y: 0.93, z: 8 }, last < 0 ? 1 : 0); clear(m);
    m.state.players[0].x = -0.3; m.state.players[0].z = 8;
    m.state.touches = touches; m.state.lastTouchPlayer = last; m.state.lastTouchTick = m.state.tick - 60; m.state.lastTouchHip = true;
    return m;
  };
  it('la 3e touche passe, la 4e est une faute', () => {
    for (const [before, fault] of [[2, false], [3, true]] as const) {
      const m = ready('normal', before, 1); swing(m, 0); const p = points(until(m, 3));
      if (fault) expect(p).toMatchObject([{ team: 1, points: 1, reason: 'tooManyTouches' }]); else expect(p).toEqual([]);
    }
  });
  it('un joueur ne touche pas deux fois de suite', () => {
    const m = ready('normal', 1, 0); swing(m, 0);
    expect(points(until(m, 3))).toMatchObject([{ team: 1, reason: 'doubleTouch' }]);
  });
  it('en duel, une seule touche', () => {
    const a = ready('duel', 0, -1); swing(a, 0); expect(points(until(a, 3))).toEqual([]);
    const b = ready('duel', 1, 0); swing(b, 0); expect(points(until(b, 3))).toMatchObject([{ team: 1, reason: 'tooManyTouches' }]);
  });
  it('deux coéquipiers qui frappent au même pas ne donnent qu’un point', () => {
    const m = ready('normal', 3, -1); m.state.lastTouchTeam = 0; m.state.players[1].x = 0.3; m.state.players[1].z = 8;
    swing(m, 0); swing(m, 1);
    expect(points(until(m, 3))).toHaveLength(1); expect(m.state.score).toEqual([0, 1]);
  });
  it('au point décisif aussi : une seule fin', () => {
    const m = ready('normal', 3, -1); m.state.score[1] = 7; m.state.lastTouchTeam = 0; m.state.players[1].x = 0.3; m.state.players[1].z = 8;
    swing(m, 0); swing(m, 1);
    expect(until(m, 3).filter((e) => e.type === 'over')).toHaveLength(1); expect(m.state).toMatchObject({ phase: 'over', score: [0, 8] });
  });
});

describe('corps', () => {
  /** Balle lancée sur le joueur 0 à une hauteur donnée. */
  const into = (mode: ModeName, y: number, vx = -5): { m: Match; e: MatchEvent[] } => {
    const m = make(mode); m.setRally({ x: 0.5, y, z: 8, vx, vy: 0.4 }, 1); clear(m); m.state.players[0].x = 0; m.state.players[0].z = 8;
    return { m, e: until(m, 12, 'body') };
  };
  it('torse et cuisse : une touche ; tête et pied : une faute', () => {
    for (const [y, part] of [[1.2, 'torso'], [0.7, 'thigh']] as const) {
      const { m, e } = into('normal', y); expect(e.at(-1)).toMatchObject({ type: 'body', part }); expect(m.state).toMatchObject({ touches: 1, lastTouchPlayer: 0, phase: 'rally' });
    }
    for (const y of [1.55, 0.11]) expect(points(into('normal', y, -7).e)).toMatchObject([{ team: 1, reason: 'bodyFault' }]);
  });
  it('corps puis hanche : une seule touche avant 250 ms, une faute après', () => {
    for (const [wait, touches] of [[10, 1], [25, 2]] as const) {
      const { m } = into('normal', 1.2); m.state.tick += wait; const s = m.state;
      Object.assign(s.ball, { x: 0.3, y: 0.93, z: 8, vx: 0, vy: 0, vz: 0 }); s.players[0].lock = 0; swing(m, 0);
      const e = until(m, 3, 'strike'); expect(e.some((x) => x.type === 'strike')).toBe(true); expect(s.touches).toBe(touches);
      expect(points(e)).toHaveLength(touches - 1);
    }
  });
  it('en duel, le corps n’use pas la touche, mais celui qui dévie la balle dehors perd le point', () => {
    const { m, e } = into('duel', 1.2); expect(points(e)).toEqual([]); expect(m.state.touches).toBe(0);
    Object.assign(m.state.ball, { x: 8, y: 5, z: 8, vx: 12, vy: 2, vz: 0 });
    expect(points(until(m, 60, 'point'))).toMatchObject([{ team: 1, reason: 'out' }]);
    const b = into('duel', 1.2).m; Object.assign(b.state.ball, { x: 0.3, y: 0.93, z: 8, vx: 0, vy: 0, vz: 0 }); b.state.players[0].lock = 0; swing(b, 0);
    expect(points(until(b, 3))).toEqual([]);
  });
});

describe('rebonds', () => {
  it('le compteur ne repart pas à chaque touche de la même équipe', () => {
    const m = make(); m.setRally({ x: 0, y: 0.93, z: 8 }, 0); clear(m); m.state.bounces = 1; m.state.touches = 1; m.state.lastTouchPlayer = 1;
    m.state.players[0].x = -0.3; m.state.players[0].z = 8; swing(m, 0); until(m, 3, 'strike');
    expect(m.state).toMatchObject({ touches: 2, bounces: 1 });
  });
  it('il repart quand la balle change de camp', () => {
    const m = make(); m.setRally({ x: 0, y: 1.5, z: 1, vy: 2, vz: -5 }, 0); clear(m); m.state.bounces = 1;
    const e = until(m, 300, 'point'); expect(e.flatMap((x) => (x.type === 'bounce' ? [x.count] : []))).toEqual([1, 2]);
    expect(points(e)).toMatchObject([{ team: 0 }]);
  });
  it('une balle reprise au-dessus de la ligne médiane ouvre une nouvelle possession', () => {
    const m = make('duel'); m.setRally({ x: 0, y: 1, z: 0.3 }, 0); clear(m); m.state.bounces = 1;
    const p = m.state.players[1]; p.x = -0.2; p.z = -0.4; swing(m, 1);
    const e = until(m, 400, 'point');
    expect(e.filter((x) => x.type === 'bounce' || x.type === 'strike').slice(0, 2)).toMatchObject([{ type: 'strike', player: 1 }, { type: 'bounce', count: 1 }]);
  });
  it('une balle qui roule compte comme un nouveau rebond', () => {
    const m = make(); m.setRally({ x: 0, y: 0.1, z: -5, vz: -1 }, 0); clear(m);
    expect(points(until(m, 60, 'point'))).toMatchObject([{ team: 0, reason: 'secondBounce' }]);
  });
  it('un rebond juste après setRally est compté', () => {
    const m = make('duel'); m.setRally({ y: 0.5, z: -6 }, 0); clear(m); until(m, 60, 'bounce');
    m.setRally({ y: 0.13, z: -6, vy: -3 }, 0); clear(m); until(m, 3);
    expect(m.state.bounces).toBe(1);
  });
});

describe('sorties', () => {
  it('au fond de son propre camp : faute', () => {
    const m = make(); m.setRally({ y: 1, z: 18, vz: 9 }, 0); clear(m); expect(points(until(m, 60, 'point'))).toMatchObject([{ team: 1, reason: 'out' }]);
  });
  it('par-dessus le mur : faute du frappeur, sauf après un rebond valable en face', () => {
    for (const [bounces, team, reason] of [[0, 1, 'out'], [1, 0, 'secondBounce']] as const) {
      const m = make(); m.setRally({ x: 6, y: 5, z: -6, vx: 10, vy: 3 }, 0); clear(m); m.state.bounces = bounces;
      expect(points(until(m, 60, 'point'))).toMatchObject([{ team, reason }]);
    }
  });
  it('par le côté de la zone de fond', () => {
    const m = make(); m.setRally({ x: 5, y: 2, z: -16, vx: 9 }, 0); clear(m); expect(points(until(m, 60, 'point'))).toMatchObject([{ team: 1, reason: 'out' }]);
  });
});

describe('aras', () => {
  const shot = (i: number, direct: boolean, last: Team = 0): MatchEvent[] => {
    const t = MACAWS[i]; const s = Math.sign(t.x); const m = make(); m.setRally({ x: t.x - s * 1.5, y: t.y, z: t.z, vx: s * 12 }, last); clear(m); m.state.direct = direct;
    return points(until(m, 30, 'point')).filter((p) => p.reason === 'macaw');
  };
  it('les deux du centre servent aux deux équipes, jamais ceux de son camp', () => {
    for (const m of MACAWS) for (const team of [0, 1] as const) expect(shot(m.index, true, team).length, `ara ${m.index}, équipe ${team}`).toBe(m.owner === team ? 0 : 1);
  });
  it('rien si la balle a touché autre chose avant', () => { for (const m of MACAWS) expect(shot(m.index, false)).toEqual([]); });
  it('sol, pente et joueur coupent le tir direct', () => {
    for (const ball of [{ y: 0.3, z: -5, vy: -3 }, { x: 3, y: 1, z: -5, vx: 6 }]) {
      const m = make(); m.setRally(ball, 0); clear(m); m.state.direct = true; until(m, 30); expect(m.state.direct).toBe(false);
    }
    const m = make(); m.setRally({ x: 0.6, y: 1.2, z: 8, vx: -5 }, 1); clear(m); m.state.players[0].x = 0; m.state.players[0].z = 8; m.state.direct = true; until(m, 15, 'body');
    expect(m.state.direct).toBe(false);
  });
});

describe('service', () => {
  const toss = (m: Match, inputs = neutral(m)): void => { until(m, 40, undefined, inputs); inputs[m.state.server].strike = true; until(m, 5, 'toss', inputs); inputs[m.state.server].strike = false; expect(m.state.tossed).toBe(true); };
  it('dix secondes pour lancer, puis faute', () => {
    const m = make(); const e = until(m, 60 * 11, 'point'); expect(points(e)).toMatchObject([{ team: 1, reason: 'serveTimeout' }]);
    expect(m.state.tick / 60).toBeCloseTo(RULES.serve.maxServeTimeSec, 1);
  });
  it.each([33, 100, 200])('un appui de %i ms lance la balle sans la frapper, un second la frappe', (ms) => {
    const m = make(); const inp = neutral(m); until(m, 40, undefined, inp);
    const n = Math.round((ms / 1000) * 60); inp[0].strike = true; const e = until(m, n, undefined, inp); inp[0].strike = false;
    e.push(...until(m, 20, undefined, inp));
    expect(e.filter((x) => x.type === 'toss')).toHaveLength(1); expect(e.filter((x) => x.type === 'strike' || x.type === 'whiff')).toEqual([]);
    expect(m.state).toMatchObject({ phase: 'serve', tossed: true, tossHeld: false, touches: 0 }); expect(m.state.players[0].action).toBe('idle');
    // « Frappe quand elle redescend » : maintenir, puis relâcher au passage de la hanche.
    inp[0].strike = true; let hit: MatchEvent | undefined;
    for (let i = 0; i < 90 && !hit; i++) { if (m.state.ball.vy < 0 && m.state.ball.y < 1.0) inp[0].strike = false; m.step(inp); hit = m.events.find((x) => x.type === 'strike'); }
    expect(hit).toMatchObject({ player: 0, quality: 'perfect' }); expect(m.state).toMatchObject({ phase: 'rally', touches: 1 });
  });
  it('garder le bouton du lancer enfoncé n’arme jamais la frappe', () => {
    const m = make(); const inp = neutral(m); until(m, 40, undefined, inp); inp[0].strike = true;
    for (let i = 0; i < 50; i++) { m.step(inp); expect(m.state.players[0].charge).toBe(0); }
    expect(m.state.tossHeld).toBe(true);
  });
  it('seul le serveur frappe : ni le coéquipier ni l’adversaire ne prennent le service', () => {
    for (const thief of [1, 2]) {
      const m = make(); toss(m); const p = m.state.players[thief]; p.x = 0.3; p.z = thief === 1 ? 6 : -0.4; m.state.players[0].z = 12;
      Object.assign(m.state.ball, { x: 0, y: 1, z: thief === 1 ? 6 : 0.2, vx: 0, vy: -0.5, vz: 0 }); swing(m, thief);
      expect(until(m, 8).filter((e) => e.type === 'strike' || e.type === 'body')).toEqual([]);
    }
  });
  it('avancer en lançant n’est pas une faute de tête', () => {
    for (const sprint of [false, true]) {
      const m = make(); const inp = neutral(m); inp[0].moveZ = -1; inp[0].sprint = sprint; toss(m, inp);
      const e = until(m, 25, undefined, inp); expect(e.filter((x) => x.type === 'body' || x.type === 'point')).toEqual([]);
    }
  });
  it('une balle lancée puis oubliée est perdue', () => {
    const m = make(); toss(m); m.state.players[0].x = 2; expect(points(until(m, 400, 'point'))).toMatchObject([{ team: 1, reason: 'secondBounce' }]);
  });
  it('le perdant sert, chacun son tour ; un point rejoué garde le serveur', () => {
    const m = make(); const servers: number[] = [];
    for (let k = 0; k < 4; k++) { m.setRally({ y: 1, z: 6 }, 1); clear(m); until(m, 600, 'serve'); servers.push(m.state.server); }
    expect(servers).toEqual([1, 0, 1, 0]);
    // Balle posée entre une tête d'ara et le mur : elle ne bouge plus.
    const t = MACAWS[1]; m.setRally({ x: Math.sign(t.x) * 8.93, y: t.y + 0.5, z: 0 }, 1); clear(m);
    const e = until(m, 900, 'serve'); expect(e.some((x) => x.type === 'replay')).toBe(true); expect(points(e)).toEqual([]);
    expect(m.state.server).toBe(0);
  });
});

describe('temps', () => {
  it('partie finie : la balle achève sa course, sans nouvel événement', () => {
    const m = make('quick'); m.state.score[0] = m.pointsToWin - 1;
    const c = MACAWS.find((x) => x.owner === null && x.x > 0)!;
    m.setRally({ x: c.x - 1.5, y: c.y, z: 0, vx: 12 }, 0); clear(m); m.state.direct = true; until(m, 60, 'over');
    const y = m.state.ball.y; const score = [...m.state.score];
    expect(until(m, 240)).toEqual([]); expect(m.state.ball.y).toBeLessThan(y - 1); expect(m.state.score).toEqual(score); expect(m.state.phase).toBe('over');
  });
  const late = (score: [number, number]): Match => { const m = make(); m.state.score[0] = score[0]; m.state.score[1] = score[1]; m.state.clockTicks = m.timeLimitTicks - 2; return m; };
  it('l’équipe en tête gagne, une fois l’échange fini', () => {
    const m = late([3, 2]); m.setRally({ y: 1, z: -6 }, 0); clear(m); const e = until(m, 900, 'over');
    expect(points(e)).toHaveLength(1); expect(m.state).toMatchObject({ phase: 'over', winner: 0, score: [4, 2], golden: false });
  });
  it('égalisation dans le dernier échange : point en or', () => {
    const m = late([2, 3]); m.setRally({ y: 1, z: -6 }, 0); clear(m); until(m, 900, 'serve'); until(m, 5);
    expect(m.state).toMatchObject({ phase: 'serve', golden: true, score: [3, 3] });
    m.setRally({ y: 1, z: 6 }, 1); clear(m); until(m, 900, 'over'); expect(m.state).toMatchObject({ winner: 1, score: [3, 4] });
  });
  it('un point rejoué ne décide pas du point en or', () => {
    const m = late([1, 1]); m.setRally({ x: 8.93, y: MACAWS[4].y + 0.5, z: 0 }, 0); clear(m); const e = until(m, 900, 'serve');
    expect(e.some((x) => x.type === 'over')).toBe(false); expect(m.state).toMatchObject({ golden: true, winner: null });
  });
  it('le didacticiel ne finit jamais', () => {
    const m = new Match({ mode: 'duel', endless: true, firstServe: 0 }, 1); m.state.score[0] = 20; m.setRally({ y: 1, z: -6 }, 0); clear(m); until(m, 900); expect(m.state.phase).not.toBe('over');
  });
});

it('les réglages de config gardent un sens', () => {
  expect(PLAYERS.midlineGap).toBeLessThan(RULES.touches.midlineReachM); expect(RULES.touches.bodyAfterTouchMs).toBeLessThan(RULES.touches.sameActionWindowMs);
});
