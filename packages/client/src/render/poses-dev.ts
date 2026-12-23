// Planche de contrôle des postures : /poses.html?view=front|side|back|34 &model=chemin.glb
// Suite d'images d'un geste de jeu : &clip=course|sprint|recul|cote|depart|arret|virage|frappe|basse|saute|vide|choc|plongeon|releve|service
// Geste hors échange (performance.ts) : &clip=<ClipName> &who=0..3 (tempérament) &variant=0|1 &from=s &to=s. Tous d'un coup : &clip=gestes
// Partout : &n=vignettes &cols=colonnes
import * as THREE from 'three/webgpu';
import type { PlayerState } from '@pitz/game-core';
import { Match, initPhysics } from '@pitz/game-core';
import { Actors } from './actors.ts';
import { CLIPS, CLIP_NAMES, type MoveName } from './performance.ts';
import { animate, legYawFor, restInput, type AnimInput } from './animate.ts';
import { Gait } from './gait.ts';
import { Inertia, Pose, Rig, Spring, mannequin } from './rig.ts';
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
  act('plongeon 80', 'dive', 0.08), act('plongeon 350', 'dive', 0.35), { name: 'relevé', until: 0.68, at: dive }, still('calme', 1, {}, { calm: 1 }), still('marche calme', 1, {}, { calm: 1 }), still('fatigue', 1.5, {}, { tired: 1 }), still('appel', 1, { calling: 20 }),
];
const COUNT = Number(q.get('n') ?? 21); const strip = (t0: number, step: number, at: Cell['at']): Cell[] => Array.from({ length: COUNT }, (_, i) => ({ name: `${Math.round((t0 + i * step) * 1000)} ms`, until: t0 + i * step, at }));
const clips: Record<string, () => Cell[]> = {
  course: () => strip(1, 1 / 30, () => ({ v: [4.6, 0] })), sprint: () => strip(1, 1 / 38, () => ({ v: [6.4, 0] })), recul: () => strip(1, 1 / 30, () => ({ v: [-3.8, 0] })), cote: () => strip(1, 1 / 30, () => ({ v: [0, 4.2] })), marche: () => strip(1, 1 / 24, () => ({ v: [1.6, 0] })),
  depart: () => strip(0.45, 1 / 30, (t) => ({ v: [t < 0.5 ? 0 : Math.min(4.6, (t - 0.5) * 26), 0] })), arret: () => strip(0.95, 1 / 30, (t) => ({ v: [t < 1 ? 4.6 : Math.max(0, 4.6 - (t - 1) * 26), 0] })),
  virage: () => strip(0.95, 1 / 30, (t) => ({ v: [0, t < 1 ? 4.6 : Math.max(-4.6, 4.6 - (t - 1) * 26)] })),
  frappe: () => strip(HIT - 0.25, 1 / 30, (t) => strike(t)), basse: () => strip(HIT - 0.25, 1 / 30, (t) => strike(t, 'low')), saute: () => strip(HIT - 0.25, 1 / 30, (t) => strike(t, 'jump')),
  vide: () => strip(0, 1 / 40, (t) => (t < 0.4 ? { p: { action: 'whiff' }, a: { t } } : {})), choc: () => strip(0, 1 / 50, (t) => (t < 0.17 ? { p: { action: 'body' }, a: { t } } : {})), plongeon: () => strip(0.02, 1 / 48, dive), releve: () => strip(0.42, 1 / 30, dive),
  service: () => strip(0.4, 1 / 20, (t) => (t < 0.5 ? { a: { holding: true } } : { a: { toss: Math.max(0, 1 - (t - 0.5) / 0.38) } })),
};
/** Appel de balle : trois variantes de chaque côté, au plus haut du geste, puis le bras presque vertical en montée et en descente. */
clips.appel = () => [0, 1, 2].flatMap((k) => ([1, -1] as const).map((d) => ({ name: `appel ${k} ${d > 0 ? 'G' : 'D'}`, until: Number(q.get('t') ?? 0.45), at: (t: number) => ({ p: { calling: Math.max(0, 60 - t * 60) }, a: { callKind: k, callSide: d } }) })));
const asked = q.get('clip') ?? ''; const act2 = asked === 'gestes' || asked in CLIPS; const cells = act2 ? [] : clips[asked]?.() ?? sheet;
const canvas = document.querySelector<HTMLCanvasElement>('#c')!; const W = innerWidth; const H = innerHeight;
const r = new THREE.WebGPURenderer({ canvas, antialias: true }); await r.init(); r.setSize(W, H); r.setPixelRatio(1); r.toneMapping = THREE.AgXToneMapping; r.shadowMap.enabled = true;
const sc = new THREE.Scene(); sc.background = new THREE.Color(0x9a938a); sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x8a6a50, 1.9)); const sun = new THREE.DirectionalLight(0xffdcb0, 3.6); sun.position.set(4, 7, 6); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; sc.add(sun);
const fl = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardNodeMaterial({ color: 0xb8a88f })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true;
const cols = Number(q.get('cols') ?? 7); const gap = 1.75; const mid = (Math.ceil((asked === 'gestes' ? CLIP_NAMES.length : cells.length || COUNT) / cols) - 1) / 2; const view = q.get('view') ?? '34'; const turn = { front: 0, side: -Math.PI / 2, left: Math.PI / 2, back: Math.PI, '34': -0.6 }[view] ?? 0;
const make = q.get('model') ? await loadCharacterForDev(q.get('model')!) : () => mannequin(0xa3271c);
/** &tissu : pagne et mèche de contrôle sur le mannequin, aux noms attendus par cloth.ts. */
function dress(o: THREE.Object3D): THREE.Object3D {
  const chain = (on: string, names: string[], x: number, y: number, z: number, step: number, wide: number, tint: number): void => { let p: THREE.Object3D = o.getObjectByName(on)!; names.forEach((n, i) => { const b = new THREE.Bone(); b.name = n; if (i) b.position.y = -step; else b.position.set(x, y, z); p.add(b); const m = new THREE.Mesh(new THREE.BoxGeometry(wide, step * 0.96, 0.015), new THREE.MeshStandardNodeMaterial({ color: tint })); m.position.y = -step / 2; m.castShadow = true; b.add(m); p = b; }); };
  chain('pelvis', ['loin_f_1', 'loin_f_2', 'loin_f_3'], 0, -0.05, 0.17, 0.14, 0.16, 0xe8dcc0); chain('pelvis', ['loin_b_1', 'loin_b_2', 'loin_b_3'], 0, -0.05, -0.17, 0.14, 0.2, 0x2f7f8c); chain('head', ['hair_1', 'hair_2', 'hair_3', 'hair_4'], 0, 0.17, -0.1, 0.09, 0.05, 0x15100c); return o;
}
const FPS = 1 / 120;
cells.forEach((cell, i) => {
  const g = new THREE.Group(); const x = ((i % cols) - (cols - 1) / 2) * gap; const y = (mid - Math.floor(i / cols)) * 2.25; g.position.set(x, y, 0); const inner = new THREE.Group(); inner.rotation.y = turn; const m = make(); inner.add(m); g.add(inner); sc.add(g);
  const d = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.03, 24), fl.material); d.position.y = -0.015; d.receiveShadow = true; g.add(d);
  // Même enchaînement qu'en jeu (actors.ts) : allure, amortissement, appuis.
  const rig = new Rig(m); const pose = new Pose(); const target = new Pose(); const gait = new Gait(); const inertia = new Inertia(); const sf = new Spring(); const sl = new Spring(); const legs = new Spring(); const a = restInput(); const rest = restInput(); let wx = 0; let wz = 0; let loose = false;
  g.updateMatrixWorld(true); rig.setGround(y); let first = true;
  for (let t = 0; t <= cell.until + 1e-6; t += FPS) {
    const c = cell.at(t); const [f, l] = c.v ?? [0, 0]; if (first) { sf.set(f); sl.set(l); } sf.step(f, 30, FPS); sl.step(l, 30, FPS); const v = Math.hypot(sf.x, sl.x); const inv = 1 / Math.max(0.6, v);
    const fwd = sf.x * inv; const strafe = sl.x * inv; legs.step(legYawFor(fwd, strafe, v, legs.x), 15, FPS); Object.assign(a, rest, { legYaw: legs.x, lead: gait.lead, bob: gait.bob, hip: rig.pelvisHeight, time: t, speed: v, fwd, strafe, accF: sf.v, accS: sl.v }, c.a);
    const o = animate(target, { ...base, ...c.p } as PlayerState, a); inertia.step(target, pose, o.lift, Math.min(52, Math.max(13, o.rate * 1.3)), FPS, first); first = false;
    if (target.ik < 0.02) loose = true; else {
      if (loose) { loose = false; rig.apply(pose, inertia.lift); for (const s of [0, 1] as const) { const b = inner.worldToLocal(rig.bone(s ? 'foot_r' : 'foot_l')!.getWorldPosition(new THREE.Vector3())); gait.plant(s, wx + b.x, wz + b.z, 0); } }
      wx += l * FPS; wz += f * FPS; gait.update(target, pose, wx, wz, 0, l, f, FPS);
    }
  }
  rig.apply(pose, inertia.lift);
  const el = document.createElement('div'); el.textContent = cell.name; document.body.append(el); el.style.left = `${W / 2 + (x / (gap * cols)) * W}px`; el.style.top = `${H / 2 - ((y - 0.95 - 0.12) / (gap * cols)) * W}px`;
});

