// VENT : SOURCE UNIQUE. Personnages, PNJ, Animation, Architecture et Rendu lisent ce fichier ; personne n'invente son propre vent.
//
// Le vent est un champ horizontal de rafales qui traversent la scène. Même endroit, même instant : même valeur, dans un shader ou en JS.
// Unité : 1 = brise du matin ; environ 0,2 au creux d'une rafale, 1,4 au sommet. x = est, z = sud. Le vecteur dit OÙ VA l'air.
//
//   Shader (TSL)  windNode(positionWorld, souplesse)            -> vec3 (x, 0, z), multiplié par la souplesse (0 rigide, 1 bout libre)
//                 swayNode(positionWorld, souplesse, taille)    -> déplacement en mètres, prêt à ajouter : poussée + balancement + frisson
//                 gustNode(positionWorld)                       -> rafale seule, 0 à 1
//                 windDir, windClock                          -> cap (vec2 x, z) et heure, pour ce que le vent emporte
//   JS            windAt(x, z, windTime(), sortie, souplesse)   -> remplit et rend `sortie` (un Vector3 gardé par l'appelant). AUCUNE allocation.
//                 gustAt(x, z, windTime())                      -> rafale seule, 0 à 1
//   Exemples      tissu ou mèche : force += windAt(x, z, windTime(), tmp) * prise ; fumée : vitesse = windAt(...) * 1,2 m/s.
//
// L'heure du vent est `windTime()`, jamais performance.now() : c'est elle que lisent les shaders. Elle avance seule à chaque image ;
// une boucle qui veut la tenir (ralenti, pause) appelle `stepWind(dt)` une fois par image, avant d'animer.
// Lieu : `setWind({ venue })`, appelé par la vallée. Ambiance : la brise se lève avec le soleil (faible à l'aube, plus vive à midi).
// Cinématiques : `setWind({ boost: 2 })` pour une bourrasque, `{ boost: 1 }` pour revenir ; les changements sont progressifs.
import * as THREE from 'three/webgpu';
import { float, uniform, vec3 } from 'three/tsl';
import type { Venue } from '../app/contracts.ts';
import { air } from './sky.ts';

type F = THREE.Node<'float'>; type V3 = THREE.Node<'vec3'>;
const { sin, cos, exp, min, max } = Math;

/** Force et cap (degrés depuis le nord, vers où l'air va). Alizé de nord-est : hypothèse ROUGE. Le terrain de Copán est abrité par ses bâtiments. */
const PLACES: Record<Venue, { force: number; to: number }> = { copan: { force: 0.95, to: 222 }, village: { force: 1.15, to: 236 } };
const want = { force: PLACES.copan.force, to: PLACES.copan.to, boost: 1 }; const now = { force: want.force, to: want.to, boost: 1 };
/** x, z = direction unitaire ; w inutilisé. */
const dir = uniform(new THREE.Vector2()); const force = uniform(1); let held = false;
const settle = (dt: number): void => {
  const k = 1 - exp(-dt * 1.6); now.force += (want.force - now.force) * k; now.to += (want.to - now.to) * k; now.boost += (want.boost - now.boost) * k;
  const a = (now.to * Math.PI) / 180; dir.value.set(sin(a), -cos(a)); const sun = min(1, max(0, (air.sunDir.value.y - 0.35) / 0.45)); force.value = now.force * now.boost * (0.82 + 0.36 * sun);
};
const clock = uniform(0).onFrameUpdate((f) => { if (held) return undefined; const dt = min(0.1, (f as unknown as { deltaTime: number }).deltaTime || 0); settle(dt); return clock.value + dt; }) as THREE.UniformNode<'float', number>;
settle(10);

