"""Sculptures de façade : grand ara (reconstitution B. Fash, photo mayaruins a1_1283-1285), maïs, gargouille à volutes.
Repère local : plan du mur y=0, extérieur vers -Y, Z haut. Cuites sur un atlas commun MAT_facade."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
def ln(d, w): return 1 - sstep(w * .6, w, d)
def macaw_sdf(h=.0115):
    S = SDF((-1.28, -1.06, -1.02), (1.28, .08, 1.14), h, 'cream'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X); O = -Y
    S.d = np.float32(np.maximum(Y - .04, 0) * 0 + 9)
    slab = lambda cx, cz, bx, bz, y1, r=.03, a=None: rbox(A if a is None else a, Y, Z, (cx, -y1 / 2 + .03, cz), (bx, y1 / 2 + .03, bz), r)
    # queue : plumes longues derrière et au-dessus de la tête, deux rangs latéraux
    S.add(slab(0, .66, .20, .44, .13), 'scarlet'); g = np.abs(np.mod(A + .05, .10) - .05); m = (A < .2) & (Z > .3); S.emboss(ln(.05 - g, .016) * m, -.022); S.paint(m & (A < .05), 'yellow'); S.paint(m & (A > .15), 'blue')
    for z, l, c0, c1 in ((1.0, .80, 'blue', 'scarlet'), (.82, .70, 'scarlet', 'yellow')):
        S.add(slab(l / 2 + .1, z, l / 2, .078, .12), c0, k=.01); k = np.mod(A - .16 * (Z - z), .17); m = (np.abs(Z - z) < .078) & (A > .22); S.emboss(ln(np.minimum(k, .17 - k), .016) * m, -.03); S.paint(m & (np.floor((A - .16 * (Z - z)) / .17) % 2 == 1), c1)
    # plaque-masque entre tête et queue : volutes seulement
    S.add(slab(0, .40, .23, .14, .20), 'bg', k=.01); S.add(np.maximum(np.abs(line2(A, Z, spiral(.30, .44, .02, .10, 1.2, 2.6, -1))) - .028, Y * 0 - 9) if False else tube(A, Y, Z, [(u, -.17, w) for u, w in spiral(.31, .44, .015, .105, 1.15, 3.4, -1, 18)], .032), 'cream', k=.01)
    for z in (.33, .42, .51): S.add(caps(A, Y, Z, (0, -.215, z), (.13, -.205, z), .027), 'yellow' if z == .42 else 'cream', k=.008)
    # ailes : rang de plumes courtes, bras, tête de serpent en volute, plumes tombantes
    S.add(slab(.70, .16, .50, .10, .15), 'yellow', k=.01); k = np.mod(A, .085); m = (np.abs(Z - .16) < .10) & (A > .22); S.emboss(ln(np.minimum(k, .085 - k), .014) * m, -.03); S.paint(m & (Z < .10), 'scarlet')
    S.add(slab(.66, .005, .46, .055, .20), 'scarlet', k=.01); S.add(caps(A, Y, Z, (.26, -.21, .01), (.98, -.19, .01), .035), 'cream', k=.01)
    S.add(slab(.62, -.20, .40, .15, .20, .05), 'green', k=.015)                                       # museau du serpent
    S.add(tube(A, Y, Z, [(u, -.24, w) for u, w in spiral(.45, -.20, .02, .115, 1.25, .6, -1, 20)], .036), 'cream', k=.012); S.add(ell(A, Y, Z, (.72, -.22, -.15), (.062, .06, .055)), 'cream', k=.01); S.add(ell(A, Y, Z, (.72, -.262, -.15), (.028, .03, .028)), 'black', k=.004)
    S.add(tube(A, Y, Z, [(.80, -.20, -.10), (.96, -.23, -.07), (1.08, -.24, -.14), (1.09, -.23, -.27), (1.0, -.21, -.31)], .058, .04), 'bg', k=.02)   # nez recourbé
    S.add(tube(A, Y, Z, [(.52, -.18, -.33), (.68, -.22, -.35), (.84, -.22, -.33), (.93, -.2, -.25)], .038), 'orange', k=.012)
    for i in range(3): S.add(ell(A, Y, Z, (.60 + i * .085, -.23, -.285), (.024, .035, .04)), 'white', k=.006)
    S.add(slab(1.13, -.02, .075, .17, .14, .05), 'blue', k=.015); S.emboss(ln(np.abs(np.mod(A - 1.055, .05) - .025), .012) * (A > 1.05) * (Z > -.2), -.02)
    # collier de perles : demi-disque rayonnant sous la tête
    r = np.hypot(X, Z - .02); th = np.arctan2(X, -(Z - .02)); col = np.maximum(np.maximum(r - .44, .16 - r), Z - .06)
    S.add(np.maximum(col, np.abs(Y + .13) - .13), 'bg', k=.01); m = (r < .45) & (Z < .08) & (O > .06); t = np.mod(th, .20) - .10; S.emboss(ln(.10 - np.abs(t), .035) * m * (r > .30), -.028); S.paint(m & (r > .395), 'cream'); S.paint(m & (r < .295), 'scarlet')
    for i in range(9): a = (i - 4) * .33; S.add(ell(X, Y, Z, (.245 * math.sin(a), -.275, .02 - .245 * math.cos(a)), (.045, .045, .045)), 'cream' if i % 2 else 'bg', k=.006)
    # serres : deux pattes massives, doigts recourbés
    S.add(ell(A, Y, Z, (.27, -.10, -.52), (.18, .19, .12)), 'ochre', k=.03); S.add(caps(A, Y, Z, (.24, -.06, -.40), (.26, -.12, -.55), .10), 'scarlet', k=.03)
    for i, x in enumerate((.12, .27, .42)):                                          # doigts fins, écartés, refermés en anneau
        S.add(tube(A, Y, Z, [(.27 + (x - .27) * .6, -.16, -.54), (x, -.29, -.60), (x, -.34, -.72), (x, -.27, -.83)], .046, .034), 'ochre', k=.02); S.add(tube(A, Y, Z, [(x, -.30, -.79), (x, -.235, -.87), (x, -.15, -.86), (x, -.10, -.79)], .036, .014), 'black', k=.006)
    S.add(slab(.27, -.62, .22, .24, .07), 'dred', k=.01)
    # tête : crâne en saillie, bec grand ouvert pointé vers le haut
    S.add(caps(X, Y, Z, (0, 0, .06), (0, -.36, .07), .215, .20), 'scarlet', k=.02); S.add(ell(X, Y, Z, (0, -.40, .09), (.195, .22, .225)), 'scarlet', k=.04)
    S.add(tube(X, Y, Z, [(0, -.48, .20), (0, -.60, .33), (0, -.74, .42), (0, -.88, .42), (0, -.98, .33), (0, -1.0, .24)], .125, .035), 'bone', k=.05)
    S.add(tube(X, Y, Z, [(0, -.48, -.03), (0, -.62, -.09), (0, -.74, -.06), (0, -.80, .01)], .115, .045), '4a3f38', k=.04)
    S.add(ell(X, Y, Z, (0, -.60, .06), (.06, .13, .055)), 'orange', k=.01); S.paint((O > .90) & (Z > .1), 'black')
    S.cut(ell(A, Y, Z, (.135, -.57, .30), (.05, .035, .03)), 'black', k=.01)
    hd = (A > .10) & (O > .22) & (O < .56) & (Z < .33) & (Z > -.16); u, v = O - .40, Z - .14; e = np.hypot(u, v)
    S.paint(hd & (np.hypot(u / 1.1, v) < .125), 'white'); S.emboss(ln(np.abs(e - .078), .020) * hd, .024); S.paint(hd & (np.abs(e - .078) < .021), 'yellow'); S.emboss(ln(e, .035) * hd, .02); S.paint(hd & (e < .032), 'black')
    sp = line2(u, v, spiral(-.02, -.165, .008, .072, 1.2, 1., 1, 24)); S.emboss(ln(sp, .018) * hd * (v < -.075), .024); S.paint(hd & (sp < .019) & (v < -.075), 'yellow')
    for i in range(12):
        a = i / 12 * 2 * math.pi; q = np.hypot(u - .128 * math.cos(a), v - .128 * math.sin(a)); S.emboss(np.sqrt(np.clip(1 - (q / .028) ** 2, 0, 1)) * hd, .02); S.paint(hd & (q < .027), 'bg' if i % 2 else 'cream')
    return S
def maize_sdf(h=.008):
    S = SDF((-.40, -.26, -.44), (.40, .05, .46), h, 'ochre'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X)
    S.add(rbox(X, Y, Z, (0, 0, 0), (.34, .045, .38), .03), 'dred'); S.add(ell(X, Y, Z, (0, -.07, .07), (.125, .12, .27)), 'yellow', k=.01)
    m = (A < .13) & (Z > -.16) & (Z < .33) & (Y < -.05); kz = np.mod(Z + .035 * (np.floor(X / .05) % 2), .06) - .03; kx = np.mod(X, .05) - .025; S.emboss(np.clip(1 - (kz / .03) ** 2 - (kx / .025) ** 2, 0, 1) * m, .02)
    for a, c in ((1., 'green'), (.62, 'bg')):
        S.add(tube(A, Y, Z, [(.03, -.09, -.30), (.13 * a + .03, -.12, -.20), (.24 * a + .02, -.12, -.02), (.29 * a, -.12, .14 * a + .05), (.22 * a + .04, -.13, .24 * a + .02), (.15 * a + .06, -.13, .18 * a)], .062, .034), c, k=.012)
    S.add(tube(A, Y, Z, [(u, -.11, w) for u, w in spiral(.17, -.29, .01, .075, 1.1, 2.4, -1, 14)], .027), 'cream', k=.01)
    for i in range(3): S.add(tube(X, Y, Z, [(0, -.08, .30), ((i - 1) * .07, -.10, .38), ((i - 1) * .13, -.09, .41)], .03, .02), 'cream', k=.01)
    return S
def spout_sdf(h=.010):
    S = SDF((-.34, -.92, -.30), (.34, .06, .34), h, 'cream'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X)
    S.add(rbox(X, Y, Z, (0, -.40, .02), (.13, .46, .085), .03), 'cream'); S.cut(rbox(X, Y, Z, (0, -.45, .10), (.06, .60, .08), .02), 'dbg', k=.01)
    S.add(rbox(X, Y, Z, (0, -.02, 0), (.30, .05, .24), .04), 'red', k=.01)
    S.add(tube(A, Y, Z, [(u, -.09, w) for u, w in spiral(.19, .10, .01, .095, 1.3, 3.6, -1, 18)], .032), 'bg', k=.01); S.add(tube(A, Y, Z, [(.12, -.09, -.02), (.20, -.10, -.10), (.17, -.10, -.19), (.09, -.09, -.17)], .036, .026), 'ochre', k=.01)
    S.add(tube(A, Y, Z, [(.135, -.20 - w * 0 - u, .02 + w) for u, w in spiral(.25, 0, .01, .09, 1.2, 0, 1, 16)], .024), 'red', k=.008); S.add(tube(A, Y, Z, [(.0, -.80, -.06), (.05, -.86, -.13), (0, -.84, -.2)], .04, .02), 'ochre', k=.02)
    return S
def make_all(n=(4600, 640, 620), size=2048):
    """-> dict nom -> maillage (matériau MAT_facade partagé)."""
    hs, ls, off = [], [], (0, 2.6, 4.2)
    for nm, S, t, o in zip(('macaw', 'maize', 'spout'), (macaw_sdf(), maize_sdf(), spout_sdf()), n, off):
        hi = mesh_obj(nm, *S.mesh()); soften(hi, 1); lo_ = low_from(hi, t, 1); hi.location.x = lo_.location.x = o; hs.append(hi); ls.append(lo_); print(nm, tris(hi), tris(lo_)); del S
    for o in hs + ls: select(o); bpy.ops.object.transform_apply(location=True)
    select(*hs); bpy.ops.object.join(); hi = bpy.context.view_layer.objects.active; select(*ls); bpy.ops.object.join(); lo_ = bpy.context.view_layer.objects.active
    bake_high_low(hi, lo_, size, 'facade', ext=.03, ao_dist=.6, margin=.003); bpy.data.objects.remove(hi); R = {}
    import bmesh
    for nm, o in zip(('macaw', 'maize', 'spout'), off):
        bm = bmesh.new(); bm.from_mesh(lo_.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs(v.co.x - o) > (1.31 if nm == 'macaw' else .6)], context='VERTS'); bmesh.ops.translate(bm, vec=(-o, 0, 0), verts=bm.verts)
        me = bpy.data.meshes.new('BLD_' + nm); bm.to_mesh(me); bm.free(); me.materials.append(lo_.data.materials[0]); R[nm] = me
    me = R['macaw'].copy(); me.name = 'BLD_macaw_corner'                                               # variante d'angle : ailes repliées à 45°
    for v in me.vertices:
        x = v.co.x; h = .24
        if abs(x) > h:
            s = 1 if x > 0 else -1; p = Matrix.Rotation(s * math.radians(45), 3, 'Z') @ Vector((x - s * h, v.co.y, 0)); v.co.x = s * h + p.x; v.co.y = p.y
    me.update(); R['corner'] = me; bpy.data.objects.remove(lo_); return R
if __name__ == '__main__':
    reset(); R = make_all(); x = 0
    for k, me in R.items(): o = bpy.data.objects.new(k, me); bpy.context.scene.collection.objects.link(o); o.location = (x, 0, 0); x += {'macaw': 2, 'maize': .9, 'spout': 2.2}.get(k, 0)
    setup_view(sun=(40, 40)); shot(TMP + '/v_s1.jpg', (2.6, .3, 6.5), (2.6, 0, 0), 32); shot(TMP + '/v_s2.jpg', (-2.2, .6, 2.8), (0, .1, .3), 35)
