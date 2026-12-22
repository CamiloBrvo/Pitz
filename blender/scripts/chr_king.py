"""K'ahk' Yipyaj Chan K'awiil, assis, statique. usage : chr_king.py [make] [export] [view]
Portrait sculpté : stèle M (casque de crocodile, pagne de jaguar). La tenue de spectateur est une hypothèse (HYP)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_crowd import *
import chr_crowd as K, chr_wear as W_
from chr_wear import cotton, raise_, put, mat, band
PX = 2048
def plait(X, Y, sx):
    """bandes d'étoffe nattées en diagonale, comme la coiffe des stèles."""
    s = .05; a = (X + Y) / s; b = (X - Y) / s; k = (np.floor(a) + np.floor(b)) % 2; e = np.where(k > 0, np.abs(a % 1 - .5), np.abs(b % 1 - .5)) * 2; M = cotton(X, Y, sx, 'd8c39a', 31); R = cotton(X, Y, sx, 'a8702f', 32); c = np.where((k > 0)[..., None], M[0], mix(M[0], R[0], .75)); c = c * (1 - .72 * sstep(.80, .98, e))[..., None]; st = sstep(.10, .05, np.abs(e - .62)); c = mix(c, lin('7a2416'), st * .7); return c, M[1] + .004 * np.sqrt(np.clip(1 - e * e, 0, 1)), M[2]
def croc(X, Y, sx):
    h, w = X.shape; s = .025; r = np.floor(Y / s); u = (X / s + .5 * (r % 2)) % 1 - .5; v = (Y / s) % 1 - .5; d = np.maximum(np.abs(u), np.abs(v)) * 2; n = band(h, w, 3, 40, 33); H = np.sqrt(np.clip(1 - d ** 3, 0, 1)); c = mix(lin('2c6a4c') * np.ones((h, w, 1)), lin('69a37c'), np.clip(H * .7 + n * .15, 0, 1)) * (.30 + .70 * H)[..., None]; return c, .0035 * H, np.full((h, w), .38, np.float32)
@var('king', macro=M_(.58, .52, .58), t=ft(**dict(ELITE, nose_hump=.7), mouth_scale_horiz=.2, chin_width=.25, cheek_bones=.5), H=1.63, seat=1, curl=.55, sculpt=.35, skin=dict(base='7b4c33', seed=77, age=.55, bruises=False, scars=False, dust=.06, lip='70352a'),
     pose=seated({'l': reach(lambda h: h.J['calf_l'] + [.075, -.235, .185]), 'r': reach(lambda h: h.J['calf_r'] + [-.075, -.235, .185])}, spread=.24))
