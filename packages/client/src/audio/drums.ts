/**
 * Les tambours : ce que jouent les musiciens, et quand. Ce fichier décide, `index.ts` fait entendre.
 * Instruments JAUNE (fresque de Bonampak, 791) : grand tambour vertical, carapace, hochets, trompes. Rythmes ROUGE.
 *
 * La tension se lit à l'oreille : un cœur espacé au service, puis cinq paliers pendant l'échange. La balle de match
 * a son propre langage (silence, frisson de hochets, trompe grave, cœur seul) : on la reconnaît les yeux fermés.
 */
import type { GameSession } from '../app/contracts.ts';

/** Familles de sons ; le moteur tire une variante à chaque coup. */
export type Voice = 'boom' | 'pax' | 'skin' | 'heart' | 'dull' | 'shiver' | 'stab' | 'high' | 'horn' | 'sag' | 'drone' | 'shell' | 'rattle';
/** Fait sonner un instrument. `seat` : place du musicien, de -1 (gauche) à 1. `close` : signal au creux de l'oreille, et non sur l'estrade. */
export type Strike = (voice: Voice, gain: number, seat: number, rate: number, at: number, close: boolean) => void;

/** Une ligne : instrument, niveau, place, retard habituel du musicien (s), puis des mesures de seize pas tirées au sort. `x` fort, `o` léger. */
type Line = readonly [Voice, number, number, number, readonly string[]];
interface Groove { readonly bpm: number; readonly gain: number; readonly lines: readonly Line[] }

