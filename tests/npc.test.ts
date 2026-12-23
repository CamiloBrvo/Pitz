// Public : la conduite des personnes reste saine, rejouable, et ne touche jamais au match.
import assert from 'node:assert/strict';
import { beforeAll, it as test } from 'vitest';
import { Match, initPhysics, type MatchEvent } from '@pitz/game-core';
import { CLIPS, NB, Pose, trade, type ClipId, type Frame, type V } from '../packages/client/src/render/npc-clips.ts';
import { Society, TEXELS, type Cast, type Seat } from '../packages/client/src/render/npc.ts';

beforeAll(initPhysics);
const J: V[] = [[0, 0, 0], [0, 0.84, 0], [0, 0.92, -0.03], [0, 0.98, -0.02], [0, 1.04, -0.03], [0, 1.35, 0], [0, 1.44, 0.04]]; const side = (s: number): V[] => [[0.02 * s, 1.28, 0.02], [0.17 * s, 1.25, 0.01], [0.25 * s, 1.04, 0], [0.29 * s, 0.81, 0.03], [0.27 * s, 0.74, 0.05], [0.09 * s, 0.8, 0], [0.12 * s, 0.45, 0.02], [0.14 * s, 0.07, -0.02]]; J.push(...side(1), ...side(-1), [0, 0.81, 0.1]);
const frame: Frame = { joints: J, ends: { tip_l: [0.26, 0.69, 0.06], tip_r: [-0.26, 0.69, 0.06], top: [0, 1.58, 0.04], eye: [0, 1.48, 0.11], mouth: [0, 1.41, 0.14] }, seat: false, H: 1.58 };
const cast = (name: string, i: number): Cast => ({ name, tracks: Object.fromEntries(trade(name).clips.map((c, k) => [c, { row: k * 50, frames: 40, len: CLIPS[c].len }])), column: i * NB * 2, H: 1.58, neck: J[5], seat: false, free: true });
const casts = { villager: cast('villager_m1', 0), noble: cast('noble_m1', 1), musician: cast('musician_m2', 2), guard: cast('guard_m1', 3) };
const crowd = (): Society => { const seats: Seat[] = []; for (let i = 0; i < 300; i++) { const role = i < 180 ? 'villager' : i < 270 ? 'noble' : i < 285 ? 'musician' : 'guard'; seats.push({ x: (i % 20) - 10, y: 1, z: role === 'villager' ? -20 - Math.floor(i / 20) : 5, yaw: 0, role, seated: false }); } seats.push({ x: 0, y: 0, z: 0, yaw: 0, role: 'villager', seated: false, path: { at: Float32Array.from([-5, 0, -25, 0, 0, -25, 5, 0, -25]), stops: [1] } }); return new Society(seats, (s) => casts[s.role as keyof typeof casts], 11, { x: 8, y: 5, z: 0 }); };
const run = (s: Society, t: number, tension = 0.3): void => { for (let i = 0; i < t * 60; i++) s.update(1 / 60, tension); };

