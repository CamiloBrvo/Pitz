// Planche de contrôle des postures : /poses.html?view=front|side|back|34 &model=chemin.glb
import * as THREE from 'three/webgpu';
import type { PlayerState } from '@pitz/game-core';
import { animate, type AnimInput } from './animate.ts';
import { Pose, Rig, mannequin } from './rig.ts';
import { loadCharacterForDev } from './characters.ts';

const q = new URLSearchParams(location.search);
const base = { id: 1, team: 0, x: 0, z: 0, vx: 0, vz: 0, yaw: Math.PI, stamina: 100, action: 'idle', actionTick: 0, lock: 0, charge: 0, side: 1, kind: 'normal', calling: 0 } as unknown as PlayerState;
const A: AnimInput = { t: 0, fwd: 0, strafe: 0, phase: 0, speed: 0, ballSide: 1, lookYaw: 0, lookPitch: 0, holding: false, tired: 0, mood: 'none', moodT: 0, time: 0 };
type Row = [string, Partial<PlayerState>, Partial<AnimInput>];
const S = (t: number, kind = 'normal', side = 1): Row => [`${kind} ${side > 0 ? 'D' : 'G'} ${(t * 1000).toFixed(0)}ms`, { action: 'strike', kind, side } as Partial<PlayerState>, { t }];
const rows: Row[] = [
  ['attente', {}, {}], ['course 1', {}, { fwd: 1, speed: 4.6, phase: 0 }], ['course 2', {}, { fwd: 1, speed: 4.6, phase: 1.57 }], ['sprint', {}, { fwd: 1, speed: 6.4, phase: 3.6 }], ['pas de côté', {}, { strafe: 1, speed: 4, phase: 1.2 }], ['recul', {}, { fwd: -1, speed: 4, phase: 1.2 }], ['tenue', {}, { holding: true }],
  ['armé', { action: 'charge', charge: 1 }, {}], S(0), S(0.05), S(0.18), S(0.05, 'normal', -1), S(0.05, 'low'), S(0.05, 'jump'),
  ['plongeon 80', { action: 'dive' }, { t: 0.08 }], ['plongeon 350', { action: 'dive' }, { t: 0.35 }], ['relevé', { action: 'getUp' }, { t: 0.2 }], ['joie', {}, { mood: 'joy', moodT: 0.6 }], ['déception', {}, { mood: 'grief', moodT: 1 }], ['fatigue', {}, { tired: 1 }], ['appel', { calling: 20 }, {}],
];
const canvas = document.querySelector<HTMLCanvasElement>('#c')!; const W = innerWidth; const H = innerHeight;
const r = new THREE.WebGPURenderer({ canvas, antialias: true }); await r.init(); r.setSize(W, H); r.setPixelRatio(1); r.toneMapping = THREE.AgXToneMapping; r.shadowMap.enabled = true;
const sc = new THREE.Scene(); sc.background = new THREE.Color(0x9a938a); sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x8a6a50, 1.9)); const sun = new THREE.DirectionalLight(0xffdcb0, 3.6); sun.position.set(4, 7, 6); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.mapSize.set(2048, 2048); sc.add(sun);
const fl = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardNodeMaterial({ color: 0xb8a88f })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; 
const cols = 7; const gap = 1.75; const view = q.get('view') ?? '34'; const turn = { front: 0, side: -Math.PI / 2, back: Math.PI, '34': -0.6 }[view] ?? 0;
const make = q.get('model') ? await loadCharacterForDev(q.get('model')!) : () => mannequin(0xa3271c);
rows.forEach(([name, p, a], i) => {
  const g = new THREE.Group(); const x = ((i % cols) - (cols - 1) / 2) * gap; const y = (1 - Math.floor(i / cols)) * 2.25; g.position.set(x, y, 0); const inner = new THREE.Group(); inner.rotation.y = turn; const m = make(); inner.add(m); g.add(inner); sc.add(g);
  const d = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.03, 24), fl.material); d.position.y = -0.015; d.receiveShadow = true; g.add(d);
  const rig = new Rig(m); const pose = new Pose(); const { lift } = animate(pose, { ...base, ...p } as PlayerState, { ...A, ...a }); g.updateMatrixWorld(true); rig.setGround(y); rig.apply(pose, lift);
  const l = document.createElement('div'); l.textContent = name; document.body.append(l); l.style.left = `${W / 2 + (x / (gap * cols)) * W}px`; l.style.top = `${H / 2 - (y - 0.95 - 0.12) / (gap * cols) * W + 0}px`;
});
const h = (gap * cols * H) / W / 2; const cam = new THREE.OrthographicCamera(-gap * cols / 2, gap * cols / 2, h, -h, 0.1, 50); cam.position.set(0, 0.95 + 1.2, 12); cam.lookAt(0, 0.95, 0); r.setAnimationLoop(() => r.render(sc, cam));