const RALLY: readonly Groove[] = [
  { bpm: 74, gain: 0.55, lines: [['pax', 1, -0.6, 0, ['x.......x.......', 'x.......x.....o.']]] },
  { bpm: 86, gain: 0.64, lines: [['pax', 1, -0.6, 0, ['x...x...x...x...', 'x...x...x..ox...']], ['shell', 0.42, 0.9, 0.006, ['......x.......x.', '..o...x.......x.', '......x...o...x.']]] },
  { bpm: 98, gain: 0.74, lines: [['pax', 1, -0.6, 0, ['x...x.o.x...x.o.', 'x..ox...x..ox.o.']], ['skin', 0.52, 0.5, 0.008, ['....x..o....x..x', '....x..o.o..x...', '..o.x.......x.ox']], ['shell', 0.42, 0.9, 0.006, ['..x...x...x...x.', '..x..x..x..x..x.']], ['skin', 0.34, -0.3, 0.011, ['......x.......x.', '...x......x.....']]] },
  { bpm: 111, gain: 0.86, lines: [['pax', 1, -0.6, 0, ['x.o.x.o.x.o.x.o.', 'x.oox.o.x.oox.o.', 'x.o.x.oox.o.x.xx']], ['pax', 0.6, 0.2, 0.013, ['....x.......x...', '....x.....x.x...']], ['skin', 0.6, 0.5, 0.008, ['..x.o.x...x.o.xx', '..xoo.x...xo.oxx']], ['shell', 0.45, 0.9, 0.006, ['..x..x..x..x..xx', '..x.x.x...x.x.x.']], ['rattle', 0.55, 0.7, 0.004, ['x.x.x.x.x.x.x.x.', 'x.xxx.x.x.xxx.x.']], ['shell', 0.3, -0.4, 0.011, ['...x..x....x..x.']]] },
  { bpm: 126, gain: 1, lines: [['boom', 0.62, 0, 0, ['x...............', 'x.........x.....']], ['pax', 1, -0.6, 0, ['x.x.x.x.x.x.x.xx', 'x.xox.x.x.xox.xx']], ['pax', 0.7, 0.2, 0.013, ['..x.x...x.x.x...', '....x.x.....x.xx']], ['skin', 0.62, 0.5, 0.008, ['xooxooxoxooxooxx', 'xoxoxoxoxoxoxxxx']], ['skin', 0.45, -0.2, 0.015, ['..x...x...x...x.', '..x..x..x..x..xx']], ['shell', 0.48, 0.9, 0.006, ['x.x.x.x.x.x.x.xx']], ['rattle', 0.65, 0.7, 0.004, ['xoxoxoxoxoxoxoxx']]] },
];
/** Menu : un grand tambour lointain, une carapace, beaucoup de vide. */
const CALM: Groove = { bpm: 54, gain: 0.78, lines: [['boom', 0.62, -0.2, 0, ['x...............', '................', '................']], ['pax', 0.7, -0.6, 0.005, ['......o.x.......', '..........o.x...', 'x.....o.........']], ['skin', 0.42, 0.4, 0.01, ['......x.........', '..............x.', '................']], ['shell', 0.28, 0.9, 0.006, ['..............x.', '................', '..........x...o.']]] };
/** Entrée des joueurs : le pas d'une marche, qui se remplit voix par voix. */
const MARCH: Groove = { bpm: 84, gain: 1, lines: [['pax', 1, -0.6, 0, ['x...x...x...x...', 'x...x...x...x.o.']], ['rattle', 0.7, 0.7, 0.004, ['..x...x...x...x.']], ['skin', 0.6, 0.5, 0.008, ['......x.......xx', '......x.....x.xx']], ['shell', 0.45, 0.9, 0.006, ['..xx..xx..xx..xx', '..xx..xx..xxxxxx']], ['boom', 0.6, 0, 0, ['x...............', 'x.......x.......']], ['skin', 0.45, -0.2, 0.014, ['x.ox.oxox.ox.oxo']]] };
/** Ouverture du jeu : une voix de plus à chaque étape du récit. Les échanges montrés à l'écran gardent la place d'être entendus. */
const PROLOGUE: Groove = { bpm: 58, gain: 0.8, lines: [['boom', 0.75, -0.2, 0, ['x...............']], ['pax', 0.8, -0.6, 0.004, ['x.....o.x.......', 'x.......x...o...']], ['shell', 0.34, 0.9, 0.006, ['....x.......x...', '....x.......x.o.']], ['skin', 0.5, 0.5, 0.008, ['......x.......x.', '...o..x......ox.']], ['rattle', 0.5, 0.7, 0.004, ['x...x...x...x...', 'x...x...x...x.x.']], ['pax', 0.6, 0.2, 0.013, ['....x.......x.x.', '....x.....x.x...']]] };
/** Fête du vainqueur : la même formation, qui danse. */
const FEAST: Groove = { bpm: 108, gain: 0.9, lines: [['boom', 0.6, 0, 0, ['x...............', 'x.......x.......']], ['pax', 1, -0.6, 0, ['x..x..x.x..x..x.', 'x..x..x.x.x.x.x.']], ['skin', 0.6, 0.5, 0.008, ['..x..xx...x..xxo', '..xo.xx...xo.xxx']], ['rattle', 0.6, 0.7, 0.004, ['x.xox.xox.xox.xo']], ['shell', 0.42, 0.9, 0.006, ['x..x..x.x..x..x.']]] };

/** Figures du milieu de la signature, en pas. Le début et la fin ne changent jamais : c'est par eux qu'on la reconnaît. */
const FIGURES: readonly (readonly number[])[] = [[3, 4, 5], [2, 4, 5], [3, 4, 4.5, 5], [2, 3, 4, 5], [2.5, 3, 4, 5], [3, 3.5, 4.5, 5]];
/** Pas de la signature, en secondes : « BOUM — ta ta ta — BOUM ». */
const STEP = 0.135;
const CLOSE = 60;
/** Le récit de l'ouverture dure plus longtemps que cela ; tout coup de tambour plus tardif est celui du titre. */
const TITLE = 36;

/** Tempo entendu en ce moment, en battements par minute ; 0 quand les tambours se taisent. Le public le lit pour frapper en mesure. */
export const pulse = { bpm: 0 };

export type Outcome = 'ours' | 'theirs';