test('chaque geste donne des os finis et des rotations de longueur 1', () => {
  const o = new Float32Array(NB * 8); for (const name of ['villager_m1', 'noble_f1', 'servant_m1', 'musician_m1', 'musician_m3', 'guard_m1', 'priest_m1']) { const p = new Pose(frame, trade(name).kit); for (const c of trade(name).clips) for (let i = 0; i < 16; i++) { p.reset(); (CLIPS[c as ClipId].act as (p: Pose, u: number) => void)(p, i / 16); p.solve(); p.write(o, 0); for (let b = 0; b < NB; b++) { assert.ok(Math.abs(Math.hypot(o[b * 8], o[b * 8 + 1], o[b * 8 + 2], o[b * 8 + 3]) - 1) < 1e-4, `${name} ${c} os ${b}`); assert.ok([4, 5, 6].every((k) => Number.isFinite(o[b * 8 + k]) && Math.abs(o[b * 8 + k]) < 4), `${name} ${c} os ${b}`); } } }
});
test('même graine, même public', () => { const a = crowd(); const b = crowd(); run(a, 8); run(b, 8); assert.deepEqual(a.data, b.data); assert.ok(a.data.every(Number.isFinite)); });
test('la vague part du point et le camp perdant ne fête pas', () => {
  const s = crowd(); run(s, 2); s.ask('joy', { team: 0, x: 0, z: 0, time: 4 }); run(s, 0.45); const near = s.people.filter((p) => p.seat.role === 'noble' && p.mood !== 'calm').length; const far = s.people.filter((p) => p.z < -24 && p.mood !== 'calm').length; assert.ok(near > 0, 'les plus proches réagissent d\'abord'); assert.equal(far, 0); run(s, 1.5);
  assert.ok(s.people.filter((p) => p.side === 0 && !p.walker).every((p) => p.mood === 'joy')); assert.ok(s.people.filter((p) => p.side === 1 && !p.walker).every((p) => p.mood === 'grief')); run(s, 9); assert.ok(s.people.every((p) => p.mood === 'calm'));
});
test('le public lit le match sans le modifier', () => {
  const m = new Match({ mode: 'duel' }, 3); const s = crowd(); s.watch(m.state.ball); const before = JSON.stringify(m.state); const ev = [{ type: 'point', team: 1, macaw: 0 }] as unknown as MatchEvent[]; s.events(ev, m); run(s, 3); assert.equal(JSON.stringify(m.state), before); assert.ok(s.people.some((p) => p.mood === 'awe')); assert.equal(s.data.length, s.people.length * TEXELS * 4);
});
test('on ne se précipite pas : le passant reste sur son chemin', () => { const s = crowd(); const w = s.people[s.people.length - 1]; for (let i = 0; i < 40; i++) { run(s, 0.5); assert.ok(Math.abs(w.x) < 5.4 && Math.abs(w.z + 25) < 0.4); } });
test('une réaction ciblée reste dans sa zone et fixe le regard demandé', () => {
  const s = crowd(); run(s, 1); s.ask('point', { zone: { x: 0, z: -22, r: 3 }, look: { x: -40, y: 1, z: -22 }, time: 4 }); run(s, 1.5); const on = (p: { x: number; z: number }): boolean => Math.hypot(p.x, p.z + 22) <= 3;
  assert.ok(s.people.filter((p) => on(p) && !p.walker).every((p) => p.mood === 'point' && p.gaze === 4)); assert.ok(s.people.filter((p) => !on(p) && !p.walker).every((p) => p.mood === 'calm')); run(s, 8); assert.ok(s.people.every((p) => p.mood === 'calm' && !p.spot));
});
test('un noble assis se lève sur un ara, reste debout, puis se rassoit sans jamais sauter', () => {
  const c = cast('noble_m3_seated', 4); (['up', 'down', 'upidle', 'upclap', 'upawe', 'upcheer'] as const).forEach((k, i) => { c.tracks[k] = { row: 2000 + i * 50, frames: 40, len: CLIPS[k].len, once: k === 'up' || k === 'down' }; }); const seated: Cast = { ...c, seat: true };
  const s = new Society([{ x: 9, y: 4, z: 5, yaw: 0, role: 'noble', seated: true }], () => seated, 5, { x: 8, y: 5, z: 0 }); const p = s.people[0]; run(s, 1); assert.equal(p.tall, false); s.ask('awe', { power: 1.4, time: 5 }); let up = 0; let sat = 0; for (let i = 0; i < 60 * 16; i++) { const was: boolean = p.tall; const hold = p.hold > s.time; s.update(1 / 60, 0.2); if (was !== p.tall) { assert.ok(!hold, 'un lever ou un coucher ne se coupe pas'); if (p.tall) up++; else sat++; } }
  assert.equal(up, 1); assert.equal(sat, 1); assert.equal(p.tall, false);
});
test('le visage vit : on cligne des yeux, la bouche ne s\'ouvre que pour la voix', () => {
  const s = crowd(); const o = 11; const F = TEXELS * 4; const shut = new Set<number>(); for (let i = 0; i < 60 * 9; i++) { s.update(1 / 60, 0.2); for (const p of s.people) { const v = s.data[p.i * F + o]; assert.ok(v >= 0 && v < 32); if (v >= 20) shut.add(p.i); } } assert.ok(shut.size > s.people.length * 0.95);
  s.ask('joy', { power: 1.3, time: 5 }); run(s, 2); const loud = s.people.filter((p) => p.mouth > 0.3).length; assert.ok(loud > s.people.length * 0.2, `${loud} bouches ouvertes`);
});
