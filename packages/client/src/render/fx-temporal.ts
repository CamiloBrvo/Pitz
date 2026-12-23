// Anticrénelage et agrandissement temporels. La vue bouge d'une fraction de pixel à chaque image ; l'image finale, en résolution d'affichage,
// accumule ces points. L'historique est toujours ramené dans la plage de couleurs voisine : pas de traînée derrière la balle ni les joueurs.
import * as THREE from 'three/webgpu';
import { Fn, OnAfterRenderPipeline, OnBeforeRenderPipeline, context, float, ivec2, max, mix, safeHalfFloat, uv, vec2, vec4 } from 'three/tsl';
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
// @ts-expect-error module sans types
import { clipAABB, flickerReduction, sampleCurrentDepth } from 'three/addons/tsl/utils/TAAUtils.js';

type F = THREE.Node<'float'>; type V2 = THREE.Node<'vec2'>; type V4 = THREE.Node<'vec4'>; type Tex = THREE.TextureNode;
interface Inner { _historyTextureNode: Tex; _jitterOffset: V2; _cameraNearFar: V2; _resolveMaterial: THREE.NodeMaterial; _seedMaterial: THREE.NodeMaterial; _textureNode: Tex; _reprojection: { needsHistoryReset(): boolean; update(): void; dispose(): void } }
interface Pass { isRTTNode?: boolean; renderTarget: THREE.RenderTarget; passNode?: { renderTarget: THREE.RenderTarget } }
type Build = THREE.NodeBuilder & { renderPipeline?: unknown; context: { renderPipelineState: { viewOffsetOwner?: unknown } }; getSharedContext(): object };

