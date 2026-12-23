// Conduite du public : qui parle à qui, qui regarde quoi, comment chacun réagit. Aucune image de synthèse ici : ce fichier ne remplit que des nombres.
// Il LIT la partie (balle, événements) et ne lui écrit jamais rien. Hasard à graine propre. Aucune allocation par image.
import type { Match, MatchEvent } from '@pitz/game-core';
import type { ClipId, Track, Tracks } from './npc-clips.ts';
import type { Role } from './crowd.ts';

/** Réactions que l'on peut demander au public. */
export type Mood = 'calm' | 'joy' | 'awe' | 'grief' | 'tense' | 'hush' | 'bow' | 'point' | 'rise' | 'chat';
export interface Ask {
  /** Force de 0 à 1,5. Un public réservé réagit peu sous 0,6. */
  power?: number;
  /** Durée en secondes, avant retour au calme. */
  time?: number;
  /** Camp concerné ; absent : tout le monde. L'autre camp garde son humeur. */
  team?: 0 | 1;
  /** Point d'où part la vague ; absent : le centre du terrain. */
  x?: number; z?: number;
  /** Zone concernée, en mètres : les autres ne bougent pas. La vague part alors de son centre. */
  zone?: { x: number; z: number; r: number };
  /** Point à regarder pendant la réaction. L'objet est relu à chaque image : une position vivante de joueur convient. */
  look?: { readonly x: number; readonly y: number; readonly z: number };
}
export interface Path { /** x, y, z de chaque étape. */ at: Float32Array; stops: readonly number[] }
export interface Seat { x: number; y: number; z: number; yaw: number; role: Role; seated: boolean; child?: boolean; path?: Path }
/** Ce que l'on sait d'une variante : gestes disponibles, colonne de texture, taille, cou. */
export interface Cast { name: string; tracks: Tracks; column: number; H: number; neck: readonly number[]; seat: boolean; free: boolean }

const { sin, cos, atan2, abs, min, max, hypot, exp, PI, floor } = Math; const wrap = (a: number): number => a - floor((a + PI) / (PI * 2)) * PI * 2;
const STILL: Track = { row: 0, frames: 1, len: 1 };
/** Nombres rangés par personne, lus par la carte graphique : 7 texels. */
export const TEXELS = 7; const F = TEXELS * 4;
/** Allure du geste de marche, en mètres par seconde pour 1,60 m. */
const PACE = 0.863;
/** Voix par geste : ouverture moyenne de la bouche, battements par seconde. Absent : bouche fermée. */
const VOICE: Partial<Record<ClipId, readonly [number, number]>> = { cheer0: [0.85, 1.1], cheer1: [0.8, 1.7], cheer2: [0.6, 2.1], cheer3: [0.9, 1.1], shout: [1, 0.9], awe: [0.75, 0.5], upawe: [0.75, 0.5], upcheer: [0.85, 1.1], upclap: [0.35, 1.3], groan: [0.6, 0.5], worry: [0.25, 0.3], talk0: [0.32, 3.1], talk1: [0.34, 2.7], point: [0.3, 2.3], bless: [0.35, 1.4] };

export class Person {
  readonly i: number; readonly cast: Cast; readonly seat: Seat; x: number; y: number; z: number; readonly yaw0: number; yaw: number; readonly size: number;
  /** 0 retenu, 1 exubérant. */
  readonly temper: number; /** Camp soutenu, -1 : aucun. */ side: -1 | 0 | 1 = -1; /** Vitesse de réaction propre. */ readonly quick: number;
  group = -1; mate: Person | null = null; speaking = 0;
  a: Track = STILL; b: Track = STILL; ta = 0; tb = 0; va = 1; vb = 1; mix = 1; rate = 3; clip: ClipId = 'idle0';
  mood: Mood = 'calm'; until = 0; moodEnd = 0; pend: Mood | null = null; pendAt = 0; pendEnd = 0; power = 0;
  /** Point demandé par une mise en scène. */ spot: { readonly x: number; readonly y: number; readonly z: number } | null = null;
  /** 0 balle, 1 voisin, 2 au loin, 3 roi, 4 point demandé. */ gaze = 0; gazeEnd = 0; head = 0; tilt = 0; wantHead = 0; wantTilt = 0; wantYaw = 0; farX = 0; farZ = 0;
  /** Assis de nature, debout pour l'instant. */ tall = false; /** Geste à ne pas couper avant cette heure : se lever, se rasseoir. */ hold = 0;
  mouth = 0; blink = 0; blinkAt = 0;
  leg = 0; along = 0; halt = 0; led = false; way: 1 | -1 = 1; readonly walker: boolean;
  constructor(i: number, cast: Cast, seat: Seat, size: number, temper: number, quick: number) { this.i = i; this.cast = cast; this.seat = seat; this.x = seat.x; this.y = seat.y; this.z = seat.z; this.yaw0 = this.yaw = this.wantYaw = PI - seat.yaw; this.size = size; this.temper = temper; this.quick = quick; this.walker = !!seat.path; }
}