/** Heure et cap du vent, pour ce qui voyage avec lui (feuilles, pollen) : position + windDir * windClock * vitesse. */
export const windClock = clock; export const windDir = dir;
/** Heure du vent, en secondes. */
export const windTime = (): number => clock.value;
/** Avance le vent à la main ; dès le premier appel, l'avance automatique s'arrête. */
export function stepWind(dt: number): void { held = true; const d = min(0.1, max(0, dt)); settle(d); clock.value += d; }
/** Change le lieu ou la bourrasque. Valeurs absentes : inchangées. */
export function setWind(o: { venue?: Venue; boost?: number }): void { if (o.venue) { want.force = PLACES[o.venue].force; want.to = PLACES[o.venue].to; } if (o.boost !== undefined) want.boost = max(0, o.boost); }

// --- Le champ. Les deux écritures ci-dessous doivent rester identiques terme à terme. ---
/** Rafale de 0 à 1 : grandes vagues de 90 m et risées de 30 m, qui avancent à 6 m/s dans le sens du vent. */
export function gustAt(x: number, z: number, t: number): number {
  const u = x * dir.value.x + z * dir.value.y; const v = z * dir.value.x - x * dir.value.y;
  return 0.5 + 0.33 * sin(u * 0.07 - t * 0.42 + 1.3 * sin(v * 0.031 + t * 0.11)) + 0.17 * sin(u * 0.21 - t * 1.26 + 1.7 * sin(v * 0.083 - t * 0.17));
}
export function windAt<T extends { x: number; y: number; z: number }>(x: number, z: number, t: number, out: T, soft = 1): T {
  const dx = dir.value.x; const dz = dir.value.y; const g = gustAt(x, z, t); const s = force.value * (0.2 + 1.2 * g * g) * soft; const veer = 0.35 * sin((x * dx + z * dz) * 0.11 + (z * dx - x * dz) * 0.07 - t * 0.6);
  out.x = s * (dx - dz * veer); out.y = 0; out.z = s * (dz + dx * veer); return out;
}
export function gustNode(p: V3): F {
  const u = p.x.mul(dir.x).add(p.z.mul(dir.y)); const v = p.z.mul(dir.x).sub(p.x.mul(dir.y));
  return u.mul(0.07).sub(clock.mul(0.42)).add(v.mul(0.031).add(clock.mul(0.11)).sin().mul(1.3)).sin().mul(0.33).add(u.mul(0.21).sub(clock.mul(1.26)).add(v.mul(0.083).sub(clock.mul(0.17)).sin().mul(1.7)).sin().mul(0.17)).add(0.5) as unknown as F;
}
export function windNode(p: V3, soft: F | number = 1): V3 {
  const g = gustNode(p); const s = force.mul(g.mul(g).mul(1.2).add(0.2)).mul(soft); const veer = p.x.mul(dir.x).add(p.z.mul(dir.y)).mul(0.11).add(p.z.mul(dir.x).sub(p.x.mul(dir.y)).mul(0.07)).sub(clock.mul(0.6)).sin().mul(0.35);
  return vec3(s.mul(dir.x.sub(dir.y.mul(veer))), 0, s.mul(dir.y.add(dir.x.mul(veer)))) as unknown as V3;
}

/** Déplacement d'une chose souple, en mètres. `size` = débattement du bout libre sous une brise de 1 (feuille d'arbre 0,17, herbe 0,09, tenture 0,12). */
export function swayNode(p: V3, soft: F | number, size: F | number = 0.12): V3 {
  const w = windNode(p); const a = w.length(); const t = clock.mul(1.7).add(p.x.mul(0.31)).add(p.z.mul(0.23)); const swing = t.sin().mul(0.55).add(t.mul(2.3).add(p.y).sin().mul(0.25)).add(0.75); const cross = t.mul(0.83).cos().mul(0.35).mul(a);
  const flick = vec3(clock.mul(6.1).add(p.x.mul(7)).add(p.y.mul(5)).sin(), clock.mul(7).add(p.z.mul(6.3)).sin().mul(1.2), clock.mul(5.4).add(p.z.mul(7.7)).cos()).mul(a).mul(0.15);
  const push = w.mul(swing) as unknown as V3; const side = vec3(dir.y.negate(), 0, dir.x).mul(cross) as unknown as V3;
  return push.add(side).add(flick as unknown as V3).mul(float(soft as F).mul(size as F) as unknown as F) as unknown as V3;
}
