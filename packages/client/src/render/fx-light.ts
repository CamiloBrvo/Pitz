// Lumières indirectes du terrain : rebond rouge des talus, lueur des feux, contour des personnages. Une seule source, sans dépendre des modèles.
import * as THREE from 'three/webgpu';
import { ALLEY_X, ALLEY_Z, SLOPE_X, TOP_Y } from '@pitz/game-core';
import { If, Loop, diffuseColor, float, int, normalView, normalWorld, positionViewDirection, positionWorld, smoothstep, time, uniform, uniformArray, vec3 } from 'three/tsl';
import { air } from './sky.ts';

type F = THREE.Node<'float'>; type V3 = THREE.Node<'vec3'>;
const MAX = 16; const slots = Array.from({ length: MAX }, () => new THREE.Vector4()); const fires = uniformArray<'vec4'>(slots, 'vec4'); const count = uniform(0, 'int');
interface Lamp { x: number; y: number; z: number; power: number }
const sets = new Map<object, readonly Lamp[]>();
/** Chaque groupe de flammes déclare ses foyers ; `null` les retire. */
export function lamps(owner: object, list: readonly Lamp[] | null): void {
  if (list) sets.set(owner, list); else sets.delete(owner); let n = 0; for (const l of sets.values()) for (const f of l) if (n < MAX) slots[n++].set(f.x, f.y, f.z, f.power); count.value = n;
}
/** Force du rebond de chaque talus (ouest, est), selon le soleil qu'il reçoit. */
const bounce = uniform(new THREE.Vector2(1, 1));

export class CourtLight extends THREE.Light {
  constructor() { super(0xffffff, 1); this.name = 'Rebond et feux'; }
  /** Éclairement des deux talus pour une direction de soleil. */
  aim(dir: THREE.Vector3, sun: number, sky: number): void { const h = TOP_Y; const w = SLOPE_X - ALLEY_X; const l = Math.hypot(h, w); const f = (s: number): number => Math.max(0, (-s * h * dir.x + w * dir.y) / l) * sun * 0.32 + sky * 0.5; bounce.value.set(f(-1), f(1)); }
}

class CourtLightNode extends THREE.AnalyticLightNode<CourtLight> {
  setup(builder: THREE.NodeBuilder): undefined {
    const ctx = builder.context as unknown as { irradiance: { addAssign(n: V3): void }; reflectedLight: { directDiffuse: { addAssign(n: V3): void } } }; const p = positionWorld; const n = normalWorld; const V = positionViewDirection as unknown as V3;
    // Rebond : les talus peints renvoient leur rouge sur ce qui les regarde, surtout près d'eux.
    const inside = smoothstep(ALLEY_Z + 1.5, ALLEY_Z - 2, p.z.abs()).mul(smoothstep(4.2, 0.6, p.y)).mul(smoothstep(SLOPE_X, ALLEY_X - 0.2, p.x.abs()));
    const side = (s: number, e: F): F => { const d = float(ALLEY_X + 0.9).sub(p.x.mul(s)).max(0.2); return n.x.mul(s * 0.93).add(n.y.mul(-0.1)).add(0.28).max(0).div(d.mul(0.34).add(0.62).pow(2)).mul(e) as unknown as F; };
    ctx.irradiance.addAssign(vec3(0.62, 0.135, 0.075).mul(side(-1, bounce.x as unknown as F).add(side(1, bounce.y as unknown as F))).mul(inside).mul(0.62) as unknown as V3);
    // Feux : lueur chaude qui vacille, sans ombre portée.
    const glow = float(0).toVar();
    If(air.fire.greaterThan(0), () => {
      Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
        const f = fires.element(i); const to = f.xyz.sub(p); const d2 = to.dot(to); const seed = f.x.mul(3.7).add(f.z.mul(1.3)); const flick = time.mul(11).add(seed).sin().mul(0.09).add(time.mul(6.3).add(seed.mul(2)).sin().mul(0.12)).add(time.mul(23).add(seed).sin().mul(0.05)).add(0.9);
        glow.addAssign(n.dot(to.normalize()).mul(0.75).add(0.25).max(0).div(d2.add(0.35)).mul(smoothstep(190, 30, d2)).mul(f.w).mul(flick));
      });
    });
    ctx.irradiance.addAssign(vec3(1, 0.47, 0.16).mul(glow).mul(air.fire).mul(9) as unknown as V3);
    // Contour : le soleil dans le dos dessine la silhouette, le ciel reprend le haut des formes.
    if ((builder.object as THREE.SkinnedMesh | null)?.isSkinnedMesh) {
      const edge = float(1).sub((normalView as unknown as V3).dot(V).saturate()); const L = air.sunDir; const back = n.dot(vec3(L.x, L.y.mul(0.35), L.z).normalize()).mul(0.7).add(0.3).saturate(); const own = (builder.material as unknown as { edge?: F | null }).edge ?? float(1);
      ctx.reflectedLight.directDiffuse.addAssign(air.sun.mul(edge.pow(3.2)).mul(back.mul(back)).mul(1.15).add(air.rimCool.mul(edge.pow(2.6)).mul(n.y.mul(0.5).add(0.5)).mul(0.16)).mul(air.rim).mul(diffuseColor.rgb.mul(1.3).add(0.1).min(0.75)).mul(own) as unknown as V3);
    }
    return undefined;
  }
}
(CourtLight as unknown as { registerNode(n: unknown): void }).registerNode(CourtLightNode);
