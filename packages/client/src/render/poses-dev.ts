// Planche de contrôle des postures : /poses.html?view=front|side|back|34 &model=chemin.glb
// Suite d'images d'un geste : &clip=course|sprint|recul|cote|depart|arret|virage|frappe|basse|saute|vide|choc|plongeon|releve|service|joie|deception
import * as THREE from 'three/webgpu';
import type { PlayerState } from '@pitz/game-core';
import { animate, legYawFor, restInput, type AnimInput } from './animate.ts';
import { Gait } from './gait.ts';
import { Pose, Rig, mannequin } from './rig.ts';
import { loadCharacterForDev } from './characters.ts';

const q = new URLSearchParams(location.search);
const base = { id: 1, team: 0, x: 0, z: 0, vx: 0, vz: 0, yaw: Math.PI, stamina: 100, action: 'idle', actionTick: 0, lock: 0, charge: 0, side: 1, kind: 'normal', calling: 0 } as unknown as PlayerState;
type P = Partial<PlayerState>; type A = Partial<AnimInput>;
/** Une vignette : nom, durée simulée, puis état et vitesse (avant, gauche) à chaque instant. */
interface Cell { name: string; until: number; at: (t: number) => { p?: P; a?: A; v?: [number, number] } }
const HIT = 0.6; const Y: Record<string, number> = { normal: 0.95, low: 0.38, jump: 1.6 };
/** Frappe complète : armé, approche, contact à l'instant HIT, suivi. */
const strike = (t: number, kind = 'normal', side: 1 | -1 = 1): { p?: P; a?: A } => {
  const u = t - HIT; const a: A = { ballSide: side, hitY: Y[kind], bearing: 0.7 };
  return u < 0 ? { p: { action: u < -0.2 ? 'charge' : 'swing', charge: 1 }, a: { ...a, near: Math.max(0, 1 + u / 0.18) } } : u < 0.27 ? { p: { action: 'strike', side, kind: kind as 'low' }, a: { ...a, t: u, near: 1 } } : { a: { ...a, near: 0 } };
};
const S = (ms: number, kind = 'normal', side: 1 | -1 = 1): Cell => ({ name: `${kind} ${side > 0 ? 'D' : 'G'} ${ms}ms`, until: HIT + ms / 1000, at: (t) => strike(t, kind, side) });
const still = (name: string, until: number, p: P, a: A = {}): Cell => ({ name, until, at: () => ({ p, a }) });
const run = (name: string, until: number, f: number, l: number): Cell => ({ name, until, at: () => ({ v: [f, l] }) });
const act = (name: string, action: PlayerState['action'], t0: number): Cell => ({ name, until: t0, at: (t) => ({ p: { action }, a: { t } }) });
const dive = (t: number): { p?: P; a?: A } => (t < 26 / 60 ? { p: { action: 'dive' }, a: { t } } : t < 1 ? { p: { action: 'getUp' }, a: { t: t - 26 / 60 } } : {});
const sheet: Cell[] = [
  still('attente', 1, {}), run('course 1', 1.2, 4.6, 0), run('course 2', 1.35, 4.6, 0), run('sprint', 1.3, 6.4, 0), run('pas de côté', 1.2, 0, 3.4), run('recul', 1.25, -3.6, 0), still('tenue', 1, {}, { holding: true }),
  still('armé', 1, { action: 'charge', charge: 1 }), S(0), S(50), S(180), S(50, 'normal', -1), S(50, 'low'), S(50, 'jump'),
  act('plongeon 80', 'dive', 0.08), act('plongeon 350', 'dive', 0.35), { name: 'relevé', until: 0.68, at: dive }, still('joie', 0.6, {}, { mood: 'joy' }), still('déception', 1, {}, { mood: 'grief' }), still('fatigue', 1.5, {}, { tired: 1 }), still('appel', 1, { calling: 20 }),
];
const strip = (t0: number, step: number, at: Cell['at']): Cell[] => Array.from({ length: 21 }, (_, i) => ({ name: `${Math.round((t0 + i * step) * 1000)} ms`, until: t0 + i * step, at }));
const clips: Record<string, () => Cell[]> = {
  course: () => strip(1, 1 / 30, () => ({ v: [4.6, 0] })), sprint: () => strip(1, 1 / 38, () => ({ v: [6.4, 0] })), recul: () => strip(1, 1 / 30, () => ({ v: [-3.8, 0] })), cote: () => strip(1, 1 / 30, () => ({ v: [0, 4.2] })), marche: () => strip(1, 1 / 24, () => ({ v: [1.6, 0] })),
  depart: () => strip(0.45, 1 / 30, (t) => ({ v: [t < 0.5 ? 0 : Math.min(4.6, (t - 0.5) * 26), 0] })), arret: () => strip(0.95, 1 / 30, (t) => ({ v: [t < 1 ? 4.6 : Math.max(0, 4.6 - (t - 1) * 26), 0] })),
  virage: () => strip(0.95, 1 / 30, (t) => ({ v: [0, t < 1 ? 4.6 : Math.max(-4.6, 4.6 - (t - 1) * 26)] })),
  frappe: () => strip(HIT - 0.25, 1 / 30, (t) => strike(t)), basse: () => strip(HIT - 0.25, 1 / 30, (t) => strike(t, 'low')), saute: () => strip(HIT - 0.25, 1 / 30, (t) => strike(t, 'jump')),
  vide: () => strip(0, 1 / 40, (t) => (t < 0.4 ? { p: { action: 'whiff' }, a: { t } } : {})), choc: () => strip(0, 1 / 50, (t) => (t < 0.17 ? { p: { action: 'body' }, a: { t } } : {})), plongeon: () => strip(0.02, 1 / 48, dive), releve: () => strip(0.42, 1 / 30, dive),
  service: () => strip(0.4, 1 / 20, (t) => (t < 0.5 ? { a: { holding: true } } : { a: { toss: Math.max(0, 1 - (t - 0.5) / 0.38) } })), joie: () => strip(0, 1 / 12, (t) => ({ a: { mood: 'joy', moodT: t } })), deception: () => strip(0, 1 / 10, (t) => ({ a: { mood: 'grief', moodT: t } })),
};
const cells = clips[q.get('clip') ?? '']?.() ?? sheet;
const canvas = document.querySelector<HTMLCanvasElement>('#c')!; const W = innerWidth; const H = innerHeight;
const r = new THREE.WebGPURenderer({ canvas, antialias: true }); await r.init(); r.setSize(W, H); r.setPixelRatio(1); r.toneMapping = THREE.AgXToneMapping; r.shadowMap.enabled = true;
const sc = new THREE.Scene(); sc.background = new THREE.Color(0x9a938a); sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x8a6a50, 1.9)); const sun = new THREE.DirectionalLight(0xffdcb0, 3.6); sun.position.set(4, 7, 6); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.mapSize.set(2048, 2048); sc.add(sun);
const fl = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardNodeMaterial({ color: 0xb8a88f })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true;
const cols = 7; const gap = 1.75; const view = q.get('view') ?? '34'; const turn = { front: 0, side: -Math.PI / 2, back: Math.PI, '34': -0.6 }[view] ?? 0;
const make = q.get('model') ? await loadCharacterForDev(q.get('model')!) : () => mannequin(0xa3271c);
const FPS = 1 / 120;
cells.forEach((cell, i) => {
  const g = new THREE.Group(); const x = ((i % cols) - (cols - 1) / 2) * gap; const y = (1 - Math.floor(i / cols)) * 2.25; g.position.set(x, y, 0); const inner = new THREE.Group(); inner.rotation.y = turn; const m = make(); inner.add(m); g.add(inner); sc.add(g);
  const d = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.03, 24), fl.material); d.position.y = -0.015; d.receiveShadow = true; g.add(d);
  // Même enchaînement qu'en jeu (actors.ts) : allure, amortissement, appuis.
  const rig = new Rig(m); const pose = new Pose(); const target = new Pose(); const gait = new Gait(); const a = restInput(); const rest = restInput(); let lift = 0; let wx = 0; let wz = 0; let vf = 0; let vl = 0; let loose = false;
  g.updateMatrixWorld(true); rig.setGround(y); let first = true;
  for (let t = 0; t <= cell.until + 1e-6; t += FPS) {
    const c = cell.at(t); const [f, l] = c.v ?? [0, 0]; const v = Math.hypot(f, l); Object.assign(a, rest, { legYaw: a.legYaw, lead: gait.lead, bob: gait.bob, hip: rig.pelvisHeight, time: t, moodT: t }, c.a);
    a.speed = v; a.fwd = v ? f / v : 0; a.strafe = v ? l / v : 0; a.legYaw += (legYawFor(a.fwd, a.strafe, v, a.legYaw) - a.legYaw) * (1 - Math.exp(-11 * FPS));
    a.accF = (f - vf) / 0.11; a.accS = (l - vl) / 0.11; vf += (f - vf) * (1 - Math.exp(-9 * FPS)); vl += (l - vl) * (1 - Math.exp(-9 * FPS));
    const o = animate(target, { ...base, ...c.p } as PlayerState, a); const k = first ? 1 : 1 - Math.exp(-o.rate * FPS); pose.damp(target, k); lift += (o.lift - lift) * (first ? 1 : 1 - Math.exp(-Math.max(o.rate, 24) * FPS)); first = false;
    if (target.ik < 0.02) loose = true; else {
      if (loose) { loose = false; rig.apply(pose, lift); for (const s of [0, 1] as const) { const b = inner.worldToLocal(rig.bone(s ? 'foot_r' : 'foot_l')!.getWorldPosition(new THREE.Vector3())); gait.plant(s, wx + b.x, wz + b.z, 0); } }
      wx += l * FPS; wz += f * FPS; gait.update(target, pose, wx, wz, 0, l, f, FPS);
    }
  }
  rig.apply(pose, lift);
  const el = document.createElement('div'); el.textContent = cell.name; document.body.append(el); el.style.left = `${W / 2 + (x / (gap * cols)) * W}px`; el.style.top = `${H / 2 - ((y - 0.95 - 0.12) / (gap * cols)) * W}px`;
});
const h = (gap * cols * H) / W / 2; const cam = new THREE.OrthographicCamera(-gap * cols / 2, gap * cols / 2, h, -h, 0.1, 50); cam.position.set(0, 0.95 + 1.2, 12); cam.lookAt(0, 0.95, 0); r.setAnimationLoop(() => r.render(sc, cam));
