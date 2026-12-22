import type { MatchEvent, MatchState } from '@pitz/game-core';

export type Timing = 'perfect' | 'early' | 'late' | 'far' | 'good';
const FAR = 2.6;
/** Au-delà de ces pas entre le relâchement et le contact, la frappe a attendu la balle. */
const WAITED = 4;
let charging = -999;
/** Une fois par image : retient le dernier instant où le joueur chargeait encore. */
export function watchCharge(s: Readonly<MatchState>, localId: number): void { if (s.players[localId].action === 'charge') charging = s.tick; }

/** Ce que le joueur doit corriger, déduit de l'état au moment de la frappe ou du raté. */
export function timing(e: MatchEvent, s: Readonly<MatchState>, localId: number): Timing | null {
  if ((e.type !== 'strike' && e.type !== 'whiff') || e.player !== localId) return null;
  const p = s.players[localId]; const b = s.ball;
  if (e.type === 'strike') {
    if (e.quality === 'dig') return null;
    if (e.quality === 'perfect') return 'perfect';
    return e.quality === 'good' ? 'good' : e.tick - charging > WAITED ? 'early' : 'late';
  }
  const dx = b.x - p.x; const dz = b.z - p.z; const coming = dx * (b.vx - p.vx) + dz * (b.vz - p.vz) < 0;
  if (coming) return 'early';
  return Math.hypot(dx, dz) > FAR ? 'far' : 'late';
}
