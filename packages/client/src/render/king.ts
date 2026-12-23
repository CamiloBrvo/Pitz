// Le roi sur son banc. Il ne joue pas, il juge : il suit la balle des yeux puis de la tête, respire,
// se penche quand l'échange dure, approuve un point de la main droite, et se redresse quand un ara est touché.
// Tout est ajouté à la pose assise du modèle ; aucune partie du jeu ne dépend de lui.
import * as THREE from 'three/webgpu';
import type { MatchEvent } from '@pitz/game-core';
import { windAt, windTime } from './wind.ts';

interface Point { readonly x: number; readonly y: number; readonly z: number }
type Mood = 'calm' | 'approve' | 'marvel' | 'end';

const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0); const Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion(); const p = new THREE.Quaternion(); const v = new THREE.Vector3(); const g = new THREE.Vector3();
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const ease = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** Montée, tenue, retour. */
const hold = (t: number, up: number, stay: number, down: number): number => (t < 0 ? 0 : t < up + stay ? ease(t / up) : ease(1 - (t - up - stay) / down));

/** Os tourné dans le repère du personnage (X vers sa gauche, Y haut, Z devant), à partir de sa pose assise. */
class Joint {
  readonly #b: THREE.Object3D; readonly #rest: THREE.Quaternion; readonly #parent: THREE.Quaternion; readonly #turn = new THREE.Quaternion();
  constructor(b: THREE.Object3D, body: THREE.Object3D) {
    this.#b = b; this.#rest = b.quaternion.clone(); const inv = body.getWorldQuaternion(new THREE.Quaternion()).invert(); this.#parent = b.parent!.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv);
  }
  reset(): void { this.#turn.identity(); }
  add(axis: THREE.Vector3, a: number): void { if (a) this.#turn.premultiply(q.setFromAxisAngle(axis, a)); }
  apply(): void { this.#b.quaternion.copy(p.copy(this.#parent).invert()).multiply(this.#turn).multiply(this.#parent).multiply(this.#rest); }
}

/** Ressort amorti : rejoint sa cible sans à-coup. */
class Spring {
  x = 0; v = 0; readonly #w: number; readonly #d: number;
  constructor(w: number, d = 1) { this.#w = w; this.#d = d; }
  to(target: number, dt: number): number { const n = Math.max(1, Math.ceil(dt * 90)); const h = dt / n; for (let i = 0; i < n; i++) { this.v += ((target - this.x) * this.#w * this.#w - 2 * this.#d * this.#w * this.v) * h; this.x += this.v * h; } return this.x; }
}

/** Faisceau de plumes, mèche ou étoffe : chaque maillon garde du retard sur le précédent. */
interface Soft { joints: Joint[]; pitch: Spring[]; roll: Spring[]; wind: number; lag: number; phase: number }

export class King {
  readonly object: THREE.Object3D;
  readonly #j = new Map<string, Joint>(); readonly #soft: Soft[] = []; readonly #faces: { mesh: THREE.Mesh; ix: Record<string, number> }[] = [];
  readonly #yaw = new Spring(4.6, 0.95); readonly #pitch = new Spring(4.6, 0.95); readonly #lean = new Spring(2.2); readonly #rise = new Spring(5, 0.8);
  #ex = 0; #ey = 0; #sx = 0; #sy = 0; #next = 0; #time = 0; #mood: Mood = 'calm'; #at = -99; #power = 1; #blink = 2; #blinkAt = -9; #smile = 0; #strain = 0; #seed = 0.37; #lastYaw = 0; #lastPitch = 0; #lastLean = 0; #aside = 0; #asideEnd = 4;

  constructor(model: THREE.Object3D) {
    this.object = model; model.updateMatrixWorld(true);
    const get = (n: string): Joint | null => { const b = model.getObjectByName(n); return b ? new Joint(b, model) : null; };
    for (const n of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'upperarm_l', 'eye_l', 'eye_r']) { const j = get(n); if (j) this.#j.set(n, j); }
    const chain = (stem: string, n: number, w: number, d: number, wind: number, lag: number, phase: number): void => {
      const joints: Joint[] = []; for (let i = 1; i <= n; i++) { const j = get(`${stem}_${i}`); if (j) joints.push(j); } if (!joints.length) return;
      this.#soft.push({ joints, pitch: joints.map((_, i) => new Spring(w * (1 - i * 0.16), d)), roll: joints.map((_, i) => new Spring(w * (1 - i * 0.16), d)), wind, lag, phase });
    };
    for (let i = 0; i < 5; i++) chain(`plume${i}`, 3, 9.5 + (i % 2) * 1.3, 0.16, 0.035, 0.10, i * 1.31);
    chain('hair', 4, 8, 0.5, 0.02, 0.07, 2.2); chain('sash', 3, 7, 0.4, 0.05, 0.02, 4.1);
    model.traverse((o) => { const m = o as THREE.Mesh; const d = m.morphTargetDictionary; if (d && m.morphTargetInfluences && 'blink' in d) this.#faces.push({ mesh: m, ix: d }); m.frustumCulled = false; });
  }

  #turn(n: string, ax: THREE.Vector3, a: number): void { this.#j.get(n)?.add(ax, a); }
  #rnd(): number { this.#seed = (this.#seed * 16807 + 0.1234567) % 1; return this.#seed; }
  #feel(m: Mood, power: number): void { this.#mood = m; this.#at = this.#time; this.#power = power; this.#blinkAt = this.#time + 0.05; }

  /** Mêmes événements que le public. */
  events(ev: readonly MatchEvent[]): void {
    for (const e of ev) {
      if (e.type === 'point') this.#feel(e.macaw >= 0 ? 'marvel' : 'approve', e.macaw >= 0 ? 1.2 : 0.8);
      else if (e.type === 'over') this.#feel('end', 1);
      else if (e.type === 'strike' && e.atMacaw) { this.#blinkAt = -9; this.#blink = this.#time + 1.6; this.#asideEnd = this.#time; this.#aside = 0; }
    }
  }

  /** `ball` : point regardé, dans le monde. `tension` : 0 à 1. */
  update(dt: number, ball: Point, tension: number): void {
    dt = Math.min(dt, 0.1); if (dt <= 0) return; const t = (this.#time += dt); const J = this.#j; for (const j of J.values()) j.reset();
    const since = t - this.#at; const m = this.#mood; const life = m === 'marvel' ? 5.4 : m === 'end' ? 7 : 2.6; if (m !== 'calm' && since > life) this.#mood = 'calm';
    // Où est la balle, vue du roi. Au repos, il lui arrive de regarder la foule ou les joueurs, jamais quand l'échange chauffe.
    if (t > this.#asideEnd) { const away = this.#aside === 0 && tension < 0.25 && m === 'calm' && this.#rnd() < 0.4; this.#aside = away ? (this.#rnd() - 0.5) * 1.5 : 0; this.#asideEnd = t + (away ? 1 + this.#rnd() * 1.4 : 3 + this.#rnd() * 5); }
    this.object.worldToLocal(v.set(ball.x, ball.y, ball.z)); v.y -= 1.17; const flat = Math.hypot(v.x, v.z);
    // Une balle derrière lui, ou à ses pieds, ne lui tord pas le cou.
    const yaw = clamp(Math.atan2(v.x, Math.max(v.z, 0.6)) + this.#aside, -1.2, 1.2); const pitch = clamp(-Math.atan2(v.y, Math.max(flat, 1)), -0.35, 0.62);
    // Les yeux partent d'abord, par saccades ; la tête suit et les yeux reviennent au centre.
    if (t > this.#next || Math.hypot(yaw - this.#sx, pitch - this.#sy) > 0.10) { this.#sx = yaw + (this.#rnd() - 0.5) * 0.02; this.#sy = pitch + (this.#rnd() - 0.5) * 0.02; this.#next = t + 0.35 + this.#rnd() * 0.9; }
    const head = this.#yaw.to(yaw * 0.86, dt); const nod = this.#pitch.to(pitch * 0.72, dt); const k = 1 - Math.exp(-dt * 32); this.#ex += (clamp(this.#sx - head, -0.5, 0.5) - this.#ex) * k; this.#ey += (clamp(this.#sy - nod, -0.3, 0.32) - this.#ey) * k;

    // Souffle : plus court quand la tension monte.
    const breath = Math.sin(t * (1.35 + tension * 0.9)); const heave = m === 'marvel' ? 1.6 : 1;
    const lean = this.#lean.to(m === 'marvel' || m === 'end' ? -0.05 : 0.03 + tension * 0.17, dt);
    // Geste : un signe de la main pour un point, le bras levé vers le terrain pour un ara ou la fin.
    const small = m === 'approve' ? hold(since, 0.45, 0.75, 0.8) * this.#power : 0; const big = m === 'marvel' ? hold(since, 0.55, 2.6, 1.3) : m === 'end' ? hold(since - 0.4, 0.8, 4, 1.4) : 0;
    const bow = m === 'approve' ? Math.sin(clamp((since - 0.15) / 1.1, 0, 1) * Math.PI * 2) * 0.09 : m === 'end' ? hold(since - 2, 0.7, 0.4, 0.8) * 0.16 : 0; const jolt = m === 'marvel' ? Math.exp(-since * 3.2) * Math.sin(since * 11) * 0.10 : 0; const up = this.#rise.to(big, dt);
    const slow = Math.sin(t * 0.31) * 0.018 + Math.sin(t * 0.47 + 1) * 0.012;
    this.#turn('spine_01', X, lean * 0.45 - up * 0.03); this.#turn('spine_01', Y, head * 0.05); this.#turn('spine_01', Z, slow);
    this.#turn('spine_02', X, lean * 0.35 - breath * 0.010 * heave); this.#turn('spine_02', Y, head * 0.08);
    this.#turn('spine_03', X, lean * 0.20 - breath * 0.016 * heave - up * 0.05); this.#turn('spine_03', Y, head * 0.10 + up * 0.05);
    this.#turn('clavicle_l', Z, breath * 0.014 * heave); this.#turn('clavicle_r', Z, -breath * 0.014 * heave - up * 0.12);
    // La tête compense l'inclinaison du buste : le regard reste sur la balle.
    this.#turn('neck_01', X, nod * 0.35 - lean * 0.45 + bow * 0.4 + breath * 0.008); this.#turn('neck_01', Y, head * 0.34); this.#turn('neck_01', Z, -slow * 0.6);
    this.#turn('head', X, nod * 0.65 - lean * 0.5 + bow * 0.6 + jolt); this.#turn('head', Y, head * 0.43); this.#turn('head', Z, -head * 0.05 + slow * 0.3);
    this.#turn('upperarm_r', X, -small * 0.42 - up * 1.02); this.#turn('upperarm_r', Z, -up * 0.20 - small * 0.05); this.#turn('lowerarm_r', X, -small * 0.50 + up * 0.10); this.#turn('hand_r', X, -small * 0.30 - up * 0.42);
    this.#turn('upperarm_l', X, breath * 0.008);
    this.#turn('eye_l', X, this.#ey); this.#turn('eye_l', Y, this.#ex); this.#turn('eye_r', X, this.#ey); this.#turn('eye_r', Y, this.#ex);
    for (const j of J.values()) j.apply();

    // Plumes, cheveux, écharpe : ils retardent sur la tête et prennent le vent.
    const wy = (head - this.#lastYaw) / dt; const turn = nod + bow + jolt + lean; const wp = (turn - this.#lastPitch) / dt; this.#lastYaw = head; this.#lastPitch = turn; const wl = (lean - this.#lastLean) / dt; this.#lastLean = lean;
    const o = this.object.matrixWorld.elements; windAt(o[12], o[14], windTime(), g); q.setFromRotationMatrix(this.object.matrixWorld).invert(); g.applyQuaternion(q);
    for (const c of this.#soft) for (let i = 0; i < c.joints.length; i++) {
      const u = (i + 1) / c.joints.length; const gust = Math.sin(t * (2.1 + c.phase * 0.13) + c.phase - i * 0.7) * 0.5 + Math.sin(t * 5.3 + c.phase * 2 - i) * 0.2; const f = c.wind * u;
      const a = c.pitch[i].to(clamp(-wp * c.lag * u + g.z * f + gust * f * (0.5 + Math.hypot(g.x, g.z)), -0.5, 0.5), dt); const b = c.roll[i].to(clamp(wy * c.lag * u - g.x * f + gust * f * 0.6 - wl * 0.02, -0.5, 0.5), dt);
      const j = c.joints[i]; j.reset(); j.add(X, a); j.add(Z, b); j.apply();
    }

    // Visage
    if (t > this.#blink) { this.#blinkAt = t; this.#blink = t + 1.8 + this.#rnd() * 4.2; } const since2 = t - this.#blinkAt; const lid = since2 < 0 || since2 > 0.24 ? 0 : since2 < 0.08 ? since2 / 0.08 : 1 - (since2 - 0.08) / 0.16;
    const soft = 1 - Math.exp(-dt * 5); this.#smile += ((m === 'marvel' ? 0.62 : m === 'end' ? 0.5 : small * 0.32) - this.#smile) * soft; this.#strain += ((m === 'calm' ? tension * 0.22 : 0) - this.#strain) * soft; const awe = m === 'marvel' ? hold(since, 0.18, 0.5, 0.8) * 0.28 : 0;
    for (const f of this.#faces) { const w = f.mesh.morphTargetInfluences!; const x = f.ix; if ('blink' in x) w[x.blink] = Math.max(lid, clamp(this.#ey * 0.7, 0, 0.35)); if ('smile' in x) w[x.smile] = this.#smile; if ('strain' in x) w[x.strain] = this.#strain; if ('shout' in x) w[x.shout] = awe; }
  }
}