def _(h, w, g):
    J = h.J; z0 = J['pelvis'][2]; ez = h.eye['l'][0][2]; hv = h.V[:NB][w.head]; hy = hv[:, 1].mean()
    # banc : siège de bois, pieds pleins, peau de jaguar jetée dessus
    bench(w, .38, .23, 'darkwood', None, cy=.09); n = 15; x = np.linspace(-.34, .34, n); P = []
    for y, z in ((.335, .20), (.334, .36), (.330, .458), (.20, .466), (.0, .466), (-.135, .464), (-.158, .43), (-.165, .30), (-.170, .17)): e = .014 * np.sin(x * 21 + z * 9); P.append(np.stack([x * (1 - .10 * (z < .4)), np.full(n, y) + (e if z < .44 else 0) * np.sign(y + .001), np.full(n, z) + (.02 * np.sin(x * 14) if z < .25 else 0)], 1))
    w.grid(P, 'jaguar', [.6, .2, 0, 0, 0, 0, 0, .2, .6], out=(0, .08, .30))
    hair(h, g, w, nu=26, style='pony', tie=(1., -.05), L=.34, r=.034, high=.004)
    # corps
    lap(h, w, 'jaguar', .10, 1.3); w.belt(z0 + .10, 'patA', .016, .085); w.belt(z0 + .10, 'beadj', .026, .018)
    w.tunic([.90, .76, .60, .475], 'white', off=.022, flare=.22, nu=26, nf=7, fold=.010, open_=.80, key='body')
    w.collar(.056, .098, 'beadr', nu=26); w.collar(.066, .185, 'jade', off=.016, nu=28)
    y = w.bvt.ray_cast(Vector((0, -.8, J['upperarm_l'][2] - .115)), Vector((0, 1, 0)))[0]; c = np.array([0, y[1] - .046, y[2]]); a = np.linspace(-1, 1, 9); w.tube([c + [t * .115, .016 * t * t, 0] for t in a], [.012, .017, .021, .022, .022, .022, .021, .017, .012], 'jade', 10)   # barre pectorale
    for s in (-1, 1): w.lathe(c + [s * .122, .016, 0], [(.0005, -.004), (.024, -.004), (.029, .004), (.024, .012), (.0005, .014)], 'shell', 12, axis=(s, .1, 0)); w.tube([c + [s * .07, .012, .014], c + [s * .078, .02, .07], c + [s * .07, .035, .110]], .007, 'rope', 6)
    for i, x in enumerate((-.05, 0, .05)): w.lathe(c + [x, -.002, -.034 - .008 * (i == 1)], [(.0005, -.020), (.010, -.014), (.012, 0), (.008, .014), (.0005, .016)], 'jade', 8)
    w.necklace(.055, .011, 'beadj', n=24)
    ea = h.V[:NB][h.G['ears'][:NB] > .5]
    for s in (-1, 1): e = ea[ea[:, 0] * s > 0]; lo = e[e[:, 2] < e[:, 2].min() + .012].mean(0); ax = (s * .80, -.60, 0); w.lathe(lo + [s * .006, -.004, -.002], [(.012, -.008), (.013, .004), (.036, .010), (.038, .016), (.030, .019), (.014, .012), (.010, .014), (.009, .026), (.0004, .028)], 'jade', 14, axis=ax); w.lathe(lo + [s * .010, -.010, -.052], [(.0005, -.020), (.010, -.012), (.011, .004), (.005, .014), (.0005, .016)], 'shell', 8)
    armband(w, 'jade', .70, .97, off=.010); armband(w, 'beadr', .66, .70, off=.012); armband(w, 'jade', .62, .80, ('upperarm', 'lowerarm'), .008); armband(w, 'jaguar', .62, .92, ('calf', 'foot'), .012); armband(w, 'beadj', .58, .63, ('calf', 'foot'), .014); armband(w, 'beadj', .90, .95, ('calf', 'foot'), .015)
    # sandales : semelle, talonnière, noeud
    for k in 'lr':
        V = h.V[:NB][h.w(f'foot_{k}', f'ball_{k}') > .5]; V = V[V[:, 2] < .05]; cx = V[:, :2].mean(0); th = np.arange(18) / 18 * 2 * np.pi; r = hull_r_(V[:, :2] - cx, th) + .007; Q = np.stack([cx[0] + np.cos(th) * r, cx[1] + np.sin(th) * r], 1); zb = V[:, 2].min(); w.grid([np.column_stack([q, np.full(18, z)]) for q, z in ((Q * .02 + cx * .98, zb + .003), (Q, zb + .003), (Q * 1.0, zb - .012), (Q * .02 + cx * .98, zb - .012))], 'leather', closed=True)
        b = V[:, 1] > np.quantile(V[:, 1], .97); hl = V[b].mean(0); f = J[f'foot_{k}']; q = np.linspace(-1.35, 1.35, 9); w.grid([[[f[0] + np.sin(x) * rr, f[1] + .010 + np.cos(x) * rr * 1.25, z] for x in q] for z, rr in ((zb, .038), (zb + .04, .041), (zb + .085, .044))], 'jaguar', out=(f[0], f[1], .04)); bl = J[f'ball_{k}']; top = h.V[:NB][(h.w(f'foot_{k}', f'ball_{k}') > .5)]; zt = lambda y: top[np.abs(top[:, 1] - y) < .012][:, 2].max()
        w.tube([[bl[0] + x, bl[1] + .012, zb + .004 + (zt(bl[1] + .012) - zb + .004) * (1 - (x / .052) ** 4)] for x in np.linspace(-.052, .052, 9)], .008, 'red', 6); ym = (bl[1] + f[1]) / 2 - .01; w.lathe([f[0], ym, zt(ym) + .002], [(.022, 0), (.024, .006), (.014, .013), (.0005, .015)], 'jade', 10, axis=(0, -.5, 1))
    # coiffe : bandeau de jade, natte, casque de crocodile, plumes
    w.headring([.038, .042, .066, .070], [.004, .014, .015, .006], 'jade', 26, tilt=.012); w.headring([.066, .074, .125, .165, .172], [.010, .022, .030, .026, .010], 'plait', 26, cap=True, tilt=.012)
    b0 = np.array([0, hy + .045, ez + .150]); f = np.array([0, -1., .10]); f /= np.linalg.norm(f); up = np.cross([1., 0, 0], f) * -1; up *= np.sign(up[2]); th = np.arange(16) / 16 * 2 * np.pi; S = []
    for t, wd, ht, lift in ((0, .060, .050, .012), (.03, .092, .082, .014), (.10, .100, .092, .016), (.155, .092, .080, .016), (.19, .066, .052, .010), (.24, .054, .042, .010), (.29, .050, .040, .014), (.325, .054, .050, .022), (.350, .046, .046, .026), (.365, .020, .022, .026)): S.append(b0 + f * t + up * lift + np.outer(np.cos(th) * wd, [1., 0, 0]) + np.outer(np.where(np.sin(th) > 0, np.sin(th) * ht, np.sin(th) * .016), up))
    w.grid(S, 'croc', closed=True); w.lathe(S[0].mean(0), [(.0005, 0), (.02, 0)], 'croc', 8, axis=-f); w.lathe(S[-1].mean(0), [(.021, -.002), (.0005, .006)], 'croc', 10, axis=f)
    for s in (-1, 1):
        p = b0 + f * .145 + up * .080 + [s * .050, 0, 0]; w.lathe(p, [(.030, -.03), (.034, -.004), (.026, .012), (.0005, .020)], 'croc', 10, axis=(s * .55, -.35, .8)); w.lathe(p + np.array([s * .55, -.55, .30]) * .026, [(.015, 0), (.014, .004), (.0005, .006)], 'bone', 10, axis=(s * .55, -.6, .3)); w.lathe(p + np.array([s * .55, -.55, .30]) * .031, [(.0085, 0), (.0005, .004)], 'stone', 8, axis=(s * .55, -.6, .3))
        w.lathe(b0 + f * .345 + up * .074 + [s * .020, 0, 0], [(.013, -.012), (.013, .004), (.005, .006), (.0005, .0)], 'croc', 8, axis=up)
        for i in range(7): t = .175 + i * .027; x = np.interp(t, [.155, .19, .24, .29, .325, .35], [.088, .062, .050, .046, .050, .042]); w.lathe(b0 + f * t + up * (np.interp(t, [.19, .29, .35], [.008, .012, .022]) + .002) + [s * x, 0, 0], [(.0075, 0), (.005, .012), (.0003, .024 if i % 2 else .019)], 'bone', 5, axis=-up)
        w.lathe(b0 + f * .06 + up * .035 + [s * .100, 0, 0], [(.034, 0), (.036, .006), (.022, .012), (.012, .008), (.010, .020), (.0005, .022)], 'jade', 12, axis=(s, -.25, 0)); w.plume(b0 + f * .05 + [s * .10, 0, -.02], (s * .5, .1, -1), .16, .045, 'fred', (0, 0, -.4), 4, side=(0, 1, .1))
    c = b0 + np.array([0, .03, .03]); r = np.random.default_rng(8)
    for q, (m, n, L, ang, tl, wd) in enumerate((('quetzal', 19, .80, 2.9, .62, .046), ('quetzal', 16, .60, 2.6, .42, .046), ('fblue', 13, .34, 2.4, .25, .044), ('fred', 12, .20, 2.2, .12, .042))):
        for i in range(n): a = (i / (n - 1) - .5) * ang + r.normal(0, .025); d = np.array([np.sin(a), tl, np.cos(a) * .95 + .1]); w.plume(c + [np.sin(a) * .075, .035 - .012 * q, np.cos(a) * .035], d, L * r.uniform(.90, 1.07) * (.85 + .15 * np.cos(a)), wd * r.uniform(.85, 1.1), m, (d[0] * .8, .55 - .12 * q, -.95 + .22 * q), 8 if q < 2 else 5, side=(np.cos(a), .15, -np.sin(a)), base_sw=.03)
    for i in range(7): x = (i - 3) * .028; w.plume(c + [x, .07, -.03], (x * 3, .8, -.25), .62 - .02 * abs(i - 3), .050, 'quetzal', (0, -.25, -1.3), 8, side=(1, 0, 0), base_sw=.05)
