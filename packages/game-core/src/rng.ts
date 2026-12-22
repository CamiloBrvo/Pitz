/** Aléatoire à graine (mulberry32). L'état tient dans un nombre, donc dans un instantané. */
export interface RngState { s: number }

export function random(r: RngState): number {
  r.s = (r.s + 0x6d2b79f5) | 0;
  let t = Math.imul(r.s ^ (r.s >>> 15), 1 | r.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function gauss(r: RngState): number {
  const u = Math.max(1e-9, random(r));
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random(r));
}
