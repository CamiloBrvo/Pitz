// Chaîne d'image : scène en résolution interne -> rayons et occlusion -> mélange -> agrandissement temporel -> halo -> mise au point, courbe, étalonnage, grain, vignettage.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, dot, float, getViewPosition, int, interleavedGradientNoise, max, mix, mrt, output, pass, perspectiveDepthToViewZ, positionWorld, rtt, sRGBTransferOETF, screenCoordinate, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4, velocity } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { Temporal } from './fx-temporal.ts';
import type { SunShadow } from './fx-shadow.ts';
import { air, wisps } from './sky.ts';

type F = THREE.Node<'float'>; type V2 = THREE.Node<'vec2'>; type V3 = THREE.Node<'vec3'>; type V4 = THREE.Node<'vec4'>;
type Tex = ReturnType<typeof rtt>;

const nowVP = uniform(new THREE.Matrix4()); const oldVP = uniform(new THREE.Matrix4());
/** Déplacement à l'écran d'un point fixe du monde : pour les matières animées par la carte graphique, dont la position passée est inconnue. */
export const still = mrt({ velocity: Fn(() => { const p = vec4(positionWorld, 1); const a = nowVP.mul(p); const b = oldVP.mul(p); return vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1); })() });
/** Corps, balle et tout ce qui bouge de lui-même : vrai déplacement, et troisième valeur à 1 pour que l'accumulation se fie surtout à l'image présente. */
export const live = mrt({ velocity: vec4(velocity, 1, 1) });
/** Les transparences (traînée, poussière, fumée) laissent intact le déplacement de ce qu'elles couvrent : alpha nul. */
export const veil = mrt({ velocity: vec4(0) });

