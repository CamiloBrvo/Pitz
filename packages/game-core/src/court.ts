import { COURT, RULES } from './config.ts';
import type { Team } from './types.ts';

export const ALLEY_X = COURT.alley.halfWidth;
export const ALLEY_Z = COURT.alley.halfLength;
export const END_X = COURT.endZone.halfWidth;
export const BACK_Z = RULES.backLine.distanceFromCenterM;
export const SLOPE_X = ALLEY_X + COURT.bench.slopeDepth;
export const LIP_Y = COURT.bench.lipHeight;
export const TOP_Y = COURT.bench.topHeight;
export const WALL_Y = TOP_Y + COURT.upperWall.height;
export const SLOPE_ANGLE = Math.atan2(TOP_Y - LIP_Y, SLOPE_X - ALLEY_X);

/** L'équipe 0 défend le sud (+z), l'équipe 1 le nord (-z). */
export const sideOf = (team: Team): 1 | -1 => (team === 0 ? 1 : -1);
export const halfAt = (z: number): Team => (z >= 0 ? 0 : 1);
export const other = (team: Team): Team => (team === 0 ? 1 : 0);

export const slopeHeight = (ax: number): number =>
  LIP_Y + ((ax - ALLEY_X) / (SLOPE_X - ALLEY_X)) * (TOP_Y - LIP_Y);

export interface Macaw { index: number; x: number; y: number; z: number; owner: Team | null }

/** Centre des six têtes d'ara. owner = null pour les deux têtes centrales. */
export const MACAWS: readonly Macaw[] = [-1, 1].flatMap((sx, i) =>
  COURT.macaw.z.map((z, j) => ({
    index: i * 3 + j,
    x: sx * COURT.macaw.x,
    y: slopeHeight(COURT.macaw.x) + COURT.macaw.height / 2,
    z,
    owner: z === 0 ? null : halfAt(z),
  })),
);

export const canScoreOn = (m: Macaw, team: Team): boolean => m.owner !== team;

/** Direction horizontale d'un angle de visée. */
export const dirX = (yaw: number): number => Math.sin(yaw);
export const dirZ = (yaw: number): number => -Math.cos(yaw);
export const yawTo = (dx: number, dz: number): number => Math.atan2(dx, -dz);
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
