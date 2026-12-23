import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, COURT, DT, PHYSICS, PLAYERS, Path, wrap, type BallState, type Match, type PlayerState, type Quality, type StrikeKind } from '@pitz/game-core';
import type { ClipName, PerformOptions } from '../app/contracts.ts';
import { SERVE_SIDE, animate, legYawFor, restInput } from './animate.ts';
import { Cloth } from './cloth.ts';
import { Gait } from './gait.ts';
import { Handover, PAUSE, nextServer, type Porter } from './handover.ts';
import { CLIPS, carry, Face, Reactions, Sampler, overlay, temper, type Clip, type MoveName, type Troupe } from './performance.ts';
import { Glide, HOLD, Inertia, Pose, Rig, Spring, mannequin } from './rig.ts';

/** Fournit le corps d'un joueur : modèle 3D si disponible, sinon mannequin. */
export type BodyFactory = (team: 0 | 1, index: number) => THREE.Object3D;
export const greyBodies: BodyFactory = (team) => mannequin(team === 0 ? 0xa3271c : 0x1f7f8c);

const S = PLAYERS.strike; const R = PHYSICS.ball.radius;
/** Anticipation du contact, en pas de simulation. */
const AHEAD = 13;
/** Le corps glisse au plus de cette distance vers la balle, bien moins que l'allonge de la règle ; le reste revient à la balle. */
const MAX_SHIFT = 0.8;
/** Recalage maximal de la balle affichée : au-delà, un saut se verrait plus que l'écart. */
const MAX_FIX = 0.6;
/** Durée du recalage de la balle après la frappe, en secondes. */
const STICK = 0.1;

/** Frappes et pas récents, lus par les effets. Anneau fixe : aucune allocation en jeu. */
export interface Hit { n: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; quality: Quality; kind: StrikeKind; speed: number; charge: number; soft: boolean }
export const hits = { count: 0, ring: Array.from({ length: 8 }, (): Hit => ({ n: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, quality: 'poor', kind: 'normal', speed: 0, charge: 0, soft: false })) };
/** Pas posés, dans un tableau circulaire : le pas numéro `n` est à `ring[n % 16]`. `player` : indice du joueur dans `state.players` ; `foot` : 0 gauche, 1 droit ; `speed` en m/s. */
export const steps = { count: 0, ring: Array.from({ length: 16 }, () => ({ n: -1, player: -1, foot: 0, x: 0, z: 0, speed: 0 })) };

class Actor implements Porter {
  readonly root = new THREE.Group();
  readonly #rig: Rig;
  readonly #pose = new Pose(); readonly #target = new Pose(); readonly #gait = new Gait(); readonly #inertia = new Inertia(); readonly #glide = new Glide(); readonly #turn = new Spring(); readonly #legs = new Spring(); readonly #velX = new Spring(); readonly #velZ = new Spring();
  readonly #a = restInput();
  readonly #pelvis: THREE.Object3D | null;
  px = 0; pz = 0; pyaw = 0; x = 0; z = 0; yaw = 0;
  #loose = false;
  /** Décalage visuel du corps vers la balle, dans le monde. */
  #ox = 0; #oz = 0;
  /** Dernier contact : place de la balle, instant, décalage restant. */
  readonly #hit = new THREE.Vector3(); #hitTick = -999; readonly #fix = new THREE.Vector3(); #fixed = false;
  /** Partie haute du corps qui prend la balle, ou nul pour la hanche. */
  #upper: 'elbow' | 'shoulder' | null = null;
  #near = 0; #near0 = 0; #side: 1 | -1 = 1; #toss = 0; #held = false;

  readonly id: number;
  #shock = -1;
  constructor(body: THREE.Object3D, id = 0) {
    this.id = id;     this.root.add(body); this.#rig = new Rig(body); this.#pelvis = this.#rig.bone('pelvis'); this.#a.hip = this.#rig.pelvisHeight; this.#temper = temper(id); this.#face = new Face(body, id + 1); this.#cloth = new Cloth(body, this.root, id);
  }

