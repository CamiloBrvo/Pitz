// Écart entre la trajectoire approchée et Rapier : node tests/predict-check.ts
import { Match, Path, initPhysics, random } from '@pitz/game-core';
await initPhysics();
const r = { s: 5 }; const errs: number[] = [];
for (let k = 0; k < 200; k++) {
  const m = new Match({ mode: 'duel', endless: true }, k);
  const a = (random(r) - 0.5) * 1.6; const sp = 8 + random(r) * 7; const el = 0.5 + random(r) * 0.5;
  m.setRally({ x: 0, y: 1, z: 8, vx: Math.sin(a) * sp * Math.cos(el), vz: -Math.cos(a) * sp * Math.cos(el), vy: sp * Math.sin(el) }, 0);
  for (const p of m.state.players) { p.x = 3; p.z = p.team === 0 ? 19 : -19; }
  const path = new Path().run(m.state.ball, 1);
  const idle = m.state.players.map((p) => ({ tick: 0, moveX: 0, moveZ: 0, aimYaw: p.yaw, strike: false, dive: false, sprint: false, callBall: false, shot: 'flat' as const }));
  for (let i = 0; i < path.length; i++) {
    m.step(idle);
    if (i === path.length - 1) errs.push(Math.hypot(m.state.ball.x - path.x[i], m.state.ball.z - path.z[i]));
  }
  m.dispose();
}
errs.sort((a, b) => a - b);
console.log('écart au 1er rebond (m) : médiane', errs[100].toFixed(3), '90 %', errs[180].toFixed(3), 'max', errs[199].toFixed(3));