export class Post {
  /** Réglages vivants : aucun ne reconstruit la chaîne. */
  readonly u = { exposure: uniform(1), fade: uniform(0), blur: uniform(0), focus: uniform(4), dusk: uniform(0), steps: uniform(14, 'int'), ao: uniform(1), /** 1 à l'accueil : contours et flou lissés ensemble, pour un sujet proche et presque immobile. */ portrait: uniform(0) };
  readonly #pipe: THREE.RenderPipeline; readonly #trash: { dispose(): void }[] = []; readonly #glow: ReturnType<typeof bloom>;
  readonly #cam: THREE.PerspectiveCamera; readonly #world = uniform(new THREE.Matrix4()); readonly #inv = uniform(new THREE.Matrix4()); readonly #eye = uniform(new THREE.Vector3()); readonly #near = uniform(0.1); readonly #far = uniform(2000); readonly #aspect = uniform(16 / 9); readonly #scale = uniform(1); readonly #shadow = uniform(new THREE.Matrix4()); readonly #sun: SunShadow; readonly #shift = uniform(0); readonly #sharp = uniform(0.8); readonly #scaled: [{ setResolutionScale(k: number): unknown }, number][] = []; #frame = 0; readonly #renderer: THREE.WebGPURenderer; readonly #vp = new THREE.Matrix4();

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, sun: SunShadow) {
    this.#renderer = renderer;
    this.#cam = cam; this.#sun = sun; const u = this.u; const half = { resolutionScale: 0.5, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; const keep = <T extends { dispose(): void }>(n: T): T => { this.#trash.push(n); return n; };
    const sc = keep(pass(scene, cam, { samples: 0 })); const both = mrt({ output, velocity: vec4(velocity, 0, 1) }); both.setBlendMode('velocity', new THREE.BlendMode(THREE.MaterialBlending)); sc.setMRT(both); this.#scaled.push([sc, 1]); const col = sc.getTextureNode('output'); const dep = sc.getTextureNode('depth'); const near = this.#near; const far = this.#far;
    const depth = (p: V2): F => dep.sample(p).r as unknown as F; const view = (p: V2): V3 => getViewPosition(p, depth(p), this.#inv) as unknown as V3; const ign = interleavedGradientNoise(screenCoordinate.xy.add(this.#shift)) as unknown as F; const own = <T extends THREE.Node>(n: T, k: number, opt: object): ReturnType<typeof rtt> => { const t = keep(rtt(n, null, null, opt)); this.#scaled.push([t as unknown as { setResolutionScale(k: number): unknown }, k]); return t; };

    // 1. Rayons : marche dans la carte d'ombre du terrain. Occlusion : normales tirées de la profondeur.
    const march = own(Fn(() => {
      const p = uv() as unknown as V2; const P = view(p).toVar(); const L = P.length().toVar(); const dir = this.#world.mul(vec4(P.div(L), 0)).xyz.toVar(); const T = L.min(62).toVar(); const beam = float(0).toVar();
      const count = float(u.steps); Loop({ start: int(0), end: u.steps, type: 'int', condition: '<' }, ({ i }: { i: THREE.Node<'int'> }) => {
        const t0 = float(i).add(ign).div(count); const t = t0.mul(t0); const w = this.#eye.add(dir.mul(t.mul(T))); const c = this.#shadow.mul(vec4(w, 1)).xyz; const q = vec2(c.x, c.y.oneMinus());
        const inBox = q.sub(0.5).abs(); const lit = max(inBox.x, inBox.y).lessThan(0.5).select(texture(sun.court.tex, q).compare(c.z.sub(0.0006)) as unknown as F, float(0.6));
        // La poussière et l'encens donnent des nappes plus ou moins denses.
        const dust = texture(wisps(), w.xz.mul(0.045).add(vec2(w.y.mul(0.05).add(time.mul(0.004)), time.mul(0.003)))).level(float(0)).g.sub(0.25).mul(2).clamp(0.2, 1.5);
        beam.addAssign(lit.mul(t0.mul(2)).mul(dust).mul(smoothstep(17, 0, w.y).mul(0.75).add(0.25)));
      });
      // L'air reste clair autour du jeu : les rayons se lisent au fond, pas sur les joueurs.
      beam.assign(beam.div(count).mul(T.div(62).pow(0.8)).mul(smoothstep(7, 48, L).mul(0.75).add(0.25)));
      const shade = float(1).toVar();
      If(u.ao.greaterThan(0.5).and(L.lessThan(55)), () => {
        const px = vec2(1).div(vec2(dep.size(int(0)) as unknown as V2)).mul(2); const a = view(p.add(vec2(px.x, 0)) as unknown as V2).sub(P); const b = P.sub(view(p.sub(vec2(px.x, 0)) as unknown as V2)); const c = view(p.add(vec2(0, px.y)) as unknown as V2).sub(P); const d = P.sub(view(p.sub(vec2(0, px.y)) as unknown as V2));
        const dx = a.z.abs().lessThan(b.z.abs()).select(a, b); const dy = c.z.abs().lessThan(d.z.abs()).select(c, d); const n0 = dx.cross(dy).normalize(); const N = n0.dot(P).greaterThan(0).select(n0.negate(), n0).toVar();
        const R = 0.8; const reach = this.#scale.mul(R).div(P.z.negate()).clamp(0.004, 0.16); const sum = float(0).toVar(); const turn = ign.mul(6.283);
        Loop(7, ({ i }: { i: THREE.Node<'int'> }) => {
          const k = float(i).add(0.5).div(7); const g = turn.add(float(i).mul(2.4)); const s = p.add(vec2(g.cos(), g.sin().mul(this.#aspect)).mul(reach).mul(k.sqrt())); const v = view(s as unknown as V2).sub(P); const l = v.length().max(0.001);
          sum.addAssign(v.div(l).dot(N).sub(0.12).max(0).mul(smoothstep(R * 2, R * 0.3, l)));
        });
        shade.assign(float(1).sub(sum.mul(0.34).min(1).mul(smoothstep(55, 30, L))));
      });
      return vec4(beam, shade, P.z.negate(), 1);
    })(), 0.5, half);
    // 2. Lissage en deux passes qui respecte les contours.
    const smooth = (src: Tex, dx: number, dy: number): Tex => own(Fn(() => {
      const p = uv(); const px = vec2(1).div(vec2(src.size(int(0)) as unknown as V2)).mul(vec2(dx, dy)); const c = src.sample(p).toVar(); const s = c.xy.toVar(); const w = float(1).toVar();
      for (const i of [-4, -3, -2, -1, 1, 2, 3, 4]) { const q = src.sample(p.add(px.mul(i))); const k = float(Math.exp(-i * i * 0.09)).div(q.z.sub(c.z).abs().mul(5).div(c.z.mul(0.1).add(0.12)).add(1)); s.addAssign(q.xy.mul(k)); w.addAssign(k); }
      return vec4(s.div(w), c.z, 1);
    })(), 0.5, half) as unknown as Tex;
    const soft = smooth(smooth(march as unknown as Tex, 1, 0), 0, 1);

    /** Flou voulu à une distance donnée, 0 net à 1. */
    const coc = (z: F): F => z.sub(u.focus).abs().sub(u.focus.mul(0.1)).div(z.max(0.1)).clamp(0, 1) as unknown as F;
    // 3. Mélange : creux bleutés, puis lumière dans l'air.
    const raw = own(Fn(() => {
      const p = uv(); const c = col.sample(p).rgb.toVar(); const z = perspectiveDepthToViewZ(depth(p as unknown as V2), near, far).negate(); const h = vec2(0.5).div(vec2(soft.size(int(0)) as unknown as V2)); const acc = vec2(0).toVar(); const w = float(1e-4).toVar();
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = soft.sample(p.add(h.mul(vec2(x, y)))); const k = float(1).div(q.z.sub(z).abs().div(z).add(0.02)); acc.addAssign(q.xy.mul(k)); w.addAssign(k); }
      acc.divAssign(w);
      // Une surface en plein soleil garde sa lumière : seule sa part d'ombre se creuse.
      const bright = smoothstep(0.35, 1.5, dot(c, vec3(0.3, 0.6, 0.1))); const occ = mix(acc.y, float(1), bright.mul(0.55)); c.mulAssign(mix(vec3(0.44, 0.43, 0.44), vec3(1), occ));
      const V = this.#world.mul(vec4(getViewPosition(p, float(0.5), this.#inv).normalize(), 0)).xyz; const mu = V.dot(air.sunDir).max(0); const phase = mu.pow(3).mul(0.55).add(mu.pow(14).mul(0.8)).add(0.13);
      const beam = acc.x.mul(mix(float(0.5), float(1.3), smoothstep(0.08, 0.5, acc.x))); return vec4(c.add(air.shaft.mul(beam).mul(phase).mul(air.shaftI)).min(60), u.portrait.greaterThan(0.5).select(coc(z as unknown as F), float(1)));
    })(), 1, { depthBuffer: false });
    // Anticrénelage et agrandissement temporels : chaque image décale la vue d'une fraction de pixel et complète la précédente.
    const up = keep(new Temporal(raw as unknown as THREE.TextureNode, dep as unknown as THREE.TextureNode, sc.getTextureNode('velocity') as unknown as THREE.TextureNode, cam, u.portrait as unknown as F)); up.currentFrameWeight = 0.09; const lit = up.getTextureNode();
    this.#glow = keep(bloom(lit as unknown as V4, 0.2, 0.62, 1.5)); this.#scaled.push([this.#glow, 0.5]); const glow = this.#glow;

    // 4. Image finale. La netteté se fait ici, sur l'image lumineuse, avant le grain : une passe plein écran de moins.
    const crisp = (p: V2): V3 => {
      const px = vec2(1).div(vec2(lit.size(int(0)) as unknown as V2)); const get = (x: number, y: number): V3 => { const v = lit.sample(p.add(px.mul(vec2(x, y)))).rgb; return v.div(dot(v, vec3(0.3, 0.59, 0.11)).add(1)).clamp(0, 1).toConst() as unknown as V3; };
      const e = get(0, 0); const a = [get(0, -1), get(-1, 0), get(1, 0), get(0, 1)]; const lo = a[0].min(a[1]).min(a[2]).min(a[3]); const hi = a[0].max(a[1]).max(a[2]).max(a[3]);
      // Mordant borné par les voisines : ni liseré clair, ni liseré sombre.
      const dark = lo.min(e).div(hi.mul(4).max(1e-4)); const light = hi.max(e).oneMinus().div(lo.mul(4).sub(4).min(-1e-4)); const m = max(dark.negate(), light); const k = max(m.x, m.y, m.z).clamp(-0.1875, 0).mul(this.#sharp.negate().exp2()).toConst();
      const s = a[0].add(a[1]).add(a[2]).add(a[3]).mul(k).add(e).div(k.mul(4).add(1)).max(0).toConst(); return s.div(float(1).sub(dot(s, vec3(0.3, 0.59, 0.11))).max(0.01)) as unknown as V3;
    };
    const final = Fn(() => {
      const p = uv(); const c = crisp(p as unknown as V2).toVar(); const loss = (q: V4): F => coc(q.z as unknown as F).mul(u.blur) as unknown as F;
      // Flou d'objectif : absent tant que `blur` est nul, donc gratuit pendant l'échange.
      // Gros plan : le flou de chaque point est déjà lissé dans l'alpha. La profondeur brute, elle, saute d'une image à l'autre au bord du sujet et y laissait un liseré granuleux.
      const portrait = u.portrait.greaterThan(0.5).toConst();
      If(u.blur.greaterThan(0.01).and(portrait), () => {
        const k = lit.sample(p).a.clamp(0, 1).toConst(); const w = float(1).toVar(); const turn = ign.mul(6.283);
        If(k.greaterThan(0.01), () => { Loop(44, ({ i }: { i: THREE.Node<'int'> }) => {
          const r = float(i).add(0.5).div(44).sqrt(); const a = turn.add(float(i).mul(2.39996)); const s = lit.sample(p.add(vec2(a.cos(), a.sin().mul(this.#aspect)).mul(r).mul(0.0125).mul(u.blur).mul(k))).toConst();
          // Le rayon suit déjà le flou du point : seul un voisin plus net compte moins, pour ne pas baver sur le fond.
          // Un éclat au bord net du sujet, à moitié mêlé au fond, n'est pas un point flou : étalé, il dessinait un disque hachuré. Même plafond pour un éclat d'un seul pixel au loin : quarante-quatre prises ne suffisent pas à le rendre lisse.
          const e = s.a.div(k).toConst(); const c0 = s.rgb.min(mix(float(1), float(3), smoothstep(0.8, 1, e))); const m = smoothstep(0.35, 1, e).mul(dot(c0, vec3(0.1)).mul(smoothstep(0.8, 1, e)).add(1)); c.addAssign(c0.mul(m)); w.addAssign(m);
        }); });
        c.divAssign(w);
      });
      If(u.blur.greaterThan(0.01).and(portrait.not()), () => {
        const range = (q: V2): V4 => vec4(0, 0, perspectiveDepthToViewZ(depth(q), near, far).negate(), 1) as unknown as V4; const here = range(p as unknown as V2).toVar(); const one = vec2(1).div(vec2((raw as unknown as Tex).size(int(0)) as unknown as V2));
        // La profondeur est plus grossière que l'image : on garde la plus proche des voisines, le contour net du sujet reste lissé.
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) here.z.assign(here.z.min(range(p.add(one.mul(vec2(x, y))) as unknown as V2).z)); const k = loss(here as unknown as V4).toVar(); const w = float(1).toVar(); const turn = ign.mul(6.283);
        Loop(36, ({ i }: { i: THREE.Node<'int'> }) => {
          const r = float(i).add(0.5).div(36).sqrt(); const a = turn.add(float(i).mul(2.39996)); const q = p.add(vec2(a.cos(), a.sin().mul(this.#aspect)).mul(r).mul(0.0125).mul(u.blur)); const g = range(q as unknown as V2); const kk = loss(g as unknown as V4);
          const m0 = g.z.lessThan(here.z.mul(0.97)).select(kk, kk.min(k)); const s = lit.sample(q).rgb.min(8); const m = smoothstep(r.sub(0.3), r.add(0.05), m0.div(u.blur.max(0.01))).mul(dot(s, vec3(0.25)).add(1)); c.addAssign(s.mul(m)); w.addAssign(m);
        });
        c.divAssign(w);
      });
      c.addAssign((glow as unknown as V4).rgb); const q = p.sub(0.5); const r2 = q.x.mul(q.x).add(q.y.mul(q.y)); c.mulAssign(float(1).sub(r2.mul(0.72)));
      return vec4(grade(c.mul(u.exposure) as unknown as V3, ign, u.dusk as unknown as F).mul(u.fade.oneMinus()), 1);
    })();
    const pipe = new THREE.RenderPipeline(renderer); pipe.outputColorTransform = false;
    pipe.outputNode = final;
    this.#pipe = pipe;
  }

  halo(strength: number, threshold: number): void { this.#glow.strength.value = strength; this.#glow.threshold.value = threshold; }
  /** Prépare les programmes de la scène sans bloquer la page. */
  warm(progress?: ((part: number) => void) | null): Promise<void> {
    // Au vrai rendu, la scène se dessine à l'intérieur de l'image finale : même profondeur d'appel ici, sinon three prépare un second jeu de données inutile.
    const R = this.#renderer; const r = R as unknown as { _callDepth: number }; r._callDepth += 2; const own = R.compileAsync;
    if (progress) R.compileAsync = ((s: THREE.Object3D, c: THREE.Camera) => (own as unknown as (...a: unknown[]) => Promise<void>).call(R, s, c, null, (e: ProgressEvent) => { progress(e.total ? e.loaded / e.total : 1); })) as typeof own;
    try { return (this.#scaled[0][0] as unknown as { compileAsync(r: THREE.WebGPURenderer): Promise<void> }).compileAsync(this.#renderer); } finally { r._callDepth -= 2; R.compileAsync = own; }
  }
  /** Part de la résolution d'affichage réellement calculée, 0,5 à 1. La netteté compense. */
  detail(k: number): void { for (const [n, f] of this.#scaled) n.setResolutionScale(k * f); this.#sharp.value = 0.7 + Math.max(0, k - 0.55) * 1.4; }
  render(): void {
    const c = this.#cam; c.updateMatrixWorld(); this.#world.value.copy(c.matrixWorld); this.#inv.value.copy(c.projectionMatrixInverse); this.#eye.value.setFromMatrixPosition(c.matrixWorld); this.#near.value = c.near; this.#far.value = c.far; this.#aspect.value = c.aspect; this.#scale.value = c.projectionMatrix.elements[0] * 0.5; this.#shadow.value.copy(this.#sun.court.sunlight.shadow.matrix);
    this.#shift.value = (this.#frame++ % 8) * 5.588238; oldVP.value.copy(this.#vp); this.#vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); nowVP.value.copy(this.#vp); if (this.#frame === 1) oldVP.value.copy(this.#vp);
    this.#pipe.render();
  }
  /** Rend la mémoire des images quand la chaîne ne sert pas. Elle n'est jamais reconstruite : three garde des données par objet et par cible, et chaque nouvelle cible les doublait. */
  rest(): void { for (const [n] of this.#scaled) (n as unknown as { renderTarget?: THREE.RenderTarget }).renderTarget?.setSize(1, 1); }
  dispose(): void { this.#pipe.dispose(); for (const t of this.#trash.splice(0)) t.dispose(); }
}

/** Courbe filmique, ombres bleu-vert, lumières chaudes, contraste et grain. Entrée linéaire, sortie prête pour l'écran. */
function grade(x0: V3, ign: F, dusk: F): V3 {
  // Les clairs sont retenus avant la courbe : le stuc au soleil garde son grain et la balle s'y détache.
  const l0 = dot(x0, vec3(0.3, 0.59, 0.11)); const x = x0.div(l0.sub(0.42).max(0).mul(0.75).add(1));
  const t = x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1); let c = sRGBTransferOETF(t as unknown as V3) as unknown as V3; const l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, c.mul(vec3(0.97, 1.0, 1.035)), smoothstep(0.5, 0.0, l).mul(0.75)) as unknown as V3; c = mix(c, c.mul(vec3(1.012, 1.0, 0.975)), smoothstep(0.45, 1, l).mul(dusk.oneMinus())) as unknown as V3;
  c = mix(vec3(l), c, 1.0) as unknown as V3; c = mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.26) as unknown as V3;
  const grain = ign.add(time.mul(61).fract()).fract().sub(0.5); return c.add(grain.mul(0.016)).clamp(0, 1) as unknown as V3;
}