export class Drums {
  readonly #hit: Strike; readonly #random = (): number => Math.random();
  #groove: Groove | null = null; #step = 0; #next = 0; #bars = new Uint8Array(12);
  #pulse = 0; #quietUntil = 0; #tier = -1; #shiver = 0; #ending = -1; #feast = -1; #march = -1; #opening = -1; #lastBoom = 0; #figure = 0; #solemn = false; #frozen = 0; #announced = -9;
  constructor(hit: Strike) { this.#hit = hit; }

  get marching(): boolean { return this.#march >= 0; }
  /** Palier entendu, de 0 à 4 ; -1 hors de l'échange. Pour les mesures. */
  get tier(): number { return this.#tier; }

  /** Nouvelle scène. En partie, un grand coup annonce que l'on quitte le menu. */
  reset(now: number, match: boolean): void {
    this.#groove = null; this.#tier = -1; this.#feast = this.#march = this.#opening = -1; this.#pulse = 0; this.#solemn = false; this.#frozen = 0; this.#quietUntil = now + (match ? 2.6 : 1.5);
    if (match) { this.#one('boom', 0.95, now, 0); this.#one('heart', 0.6, now + 0.42, 0); }
  }
  /** Le défilé commence avec les trompes et se remplit. */
  march(now: number): void { this.#march = now; this.#groove = null; this.#next = 0; }
  /** Ouverture : de grands coups espacés, qui se remplissent jusqu'au titre. */
  opening(now: number): void { this.#opening = now; this.#groove = null; }
  /** Gros plan sur le tambour pendant l'ouverture : un coup pile à l'image, et la mesure repart de là. Faux hors de l'ouverture, ou au titre. */
  accent(now: number): boolean {
    if (this.#opening < 0 || now - this.#opening > TITLE) return false;
    this.#one('boom', 0.95, now, 0); this.#one('pax', 0.5, now + 0.012, 0.4); this.#groove = PROLOGUE; this.#bars.fill(0); this.#step = 1; this.#next = now + 15 / PROLOGUE.bpm; return true;
  }
  stopOpening(): void { this.#opening = -1; }
  /** Coup qui ferme une scène : le silence qui suit appartient à l'image. */
  close(now: number, solemn: boolean): void {
    this.#march = this.#opening = -1; this.#groove = null; this.#quietUntil = now + 2;
    this.#one('boom', 1, now, 0); if (solemn) { this.#announced = now; this.#one('shiver', 0.9, now + 0.25, 0.4); this.#one('heart', 0.75, now + 0.95, 0); this.#one('heart', 0.5, now + 1.2, 0); } else { this.#one('pax', 0.7, now + 0.012, 0.5); this.#one('boom', 0.7, now + 0.3, -0.2); }
  }
  /** Avant le service d'une balle de match : plus rien, puis un frisson, une trompe grave, et le cœur. */
  matchPoint(now: number): void { this.#solemn = true; this.#groove = null; if (now - this.#announced > 3.5) { this.#one('boom', 0.7, now, 0); this.#one('shiver', 1, now + 0.75, 0.5); } this.#one('drone', 0.95, now + 0.95, -0.3); this.#pulse = now + 1.7; this.#shiver = now + 6.5; }
  /** La balle file vers une tête d'ara : les mains restent en l'air. */
  freeze(now: number): void { this.#frozen = now + 4; }
  thaw(): void { this.#frozen = 0; }
  /** Frappe puissante : les tambours répondent, juste après, pour ne jamais couvrir le choc. */
  answer(now: number, force: number): void {
    if (now - this.#lastBoom < 1.1 || now < this.#quietUntil) return; this.#lastBoom = now;
    const at = now + 0.23; this.#hit('boom', 0.42 + 0.42 * force, 0, this.#near(1, 0.025), at, false); if (force > 0.8) this.#hit('pax', 0.5, 0.6, 0.97, at + 0.17, false);
  }

  /** Point marqué. `weight` : importance, de 0 à 1. Renvoie la durée de la signature. */
  point(now: number, who: Outcome, macaw: boolean, weight: number): number {
    const u = STEP; const g = 0.78 + 0.3 * weight; this.#groove = null; this.#tier = -1; this.#solemn = false; this.#frozen = 0; this.#pulse = 0; let end: number;
    if (macaw) {
      const our = who === 'ours'; const low = our ? 1 : 0.92;
      this.#one('boom', 1.15, now, 0, low); this.#one('horn', 0.95, now + 0.01, -0.6, low); this.#one('stab', 0.8, now + 0.03, 0.6, low); if (our) this.#one('high', 0.6, now + 0.2, 0.2);
      // Roulement qui se resserre et enfle, puis la signature deux fois.
      let t = 0.3; while (t < 1.02) { const k = (t - 0.3) / 0.72; this.#one('skin', 0.35 + 0.6 * k, now + t, this.#random() - 0.5, low); t += 0.13 - 0.075 * k; }
      this.#one('shiver', 1.1, now + 0.1, 0.7); const a = now + 1.08;
      this.#one('boom', 1.1, a, 0, low); this.#one('horn', 0.9, a, -0.6, low); this.#one('stab', 0.8, a + 0.02, 0.6, low); this.#middle(a, u, 1, low); const b = a + 6 * u; this.#one('boom', 1.1, b, 0, low); this.#one(our ? 'high' : 'horn', 0.75, b, 0.2, low); this.#middle(b, u, 1, low);
      const c = b + 6 * u; this.#one('boom', 1.25, c, 0, low); this.#one('pax', 0.9, c + 0.015, 0.5, low); this.#one('horn', 1, c, -0.6, low); this.#one('stab', 0.85, c + 0.02, 0.6, low); if (our) this.#one('high', 0.8, c + 0.04, 0.2); this.#one('rattle', 1, c, 0.8); end = c - now + 1;
    } else if (who === 'ours') {
      this.#one('boom', g, now, 0); this.#one('stab', 0.8 * g, now + 0.008, -0.6, 2 / 3); this.#one('stab', 0.6 * g, now + 0.025, 0.6); this.#one('rattle', 0.8, now, 0.8);
      this.#middle(now, u, g, 1); const b = now + 6 * u; this.#one('boom', g, b, 0); this.#one('stab', 0.75 * g, b, 0.6); this.#one('high', (0.45 + 0.3 * weight) * g, b + 0.015, 0.2); this.#one('rattle', 0.9, b, 0.8); end = 6 * u + 0.6;
      // Point important : la signature est reprise, avec tout le monde.
      if (weight > 0.62) { this.#one('shiver', 0.9, now + 0.2, 0.7); this.#middle(b, u, 1.1, 1); const c = b + 6 * u; this.#one('boom', 1.15, c, 0); this.#one('horn', 0.9, c, -0.6); this.#one('high', 0.8, c + 0.02, 0.2); this.#one('pax', 0.8, c + 0.014, 0.5); end += 6 * u; }
    } else {
      // Rien ne brille : trois coups étouffés qui s'espacent, une trompe qui tombe.
      this.#one('dull', g, now, 0); this.#one('sag', 0.48 * g, now + 0.02, -0.4); this.#one('dull', 0.8 * g, now + 0.5, 0.2, 0.96); this.#one('dull', 0.68 * g, now + 1.12, -0.1, 0.91); end = 1.7;
      if (weight > 0.62) { this.#one('dull', 0.6 * g, now + 1.86, 0, 0.87); end = 2.3; }
    }
    this.#quietUntil = now + end; return end;
  }
  #middle(from: number, u: number, gain: number, rate: number): void {
    this.#figure = (this.#figure + 1 + Math.floor(this.#random() * (FIGURES.length - 1))) % FIGURES.length; const f = FIGURES[this.#figure];
    for (let i = 0; i < f.length; i++) { const last = i === f.length - 1; this.#one('skin', gain * (last ? 1.35 : 1.1), from + f[i] * u, i % 2 ? 0.5 : -0.5, rate * (1 + i * 0.035)); this.#one('shell', (last ? 0.8 : 0.45) * gain, from + f[i] * u, 0.9); }
  }
  /** Fin de partie : premier coup, puis la fête ou le vide. */
  over(now: number, won: boolean): void { this.#one(won ? 'boom' : 'dull', 1.2, now, 0); this.#groove = null; this.#tier = -1; this.#solemn = false; this.#frozen = 0; this.#ending = won ? 1 : 0; this.#feast = now + (won ? 4.6 : 3.6); this.#quietUntil = this.#feast; }

  /** À chaque image. `now` : horloge du son. */
  update(now: number, session: GameSession | null, match: boolean): void {
    pulse.bpm = 0;
    if (this.#march >= 0) {
      const since = now - this.#march; if (since > 22 || (session && session.match.state.tick > 90)) this.#march = -1;
      else { this.#play(now, MARCH, MARCH.bpm + Math.min(34, since * 3), Math.min(1, 0.5 + since * 0.07), 1 + Math.floor(since / 1.8)); return; }
    }
    if (!match) { if (this.#opening >= 0) this.#build(now); else if (now >= this.#quietUntil) this.#play(now, CALM, CALM.bpm, 1, 9); return; }
    if (!session || session.paused) { this.#groove = null; this.#next = 0; this.#pulse = Math.max(this.#pulse, now + 0.3); return; }
    const m = session.match; const s = m.state;
    if (s.phase === 'over') { this.#celebrate(now); return; }
    if (now < this.#quietUntil || s.phase === 'pause') { this.#groove = null; return; }
    const near = m.config.endless ? 0 : Math.max(s.score[0], s.score[1]) / m.pointsToWin; const close = !m.config.endless && Math.abs(s.score[0] - s.score[1]) <= 1 ? near : 0;
    const left = m.config.endless || !Number.isFinite(m.timeLimitTicks) ? CLOSE : (m.timeLimitTicks - s.clockTicks) / 60; const late = Math.min(1, Math.max(0, 1 - left / CLOSE));
    /** Enjeu, de 0 à 1 : approche de la fin, score serré, dernière minute. */
    const stake = Math.min(1, near * 0.45 + close * 0.35 + late * 0.6);
    if (s.phase === 'serve') { this.#groove = null; this.#tier = -1; this.#beat(now, (this.#solemn ? 48 : 46) + stake * 24, this.#solemn ? 1 : 0.62 + 0.28 * stake); return; }
    if (now < this.#frozen) { this.#groove = null; return; }
    if (this.#solemn) { this.#decisive(now, s.rallyTouches); return; }
    // Trois touches, six, dix, quinze : chaque palier s'annonce d'un grand coup. L'enjeu avance les paliers.
    const heat = s.rallyTouches + stake * 4; const tier = heat < 4 ? 0 : heat < 7 ? 1 : heat < 11 ? 2 : heat < 16 ? 3 : 4;
    const up = tier > this.#tier && this.#tier >= 0; this.#tier = tier; const g = RALLY[tier];
    if (up) { this.#groove = null; this.#next = now + 0.2; this.#hit('boom', 0.5 + tier * 0.09, 0, this.#near(1, 0.02), now + 0.2, false); if (tier >= 3) this.#hit('stab', 0.4 + tier * 0.06, -0.8, tier === 4 ? 1 : 0.89, now + 0.2, false); }
    this.#play(now, g, g.bpm + Math.min(10, heat * 0.5) + late * 10, 1, 9);
  }

  /** Le cœur : deux coups sourds, un silence. */
  #beat(now: number, rate: number, gain: number): void {
    pulse.bpm = rate;
    if (this.#pulse < now - 0.2) this.#pulse = now + 0.25;
    if (this.#pulse > now + 0.14) return;
    const gap = Math.min(0.3, 18 / rate); this.#hit('heart', gain, -0.15, this.#near(1.02, 0.015), this.#pulse, true); this.#hit('heart', gain * 0.62, 0.15, this.#near(0.94, 0.015), this.#pulse + gap * this.#near(1, 0.03), true);
    this.#pulse += (60 / rate) * this.#near(1, 0.02);
  }
  /** Échange d'une balle de match : le cœur seul, qui s'emballe ; hochets et trompe par vagues, puis la peau gronde. */
  #decisive(now: number, touches: number): void {
    this.#beat(now, 62 + Math.min(78, touches * 6.5), Math.min(1.15, 0.85 + touches * 0.03));
    if (now > this.#shiver) { this.#hit('shiver', Math.min(1, 0.6 + touches * 0.04), 0.7, this.#near(1, 0.05), now + 0.05, false); if (touches > 3) this.#hit('drone', 0.55, -0.6, 1 + Math.min(0.12, touches * 0.01), now + 0.1, false); this.#shiver = now + Math.max(2, 4.6 - touches * 0.2); }
    if (touches < 6) { this.#next = 0; return; }
    if (this.#next < now) this.#next = now + 0.05;
    while (this.#next < now + 0.14) { const wave = 0.5 - 0.5 * Math.cos(this.#step * 0.26); this.#hit('skin', (0.12 + Math.min(0.45, (touches - 5) * 0.045)) * (0.45 + wave * 0.75), this.#step % 2 ? 0.45 : -0.45, this.#near(0.86, 0.02), this.#next + this.#random() * 0.012, false); this.#step++; this.#next += 0.118; }
  }
  #build(now: number): void {
    const since = now - this.#opening; if (since > 52) { this.#opening = -1; return; }
    if (since < 2.4 || now < this.#quietUntil) { this.#groove = null; return; }
    const k = Math.min(1, since / 40); this.#play(now, PROLOGUE, PROLOGUE.bpm + 26 * k, 0.6 + 0.35 * k, 1 + Math.floor(k * 5.5));
  }
  #celebrate(now: number): void {
    if (this.#feast < 0 || now < this.#feast) return; const since = now - this.#feast; const fade = Math.max(0, 1 - since / 11); if (fade <= 0) { this.#groove = null; return; }
    if (this.#ending === 1) this.#play(now, FEAST, FEAST.bpm, fade ** 0.7, 9); else this.#beat(now, 40, 0.6 * fade);
  }

  /** Joue une formation pas à pas, un peu en avance : le tempo ne dépend pas des images. */
  #play(now: number, g: Groove, bpm: number, level: number, voices: number): void {
    pulse.bpm = bpm;
    if (this.#groove !== g) { this.#groove = g; this.#step = 0; if (this.#next < now || this.#next > now + 0.3) this.#next = now + 0.05; }
    if (this.#next < now) this.#next = now + 0.05;
    const n = Math.min(voices, g.lines.length);
    while (this.#next < now + 0.14) {
      const i = this.#step % 16; if (i === 0) for (let k = 0; k < n; k++) this.#bars[k] = Math.floor(this.#random() * g.lines[k][4].length);
      // Le groupe respire : la mesure pousse vers son premier temps.
      const swell = i === 0 ? 1.08 : i % 4 === 0 ? 1 : 0.88;
      for (let k = 0; k < n; k++) {
        const l = g.lines[k]; const bar = l[4]; const c = bar[this.#bars[k] % bar.length].charCodeAt(i); if (c === 46) continue;
        this.#hit(l[0], l[1] * g.gain * level * swell * (c === 111 ? 0.5 : 1) * (0.84 + this.#random() * 0.16), l[2], this.#near(1, 0.018), this.#next + l[3] * (0.6 + this.#random() * 0.8), false);
      }
      this.#step++; this.#next += 15 / bpm;
    }
  }
  #near(v: number, by: number): number { return v * (1 - by + this.#random() * by * 2); }
  #one(v: Voice, gain: number, at: number, seat: number, rate = 1): void { this.#hit(v, gain, seat, this.#near(rate, 0.008), at, true); }
}