export class Society {
  readonly people: Person[] = []; readonly data: Float32Array; time = 0;
  #s: number; #ball: { readonly x: number; readonly y: number; readonly z: number } = { x: 0, y: 1.2, z: 0 }; #tension = 0; #band: 'rest' | 'play' | 'roll' = 'rest'; #bandEnd = 2; #bpm = 70; #groups: Person[][] = []; #chat = 0; #tick = 0; #lastPoint = -9; #beat = 0; readonly #king: { x: number; y: number; z: number };

  constructor(seats: readonly Seat[], pick: (s: Seat, rnd: () => number, i: number) => Cast | null, seed: number, king: { x: number; y: number; z: number }) {
    this.#s = seed; this.#king = king; const rnd = this.#rnd; let i = 0;
    for (const s of seats) {
      const c = pick(s, rnd, i); if (!c) continue; const noble = s.role === 'noble' || s.role === 'king' || s.role === 'priest' || s.role === 'guard'; const t = noble ? rnd() * 0.38 : 0.35 + rnd() * 0.65; const kid = c.H < 1.35;
      const p = new Person(i++, c, s, s.role === 'priest' ? 0.90 + rnd() * 0.17 : kid ? 0.88 + rnd() * 0.24 : 0.955 + rnd() * 0.085, kid ? 0.7 + rnd() * 0.3 : t, 0.6 + rnd()); p.until = rnd() * 3; p.gazeEnd = rnd() * 4; if (p.walker) { p.leg = floor(rnd() * (s.path!.at.length / 3 - 1)); p.along = rnd(); p.way = rnd() < 0.5 ? 1 : -1; }
      this.people.push(p);
    }
    this.data = new Float32Array(max(1, this.people.length) * F); this.#gather(); for (const p of this.people) { this.#choose(p); p.ta = rnd() * p.a.len; p.mix = 1; this.#still(p); }
  }
  readonly #rnd = (): number => { this.#s = (this.#s * 16807) % 2147483647; return this.#s / 2147483647; };

  /** Petits groupes de voisins de même rang ; chaque groupe soutient un camp. */
  #gather(): void {
    const free = this.people.filter((p) => !p.walker && (p.seat.role === 'noble' || p.seat.role === 'villager' || p.seat.role === 'priest')); const taken = new Set<Person>();
    for (const p of free) {
      if (taken.has(p)) continue; const want = 2 + floor(this.#rnd() * 3); const g = [p]; taken.add(p);
      const near = free.filter((q) => !taken.has(q) && (q.seat.role === p.seat.role || (q.seat.role !== 'villager' && p.seat.role !== 'villager')) && abs(q.y - p.y) < 0.5 && hypot(q.x - p.x, q.z - p.z) < 1.35).sort((a, b) => hypot(a.x - p.x, a.z - p.z) - hypot(b.x - p.x, b.z - p.z)); for (const q of near.slice(0, want - 1)) { g.push(q); taken.add(q); }
      // Les nobles de l'ouest penchent pour le sud, ceux de l'est pour le nord ; le peuple se partage.
      const r = this.#rnd(); const side = p.seat.role === 'noble' ? (r < 0.7 ? (p.x < 0 ? 0 : 1) : r < 0.85 ? -1 : p.x < 0 ? 1 : 0) : r < 0.46 ? 0 : r < 0.84 ? 1 : -1;
      const k = this.#groups.length; for (const q of g) { q.group = k; q.side = side; q.mate = g.length > 1 ? g[(g.indexOf(q) + 1) % g.length] : null; } this.#groups.push(g);
    }
  }
  #still(p: Person): void { const d = this.data; const o = p.i * F; d[o + 4] = p.size; d[o + 10] = p.cast.column; d[o + 24] = p.cast.neck[0]; d[o + 25] = p.cast.neck[1]; d[o + 26] = p.cast.neck[2]; }