export class Temporal extends TAAUNode {
  /** 1 : gros plan presque immobile. Les contours s'accumulent alors comme le reste, et l'alpha porte le flou voulu en chaque point, lissé avec la couleur. */
  readonly #portrait: F;
  constructor(color: Tex, depth: Tex, move: Tex, cam: THREE.Camera, portrait: F) {
    super(color, depth, move, cam); this.#portrait = portrait; const me = this as unknown as Inner; me._reprojection.dispose();
    // Ce résolveur juge l'historique à la couleur : la copie de profondeur de la version d'origine est inutile.
    me._reprojection = { needsHistoryReset: () => false, update: () => undefined, dispose: () => undefined };
  }
  override setup(b: THREE.NodeBuilder): Tex {
    const builder = b as Build; const me = this as unknown as Inner; const color = this.beautyNode as Tex & { size(): THREE.Node<'ivec2'> }; const move = this.velocityNode;
    for (const n of [this.depthNode, move, color]) (n as unknown as { build(x: unknown): void }).build(builder);
    if (builder.renderPipeline && !builder.context.renderPipelineState.viewOffsetOwner) {
      builder.context.renderPipelineState.viewOffsetOwner = this;
      OnBeforeRenderPipeline(() => { const p = color as unknown as Pass; const t = (p.isRTTNode ? p.renderTarget : p.passNode!.renderTarget).texture as unknown as { width: number; height: number }; this.setViewOffset(t.width, t.height); });
      OnAfterRenderPipeline(() => { this.clearViewOffset(); });
    }
    const old = me._historyTextureNode as Tex & { size(): THREE.Node<'ivec2'>; sample(p: unknown): V4 };
    const resolve = Fn(() => {
      const p = uv(); const size = vec2(color.size()).toConst(); const at = p.mul(size).toConst(); const near = at.sub(vec2(0.5).add(me._jitterOffset)).round().toConst();
      const front = (sampleCurrentDepth as unknown as (...a: unknown[]) => { get(k: string): V2 })(this.depthNode, near, me._cameraNearFar).get('closestPositionTexel');
      const mv = (move as unknown as { load(q: unknown): V4 }).load(ivec2(front)).toConst(); const v = mv.xy.mul(vec2(0.5, -0.5)).toConst(); const from = p.sub(v).toConst();
      const zoom = vec2(old.size()).div(size).clamp(1, 1.99).toConst();
      const m1 = vec4(0).toVar(); const m2 = vec4(0).toVar(); const lo = vec4(1e4).toVar(); const hi = vec4(0).toVar(); const fine = vec4(0).toVar(); const fw = float(0).toVar(); const soft = vec4(0).toVar(); const sw = float(0).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const tap = near.add(vec2(x, y)); const d = at.sub(tap.add(0.5).add(me._jitterOffset)); const c = safeHalfFloat((color as unknown as { load(q: unknown): V4 }).load(ivec2(tap.clamp(vec2(0), size.sub(1))))).toConst();
        const r = d.dot(d).toConst(); const k = r.mul(zoom.x).mul(zoom.y).mul(-2.6).exp().toConst(); const g = r.mul(-1.7).exp().toConst();
        fine.addAssign(c.mul(k)); fw.addAssign(k); soft.addAssign(c.mul(g)); sw.addAssign(g); m1.addAssign(c); m2.addAssign(c.mul(c)); lo.assign(lo.min(c)); hi.assign(hi.max(c));
      }
      const mean = m1.div(9).toConst(); const smooth = soft.div(sw).toConst(); const speed = v.mul(size).length().toConst(); const live = mv.z.clamp().mul(speed.sub(0.5).mul(0.35).clamp()).toConst(); const calm = speed.mul(0.5).oneMinus().clamp().toConst();
      // En mouvement, un corps ne compte presque que sur l'image présente : on lui rend un peu de mordant.
      const base = mix(fine.div(fw), smooth, live.mul(0.4)); const now = base.add(base.sub(mean).mul(live).mul(0.4)).clamp(lo, hi).toConst();
      const dev = m2.div(9).sub(mean.mul(mean)).max(0).sqrt().mul(mix(1, 1.35, calm)).mul(mix(1, 0.7, live)).toConst(); const a = max(lo, mean.sub(dev)); const z = mean.add(dev).min(hi);
      // Relecture bicubique de l'historique en cinq prises : sans elle, chaque mouvement de caméra rendrait l'image plus molle.
      const os = vec2(old.size()).toConst(); const q = from.mul(os).toConst(); const c1 = q.sub(0.5).floor().add(0.5).toConst(); const f = q.sub(c1).toConst(); const f2 = f.mul(f).toConst(); const f3 = f2.mul(f).toConst();
      const w0 = f2.sub(f3.add(f).mul(0.5)).toConst(); const w1 = f3.mul(1.5).sub(f2.mul(2.5)).add(1).toConst(); const w3 = f3.sub(f2).mul(0.5).toConst(); const w2 = w0.add(w1).add(w3).oneMinus().toConst(); const w12 = w1.add(w2).toConst();
      const t0 = c1.sub(1).div(os).toConst(); const t3 = c1.add(2).div(os).toConst(); const t12 = c1.add(w2.div(w12)).div(os).toConst();
      const k = [w12.x.mul(w0.y), w0.x.mul(w12.y), w12.x.mul(w12.y), w3.x.mul(w12.y), w12.x.mul(w3.y)]; const at5 = [vec2(t12.x, t0.y), vec2(t0.x, t12.y), t12, vec2(t3.x, t12.y), vec2(t12.x, t3.y)];
      let h = vec4(0) as unknown as V4; let hw = float(0) as unknown as F; const five = at5.map((x) => old.sample(x).toConst()); k.forEach((x, i) => { h = h.add(five[i].mul(x)) as unknown as V4; hw = hw.add(x) as unknown as F; });
      const past = clipAABB(mean, safeHalfFloat(h.div(hw).max(0)), a, z) as unknown as V4;
      const inside = from.greaterThanEqual(0).all().and(from.lessThanEqual(1).all());
      const share = fw.mul(0.8).clamp(0.3, 1).mul(this.currentFrameWeight).add(speed.mul(0.012).min(0.12)).clamp(0, 1).max(live.mul(mix(0.55, 0.12, this.#portrait)));
      // Un corps vient de quitter ce point : son ancienne couleur n'a plus rien à y faire. L'alpha de l'historique retient où étaient les corps, liseré compris.
      // En gros plan ce test serait faux : le décalage d'une fraction de pixel fait entrer et sortir le bord du corps à chaque image, et l'historique jeté laissait des marches.
      const near1 = this.#portrait.greaterThan(0.5).toConst(); const bared = five[2].w.greaterThan(0.5).and(mv.z.lessThan(0.5)).and(near1.not());
      const sum = inside.and(bared.not()).select(flickerReduction(now, past, share) as unknown as V4, smooth).toConst(); return vec4(sum.rgb, near1.select(sum.w, mv.z.clamp()));
    });
    const shared = context(builder.getSharedContext()); me._resolveMaterial.contextNode = shared; me._resolveMaterial.fragmentNode = resolve(); me._seedMaterial.contextNode = shared; me._seedMaterial.fragmentNode = (color as unknown as { sample(q: unknown): V4 }).sample(uv());
    return me._textureNode;
  }
}
