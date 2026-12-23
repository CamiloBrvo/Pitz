"""Joueurs A, B, C et D : assemblage, cuisson de l'occlusion, réduction, export. usage : chr_players.py a|b|c|d [export] [noview]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_lib import *
import chr_skin, chr_hair as HR, chr_gear as GR, chr_tex as T, chr_people as CP
from chr_tex import mix
ST = dict(a=dict(seed=0, ecru='cdb68c', red='8f2a1c', leather='6d3a20', dark='2f2019', wood='7d5230', cordc='a8824c', knee='7a4a2a', ear='3f7f5e', ear2='8fc0a0', earc='d9cdb4', dust=.8),
          b=dict(seed=200, ecru='bfa67a', red='7f2a20', leather='4f2c1c', dark='241a16', wood='5f3d26', cordc='8f6c3f', knee='59402c', ear='d8c6a4', ear2='b8926a', earc='a5452f', dust=1.),
          c=dict(seed=400, ecru='dccaa6', red='9c3420', leather='8a5430', dark='43281a', wood='9a6d42', cordc='c09a5c', knee='8f5c36', ear='c9563c', ear2='e2a184', earc='3f7f5e', dust=.6),
          d=dict(seed=600, ecru='a8926c', red='64231b', leather='38231a', dark='1b1512', wood='4a3323', cordc='6f5636', knee='33241b', ear='2f6a52', ear2='6fa98c', earc='2b2622', dust=1.1))
def decimate(o, target, w=None):
    """w : importance par sommet (1 = garder)."""
    m = o.modifiers.new('d', 'DECIMATE'); m.use_collapse_triangulate = True; o.modifiers.move(len(o.modifiers) - 1, 0); m.ratio = min(1., target / tris(o))
    if w is not None:
        g = o.vertex_groups.new(name='dec'); q = np.round(w, 2)
        for v in np.unique(q): g.add(np.nonzero(q == v)[0].tolist(), float(v), 'REPLACE')
        m.vertex_group = 'dec'; m.invert_vertex_group = True; m.vertex_group_factor = 1.
    select(o); bpy.ops.object.modifier_apply(modifier='d')
    if w is not None: o.vertex_groups.remove(o.vertex_groups['dec'])
def player(k, dev=False):
    c = getattr(CP, k.upper()); h = Hum('H', c['macro'], c['targets'], c['height'], tone=c.get('tone', 1.)); hl = HR.hairline(h, c.get('hl', 0)); s = chr_skin.Skin(h); s.make(hairline=hl, **c.get('skin', {})); C, Nm, Rg = s.maps(); g = Geo(h); b = GR.Body(h, g)
    V = h.V[:NB]; zp = b.zp
    # peau cachée : sous la ceinture, sous le linge, intérieur de la bouche, calotte
    b.belt(**c.get('belt', {})); b.lacing(); b.briefs(h.bF, h.bUV); hid = np.zeros(NB, bool); tor = h.w('pelvis', 'spine_01', 'spine_02', 'spine_03') > .5; hid |= tor & (V[:, 2] > zp + .035) & (V[:, 2] < zp + .125)
    f = HR.frame(h); hv = hl(V); hid |= (hv > .022) & (h.G['ears'][:NB] < .1); mx, mz, my = s.mouth; hid |= (h.w('head') > .5) & (V[:, 1] > my + .022) & (np.abs(V[:, 0]) < mx * 1.3) & (np.abs(V[:, 2] - mz) < .022) & (V[:, 1] < f['ey'] + .06) & (h.N[:, 1] > -2) & inner(h)
    for e in 'lr': ce, r = h.eye[e]; hid |= (np.linalg.norm(V - ce, axis=1) < r * 1.6) & (V[:, 1] > ce[1] + .001) & inner(h)
    keep = ~hid[h.bF].all(1); gb = Geo(h); gb.add(V, h.bF[keep], h.bUV[keep], 'skin', h.W)
    b.hide(**c.get('hide', {})); b.flap("front", False, *c.get("front", (.33, .165)), off=.040); b.flap('back', True, *c.get('back', (.31, .17)), off=.049, seed=2.); b.kneepad(c.get('knee', 'r')); b.arm('l', *c.get('armL', (.40, .86))); b.arm('r', *c.get('armR', (.50, .86)))
    for e in c.get('ankles', 'lr'): b.ankle(e)
    b.ears(**c.get('ears', {})); gh = Geo(h); HR.eyes(h, gh); HR.lashes(h, gh); c['hair'](h, gh, hl, b)
    CG, NG, RG, TG = GR.maps(ST[k]); CH, NH, OH, AH = HR.hair_maps(1024, c.get('hairtone', '1a120d'), 0, c.get('grey', 0.))
    I = dict(sc=T.image(f'player_{k}_skin_col', C), sn=T.image(f'player_{k}_skin_nrm', Nm, True), so=T.image(f'player_{k}_skin_orm', np.stack([Rg * 0 + 1, Rg, Rg * 0], -1), True), gc=T.image(f'player_{k}_gear_col', CG), gn=T.image(f'player_{k}_gear_nrm', NG, True), go=T.image(f'player_{k}_gear_orm', np.stack([RG * 0 + 1, RG, RG * 0], -1), True), hc=T.image(f'player_{k}_hair_col', CH, alpha=AH), hn=T.image(f'player_{k}_hair_nrm', NH, True), ho=T.image(f'player_{k}_hair_orm', OH, True))
    M = dict(skin=pbr('MAT_player_skin', I['sc'], I['sn'], I['so']), gear=pbr('MAT_player_gear', I['gc'], I['gn'], I['go'], double=True), hair=pbr('MAT_player_hair', I['hc'], I['hn'], I['ho'], double=True, alpha=True))
    ob = gb.build('body', M); w_ = np.clip(.30 + .55 * h.w('head') * (V[:, 1] < f['ey'] + .03) + .12 * h.w('head') - .16 * h.side('hand', *[f'{x}_0{i}' for x in (*FINGERS, 'thumb') for i in (1, 2, 3)]) - .22 * h.side('foot', 'ball') + .1 * h.side('calf', 'lowerarm'), .02, 1); skin_to(ob, h.W, h.bn, h.arm); decimate(ob, c.get('body_tris', 13500), w_)
    og = g.build('gear', M, h.arm); oh = gh.build('hair', M, h.arm); oc = b.gc.build('cords', M, h.arm); print('triangles', tris(ob), tris(og), tris(oh), tris(oc)); h.o.hide_render = True
    return dict(h=h, s=s, obs=[ob, og, oh, oc], I=I, M=M, tint=TG, b=b)
def inner(h):
    """sommets de cavité : la normale rencontre vite une autre surface du corps."""
    r = np.zeros(NB, bool); V, N = h.V[:NB], h.N
    for i in np.nonzero(h.w('head') > .5)[0]: q = h.bvh.ray_cast(Vector(V[i] + N[i] * .0015), Vector(N[i]), .06); r[i] = q[0] is not None
    return r
def bake_ao(D, size=1024, dist=.35, samples=64):
    """occlusion des vêtements sur la peau et entre eux -> canal R, et léger assombrissement de la couleur."""
    sc = cycles(samples); w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.light_settings.distance = dist; im = {}
    for k, m in D['M'].items():
        i = bpy.data.images.new('ao_' + k, size, size); i.colorspace_settings.name = 'Non-Color'; i.generated_color = (1, 1, 1, 1); n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = i; m.node_tree.nodes.active = n; im[k] = (i, n)
    D['obs'][3].hide_render = True; select(*D['obs'][:3]); sc.render.bake.target = 'IMAGE_TEXTURES'; sc.render.bake.margin = 6; sc.render.bake.use_clear = True; bpy.ops.object.bake(type='AO'); D['obs'][3].hide_render = False
    for k, (i, n) in im.items():
        A = T.blur(T.pixels(i)[..., 0], .8); D['M'][k].node_tree.nodes.remove(n); bpy.data.images.remove(i)
        if k == 'hair': A = A * 0 + 1
        if k == 'skin': t_ = np.clip((A - .04) / .16, 0, 1); A = .93 * (1 - t_) + A * t_      # peau jamais cuite (tête, dessous) : la version légère s'en sert
        if k == 'gear':
            for q in ('rope', 'cord'): (x, y, w_, h_), _ = GR.R[q]; A[y * size // 2048:(y + h_) * size // 2048 + 1, x * size // 2048:(x + w_) * size // 2048 + 1] = .9
        for t, q in (('c', 2), ('o', 1)):
            I = D['I'][k[0] + t]; P = T.pixels(I); r = P.shape[0] // size; B = np.repeat(np.repeat(A, r, 0), r, 1) if r > 1 else A
            if t == 'c': f = 1 - .38 * (1 - B); P[..., :3] *= np.stack([f, f ** 1.12, f ** 1.2], -1) ** (1 / 1.6)
            else: P[..., 0] *= B
            I.pixels.foreach_set(P.ravel()); I.update(); I.save()
def views(tag, D, extra=()):
    ez = D['h'].eye['l'][0][2]; setup_view(sun=(40, 30), res=(700, 900)); S = [('a', (1.5, 1.1, 3.6), (0, .82, 0), 75), ('b', (.3, ez, .8), (0, ez - .01, 0), 85), ('c', (-1., ez, .1), (0, ez - .02, .02), 85)]
    for n, e, l, f in S: shot(f'{TMP}/{tag}_{n}.jpg', e, l, f)
    bpy.data.objects['Soleil'].rotation_euler = (math.radians(50), 0, math.radians(150)); shot(f'{TMP}/{tag}_d.jpg', (-.9, 1.6, -3.4), (0, .82, 0), 75); shot(f'{TMP}/{tag}_e.jpg', (.35, 1.65, -1.2), (0, 1.33, 0), 70)
def ship(k, D):
    h = D['h']; obs = D['obs']
    for q in ('Soleil', 'Cam'):
        if q in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[q])
    bpy.data.objects.remove(h.o); L1 = []
    for q, t in zip(obs, (2900, 1700, 1080, 150)):
        c = q.copy(); c.data = q.data.copy(); bpy.context.scene.collection.objects.link(c); decimate(c, t); L1.append(c)
    select(*obs); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = f'CHR_player_{k}_LOD0'; print('LOD0', tris(o)); export(f'player_{k}', [o, h.arm], 2048, 84 if k in 'ab' else 68); bpy.data.objects.remove(o)
    select(*L1); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = f'CHR_player_{k}_LOD1'; export(f'player_{k}_lod1', [o, h.arm], 1024, 78 if k in 'ab' else 64)
    if k == 'a': R_, G_ = D['s'].paint(); T.image('player_paint', np.stack([T.shrink(x, 2) for x in (R_, G_, D['tint'])], -1), True); webp('player_paint')
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--python') + 2:]; k = a[0]; E.reset(); D = player(k); bake_ao(D)
    if 'noview' not in a: views('p' + k, D)
    if 'export' in a: ship(k, D)