  /** Point suivi du regard. L'objet est gardé et relu : rien à rappeler ensuite. */
  watch(ball: { readonly x: number; readonly y: number; readonly z: number }): void { this.#ball = ball; }
  /** Tempo de la musique, en battements par minute. */
  tempo(bpm: number): void { this.#bpm = bpm; }

  /** Vague de réaction : elle part d'un point, court à 20 m/s, et chacun la reçoit avec son propre retard. */
  ask(mood: Mood, o: Ask = {}): void {
    const { power = 1, time = mood === 'calm' ? 0 : 4, x = o.zone?.x ?? 0, z = o.zone?.z ?? 0 } = o; const near = o.zone;
    for (const p of this.people) {
      if (near && hypot(p.x - near.x, p.z - near.z) > near.r) continue;
      let m = mood; let k = power * (0.75 + p.temper * 0.5);
      if (o.team !== undefined && (m === 'joy' || m === 'awe')) { if (p.side === -1) { if (m === 'joy' && this.#rnd() < 0.45) continue; k *= 0.65; } else if (p.side !== o.team) { if (m === 'joy') m = 'grief'; else if (this.#rnd() < 0.35) m = 'grief'; } }
      p.pend = m; p.power = k; p.spot = o.look ?? null; p.pendAt = this.time + hypot(p.x - x, p.z - z) / 20 + this.#rnd() * (m === 'hush' ? 0.7 : 0.35) / p.quick; p.pendEnd = p.pendAt + time * (0.6 + this.#rnd() * 0.5 + p.temper * 0.4);
    }
    if (near && !this.people.some((p) => p.seat.role === 'musician' && p.pend === mood)) return;
    if (mood === 'joy' || mood === 'awe') { this.#band = 'roll'; this.#bandEnd = this.time + time * 0.9; } else if (mood === 'hush' || mood === 'bow') { this.#band = 'rest'; this.#bandEnd = this.time + time; }
  }
  /** Lit les événements d'un pas de simulation. */
  events(ev: readonly MatchEvent[], m: Match): void {
    for (const e of ev) switch (e.type) {
      case 'point': { this.#lastPoint = this.time; const ara = e.macaw >= 0; const b = this.#ball; const last = max(m.state.score[0], m.state.score[1]) >= m.pointsToWin - 1; this.ask(ara ? 'awe' : 'joy', { team: e.team, power: ara ? 1.4 : min(1.2, 0.7 + this.#tension * 0.7), time: ara ? 7 : last ? 5 : 3.2 + this.#tension * 2, x: b.x, z: b.z }); break; }
      case 'strike': if (e.atMacaw) this.ask('hush', { time: 1.4 }); break;
      case 'over': this.ask('awe', { team: e.winner, power: 1.5, time: 12 }); break;
      case 'serve': { const s = m.state; const near = max(s.score[0], s.score[1]) >= m.pointsToWin - 1 || s.golden; if (near) this.ask('tense', { time: 7, power: 1 }); break; }
      case 'dive': for (const p of this.people) if (p.mood === 'calm' && this.#rnd() < 0.12) { p.pend = 'tense'; p.pendAt = this.time + this.#rnd() * 0.4; p.pendEnd = p.pendAt + 2; p.power = 0.8; } break;
      default: break;
    }
  }
  /** Vrai si un point vient d'être compris par `events` : l'ancien appel `cheer` ne doit pas l'écraser. */
  get informed(): boolean { return this.time - this.#lastPoint < 0.4; }

  #play(p: Person, id: ClipId, rate = 3.2, speed = 1, from = -1): void {
    const t = p.cast.tracks[id] ?? p.cast.tracks.idle0 ?? STILL; const same = p.a === t; p.clip = id; if (same) { p.va = speed; if (t.once) p.ta = 0; return; }
    // La pose la plus présente reste dessous pendant que la nouvelle monte.
    if (p.mix > 0.45) { p.b = p.a; p.tb = p.ta; p.vb = p.va; } p.a = t; p.va = speed; p.ta = from >= 0 ? from : this.#rnd() * t.len; p.mix = 0; p.rate = rate;
  }
  #any(a: ClipId, b: ClipId, c: ClipId, d: ClipId = a): ClipId { const r = this.#rnd() * 4; return r < 1 ? a : r < 2 ? b : r < 3 ? c : d; }

  /** Assis : un ara ou une victoire met debout ; le calme revenu, on se rassoit. Vrai si le geste est choisi. */
  #seated(p: Person, r: number): boolean {
    const t = this.time; const up = p.cast.tracks.up; const down = p.cast.tracks.down; if (!up || !down) return false; const glad = p.mood === 'awe' || p.mood === 'rise' || (p.mood === 'joy' && p.power * (0.55 + p.temper) > 1);
    if (!p.tall) { if (!glad) return false; p.tall = true; this.#play(p, 'up', 4, 1, 0); p.hold = p.until = t + up.len * 0.94; p.gaze = 0; return true; }
    if (!glad && p.mood !== 'joy') { p.tall = false; this.#play(p, 'down', 3, 1, 0); p.hold = p.until = t + down.len * 0.95; return true; }
    this.#play(p, p.mood === 'rise' ? 'upidle' : p.mood === 'awe' && r < 0.35 ? 'upawe' : r < 0.55 && p.power * (0.4 + p.temper) > 0.5 ? 'upcheer' : r < 0.9 ? 'upclap' : 'upidle', 3, 0.9 + this.#rnd() * 0.2); p.until = t + 1.4 + r * 2; p.gaze = p.mate && r > 0.8 ? 1 : 0; return true;
  }

  /** Choisit le prochain geste, quand le précédent a assez duré. */
  #choose(p: Person): void {
    const r = this.#rnd(); const role = p.seat.role; const t = this.time; const v = 0.88 + this.#rnd() * 0.24; const noble = role === 'noble' || role === 'king'; p.until = t + 2.5 + r * 5; if (p.cast.seat && this.#seated(p, this.#rnd())) return;
    if (role === 'musician') { this.#perform(p); return; }
    if (role === 'guard') { const on = p.mood !== 'calm'; this.#play(p, on ? 'alert' : 'watch', 2, v); p.gaze = on ? 0 : 2; return; }
    if (role === 'servant' && !p.walker) { const fan = !!p.cast.tracks.fan; this.#play(p, fan ? (p.mood === 'joy' && r < 0.5 ? 'clap' : 'fan') : 'shade', 2.4, fan ? v * (p.mood === 'joy' ? 1.3 : 1) : 1); p.gaze = r < 0.55 ? 0 : 3; return; }
    if (role === 'priest' && !(p.mood === 'calm' && (p.speaking > t || r > 0.45))) { const w = p.mood === 'awe' || p.mood === 'bow'; this.#play(p, w ? 'bless' : r < 0.62 ? 'censer' : 'idle3', 1.8, w ? 1 : v); p.gaze = r < 0.5 ? 0 : 2; if (w) p.until = t + 5; return; }
    switch (p.mood) {
      case 'joy': case 'awe': {
        const strong = p.power * (0.4 + p.temper); p.gaze = p.mate && r < 0.22 ? 1 : 0; p.until = t + 0.9 + r * 1.8;
        if (noble) this.#play(p, p.mood === 'awe' && r < 0.45 ? 'awe' : strong > 0.6 && r < 0.3 ? 'cheer3' : r < 0.72 ? 'clap' : 'approve', 3.4, 0.95 + 0.25 * strong); else this.#play(p, p.mood === 'awe' && r < 0.28 ? 'awe' : strong < 0.5 ? this.#any('clap', 'cheer2', 'approve') : r > 0.86 ? 'shout' : this.#any('cheer0', 'cheer1', 'cheer2', 'cheer3'), 6, 0.86 + 0.16 * min(1.5, strong) + this.#rnd() * 0.14);
        return;
      }
      case 'grief': if (p.clip !== 'groan' && p.clip !== 'sad' && p.clip !== 'refuse') { this.#play(p, noble ? 'refuse' : r < 0.7 ? 'groan' : 'worry', 5, v, 0); p.until = t + 3; } else { this.#play(p, r < 0.6 ? 'sad' : 'refuse', 2, v); p.gaze = r < 0.5 ? 1 : 2; } return;
      case 'tense': this.#play(p, noble ? (r < 0.5 ? 'idle3' : 'listen') : r < 0.42 ? 'tense' : r < 0.6 ? 'worry' : r < 0.75 ? 'point' : 'idle3', 2.6, v); p.gaze = 0; return;
      case 'hush': this.#play(p, r < 0.35 && !noble ? 'tense' : 'idle3', 3.2, 0.7); p.gaze = 0; return;
      case 'point': this.#play(p, r < 0.6 ? 'point' : r < 0.8 ? 'rise' : 'shout', 3.4, v, 0); p.gaze = 0; p.until = t + 3; return;
      case 'rise': this.#play(p, 'rise', 2.6, v); p.gaze = 0; return;
      case 'chat': this.#play(p, r < 0.4 ? 'talk0' : r < 0.6 ? 'talk1' : r < 0.85 ? 'listen' : 'point', 2.4, v); p.gaze = p.mate && p.clip !== 'point' ? 1 : 0; p.until = t + 2.5 + r * 2; return;
      case 'bow': this.#play(p, 'bow', 2.4, 1, 0); p.gaze = 3; p.until = t + 5; return;
      default:
    }
    if (p.speaking > t) { this.#play(p, r < 0.6 ? 'talk0' : r < 0.86 ? 'talk1' : 'point', 2.6, v); p.gaze = r < 0.7 && p.clip !== 'point' ? 1 : 0; p.until = t + 2 + r * 2.5; return; }
    this.#play(p, r < 0.34 ? 'idle0' : r < 0.55 ? 'idle1' : r < 0.74 ? 'idle2' : 'idle3', 1.7, v); p.until = t + 4 + this.#rnd() * 7;
  }
  #perform(p: Person): void {
    const tr = p.cast.tracks; const b = this.#band; const pace = this.#bpm / 141; p.gaze = this.#rnd() < 0.4 ? 0 : 2; p.until = this.#bandEnd + this.#rnd() * 0.3;
    // Deux temps par boucle : tout l'orchestre partage la même horloge, à un souffle près.
    if (tr.drum) { const id = b === 'rest' ? 'drumrest' : b === 'roll' ? 'drumroll' : 'drum'; const T = tr[id]!; this.#play(p, id, 5, b === 'play' ? pace : 1, b === 'play' ? this.#beat * T.len : -1); }
    else if (tr.blow) { this.#play(p, b === 'roll' || (b === 'play' && this.#rnd() < 0.35) ? 'blow' : 'hush0', 2.2, 1, 0); if (b === 'play') p.until = this.time + 6.2; }
    else if (tr.shell) { const T = tr.shell; this.#play(p, b === 'rest' ? 'hush0' : 'shell', 4, b === 'roll' ? 1.5 : pace, ((this.#beat * 2) % 1) * T.len); }
    else if (tr.rattle) { const id = b === 'rest' ? 'idle0' : b === 'roll' ? 'rattleroll' : 'rattle'; this.#play(p, id, 4, b === 'play' ? pace : 1, b === 'play' ? ((this.#beat * 2) % 1) * tr.rattle.len : -1); }
  }

  /** Une conversation : l'un parle, les autres l'écoutent, puis la parole tourne. */
  #talk(): void {
    if (!this.#groups.length) return; const g = this.#groups[floor(this.#rnd() * this.#groups.length)]; if (g.length < 2) return; for (const p of g) if (p.mood !== 'calm' || p.pend || p.speaking > this.time || p.tall || p.hold > this.time) return;
    const who = g[floor(this.#rnd() * g.length)]; const t = 4 + this.#rnd() * 5; who.speaking = this.time + t; who.until = 0; const show = this.#rnd() < 0.35; if (show) { this.#play(who, 'point', 3, 1, 0); who.until = this.time + 3.4; who.gaze = 0; who.gazeEnd = this.time + 3; }
    for (const p of g) if (p !== who) { p.mate = who; p.gaze = show ? 0 : 1; p.gazeEnd = this.time + t * (0.6 + this.#rnd() * 0.5); if (this.#rnd() < 0.55) { this.#play(p, 'listen', 2.2, 0.9 + this.#rnd() * 0.2); p.until = this.time + t; } } else p.mate = g[(g.indexOf(who) + 1) % g.length];
  }

  /** Cortège : tout le monde avance avec le groupe, à `speed` mètres par seconde (0 : on s'arrête). */
  march(speed: number, yaw: number): void {
    for (const p of this.people) if (speed > 0) { this.#play(p, 'walk', 4, 1); p.va = speed / (PACE * (p.cast.H / 1.6) * p.size); p.until = this.time + 0.5; p.wantYaw = yaw; p.led = true; } else { p.led = false; p.until = 0; }
  }
  #walk(p: Person, dt: number): void {
    const at = p.seat.path!.at; const n = at.length / 3 - 1; if (p.halt > this.time) return; if (p.halt) { p.halt = 0; this.#play(p, 'walk', 3.5, 1); }
    const a = p.leg * 3; const dx = at[a + 3] - at[a]; const dz = at[a + 5] - at[a + 2]; const l = max(0.01, hypot(dx, dz)); const speed = PACE * p.cast.H / 1.6 * p.size * (0.86 + p.temper * 0.25); if (p.clip !== 'walk') this.#play(p, 'walk', 3.5, 1); p.va = speed / (PACE * p.cast.H / 1.6 * p.size);
    p.along += (p.way * speed * dt) / l; p.wantYaw = atan2(dx * p.way, dz * p.way);
    if (p.along >= 1 || p.along <= 0) {
      const node = p.along >= 1 ? p.leg + 1 : p.leg; let next = p.leg + p.way; if (next < 0 || next >= n) { p.way = p.way === 1 ? -1 : 1; next = p.leg; } p.leg = next; p.along = p.way === 1 ? 0 : 1;
      if (p.seat.path!.stops.includes(node) && this.#rnd() < 0.6) { p.halt = this.time + 4 + this.#rnd() * 7; const r = this.#rnd(); this.#play(p, r < 0.35 ? 'shout' : r < 0.7 ? 'talk1' : 'idle0', 2.6, 1); p.wantYaw = p.z < 0 ? 0 : PI; p.gaze = 2; }
    }
    const b = p.leg * 3; const k = p.along; p.x = at[b] + (at[b + 3] - at[b]) * k + sin(p.i) * 0.22; p.y = at[b + 1] + (at[b + 4] - at[b + 1]) * k; p.z = at[b + 2] + (at[b + 5] - at[b + 2]) * k + cos(p.i * 2.1) * 0.22;
  }

  update(dt: number, tension: number): void {
    const t = (this.time += dt); this.#tension = tension; const tick = this.#tick++; const ball = this.#ball; const d = this.data; this.#beat = (this.#beat + (dt * this.#bpm) / 120) % 1;
    this.#bpm += (68 + tension * 40 - this.#bpm) * min(1, dt * 0.4);
    if (t > this.#bandEnd) { this.#band = this.#band === 'play' && this.#rnd() < 0.3 && tension < 0.3 ? 'rest' : 'play'; this.#bandEnd = t + (this.#band === 'rest' ? 3 + this.#rnd() * 3 : 9 + this.#rnd() * 8); }
    // On bavarde entre les échanges ; pendant un long échange, on se tait.
    this.#chat += dt * max(0.6, 7 - tension * 9) * (this.people.length / 420); while (this.#chat > 1) { this.#chat -= 1; this.#talk(); }
    const people = this.people;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      if (p.pend && t >= p.pendAt) { const from = p.mood; p.mood = p.pend; p.moodEnd = p.pendEnd; p.pend = null; if (from !== p.mood || p.mood === 'joy' || p.mood === 'awe') { if (!p.walker || p.halt) p.until = p.hold > t ? p.hold : 0; } }
      if (p.mood !== 'calm' && t > p.moodEnd) { p.mood = 'calm'; p.spot = null; p.until = max(p.hold, min(p.until, t + this.#rnd() * 0.8)); }
      if (p.walker) { if (!p.halt && (p.mood === 'joy' || p.mood === 'awe') && p.temper > 0.5) { p.halt = p.moodEnd; p.until = 0; } if (p.halt > t && p.mood !== 'calm' && t > p.until) this.#choose(p); this.#walk(p, dt); }
      else if (t > p.until) this.#choose(p); if (p.spot && p.mood !== 'calm') p.gaze = 4;
      if (t > p.gazeEnd && p.mood === 'calm') { const r = this.#rnd(); p.gazeEnd = t + 1.5 + r * 4; if (p.clip !== 'point' && !(p.speaking > t)) p.gaze = this.#rnd() < 0.62 + tension * 0.5 ? 0 : p.mate && this.#rnd() < 0.6 ? 1 : 2; if (p.gaze === 2) { p.farX = p.x + sin(p.yaw0 + (r - 0.5) * 2.4) * 9; p.farZ = p.z + cos(p.yaw0 + (r - 0.5) * 2.4) * 9; } }
      // Regard : la cible est relue une image sur deux, la tête la rejoint à son rythme.
      if ((i + tick) % 2 === 0) {
        const m = p.mate; const g = p.gaze; const k = g === 4 && p.spot ? p.spot : this.#king; const tx = g === 0 ? ball.x : g === 1 && m ? m.x : g >= 3 ? k.x : p.farX; const tz = g === 0 ? ball.z : g === 1 && m ? m.z : g >= 3 ? k.z : p.farZ; const eye = p.y + p.cast.H * p.size * 0.92; const ty = g === 0 ? ball.y : g === 1 && m ? m.y + m.cast.H * m.size * 0.92 : g >= 3 ? k.y : eye - 0.4;
        const dx = tx - p.x; const dz = tz - p.z; const to = atan2(dx, dz); if (!p.walker && !p.led) p.wantYaw = p.cast.seat ? p.yaw0 : p.yaw0 + (p.clip === 'point' ? max(-1.1, min(1.1, wrap(to - p.yaw0) * 0.95)) : max(-0.6, min(0.6, wrap(to - p.yaw0) * (g === 1 ? 0.62 : 0.4))));
        const calm = p.walker && !p.halt ? 0.35 : p.clip === 'listen' || p.clip === 'shout' || p.clip === 'tense' ? 0.45 : 1; p.wantHead = max(-1.05, min(1.05, wrap(to - p.yaw))) * calm; p.wantTilt = max(-0.4, min(0.5, atan2(eye - ty, hypot(dx, dz)))) * calm;
      }
      const e = 1 - exp(-dt * (3.2 + p.quick * 3.4)); p.head += (p.wantHead - p.head) * e; p.tilt += (p.wantTilt - p.tilt) * e; p.yaw += wrap(p.wantYaw - p.yaw) * (1 - exp(-dt * (p.walker ? 5 : 2.4)));
      p.ta += dt * p.va; if (p.ta >= p.a.len) p.ta = p.a.once ? p.a.len : p.ta % p.a.len; p.tb += dt * p.vb; if (p.tb >= p.b.len) p.tb = p.b.once ? p.b.len : p.tb % p.b.len; p.mix = min(1, p.mix + dt * p.rate); const mx = p.mix * p.mix * (3 - 2 * p.mix);
      const o = i * F; d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = p.yaw; d[o + 5] = p.a.row + (p.ta / p.a.len) * p.a.frames + 0.5; d[o + 6] = p.b.row + (p.tb / p.b.len) * p.b.frames + 0.5; d[o + 7] = mx; d[o + 8] = p.head; d[o + 9] = p.tilt;
      // Visage : clignement toutes les 2 à 7 s, parfois double ; bouche menée par la voix du geste. Deux nombres dans un.
      if (t > p.blinkAt) { p.blink = 1; p.blinkAt = t + (this.#rnd() < 0.15 ? 0.28 : 2 + this.#rnd() * 5); } else if (p.blink > 0) p.blink = max(0, p.blink - dt * 5.5);
      const vo = VOICE[p.clip]; let open = 0; if (vo) { const beat = (t + i * 0.37) * vo[1] * 6.283; open = vo[0] * min(1, 0.55 + 0.45 * sin(beat) + 0.18 * sin(beat * 2.3 + i)); } p.mouth += (max(0, open) - p.mouth) * min(1, dt * 14);
      const lid = p.blink > 0 ? min(1, (1 - abs(p.blink - 0.5) * 2) * 1.7) : 0; d[o + 11] = floor(lid * 31 + 0.5) + min(0.98, p.mouth);
    }
  }
}
