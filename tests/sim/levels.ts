// Simulations sans affichage : node tests/sim/levels.ts [matchs] [mode] [paire, ex. 3,2] [première graine]
import { BOT_LEVELS, initPhysics, type ModeName } from '@pitz/game-core';
import { play, type Result } from '../helpers.ts';

await initPhysics();
const n = Number(process.argv[2] ?? 200); const mode = (process.argv[3] ?? 'normal') as ModeName;
const pairs: [number, number][] = process.argv[4] ? [process.argv[4].split(',').map(Number) as [number, number]] : [[1, 0], [2, 1], [3, 2]];
const first = Number(process.argv[5] ?? 1);
for (const [hi, lo] of pairs) {
  const t = performance.now(); let wins = 0; let done = 0; const all: Result[] = [];
  for (let i = 0; i < n; i++) {
    const flip = i % 2 === 1;
    const r = play({ mode }, flip ? [BOT_LEVELS[lo], BOT_LEVELS[hi]] : [BOT_LEVELS[hi], BOT_LEVELS[lo]], first + i);
    all.push(r); if (r.winner !== null) done++;
    if (r.winner === (flip ? 1 : 0)) wins++;
  }
  const pts = all.flatMap((r) => r.points); const reasons: Record<string, number> = {}; const q: Record<string, number> = {};
  for (const p of pts) reasons[p.reason] = (reasons[p.reason] ?? 0) + 1;
  for (const r of all) for (const [k, v] of Object.entries(r.quality)) q[k] = (q[k] ?? 0) + v;
  const tq = Object.values(q).reduce((a, b) => a + b, 0);
  const touches = all.flatMap((r) => r.touches);
  console.log(`${BOT_LEVELS[hi]} > ${BOT_LEVELS[lo]} : ${((wins / n) * 100).toFixed(1)} % (${n} matchs, ${done} finis, ${((performance.now() - t) / 1000).toFixed(1)} s)`);
  console.log('  touches/échange', (touches.reduce((a, b) => a + b, 0) / touches.length).toFixed(2), '| durée moy.', (all.reduce((a, r) => a + r.clock, 0) / n / 3600).toFixed(1), 'min');
  console.log('  points', Object.entries(reasons).map(([k, v]) => `${k} ${((v / pts.length) * 100).toFixed(0)}%`).join(', '));
  console.log('  frappes', Object.entries(q).map(([k, v]) => `${k} ${((v / tq) * 100).toFixed(0)}%`).join(', '));
}
