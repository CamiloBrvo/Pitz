/**
 * Durée d'image régulière. Les horodatages du navigateur tremblent d'une image à l'autre alors que l'écran
 * est parfaitement cadencé : on ramène chaque durée à un nombre entier de rafraîchissements, sans jamais dériver.
 */
export class FrameClock {
  #last = NaN; #owed = 0; #at = 0; #period = 0;
  readonly #recent: number[] = [];

  /** Durée de l'image en secondes. */
  tick(now: number): number {
    const raw = (now - this.#last) / 1000; this.#last = now;
    if (!Number.isFinite(raw)) return 1 / 60;
    if (raw <= 0.0005 || raw > 0.1) { this.#owed = 0; return Math.min(0.1, Math.max(0.0005, raw)); }
    this.#recent[this.#at] = raw; this.#at = (this.#at + 1) % 40;
    if (this.#at % 10 === 0) { const s = [...this.#recent].sort((a, b) => a - b); 
      // Moyenne des durées ordinaires : la médiane seule tomberait d'un côté du tremblement.
      const mid = s[s.length >> 1]; const near = s.filter((v) => Math.abs(v - mid) < mid * 0.35);
      this.#period = s.length < 20 ? 0 : near.reduce((a, b) => a + b, 0) / near.length;
    }
    const p = this.#period; if (!p) return raw;
    const want = raw + this.#owed; const n = Math.max(1, Math.round(want / p)); const dt = n * p;
    // Une image vraiment décalée garde sa durée réelle ; l'écart restant est rendu peu à peu.
    if (Math.abs(raw - Math.max(1, Math.round(raw / p)) * p) > p * 0.3) { this.#owed = 0; return raw; }
    this.#owed = want - dt; const give = Math.max(-p * 0.02, Math.min(p * 0.02, this.#owed)); this.#owed -= give;
    return dt + give;
  }
}