def export_king(name='king'):
    d = np.load(f'{DATA}/king.npz'); C = d['near_col']; lc = np.where(C <= .04045, C / 12.92, ((C + .055) / 1.055) ** 2.4); N = PX; m = pbr('MAT_king', T.image('king_col', lc), T.image('king_nrm', d['near_nm'], True), T.image('king_orm', np.stack([d['near_ao'], d['near_rg'], d['near_rg'] * 0], -1), True), double=True); F = d['near_F']; _, u1 = np.unique(np.sort(F, 1), axis=0, return_index=True); u1 = np.sort(u1); F = F[u1]; me = bpy.data.meshes.new('CHR_king'); me.from_pydata(d['near_V'].tolist(), [], F.tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', d['near_U'][u1].astype(np.float32).ravel()); me.uv_layers.new(name='Sway').data.foreach_set('uv', np.clip(d['near_S'][u1], 0, 1).astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(m); me.update(); o = bpy.data.objects.new('CHR_king', me); bpy.context.scene.collection.objects.link(o); export('king', [o], 2048, 72); return o
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; E.reset()
    if 'make' in a: materials(); mat('plait', plait, .3, .3, 640, .15); mat('croc', croc, .2, .2, 512, .1); MATS['quetzal'] = mat('quetzal', W_.feather('124a30', '1f8a62', None), px=512, dust=.02); make('king', 11900, 296, PX, 1, 2048)
    if 'export' in a: export_king()