/** Même code qu'en jeu : de vrais `Actors` sur un match vide, avancés puis figés. */
if (act2) {
  await initPhysics();
  const who = Number(q.get('who') ?? 0); const variant = Number(q.get('variant') ?? 0);
  const tiles = asked === 'gestes' ? CLIP_NAMES.map((n) => ({ n, t: CLIPS[n][0].hold[1] > CLIPS[n][0].hold[0] ? CLIPS[n][0].hold[0] : CLIPS[n][0].end * 0.24 })) : (() => { const n = asked as MoveName; const c = CLIPS[n][0]; const from = Number(q.get('from') ?? 0); const to = Number(q.get('to') ?? Math.max(c.end, c.hold[1])); return Array.from({ length: COUNT }, (_, i) => ({ n, t: from + ((to - from) * i) / (COUNT - 1) })); })();
  tiles.forEach(({ n, t }, i) => {
    const m = new Match({ mode: 'duel' }, 1); const s = m.state; s.phase = 'pause'; (m.events as unknown[]).length = 0; const pair = CLIPS[n][0].pair; const two = pair || q.has('partner'); const [p0, p1] = s.players; p0.x = p0.z = 0; p0.yaw = Math.PI; p1.x = 0; p1.z = two ? 0.6 : 9; p1.yaw = 0;
    const cast = new Actors(m, () => (q.has('tissu') ? dress(make()) : make())); cast.list[0].temper(who); const ball = new THREE.Vector3(0, 1.4, 6); const DTT = 1 / 60; for (let k = 0; k < 20; k++) cast.update(m, 1, DTT, k * DTT, ball);
    for (let k = 0; k < variant; k++) cast.list[0].perform(n, {}, null, true); cast.release(0); cast.list[0].perform(n, { loop: q.has('loop'), ...(n === 'point-at-macaw' ? { lookAt: { x: 2.2, y: 3.4, z: 3 } } : {}), ...(n === 'walk-in' ? { x: 0, z: 6 } : {}) }, two ? cast.list[1] : null, true);
    const wait = pair ? 0.35 : 0; for (let e = 0; e < t + wait; e += DTT) cast.update(m, 1, DTT, 1 + e, ball);
    const o = cast.list[0].root.position; const g = new THREE.Group(); const cx = pair ? (o.x + cast.list[1].root.position.x) / 2 : o.x; const cz = pair ? (o.z + cast.list[1].root.position.z) / 2 : o.z; cast.group.position.set(-cx, 0, -cz); g.add(cast.group); g.rotation.y = turn; cast.list[1].root.visible = two;
    const x = ((i % cols) - (cols - 1) / 2) * gap; const y = (mid - Math.floor(i / cols)) * 2.25; const b = new THREE.Group(); b.position.set(x, y, 0); b.add(g); sc.add(b); const d = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.03, 24), fl.material); d.position.y = -0.015; d.receiveShadow = true; b.add(d);
    const el = document.createElement('div'); el.textContent = asked === 'gestes' ? n : `${Math.round(t * 1000)} ms`; document.body.append(el); el.style.left = `${W / 2 + (x / (gap * cols)) * W}px`; el.style.top = `${H / 2 - ((y - 0.95 - 0.12) / (gap * cols)) * W}px`; m.dispose();
  });
}
const h = (gap * cols * H) / W / 2; const cam = new THREE.OrthographicCamera(-gap * cols / 2, gap * cols / 2, h, -h, 0.1, 50); cam.position.set(0, 0.95 + 1.2, 12); cam.lookAt(0, 0.95, 0); r.setAnimationLoop(() => r.render(sc, cam));
