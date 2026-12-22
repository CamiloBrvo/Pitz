// Pourquoi chaque niveau perd ses points : node tests/sim/why.ts haut bas matchs
import { BOT_LEVELS, Bot, Match, initPhysics } from '@pitz/game-core';
await initPhysics();
const hi = Number(process.argv[2]); const lo = Number(process.argv[3]); const n = Number(process.argv[4] ?? 30);
const loss: Record<string, number>[] = [{}, {}];
for (let k = 0; k < n; k++) {
  const flip = k % 2; const lv = flip ? [lo, hi] : [hi, lo];
  const m = new Match({ mode: 'normal' }, k + 500);
  const bots = m.state.players.map((p) => new Bot(p.id, BOT_LEVELS[lv[p.team]], k * 31));
  let last = ''; let part = '';
  while (m.state.phase !== 'over' && m.state.tick < 90000) {
    m.step(bots.map((b) => b.think(m)));
    for (const e of m.events) {
      if (e.type === 'strike') last = `${e.quality}${e.atMacaw ? '-ara' : ''}`;
      if (e.type === 'body') part = e.part;
      if (e.type === 'point') {
        const loser = 1 - e.team; const who = lv[loser] === hi ? 0 : 1;
        const key = e.reason === 'out' ? `out(${last})` : e.reason === 'bodyFault' ? `corps(${part})` : e.reason;
        loss[who][key] = (loss[who][key] ?? 0) + 1;
      }
    }
  }
  m.dispose();
}
console.log(BOT_LEVELS[hi], 'perd par', loss[0]); console.log(BOT_LEVELS[lo], 'perd par', loss[1]);