  // --- Gestes hors échange ---------------------------------------------------
  #temper; readonly #face: Face; readonly #cloth: Cloth; readonly #sampler = new Sampler(); readonly #gesture = new Pose();
  #clip: Clip | null = null; #opts: PerformOptions = NONE; #time = 0; #flip = false; #uses = 0; #speed = 1; #until = Infinity;
  /** Une cinématique tient ce joueur : la mise en scène automatique n'y touche plus. */
  owned = false;
  /** Geste à deux : l'autre corps, et qui mène. */
  #mate: Actor | null = null; #lead = true; #wait = false; #waited = 0; #turned = 0;
  /** Écart entre le corps affiché et la simulation, et vitesse affichée. */
  #dx = 0; #dz = 0; #dyaw = 0; #mx = 0; #mz = 0; #weight = 0; #blend = 9; #snap = false; #calm = 0; #index = 0; #glance = 0; #glanceAt = 2;
  /** Change de tempérament : planche de contrôle. */
  temper(id: number): void { this.#temper = temper(id); }
  get performing(): boolean { return this.#clip !== null; }

  perform(name: MoveName, o: PerformOptions, mate: Actor | null, owned: boolean, until = Infinity): void {
    const set = CLIPS[name]; const pair = set[0].pair && mate !== null;
    // Le partenaire a déjà lancé ce geste à deux : on y est.
    if (pair && this.#mate === mate && this.#clip && (this.#clip === set[0] || this.#clip === set[1]) && this.#time < 0.6) { this.owned = this.owned || owned; return; }
    this.#drop(); const solo = set.length > 1 && !set[0].pair ? set[(this.id + this.#uses++) % set.length] : set[0];
    this.#start(solo, o, owned, until); if (!mate) return; this.#mate = mate; this.#lead = true;
    if (!pair) return; this.#wait = true; this.#waited = 0; this.#speed = o.speed ?? 1;
    // L'autre rôle suit le meneur ; la consolation laisse l'autre à sa peine.
    if (set.length > 1) { mate.#drop(); mate.#start(set[1], o, owned, until); mate.#mate = this; mate.#lead = false; mate.#speed = this.#speed; mate.#opts = NONE; mate.#wait = true; }
    else if (name === 'console' && !mate.#clip) mate.perform('dejected', NONE, null, owned, until);
  }
  /** Copie au repos du joueur, prise à la fin du match : la simulation y garde figées la dernière vitesse et la dernière action. */
  #still: PlayerState | null = null; #coast = false;
  #start(c: Clip, o: PerformOptions, owned: boolean, until: number): void { this.#clip = c; this.#opts = o; this.#time = 0; this.#turned = 0; this.#speed = (o.speed ?? 1) * this.#temper.tempo; this.#flip = c.mirror && !c.aim && this.#temper.flip; this.owned = owned; this.#until = until; this.#wait = false; this.#blend = 0; }
  /** Quitte un geste à deux sans laisser l'autre étreindre le vide. */
  #drop(): void { const m = this.#mate; this.#mate = null; if (m && m.#mate === this && m.#clip?.pair) { m.#mate = null; const own = m.owned; const u = m.#until; m.#clip = null; m.perform('cheer-arms', NONE, null, own, u); } }
  release(): void { if (!this.#clip) { this.owned = false; return; } this.#drop(); this.#clip = null; this.owned = false; this.#blend = 0; }

  /** Avance le geste et déplace le corps affiché. Rien n'est écrit dans la simulation. */
  #act(p: Readonly<PlayerState>, sx: number, sz: number, syaw: number, live: boolean, s0: boolean, dt: number): void {
    const c = this.#clip; const o = this.#opts; const move = Math.hypot(p.vx, p.vz); this.#blend += dt;
    if (!c) {
      if (this.#run || s0) { this.#home(p, sx, sz, syaw, live, dt); return; }
      // Fin de match : la simulation s'arrête net, le corps finit sa foulée.
      if (this.#coast) { const e = Math.exp(-5 * dt); this.#mx *= e; this.#mz *= e; this.#dx += this.#mx * dt; this.#dz += this.#mz * dt; if (Math.hypot(this.#mx, this.#mz) < 0.3) this.#coast = false; return; }
      // Retour vers la simulation : au pas entre deux échanges, tout de suite si le jeu a repris.
      const k = Math.exp(-(live ? 9 : 5) * dt); const d = Math.hypot(this.#dx, this.#dz); const max = live ? 9 : 3.6; const step = Math.min(d * (1 - k), max * dt) * (live ? 1 : 0.06 + 0.94 * ease(this.#blend / 0.5)); if (d > 0.001) { this.#mx = dt > 0 ? (-this.#dx / d) * (step / dt) : 0; this.#mz = dt > 0 ? (-this.#dz / d) * (step / dt) : 0; this.#dx *= 1 - step / d; this.#dz *= 1 - step / d; } else this.#dx = this.#dz = this.#mx = this.#mz = 0;
      this.#dyaw *= k; this.#weight = Math.max(0, this.#weight - dt / 0.22); return;
    }
    this.#until -= dt; if (this.#until <= 0) { this.release(); return; }
    this.#weight = Math.min(1, this.#weight + dt / 0.12); const m = this.#mate; let x = sx + this.#dx; let z = sz + this.#dz; let yaw = syaw + this.#dyaw;
    let gx = NaN; let gz = 0; let gyaw = NaN; let pace = 1.45 * this.#speed; const walk = c.walk;
    if (o.x !== undefined && o.z !== undefined) { gx = o.x; gz = o.z; } if (o.yaw !== undefined) gyaw = o.yaw;
    if (!this.owned && move > 0.8) { gx = sx; gz = sz; gyaw = syaw; pace = 6; }
    if (m && c.pair) {
      const mx = m.root.position.x; const mz = m.root.position.z; const my = Math.PI - m.root.rotation.y; const bx = Math.sin(my); const bz = -Math.cos(my);
      if (c.aside) {
        // À côté de l'autre, sur le flanc le plus proche, tourné vers lui.
        const s = (x - mx) * -bz + (z - mz) * bx > 0 ? 1 : -1; if (this.#wait) this.#flip = s > 0; const q = this.#flip ? 1 : -1; gx = mx + bx * c.gap - bz * c.aside * q; gz = mz + bz * c.gap + bx * c.aside * q; gyaw = Math.atan2(mx - x, z - mz);
      } else if (this.#wait || !this.#lead) { const d = Math.hypot(x - mx, z - mz) || 1; gyaw = Math.atan2(mx - x, z - mz); if (this.#lead) { if (!(gx === gx)) { gx = mx + ((x - mx) / d) * c.gap; gz = mz + ((z - mz) / d) * c.gap; } } else if (this.#wait && m.#opts.x !== undefined) { gx = mx + ((x - mx) / d) * c.gap; gz = mz + ((z - mz) / d) * c.gap; } }
      const d = c.aside ? Math.hypot(gx - x, gz - z) : Math.abs(Math.hypot(x - mx, z - mz) - c.gap); pace = d > 1.6 ? 5.2 : 1.9;
      if (this.#wait && this.#lead) {
        this.#waited += dt; if (d < (c.aside ? 0.16 : 0.22) || this.#waited > 4) { this.#wait = false; this.#time = 0; m.#wait = false; if (!c.aside) m.#time = 0; }
      }
      if (!this.#wait && !this.#lead) {
        // Rôle porté par le meneur : même horloge, place fixe devant lui.
        this.#time = m.#time - dt * this.#speed; const gap = c.gap + (c.hold[1] > c.hold[0] ? 0 : 0.34 * ease((m.#time - c.end + 0.6) / 0.6)); gx = mx + bx * gap; gz = mz + bz * gap; gyaw = my + Math.PI; const k = 1 - Math.exp(-18 * dt); this.#mx = this.#mz = 0; x += (gx - x) * k; z += (gz - z) * k; yaw += wrap(gyaw - yaw) * k; gx = NaN; gyaw = NaN;
      }
    } else if (!(gyaw === gyaw) && !walk) { const l = o.lookAt; if (m) gyaw = Math.atan2(m.root.position.x - x, z - m.root.position.z); else if (l && (c.aim || Math.abs(wrap(Math.atan2(l.x - x, z - l.z) - yaw)) > 1.1)) gyaw = Math.atan2(l.x - x, z - l.z) - (c.aim ? 0.3 : 0); }
    if (!this.#wait) this.#time += dt * this.#speed;
    this.#sampler.read(c, this.#time, o.loop ?? false, this.#flip, this.#temper.amp);
    let tx = 0; let tz = 0; const f = this.#sampler;
    if (gx === gx) {
      const ex = gx - x; const ez = gz - z; const d = Math.hypot(ex, ez); if (d > 0.015) { const v = Math.min(pace, d * (pace > 3 ? 7 : 4) + 0.05); tx = (ex / d) * v; tz = (ez / d) * v; } if (d > 0.5 && !(m && c.pair)) gyaw = Math.atan2(ex, -ez);
    } else if (!this.#wait) { const v = f.vf * this.#speed; const sn = Math.sin(yaw); const cs = -Math.cos(yaw); tx = sn * v; tz = cs * v; }
    const acc = 1 - Math.exp(-(pace > 3 || f.vf > 0 ? 16 : 9) * dt); this.#mx += (tx - this.#mx) * acc; this.#mz += (tz - this.#mz) * acc; if (Math.hypot(this.#mx, this.#mz) < 0.03 && tx === 0) this.#mx = this.#mz = 0;
    x += this.#mx * dt; z += this.#mz * dt;
    if (!this.owned) { const cx = clamp(x, Math.abs(z) < ALLEY_Z ? -3.1 : -6.4, Math.abs(z) < ALLEY_Z ? 3.1 : 6.4); const cz = clamp(z, -18.6, 18.6); if (Math.abs(cx - x) < 0.4) x = cx; z = cz; }
    // Rotation propre au geste (vrille, porté), ajoutée au cap ; gyaw la mène ailleurs sinon.
    const spin = -(f.yaw - this.#turned); this.#turned = f.yaw; yaw += spin; if (gyaw === gyaw && (this.#lead || this.#wait) && Math.abs(f.yaw) < 0.01) yaw += clamp(wrap(gyaw - yaw) * (1 - Math.exp(-8 * dt)), -7 * dt, 7 * dt);
    this.#dx = x - sx; this.#dz = z - sz; this.#dyaw = wrap(yaw - syaw);
  }

  /**
   * Entre deux échanges, puis juste après la remise en jeu. La simulation replace les joueurs d'un coup ; le corps affiché, lui, y court.
   * Les ordres du joueur passent toujours tels quels : ce trajet s'y ajoute, il ne les remplace pas.
   */
  #home(p: Readonly<PlayerState>, sx: number, sz: number, syaw: number, live: boolean, dt: number): void {
    const x = sx + this.#dx; const z = sz + this.#dz; const cmd = this.#cmd > 0; let tx = 0; let tz = 0; let acc = 9; let to = NaN; this.#weight = Math.max(0, this.#weight - dt / 0.22);
    if (live) {
      const d = Math.hypot(this.#dx, this.#dz); const v = Math.min(d > 3 ? 7 : 6.2, d * 6); if (d > 0.001) { tx = (-this.#dx / d) * v; tz = (-this.#dz / d) * v; } acc = 15; if (d > 1.1 && Math.hypot(p.vx, p.vz) < 0.5 && !this.has) to = Math.atan2(tx, -tz);
      if (d < 0.012 && Math.hypot(this.#mx, this.#mz) < 0.1) { this.#run = false; this.#dx = this.#dz = this.#mx = this.#mz = 0; }
    } else if (this.#job) {
      // Vers la balle, en s'arrêtant juste derrière elle.
      const ex = this.#jx - x; const ez = this.#jz - z; const d = Math.hypot(ex, ez) || 1; const g = d - 0.44; const v = clamp(g * 6, -1.2, 6); tx = (ex / d) * v; tz = (ez / d) * v; acc = 12;
      // Elle roule encore : on court avec elle.
      if (dt > 0) { const b = 1 - Math.exp(-14 * dt); this.#jvx += (clamp((this.#jx - this.#jpx) / dt, -6, 6) - this.#jvx) * b; this.#jvz += (clamp((this.#jz - this.#jpz) / dt, -6, 6) - this.#jvz) * b; this.#jpx = this.#jx; this.#jpz = this.#jz; if (this.#stoop < 0) { tx += this.#jvx; tz += this.#jvz; const l = Math.hypot(tx, tz); if (l > 6.4) { tx *= 6.4 / l; tz *= 6.4 / l; } } } to = Math.atan2(ex, -ez);
    } else {
      const ex = this.#homeX - x; const ez = this.#homeZ - z; const d = Math.hypot(ex, ez);
      if (cmd) {
        // Aux commandes : on ne ramène le joueur que si la remise en jeu le laisserait trop loin de sa place.
        const need = (d - (this.#serving ? 0.9 : 3)) / Math.max(0.2, this.#left); const v = Math.min(6, need) * ease((need - 1.2) / 2); if (v > 0 && d > 0.01) { tx = (ex / d) * v; tz = (ez / d) * v; } acc = 6;
      } else if (this.#going) { const v = d > 0.01 ? Math.min(6.2, Math.max(2.2, d / Math.max(0.2, this.#left - 0.25)), d * 5) : 0; if (d > 0.01) { tx = (ex / d) * v; tz = (ez / d) * v; } to = d > 0.9 ? Math.atan2(ex, -ez) : this.#homeYaw; }
    }
    const k = 1 - Math.exp(-acc * dt); this.#mx += (tx - this.#mx) * k; this.#mz += (tz - this.#mz) * k; this.#dx += this.#mx * dt; this.#dz += this.#mz * dt;
    if (to === to) { const yaw = syaw + this.#dyaw; this.#dyaw = wrap(yaw + clamp(wrap(to - yaw) * (1 - Math.exp(-11 * dt)), -10 * dt, 10 * dt) - syaw); } else if (live || cmd) this.#dyaw *= Math.exp(-10 * dt);
  }
  /** Corvée de balle : place visée, temps depuis qu'il se baisse, temps avant l'arrivée de la balle, temps depuis la réception. */
  #job = false; #jx = 0; #jz = 0; #jpx = 0; #jpz = 0; #jvx = 0; #jvz = 0; #stoop = -1; #await = -1; #caught = 9; #has = false;
  get tied(): boolean { return this.owned || this.#clip?.pair === true || this.#cmd > 0; }
  /** Occupé hors des gestes : on ne lui en demande pas d'autre. */
  get busy(): boolean { return this.#going || this.#job || this.#cmd > 0 || this.#await >= 0 || this.#has; }
  fetch(x: number, z: number): void { if (!this.#job) { this.#job = true; this.#jpx = x; this.#jpz = z; this.#jvx = this.#jvz = 0; this.#stoop = -1; this.#going = false; if (this.#clip) this.release(); } if (this.#stoop < 0) { this.#jx = x; this.#jz = z; } }
  stoop(): void { this.#stoop = 0; } get stooped(): number { return this.#stoop; }
  free(): void { this.#job = false; this.#stoop = -1; }
  await(left: number): void { this.#await = left; if (left >= 0 && this.#clip && !this.owned) this.release(); }
  get has(): boolean { return this.#has; } set has(on: boolean) { if (on && !this.#has) this.#caught = 0; this.#has = on; }
  palms(out: THREE.Vector3): THREE.Vector3 { this.#rig.held(true, this.root, out); this.#rig.held(false, this.root, w); return out.add(w).multiplyScalar(0.5); }

  /** Pose le geste par-dessus la posture de déplacement, puis vise ce qu'il doit montrer. */
  #gestures(a: ReturnType<typeof restInput>, x: number, z: number, yaw: number): number {
    const c = this.#clip!; const g = this.#gesture; const f = this.#sampler; f.cup = c.ball !== null; const run = clamp(Math.hypot(this.#mx, this.#mz) / 1.3, 0, 1); f.pose(g); const m = this.#mate;
    let upper = 1; if (this.#wait && m && c.pair) upper = clamp(1.6 - Math.hypot(m.root.position.x - x, m.root.position.z - z) * 0.45, 0, 1);
    // Main sur un corps accroupi : on se penche au lieu d'étirer le bras.
    if (m && c.aside) { m.#rig.point('spine_03', 0, 1.35, -0.1, m.root, v); const low = clamp((1.18 - v.y) * 1.1, 0, 1); g.y -= 0.34 * low; g.add(1, 0.3 * low); g.add(2, 0.25 * low); g.z -= 0.08 * low; g.width += 0.04 * low; }
    if (c.aim && this.#opts.lookAt) {
      const l = this.#opts.lookAt; const w = ease((this.#time - 0.24) / 0.16) * (1 - ease((this.#time - 1.95) / 0.3)); const s = yaw; const dx = l.x - x; const dy = l.y - 1.3; const dz = l.z - z; const d = Math.hypot(dx, dy, dz) || 1; const px = -(dx * Math.cos(s) + dz * Math.sin(s)) / d; const front = (dx * Math.sin(s) - dz * Math.cos(s)) / d; g.hand(false, -0.17 + px * 0.95, 1.3 + (dy / d) * 0.95 + g.y, front * 0.95, w); g.er = 0.6; this.#index = w;
    }
    overlay(this.#target, g, run, upper, c.walk);
    // Regard : point demandé, partenaire, ou droit devant.
    const l = this.#opts.lookAt; const k = f.look; let ly = 0; let lp = 0; let has = false; if (l) { v.set(l.x, l.y, l.z); has = true; } else if (m) { v.set(m.root.position.x, 1.5, m.root.position.z); has = true; }
    if (has) { const bx = v.x - x; const bz = v.z - z; ly = clamp(-wrap(Math.atan2(bx, -bz) - yaw), -1.2, 1.2); lp = clamp(-Math.atan2(v.y - 1.45, Math.max(0.6, Math.hypot(bx, bz))), -0.8, 0.6); }
    a.lookYaw = ly * k; a.lookPitch = lp * k; const t = this.#target; t.add(4, a.lookPitch * 0.45, a.lookYaw * 0.42); t.add(5, a.lookPitch * 0.45, a.lookYaw * 0.45); t.add(3, 0, a.lookYaw * 0.13);
    for (let i = 0; i < 4; i++) this.#face.want[i] = clamp(f.face(i), 0, 1) * upper;
    return f.lift;
  }

  /** `served` : remise en jeu après un point. Le corps garde sa place affichée et rejoint la sienne en courant : jamais de coupe. */
  capture(p: Readonly<PlayerState>, tick: number, bx: number, by: number, bz: number, first: boolean, served: boolean): void {
    const jump = first || Math.hypot(p.x - this.#sx1, p.z - this.#sz1) > 1.5; const keep = served && !this.#snap;
    if (keep) {
      if (this.#clip) this.release(); this.#dx = this.#vx1 - p.x; this.#dz = this.#vz1 - p.z; this.#dyaw = wrap(this.#vyaw - p.yaw); if (this.#cmd > 0) { this.#mx += this.#pvx; this.#mz += this.#pvz; }
      this.#ox = this.#oz = 0; this.#hitTick = -999; this.#blend = 9; this.#going = false; this.#run = true; this.#cam = true;
    } else if (jump) { this.#going = this.#run = false; this.#ox = this.#oz = this.#dx = this.#dz = this.#dyaw = this.#mx = this.#mz = 0; this.#hitTick = -999; this.#snap = true; this.#cloth.settle(); if (this.#clip && !this.owned) this.release(); this.#blend = 9; }
    const cut = jump || keep; this.#sx0 = cut ? p.x : this.#sx1; this.#sz0 = cut ? p.z : this.#sz1; this.pyaw = cut ? p.yaw : this.yaw; this.#pvx = p.vx; this.#pvz = p.vz;
    if (!cut && this.#dug && this.#hitTick !== tick) {
      this.#hitTick = tick; this.#hit.set(bx, by, bz); this.#fixed = false;
    }
    this.#dug = false; this.#sx1 = p.x; this.#sz1 = p.z; this.yaw = p.yaw;
  }
  /** Retour à sa place : au trot pendant la pause, puis après la remise en jeu ; but ; temps qui reste ; ordres récents du joueur ; dernière place affichée. */
  #going = false; #run = false; #homeX = 0; #homeZ = 0; #homeYaw = 0; #left = 0; #serving = false; #cmd = 0; #pvx = 0; #pvz = 0; #cam = false; #body = true; #cx = 0; #cz = 0; #vx1 = 0; #vz1 = 0; #vyaw = 0; #sx0 = 0; #sx1 = 0; #sz0 = 0; #sz1 = 0;
  /** Un autre joueur frappe : chacun réagit après son propre délai. */
  alert(): void { this.#alert = -(0.06 + 0.035 * ((this.id * 3) % 4)); }
  #alert = 9;
  /** Pas du dernier point vu en jeu : les doublures des cinématiques, en pause sans point, ne rentrent pas à leur place. */
  pointTick = -1;
  /** Même placement que la remise en jeu de `match.ts` : le serveur suivant est connu dès le point marqué. */
  #goHome(p: Readonly<PlayerState>, m: Match, dt: number): boolean {
    const s = m.state; if (s.phase !== 'pause' || s.phaseTick !== this.pointTick || m.config.endless) { if (s.phase !== 'serve') this.#cmd = 0; this.#going = false; return false; }
    // Une touche de déplacement reprend la main sur-le-champ, au milieu d'un geste ou du retour.
    this.#cmd = Math.max(0, this.#cmd - dt); if (Math.hypot(p.vx, p.vz) > 0.25 && s.tick - s.phaseTick > 14 && !this.owned) { this.#cmd = 0.45; this.#going = false; if (this.#clip) this.release(); }
    const n = m.playersPerTeam; const d = p.team === 0 ? 1 : -1; const slot = p.id % n; const serving = (this.#serving = p.id === nextServer(m)); this.#left = (PAUSE - (s.tick - s.phaseTick)) * DT;
    this.#homeX = n === 1 || serving ? 0 : slot === 0 ? -1.6 : 1.6; this.#homeZ = d * (serving ? COURT.serveZ : n === 1 ? 9 : p.team === s.serving ? 5 : slot === 0 ? 6 : 12); this.#homeYaw = p.team === 0 ? 0 : Math.PI;
    if (this.#going || this.owned || this.#job || this.#cmd > 0) return true;
    // Le geste a droit à sa part : on ne part que quand il le faut, plus tard encore si l'on est dans les bras de l'autre.
    const far = Math.hypot(this.#vx1 - this.#homeX, this.#vz1 - this.#homeZ); if (!this.#has && this.#left > Math.min(this.#clip?.pair ? 1.1 : 1.75, far / 4.6 + 0.45)) return true;
    this.release(); this.#going = true; this.#blend = 0; return true;
  }
  #hitId = -1; #dug = false; #after = false; #since = 0;
  /** Une frappe de ce joueur vient d'être simulée : le prochain `capture` en garde le point de contact. */
  struck(id: number): void { this.#dug = true; this.#hitId = id; }

  /** `ball` est la balle affichée : elle est recalée contre la hanche autour de la frappe, puis rendue à sa trajectoire. */
  update(p: Readonly<PlayerState>, m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3): void {
    const a = this.#a; const s = m.state; const live = s.phase === 'rally' || s.phase === 'serve';
    let yaw = this.pyaw + wrap(this.yaw - this.pyaw) * alpha; let x = this.#sx0 + (this.#sx1 - this.#sx0) * alpha; let z = this.#sz0 + (this.#sz1 - this.#sz0) * alpha;
    const between = this.#goHome(p, m, dt); if (live && this.#clip && !this.owned) this.release();
    if (s.phase !== 'over') { this.#still = null; this.#coast = false; }
    else { if (!this.#still) { this.#still = { ...p, vx: 0, vz: 0, action: 'idle', actionTick: s.tick }; this.#coast = true; this.#mx = p.vx; this.#mz = p.vz; } p = this.#still; }
    this.#act(p, x, z, yaw, live, between, dt);
    // La caméra suit le corps, sauf pendant un geste ; d'un repère à l'autre, elle glisse.
    { const body = this.#clip === null; const px = x + (body ? this.#dx : 0); const pz = z + (body ? this.#dz : 0); if (this.#snap) this.#cx = this.#cz = 0; else if (body !== this.#body || this.#cam) { this.#cx = this.px - px; this.#cz = this.pz - pz; } else { const e = Math.exp(-4.5 * dt); this.#cx *= e; this.#cz *= e; } this.#body = body; this.#cam = false; this.px = this.x = px + this.#cx; this.pz = this.z = pz + this.#cz; }
    x += this.#dx; z += this.#dz; yaw += this.#dyaw; this.#vx1 = x; this.#vz1 = z; this.#vyaw = yaw; const acting = this.#clip !== null;
    // Le regard et le buste visent tout de suite ; le bassin et les jambes suivent, avec un léger retard continu.
    const aim = yaw; const snap = this.#snap; if (snap) this.#turn.set(yaw); else if (dt > 0) { this.#turn.x = yaw + wrap(this.#turn.x - yaw); this.#turn.step(yaw, acting ? 34 : p.action === 'dive' ? 30 : 24, dt); } yaw = this.#turn.x; const twist = clamp(-wrap(aim - yaw), -0.9, 0.9); a.twist = twist;
    const fx = Math.sin(yaw); const fz = -Math.cos(yaw);
    // Vitesse montrée : celle de la simulation, plus celle du geste.
    const own = acting && (this.owned || Math.hypot(p.vx, p.vz) <= 0.8); const alone = own; const vx = alone ? this.#mx : p.vx + (acting ? 0 : this.#mx); const vz = alone ? this.#mz : p.vz + (acting ? 0 : this.#mz);
    a.t = (s.tick - p.actionTick + alpha) * DT; a.time = time; if (this.#alert < 9) this.#alert += dt; a.alert = this.#alert < 0 ? 9 : this.#alert;
    if (p.action === 'body' && p.actionTick !== this.#shock) { this.#shock = p.actionTick; const dx = s.ball.x - p.x; const dz = s.ball.z - p.z; const d = Math.hypot(dx, dz) || 1; const cy = Math.cos(p.yaw); const sy = Math.sin(p.yaw); a.shockX = -(dx * cy + dz * sy) / d; a.shockZ = (dx * sy - dz * cy) / d; a.shockY = s.ball.y; }
    // Vitesse affichée et accélération lissée.
    if (snap) { this.#velX.set(vx); this.#velZ.set(vz); this.#legs.set(0); }
    else if (dt > 0) { this.#velX.step(vx, 30, dt); this.#velZ.step(vz, 30, dt); }
    const sx = this.#velX.x; const sz = this.#velZ.x; a.speed = Math.hypot(sx, sz); const inv = 1 / Math.max(0.6, a.speed);
    a.fwd = (sx * fx + sz * fz) * inv; a.strafe = -(sx * -fz + sz * fx) * inv; const ax = this.#velX.v; const az = this.#velZ.v; a.accF = ax * fx + az * fz; a.accS = -(ax * -fz + az * fx);
    if (dt > 0) this.#legs.step(legYawFor(a.fwd, a.strafe, a.speed, this.#legs.x), 15, dt); a.legYaw = this.#legs.x;
    a.lead = this.#gait.lead; a.bob = this.#gait.bob;

    // Contact : prévu pendant la frappe armée, connu ensuite.
    const since = (s.tick - this.#hitTick + alpha) * DT; const after = this.#hitTick > 0 && since < 0.45 && since > -0.05;
    let near = 0; let go = 0;
    if (after) near = since < 0.05 ? 1 : Math.exp(-(since - 0.05) * 9);
    else if (live && (p.action === 'swing' || p.action === 'charge' || p.action === 'dive') && !(s.phase === 'serve' && !s.tossed)) {
      const n = predict(p, s.ball); if (n >= 0) { near = Math.max(0, 1 - Math.max(0, n - alpha) / (AHEAD - 2)); this.#hit.set(hx, hy, hz); go = near; if (p.action === 'charge') near *= 0.35; }
    }
    // L'anticipation monte vite mais jamais d'un coup ; au contact, elle est entière.
    if (!after) this.#near0 = this.#near;
    this.#near = after ? near : this.#near + (near - this.#near) * (1 - Math.exp(-(near > this.#near ? 30 : 12) * dt)); a.near = this.#near;
    const cx = this.#hit.x - x - this.#ox; const cz = this.#hit.z - z - this.#oz;
    // Le côté choisi pendant l'approche tient jusqu'au bout du geste : le corps ne se retourne jamais au contact.
    if (after) { if (!this.#after && this.#near0 < 0.25) this.#side = p.side; } else if (this.#near < 0.25) { const q = near > 0 ? this.#hit : ball; const v = (q.x - x) * -fz + (q.z - z) * fx; if (Math.abs(v) > 0.06) this.#side = v >= 0 ? 1 : -1; }
    a.ballSide = this.#side; a.hitY = this.#hit.y; this.#upper = after ? (p.kind === 'elbow' || p.kind === 'shoulder' ? p.kind : null) : p.action === 'dive' ? null : upperAt(this.#hit.y);
    if (this.#near > 0.02 && since < 0.03) { const right = (cx * -fz + cz * fx) * this.#side; const front = cx * fx + cz * fz; a.bearing = Math.atan2(front, Math.max(0.12, right)); }

    // Puissance et temps suspendu : lus sur la frappe elle-même, dès qu'elle est connue.
    if (p.action === 'charge') a.power = p.charge * (p.shot === 'soft' ? SOFT : 1); else if (after) { const h = hits.ring[this.#hitId % 8]; if (h.n === this.#hitId) { a.power = clamp(h.charge * (h.soft ? SOFT : 1) * 0.8 + (h.quality === 'perfect' ? 0.3 : h.quality === 'poor' ? -0.25 : 0.05), 0, 1); a.hold = h.quality === 'perfect' ? 0.05 : h.quality === 'poor' ? 0 : 0.017; } }

    // Glissement du corps vers la balle. Les pieds restent plantés : c'est le bassin qui va la chercher.
    const pel = this.#pelvis;
    if (pel && dt > 0) {
      // Même en plein armé, le bassin va chercher la balle : le relâché de dernière seconde trouve le corps déjà en place.
      const w = this.#clip ? 0 : ease(after ? near : go); let tx = 0; let tz = 0;
      if (w > 0) {
        const gx = pel.matrixWorld.elements[12]; const gz = pel.matrixWorld.elements[14]; let nx = this.#hit.x - gx; let nz = this.#hit.z - gz;
        // Balle sous le bassin : on la prend par le côté.
        const sx = -fz * this.#side; const sz = fx * this.#side; nx += sx * 0.1; nz += sz * 0.1; const nl = Math.hypot(nx, nz) || 1; const gap = this.#rig.hipRadius + R + (this.#upper === 'elbow' ? 0.24 : this.#upper === 'shoulder' ? 0.1 : 0);
        tx = this.#ox + this.#hit.x - (nx / nl) * gap - gx; tz = this.#oz + this.#hit.z - (nz / nl) * gap - gz; const l = Math.hypot(tx, tz); const most = p.action === 'dive' ? MAX_SHIFT * 1.6 : MAX_SHIFT; if (l > most) { tx *= most / l; tz *= most / l; }
        tx *= w; tz *= w;
      }
      if (this.#has || (s.phase === 'serve' && s.server === p.id)) { tx += fz * SERVE_SIDE * (1 - w); tz -= fx * SERVE_SIDE * (1 - w); }
      if (Math.abs(z) < ALLEY_Z && Math.abs(x) < ALLEY_X) tx = clamp(x + tx, 0.24 - ALLEY_X, ALLEY_X - 0.24) - x;
      this.#glide.step(x + tx, z + tz, near > 0 || (after && since < 0.05) ? 40 : 17, dt, snap, near > 0 ? 0.03 : 0.013); this.#ox = this.#glide.x - x; this.#oz = this.#glide.z - z;
    }

    this.root.position.set(x + this.#ox, 0, z + this.#oz); this.root.rotation.y = Math.PI - yaw;
    const bx = ball.x - x; const bz = ball.z - z; const bd = Math.hypot(bx, bz);
    a.lookYaw = clamp(-wrap(Math.atan2(bx, -bz) - yaw), -1.25, 1.25);
    a.lookPitch = clamp(-Math.atan2(ball.y - 1.45, Math.max(0.6, bd)), -0.9, 0.7);
    a.holding = (s.phase === 'serve' && !s.tossed && s.server === p.id && this.#await < 0) || this.#has; if (this.#stoop >= 0) this.#stoop += dt; this.#caught += dt; a.stoop = this.#stoop; a.await = this.#await; a.caught = this.#caught; a.ballY = ball.y;
    if (this.#held && !a.holding && s.tossed && s.phase === 'serve') this.#toss = 1; this.#held = a.holding; this.#toss = Math.max(0, this.#toss - dt / 0.38); a.toss = this.#toss;
    a.tired = clamp(1 - p.stamina / (PLAYERS.stamina.tiredBelow * 1.5), 0, 1);
    // Hors de l'échange, le corps se redresse ; il se remet en garde dès que la balle part.
    const calm = s.phase === 'pause' || s.phase === 'over' ? 1 : s.phase === 'serve' && !s.tossed ? 0.55 : 0; this.#calm += (calm - this.#calm) * (1 - Math.exp(-(calm > this.#calm ? 3.5 : 9) * dt)); a.calm = this.#calm;
    if (dt > 0 && !acting) this.#eyes(a, m, p, x, z, yaw, calm, dt);
    // Appel : le regard cherche l'équipier, le bras se lève de son côté. La variante change à chaque appel.
    if (p.calling > 0) {
      const u = 1 - p.calling / 60; let to = a.lookYaw; for (const o of s.players) if (o.team === p.team && o.id !== p.id) to = -wrap(Math.atan2(o.x - x, z - o.z) - yaw);
      if (!this.#called) { this.#called = true; this.#calls++; a.callKind = (this.#calls + p.id) % 3; a.callSide = Math.abs(to) > 0.25 && Math.abs(to) < 2.6 ? (to > 0 ? 1 : -1) : p.id % 2 ? -1 : 1; }
      const k = ease(u / 0.14) * (1 - ease((u - 0.6) / 0.25)) * 0.85; a.lookYaw += (clamp(to, -1.15, 1.15) - a.lookYaw) * k; a.lookPitch -= a.lookPitch * k;
    } else this.#called = false;

    let { rate, lift } = animate(this.#target, p, a); const t = this.#target;
    if (acting) { lift = this.#gestures(a, x, z, yaw); rate = this.#blend < 0.4 ? 11 : 20; } else { this.#mien(p, a, live); if (a.stoop >= 0 || a.await >= 0) { this.#target.fl = this.#target.fr = 0.1; } if (p.calling > 0) { if (a.callSide > 0) t.fl = a.callHand; else t.fr = a.callHand; } if (this.#blend < 0.35 && !(live && p.action !== 'idle')) rate = Math.min(rate, 11); }
    this.#breathe(t, a, acting);
    // Raideur du fondu : ferme pour frapper, souple pour enchaîner les allures.
    this.#inertia.step(t, this.#pose, lift, clamp(rate * 1.3, 13, 52), dt, snap); this.#snap = false;
    this.#feet(dt, p, this.#glide.vx, this.#glide.vz, acting && lift > 0.05);
    this.root.updateMatrixWorld(true);
    this.#reach(); this.#rig.apply(this.#pose, this.#inertia.lift); if (!acting) this.#index = 0; this.#rig.hands(this.#pose.fl, this.#pose.fr, this.#index, time + this.id * 7, this.#pose.gl, this.#pose.gr, this.#gripL, this.#gripR, this.#pose.palm);
    this.#face.update(dt, a.tired); this.#cloth.update(dt, time);
    if (!carry.on && (acting || a.holding || this.#offK > 0)) this.#carry(ball, s.phase === 'serve' && s.tossed, dt);
    this.#after = after; this.#since = since;
  }

  /** Mains posées sur le partenaire : la paume vise sa vraie peau, à plat, où qu'il bouge. z du geste : distance à la peau. */
  #reach(): void {
    const m = this.#mate; const h = this.#pose.hands; const o = HOLD.mate * 8; const palm = this.#pose.palm; palm[0] = palm[7] = 0; if (h[o + 3] < 0.01 && h[o + 7] < 0.01) return; if (!m) { h[o + 3] = h[o + 7] = 0; return; }
    const c = this.#clip; const bone = c?.bone ?? 'spine_03'; this.root.updateMatrixWorld(true); const yaw = this.root.rotation.y; const cs = Math.cos(yaw); const sn = Math.sin(yaw);
    for (let i = 0; i < 2; i++) {
      const j = o + i * 4; const k = h[j + 3]; if (k < 0.01) continue; m.#rig.skin(bone, h[j], h[j + 1], h[j + 2], m.root, v, w); this.root.worldToLocal(v); const b = i * 4; h[b] = v.x; h[b + 1] = v.y; h[b + 2] = v.z; h[b + 3] = Math.max(h[b + 3] * 0.5, k);
      const q = i * 7; palm[q] = k; palm[q + 1] = w.x * cs - w.z * sn; palm[q + 2] = w.y; palm[q + 3] = w.x * sn + w.z * cs;
      // Doigts : devant soi pour une tape ; sinon vers la colonne, et vers le bas si le bras passe par-dessus l'épaule.
      const d = i ? 1 : -1; const over = (i ? this.#pose.er : this.#pose.el) > 0.9; if (c?.aside) { palm[q + 4] = 0; palm[q + 5] = 0.45; palm[q + 6] = 1; } else { palm[q + 4] = d * (over ? 0.55 : 1); palm[q + 5] = over ? -0.85 : 0.12; palm[q + 6] = 0; }
    }
  }

  /** Regard vivant : la balle surtout ; au calme, un coup d'œil au coéquipier ou à l'adversaire. */
  #eyes(a: ReturnType<typeof restInput>, m: Match, p: Readonly<PlayerState>, x: number, z: number, yaw: number, calm: number, dt: number): void {
    if ((this.#glanceAt -= dt) <= 0) { this.#glance = this.#glance ? 0 : 1 + ((p.id * 3 + this.#uses + m.state.tick) % (m.state.players.length - 1) | 0); this.#glanceAt = this.#glance ? 0.7 : 1.7 + ((m.state.tick * 7 + p.id * 13) % 20) / 10; }
    if (calm < 0.5 || !this.#glance || a.holding) return; const q = m.state.players[(p.id + this.#glance) % m.state.players.length]; const d = -wrap(Math.atan2(q.x - x, z - q.z) - yaw); if (Math.abs(d) < 1.5) { a.lookYaw = clamp(d, -1.1, 1.1); a.lookPitch = 0.02; }
  }

  /** Mains et visage pendant l'échange. */
  #mien(p: Readonly<PlayerState>, a: ReturnType<typeof restInput>, live: boolean): void {
    const t = this.#target; const f = this.#face.want; let grip = 0.34; let strain = 0; let shout = a.tired * (0.3 + 0.25 * Math.sin(a.time * (1.6 + a.tired * 3.4) + p.id)); let sad = 0;
    switch (p.action) {
      case 'charge': grip = 0.45 + 0.45 * p.charge; strain = 0.12 + 0.33 * p.charge; break; // Les yeux restent ouverts : on vise.
      case 'swing': grip = 0.9; strain = 0.6; break;
      case 'strike': grip = a.t < 0.12 ? 0.95 : 0.4; strain = a.t < 0.12 ? 1 : 0.2; shout = a.t < 0.2 ? 0.55 * p.charge : shout; break;
      case 'whiff': grip = 0.08; shout = 0.5; sad = 0.4; break;
      case 'body': grip = 0.1; strain = 0.9; break;
      case 'dive': grip = 0.05; strain = 0.8; shout = 0.4; break;
      case 'getUp': grip = 0.2; strain = 0.5; break;
      default: if (live && a.speed > 3) { grip = 0.62; strain = 0.15; } if (p.calling > 0) shout = 0.9;
    }
    if (a.holding || a.toss > 0) grip = 0.18; t.fl = t.fr = grip; f[0] = 0; f[1] = clamp(shout, 0, 1); f[2] = strain; f[3] = sad;
  }

  /** Souffle : le ventre puis la poitrine, d'autant plus fort que le joueur est épuisé. S'ajoute à tout. */
  #breathe(t: Pose, a: ReturnType<typeof restInput>, acting: boolean): void {
    if (!acting) return; const w = a.time * (1.9 + a.tired * 3.2) + this.id * 1.7; const b = Math.sin(w) * (0.022 + a.tired * 0.03); t.add(2, -b * 1.5); t.add(3, -b); t.add(6, 0, 0, b * 1.3); t.add(10, 0, 0, -b * 1.3); t.add(5, b * 0.7);
    // Personne ne se tient immobile : le poids dérive lentement, la tête corrige. Des rythmes sans rapport simple, jamais deux fois pareil.
    const u = a.time + this.id * 9.3; const d = Math.sin(u * 0.83) * 0.6 + Math.sin(u * 1.37 + 1) * 0.4; const e = Math.sin(u * 0.59 + 2) * 0.6 + Math.sin(u * 1.71) * 0.4; t.x += d * 0.014; t.y -= 0.004 * (1 - d * d); t.z += e * 0.008; t.add(0, 0, e * 0.022, d * 0.016); t.add(3, 0, -e * 0.026, -d * 0.02); t.add(5, e * 0.012, d * 0.035, 0);
  }

  /** Fermeture de chaque main sur la balle ; instants de la passe en cours. */
  #gripL = 1; #gripR = 1; #called = false; #calls = 0; readonly #off = new THREE.Vector3(); #offK = 0;
  /** La balle suit les mains, jamais l'inverse : au creux des deux paumes, sur l'une d'elles, ou en l'air entre les deux. */
  #carry(ball: THREE.Vector3, tossed: boolean, dt: number): void {
    const a = this.#a; const c = this.#clip; const path = c?.ball; let l = 0; let r = 0;
    if (c && path && !path.passes.length && !this.#wait) { this.#rig.held(true, this.root, v); this.#rig.held(false, this.root, w); v.add(w).multiplyScalar(0.5); l = r = 1; carry.on = true; }
    else if (c && path && !this.#wait) {
      const [h0, h1] = c.hold; let t = this.#time; if (t > h1) t = h0 + ((t - h0) % (h1 - h0)); t -= 0.045;
      let left = path.left; let k = -1; let top = 0; for (const p of path.passes) { if (t >= p[1]) left = !left; else if (t > p[0]) { k = (t - p[0]) / (p[1] - p[0]); top = p[2]; } }
      this.#rig.held(left, this.root, v); if (k >= 0) { this.#rig.held(!left, this.root, w); v.lerp(w, k); v.y += 4 * k * (1 - k) * top; } else if (left) l = 1; else r = 1;
      carry.on = true;
    } else if (!c && a.holding) { this.#rig.held(true, this.root, v); this.#rig.held(false, this.root, w); v.add(w).multiplyScalar(0.5); l = r = 1; carry.on = true; this.#off.copy(v); this.#offK = 1; }
    else if (this.#offK > 0) {
      // Au lancer, l'écart avec la balle simulée s'efface en montant.
      if (this.#offK === 1) this.#off.sub(ball); this.#offK = tossed ? Math.max(0, this.#offK - dt / 0.2) : 0; const e = ease(this.#offK); v.copy(ball).addScaledVector(this.#off, e); carry.on = this.#offK > 0;
    }
    const g = 1 - Math.exp(-28 * dt); this.#gripL += (l - this.#gripL) * g; this.#gripR += (r - this.#gripR) * g;
    if (carry.on) { carry.x = v.x; carry.y = v.y; carry.z = v.z; ball.copy(v); }
  }

  #feet(dt: number, p: Readonly<PlayerState>, vx: number, vz: number, air: boolean): void {
    const th = this.root.rotation.y; const g = this.#gait;
    // Au sol, les jambes suivent le corps ; en se relevant, les appuis repartent de là où sont vraiment les pieds.
    if (this.#target.ik < 0.02) { this.#loose = true; return; }
    if (this.#loose) { this.#loose = false; for (let i = 0; i < 2; i++) { const b = this.#rig.bone(i ? 'foot_r' : 'foot_l'); if (b) g.plant(i as 0 | 1, b.matrixWorld.elements[12], b.matrixWorld.elements[14], th); } }
    if (dt <= 0) return;
    if (air) g.snap();
    for (let i = 0; i < 2; i++) if ((i ? this.#pose.kr : this.#pose.kl) > 0.6) { const b = this.#rig.bone(i ? 'foot_r' : 'foot_l'); if (b) g.plant(i as 0 | 1, b.matrixWorld.elements[12], b.matrixWorld.elements[14], th); }
    g.wall = Math.abs(p.z) < ALLEY_Z + 0.35 && Math.abs(p.x) < ALLEY_X ? ALLEY_X - 0.1 : Infinity;
    g.update(this.#target, this.#pose, this.root.position.x, this.root.position.z, th, vx, vz, dt);
    if (g.landed) { const q = steps.ring[steps.count % 16]; const f = g.at((g.landed - 1) as 0 | 1); q.n = steps.count++; q.player = this.id; q.foot = g.landed - 1; q.x = f.x; q.z = f.z; q.speed = this.#a.speed + Math.hypot(this.#a.accF, this.#a.accS) * 0.12; }
  }

  /** Tissus et cheveux au repos, sans élan : à appeler à un changement de plan. */
  settle(): void { this.#cloth.settle(); }

  /** Priorité sur la balle affichée : une frappe faite passe avant toute frappe attendue. */
  get claim(): number { return this.#after ? (this.#since < STICK ? 3 - this.#since : 0) : this.#near > 0.72 ? this.#near : 0; }

  /** Vrai si la balle attendue est trop haute pour la hanche : la frappe ne pourra pas viser un ara. */
  get tooHigh(): boolean { return this.#near > 0.05 && this.#upper !== null; }

  /** Amène la balle au bord de la ceinture dans les dernières images avant la frappe, l'y retient un instant, puis la libère. */
  stick(ball: THREE.Vector3): void {
    const pel = this.#pelvis; if (!pel) return; const after = this.#after; const since = this.#since; const e = pel.matrixWorld.elements; const pre = !after && this.#near > 0.72 ? ease((this.#near - 0.72) / 0.28) : 0;
    if (!after && pre <= 0) return; if (after && since >= STICK) return;
    if (!this.#fixed || !after) {
      let nx = this.#hit.x - e[12]; let nz = this.#hit.z - e[14]; const l = Math.hypot(nx, nz); if (l > 0.02) { nx /= l; nz /= l; } else { nx = this.#side; nz = 0; }
      const g = this.#rig.hipRadius + R; const joint = this.#upper && this.#rig.bone(`${this.#upper === 'elbow' ? 'lowerarm' : 'upperarm'}_${this.#side > 0 ? 'r' : 'l'}`);
      if (joint) {
        // Balle haute : elle se pose contre le coude ou l'épaule, jamais contre la ceinture.
        const j = joint.matrixWorld.elements; w.set(this.#hit.x - j[12], clamp(this.#hit.y - j[13], -0.05, 0.12), this.#hit.z - j[14]); if (w.lengthSq() < 0.0004) w.set(nx, 0, nz);
        this.#fix.set(j[12], j[13], j[14]).addScaledVector(w.normalize(), R + (this.#upper === 'elbow' ? 0.045 : 0.075));
      } else this.#fix.set(e[12] + nx * g, clamp(this.#hit.y, e[13] - 0.08, e[13] + 0.14), e[14] + nz * g);
      v.subVectors(this.#fix, this.#hit); const far = v.length(); if (far > MAX_FIX) this.#fix.copy(this.#hit).addScaledVector(v, MAX_FIX / far); if (after) { this.#fixed = true; const h = hits.ring[this.#hitId % 8]; if (h.n === this.#hitId) { h.x = this.#fix.x; h.y = this.#fix.y; h.z = this.#fix.z; } }
    }
    if (after) { const f = this.#a.hold; const h = (1 - Math.max(0, since - f) / (STICK - f)) ** 2; ball.lerp(this.#fix, Math.min(1, h)); }
    else { v.subVectors(this.#fix, this.#hit).multiplyScalar(pre); ball.add(v); }
  }
}
const v = new THREE.Vector3(); const w = new THREE.Vector3(); const NONE: PerformOptions = {};
/** Part de l'élan mise dans une amortie. */
const SOFT = 0.3;
/** Même découpage que la règle (`Match.#hit`). */
const upperAt = (y: number): 'elbow' | 'shoulder' | null => (y > S.upper.jumpFrom || y <= S.upper.elbowFrom ? null : y > S.upper.shoulderFrom ? 'shoulder' : 'elbow');

let hx = 0; let hy = 0; let hz = 0; const ahead = new Path(AHEAD + 2);
/** Pas restants avant le contact probable, ou -1. Même critère que la règle : la balle est à portée et ne s'approche plus. Rebonds sur les pentes compris. */
function predict(p: Readonly<PlayerState>, b: Readonly<BallState>): number {
  const dive = p.action === 'dive'; const reach = S.reach + S.assist + 0.2; let last = 99; ahead.run(b);
  for (let n = 0; n <= AHEAD && n <= ahead.length; n++) {
    const t = n * DT; const x = n ? ahead.x[n - 1] : b.x; const y = n ? ahead.y[n - 1] : b.y; const z = n ? ahead.z[n - 1] : b.z; const dx = x - p.x - p.vx * t; const dz = z - p.z - p.vz * t;
    if (dive) { if (Math.hypot(dx - p.diveX * 0.5, dz - p.diveZ * 0.5) < PLAYERS.dive.reach && y < PLAYERS.dive.maxBallHeight) { hx = x; hy = y; hz = z; return n; } continue; }
    const d = Math.hypot(dx, dz, (y - S.hipHeight) * S.verticalWeight);
    if (d >= last && last <= reach && hy > S.minBallHeight && hy < S.maxBallHeight) return n - 1;
    last = d; hx = x; hy = y; hz = z; if (d < 0.2) return n;
  }
  return -1;
}

export class Actors implements Troupe {
  readonly group = new THREE.Group();
  readonly list: Actor[] = [];
  #fresh = true; #bx = 0; #by = 0; #bz = 0;

  /** Changement de plan : tissus et cheveux de tous les joueurs au repos. */
  settle(): void { for (const a of this.list) a.settle(); }

  constructor(m: Match, make: BodyFactory) {
    for (const p of m.state.players) { const a = new Actor(make(p.team, p.id % m.playersPerTeam), p.id); this.list.push(a); this.group.add(a.root); }
    this.capture(m);
  }
  /** À appeler après chaque pas simulé, une seule fois. */
  /** Libère les squelettes : sans cela, chaque match laisse des textures d'os sur la carte graphique. */
  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) { s.skeleton.dispose(); (s as unknown as THREE.EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); } });
  }
  capture(m: Match): void {
    const s = m.state; const b = s.ball;
    if (!this.#fresh) for (const e of m.events) if (e.type === 'serve') this.#fresh = true; else if (e.type === 'strike') {
      this.list[e.player].struck(hits.count); for (const o of this.list) if (o.id !== e.player) o.alert(); const h = hits.ring[hits.count % 8]; h.n = hits.count++; h.x = this.#bx; h.y = this.#by; h.z = this.#bz; h.vx = b.vx; h.vy = b.vy; h.vz = b.vz; h.quality = e.quality; h.kind = e.kind; h.speed = e.speed; h.charge = e.charge; h.soft = e.shot === 'soft';
    }
    let served = false;
    for (const e of m.events) if (e.type === 'point' || e.type === 'replay') { if (e.type === 'point') this.#reactions.point(e, m); for (const a of this.list) a.pointTick = s.phaseTick; if (s.phase === 'pause') this.hand.begin(m, this.list); } else if (e.type === 'serve') served = this.hand.stage > 0;
    this.hand.note(m); for (const p of s.players) this.list[p.id].capture(p, s.tick, this.#bx, this.#by, this.#bz, this.#fresh && !served, served);
    this.#fresh = false; this.#bx = b.x; this.#by = b.y; this.#bz = b.z;
  }
  /** Conservé pour l'application : les réactions partent de l'événement lu dans `capture`. */
  pointScored(_team: 0 | 1, _m: Match, _time: number): void { /* voir Reactions */ }

  /** Retour de la balle au serveur, entre deux échanges. */
  readonly hand = new Handover();
  readonly #reactions = new Reactions(this);
  get count(): number { return this.list.length; }
  place(i: number): Readonly<{ x: number; z: number }> { return this.list[i].root.position; }
  /** Geste demandé par une cinématique : prioritaire, et tenu jusqu'à `release`. */
  perform(player: number, clip: ClipName, options: PerformOptions = NONE): void {
    const a = this.list[player]; if (!a) return; const m = options.partner !== undefined && options.partner !== player ? this.list[options.partner] ?? null : null; a.perform(clip, options, m, true);
  }
  release(player: number): void { this.list[player]?.release(); }
  cue(player: number, clip: MoveName, o: PerformOptions, end: number): void {
    const a = this.list[player]; const m = o.partner !== undefined ? this.list[o.partner] ?? null : null; if (!a || a.owned || a.busy || (m && CLIPS[clip][0].pair && (m.owned || m.busy))) return; a.perform(clip, o, m, false, end > 1e8 ? Infinity : end - this.#reactions.time);
  }
  /** Déplace aussi `ball`, la balle affichée, pour qu'elle touche la hanche au moment de la frappe. */
  update(m: Match, alpha: number, dt: number, time: number, ball: THREE.Vector3): void {
    carry.on = false; this.#reactions.update(m, dt); this.hand.before(m, this.list, alpha, dt, ball); for (const p of m.state.players) this.list[p.id].update(p, m, alpha, dt, time, ball); this.hand.after(m, this.list, dt, ball);
    let best: Actor | null = null; for (const a of this.list) if (a.claim > (best?.claim ?? 0)) best = a; best?.stick(ball);
  }
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
