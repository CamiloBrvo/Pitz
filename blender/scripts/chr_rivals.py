"""Les trois rivaux : council (Fils du Conseil), weaver (Tisseuse), returned (Revenant de Quiriguá).
usage : chr_rivals.py council|weaver|returned export. Même chaîne, même squelette et mêmes matériaux que les joueurs."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_hero import *
import chr_hero as HE, chr_wear as W_
GR = HE.GR; _R = dict(GR.R)
from chr_king import Royal, trunk
GR.R.clear(); GR.R.update(_R)                                                       # chr_king pose sa propre planche : on garde celle des joueurs
def royal(h, b): w = Royal(h, b.g); w.r = b; return w
def rond(q, k=2):
    """arrondit une ligne brisée (Chaikin)."""
    q = np.asarray(q, float)
    for _ in range(k): q = np.vstack([q[:1], np.stack([q[:-1] * .75 + q[1:] * .25, q[:-1] * .25 + q[1:] * .75], 1).reshape(-1, 3), q[-1:]])
    return q
def cull(H, zmin):
    """retire les mèches entièrement cachées sous une coiffe."""
    g = H.g; V = np.concatenate(g.V); k = [i for i, q in enumerate(g.F) if V[list(q), 2].min() <= zmin]; n = len(g.F); g.F, g.U, g.M = ([l[i] for i in k] for l in (g.F, g.U, g.M)); print('mèches cachées', n - len(k))
def paint(k, fn, CG, NG, RG):
    (x, y, w, h), (Lw, Lh) = GR.R[k]; X, Y = np.meshgrid((np.arange(w) + .5) / w * Lw, (np.arange(h) + .5) / h * Lh); c, H, r = fn(X, Y, w / Lw); CG[y:y + h, x:x + w] = c; NG[y:y + h, x:x + w] = T.normal_from(H, w / Lw, h / Lh); RG[y:y + h, x:x + w] = r
# ---------- Fils du Conseil : turban de coton blanc, disque de jade, éventail de plumes ----------
def council_x(c, h, b, H, lod=0):
    w = royal(h, b); hb = h.bone(('head', 1)); ez = h.eye['l'][0][2]; w.on('head'); nu = 20 if lod else 56; cull(H, ez + .060)
    z = np.linspace(.040, .150, 5 if lod else 21); u = (z - .040) / .110; P = w.headring(list(z) + [.156], [.012 + .016 * np.sin(np.pi * np.clip(x * .9 + .08, 0, 1)) ** .6 + (.0050 * abs(np.sin(x * np.pi * 4)) if not lod else 0) for x in u] + [.006], 'brief', nu, cap=True, tilt=.016)
    w.headring([.030, .032, .046, .048], [.006, .014, .015, .008], 'headb', nu, tilt=.014)
    f = P[2 if lod else 6][0] + [0, -.004, 0]
    if lod: b.g.grid(np.array([[f + np.array([x * .024, -.004, z_ * .024]) for x in (-1, 1)] for z_ in (-1, 1)]), GR.uv('ear', np.array([[.2, .8], [.2, .8]]), np.array([[.2, .2], [.8, .8]])), 'gear', np.tile(hb, (4, 1)))
    else: b.rosette(f, (0, -1, .12), .027, hb)
    # plis obliques : deux torsades croisées sur le devant
    if not lod:
        a = np.linspace(-np.pi, np.pi, 44, endpoint=False); L = np.array(P[8]); ang = np.arctan2(L[:, 0] - L[:, 0].mean(), -(L[:, 1] - L[:, 1].mean())); od = np.argsort(ang)
        for sg in (-1, 1):
            q = np.stack([np.interp(a, ang[od], L[od, j], period=2 * np.pi) for j in range(3)], 1); cc = L.mean(0); d = (q - cc) * [1, 1, 0]; d /= np.linalg.norm(d, axis=1, keepdims=True); q = q + d * .006; q[:, 2] += sg * np.sin(a) * .024; b.twist(q, .0095, np.tile(hb, (len(q), 1)), 'headb' if sg > 0 else 'rope', 2, .05, 5, scale=3)
    o = np.array(P[-4]).mean(0) + [0, .045, -.004]; n = 6 if lod else 11
    for i in range(n): t = (i / (n - 1) - .5) * 1.7; d = np.array([np.sin(t), .62, np.cos(t)]); b.feather(o + [np.sin(t) * .040, 0, 0], d, [0, -1, .3], (.235 if i % 2 else .205) * (1 - .10 * abs(t)), .031, 'pale' if i % 2 else 'green', hb, .32, 5 if lod else 9, jag=0 if lod else .5)
# ---------- Tisseuse : étoffe tissée sous les bras, bandeau torsadé, tresse à rubans ----------
def chest(h, b): return h.w('spine_01', 'spine_02', 'spine_03', 'pelvis') > .55, b.zp + .150, h.J['upperarm_l'][2] - .062
def weaver_hid(h, b): q, z0, z1 = chest(h, b); Z = h.V[:NB, 2]; return q & (Z > z0 + .012) & (Z < z1 - .022) & (h.w('upperarm_l', 'upperarm_r', 'clavicle_l', 'clavicle_r') < .25)
def weaver_x(c, h, b, H, lod=0):
    w = royal(h, b); w_, z0, z1 = chest(h, b); w.sets['buste'] = w_; nu = 26 if lod else 56; nr = 5 if lod else 12; th = np.arange(nu) / nu * 2 * np.pi; w.on(lambda P: trunk(h, P)); P = []
    for i, z in enumerate(np.linspace(z0, z1, nr)): t = i / (nr - 1); r = w.hull('buste', z, th, tol=.016) + .009 + (0 if lod else .0022 * np.sin(th * 9 + 3 * t) * (1 - t) + .0012 * np.sin(th * 23 + 5 * t)); P.append(w.pt(r, th, z + .012 * np.cos(th) * t))
    P = np.array(P); P = np.concatenate([P, P[-1:] * [.985, .985, 1] + [0, 0, -.003]]); w.grid(P, 'brief', closed=True)
    if not lod:
        for q, r_, k in ((P[-2], .0062, 'headb'), (P[-2] - [0, 0, .013], .0040, 'rope')): d = (q - q.mean(0)) * [1, 1, 0]; d /= np.linalg.norm(d, axis=1, keepdims=True); q = q + d * .003; b.twist(q, r_, trunk(h, q), k, 2, .034, 3, scale=3)
        # noeud de l'étoffe, sur le côté
        k0 = P[-2][int(nu * .11)] + [.004, -.010, -.006]; W = trunk(h, k0[None])[0]; b.bead(k0, .012, 'coral', W, (1, 0, 0), 1.2, 10, 7)
        for j in range(3): b.bead(k0 + [.004 * (j - 1), -.004, -.018 - .012 * j], .0045, ('shell', 'coral', 'jade')[j], W, (0, 0, 1), 1.3, 7, 5)
    # bandeau : deux gros boudins rouges, noués devant
    hb = h.bone(('head', 1)); w.on('head'); m = 20 if lod else 60
    for dz, off, r_ in ((.058, .013, .0125), (.078, .016, .0135)):
        L = np.array(w.headring([dz, dz + .001], [off, off], 'headb', m, tilt=.018)[0]); b.twist(L, r_, np.tile(hb, (m, 1)), 'headb', 2, .095, 4 if lod else 6, scale=2)
    if not lod:
        f = L[0] + [0, -.006, -.008]
        for sg in (-1, 1):
            q = [f + [sg * x, y, z] for x, y, z in ((.002, -.004, 0), (.016, -.006, .020), (.034, .004, .034), (.044, .014, .026), (.034, .010, .008), (.012, -.002, -.002))]; q = rond(q); b.twist(q, .0085, np.tile(hb, (len(q), 1)), 'headb', 2, .05, 6, closed=False, scale=2)
        b.bead(f + [0, -.010, .002], .013, 'coral', hb, (1, 0, 0), 1.1, 11, 8)
def red_ties(CG, NG, RG, TG):
    """liens et bandeaux rouges à liseré clair, hors teinte d'équipe."""
    paint('headb', W_.bands('9c2c1c', [(0, .10, 'dcc9a2', ''), (.90, 1, 'dcc9a2', '')], 21), CG, NG, RG); (x, y, w, h) = GR.R['headb'][0]; TG[y:y + h, x:x + w] = 0
def council_maps(CG, NG, RG, TG): red_ties(CG, NG, RG, TG); paint('brief', lambda X, Y, sx: W_.cotton(X, Y, sx, 'efe6d0', 42, .0030, .4), CG, NG, RG)
def weaver_maps(CG, NG, RG, TG):
    red_ties(CG, NG, RG, TG)
    # sa propre étoffe : bandes de losanges et de gradins, plus fines que celles des autres
    paint('brief', W_.bands('dcc9a2', [(.36, .375, '8f2a1c', ''), (.40, .49, '2f6f80', 'losange'), (.51, .525, '8f2a1c', ''), (.55, .64, '9a3522', 'zig'), (.66, .675, '2f6f80', ''), (.70, .79, '8f2a1c', 'pas'), (.82, .835, '2f6f80', ''), (.05, .065, '8f2a1c', ''), (.10, .19, '2f6f80', 'pas'), (.21, .225, '8f2a1c', '')], 17), CG, NG, RG)
# ---------- Revenant : cheveux défaits, bandes claires aux oreilles, corde au cou ----------
def returned_x(c, h, b, H, lod=0):
    w = royal(h, b); V = h.V[:NB]; ea = V[h.G['ears'][:NB] > .5]; w.on('head')
    for sg in (-1, 1):
        e = ea[ea[:, 0] * sg > 0]; lo = e[e[:, 2] < e[:, 2].min() + .010].mean(0) + [sg * .007, -.004, .002]; n = 5 if lod else 12
        for j, (L, wd, dy) in enumerate(((.105, .017, 0), (.082, .013, .011))):
            t = np.linspace(0, 1, n); P = [[lo + [sg * (.004 + .020 * x * (1 - x) + .004 * j) + sg * .003 * np.sin(x * 9 + j), dy + s_ * wd * (1 - .15 * x) * .5, -L * x] for s_ in (-1, 0, 1)] for x in t]; w.grid(P, 'brief', out=[np.array([sg, 0, .05])] * n)
    # corde épaisse au cou : portée par choix
    J = h.J; a = np.linspace(0, 2 * np.pi, 20 if lod else 60, endpoint=False); f = .5 + .5 * np.cos(a); q = np.stack([np.sin(a) * .072, J['neck_01'][1] + .004 - np.cos(a) * .085, J['clavicle_l'][2] + .030 - .050 * f ** 1.8 - .012 * (1 - f)], 1)
    for _ in range(4): q = np.array([np.array(h.bvh.find_nearest(Vector(p))[0]) for p in q]); q = .25 * np.roll(q, 1, 0) + .5 * q + .25 * np.roll(q, -1, 0)
    N = np.array([np.array(h.bvh.find_nearest(Vector(p))[1]) for p in q]); q = q + N * .008; b.twist(q, .0105, h.near(q), 'rope', 2 if lod else 3, .050, 3 if lod else 6, scale=3)
    if not lod:
        o = q[0] + [0, -.004, -.006]; W = h.near(o[None])[0]
        for sg in (-1, 1): b.twist(np.array([o, o + [sg * .010, -.005, -.030], o + [sg * .014, -.002, -.075]]), .0085, np.tile(W, (3, 1)), 'rope', 2, .03, 6, closed=False, scale=3)
        b.bead(o, .015, 'bone', W, (1, 0, 0), 1.0, 10, 7)
    # cheveux défaits : longues mèches échappées, rebelles au sommet, lourdes sur les tempes et la nuque
    if not lod:
        rg = np.random.default_rng(77); top = h.V[:NB][h.w('head') > .5][:, 2].max()
        for i in range(210):
            p = rg.random() * 2 * np.pi; t = H.tmax(p) * (rg.uniform(.35, .97)); d = H.dir(p, t); o = H.hit(p, t) + d * .006; hi = sstep(top - .11, top - .02, o[2]); L = rg.uniform(.035, .070) if hi > .5 else rg.uniform(.10, .19)
            if o[1] < h.eye['l'][0][1] + .050 and hi < .5: continue                      # rien devant le visage
            v = d * (.26 + .22 * hi) + np.array([0, .30 + .25 * hi, .10 * hi - .55]) + rg.normal(0, .17, 3); v /= np.linalg.norm(v); q = [o]; m = 7
            for j in range(1, m): v = v + np.array([0, .02, -.42 - .30 * (1 - hi)]) * (j / m) * 1.4; v /= np.linalg.norm(v); q.append(q[-1] + v * L / (m - 1))
            q = np.array(q); c_ = np.array([0, d[1] * 0 + q[0][1] * 0 + h.J['head'][1] + .02, 0]); rad = np.hypot(q[:, 0] - c_[0], q[:, 1] - c_[1]); lim = .086; push_ = np.maximum(lim / np.maximum(rad, 1e-3), 1) * (q[:, 2] < top - .06) + (q[:, 2] >= top - .06); q[:, 0] = c_[0] + (q[:, 0] - c_[0]) * push_; q[:, 1] = c_[1] + (q[:, 1] - c_[1]) * push_
            H.ribbon(q, [d] * m, rg.uniform(.009, .017), int(rg.integers(0, 3)), v0=.985, v1=.51, taper=.35)
def returned_scar(s):
    """balafre refermée : de la pommette à la mâchoire gauche, reprises de couture ; une autre sur l'épaule. Peau claire, lisse, en relief."""
    ex, ey, ez, er = s.eyec; mx, mz, my = s.mouth; P = s.P; X, Y, Z = P.T; w = (vnoise(P, 90, 5) - .5) * .0016; head = s.w('head') * (Y < ey + .055) * (X > 0)
    def seg_(a, b, r): a, b = np.array(a), np.array(b); v = b - a; t = np.clip(((X - a[0]) * v[0] + (Z - a[1]) * v[1]) / (v @ v), 0, 1); return sstep(r + .0008, r - .0006, np.hypot(X - a[0] - t * v[0], Z - a[1] - t * v[1]) + w)
    a, b, c = (ex * 1.02, ez - er * 1.75), (ex * 1.28, mz + .016), (ex * 1.10, mz - .016); m = np.maximum(seg_(a, b, .0021), seg_(b, c, .0017))
    for t in (.15, .38, .62, .86): q = np.array(a) * (1 - t) + np.array(b) * t; m = np.maximum(m, .8 * seg_(q + [-.0062, .0012], q + [.0062, -.0008], .0008))
    m = m * head; J = s.h.J; o = J['upperarm_l']; k = s.w('upperarm_l') + s.w('clavicle_l') + s.w('spine_03'); u = np.linalg.norm((P - (o + [.010, 0, -.035])) * [1, 0, 0], axis=1); arm = sstep(.0045, .0026, np.abs(P[:, 0] - o[0] - .030 - .35 * (Z - o[2]) + w * 2)) * (np.abs(Z - o[2] + .060) < .052) * (Y < o[1] + .01) * np.clip(k, 0, 1); m = np.clip(np.maximum(m, arm * .9), 0, 1).astype(np.float32)
    s.col = mix(s.col, lin('b58a72').astype(np.float32), m * .80); s.rough = s.rough * (1 - .28 * m); s.H = s.H + .00055 * m
def returned_maps(CG, NG, RG, TG): paint('rope', lambda X, Y, sx: W_.cotton(X, Y, sx, '6b573a', 43, .0040, 2.), CG, NG, RG); paint('brief', lambda X, Y, sx: W_.cotton(X, Y, sx, 'c9b48c', 41, .0032, 2.2), CG, NG, RG)

def base(k, **k2):
    c = dict(getattr(CP, k.upper())); c['st'] = dict(PL.ST[k]); c.update(k2)
    for a in ('macro', 'targets', 'skin', 'st'): c[a] = dict(c.get(a, {}), **c.pop(a + '2', {}))
    return c
RIVALS = dict(
    council=lambda: base('c', name='rival_council', motif=3, extra=council_x, maps=council_maps, style='loose', tie=(.98, -.18), tieR=.0145, tieL=.026, tail=.34, r=.030, cards=80, spread=1.2, stiff=.62, layers=(40, 36, 50), roots=180, baby=70, wisps=6, budget=61000, temple=((-.036, .034, .045), (-.030, .030, .052), (-.022, .026, .046), (-.034, .020, .040)), hseed=51, hairtone='130d0a', gain=1.15, height=1.68, browk=1.05, peak=.4, ana=1.25, tone=1.45, hlw=.007, hl=-.004,
        st2=dict(seed=800, ecru='e6dabd', red='8a2418', leather='7a4a2c', wood='8f6238', cordc='c9aa70', ear='3f7f5e', ear2='8fc0a0', earc='d9cdb4', dust=.25),
        skin2=dict(base='8a6348', flush=.45, lip='7c4e41', dust=.15, bruises=False, scars=False, seed=171, age=.15), macro2=dict(age=.54, muscle=.78, weight=.30, proportions=.85),
        targets2={'forehead-trans': -1., 'head-back-scale-depth': .45, 'head-scale-vert': .30, 'head-oval': .35, 'head-scale-horiz': -.30, 'nose-greek': .8, 'nose-hump': 1., 'nose-curve': .35, 'nose-scale-vert': .60, 'nose-width2': -.05, 'nose-flaring': .10, 'eyebrows-angle': .30, 'eye-scale': .12, 'eye-epicanthus': .55, 'eye-corner2': .60, 'mouth-lowerlip-volume': .05, 'mouth-upperlip-volume': -.15, 'mouth-angles': -.40, 'mouth-scale-horiz': -.05, 'chin-prominent': .35, 'chin-width': .0, 'chin-bones': .55, 'cheek-bones': 1., 'cheek-volume': -.45},
        flare=.0250, neck=(dict(drop=.050, r=.0078, n=36, kinds=('jade',)), dict(drop=.110, r=.0070, n=40, wide=.088, back=.030, kinds=('shell', 'jade', 'shell'), pend=.024)), tinkle=16, rosettes=(0.,), kneeplumes='pale', bracelet='lr', armL=(.60, .88), armR=(.60, .88), front=(.42, .165), back=(.42, .165)),
    weaver=lambda: base('c', name='rival_weaver', motif=2, fem=1., extra=weaver_x, maps=weaver_maps, hid=weaver_hid, style='braid', tie=(.95, .02), tieR=.019, tieL=.046, tail=.62, r=.0225, turns=16, stiff=.72, hseed=63, hairtone='120c09', gain=1.1, height=1.54, browk=.60, browd=.8, peak=.1, ana=.95, tone=1.15, hlw=.006, hl=-.006, layers=(48, 42, 56), wisps=14, roots=240, budget=61000,
        st2=dict(seed=900, ecru='d9c69c', red='9c2c1c', leather='70452a', wood='86592f', cordc='b8935a', ear='c58a35', ear2='e2c184', earc='8f2a1c', dust=.55),
        skin2=dict(base='7c5038', flush=.55, lip='7d443a', dust=.35, bruises=False, scars=False, seed=231, age=.10), macro2=dict(gender=0., age=.53, muscle=.74, weight=.46, proportions=.62, cupsize=.42, firmness=.62),
        targets2={'nose-hump': .35, 'nose-curve': .35, 'nose-scale-vert': .15, 'nose-width2': .10, 'nose-flaring': .15, 'forehead-trans': -.35, 'head-oval': .55, 'head-scale-horiz': .05, 'cheek-bones': .80, 'cheek-inner': .15, 'cheek-volume': .20, 'eye-scale': .32, 'eye-epicanthus': .50, 'eye-corner2': .35, 'mouth-lowerlip-volume': .15, 'mouth-upperlip-volume': .05, 'mouth-scale-horiz': .05, 'mouth-angles': .05, 'chin-width': -.15, 'chin-bones': .05, 'chin-jaw-drop': -.1, 'chin-prominent': .0, 'eyebrows-trans': .25, 'torso-muscle-pectoral': 0., 'neck-scale-horiz': -.15, 'upperleg-muscle': .7, 'lowerleg-muscle': .5, 'hip-scale-horiz': .25},
        flare=.0190, flaremat=('coral', 'jade'), neck=(dict(drop=.055, r=.0080, n=34, kinds=('coral', 'coral', 'coral', 'jade'), pend=.020),), tinkle=0, kneeplumes=None, bracelet='l', temple=((-.036, .034, .045), (-.030, .030, .052), (-.022, .026, .046), (-.034, .020, .040)), front=(.40, .175), back=(.42, .175)),
    returned=lambda: base('b', name='rival_returned', motif=1, extra=returned_x, maps=returned_maps, flesh2=returned_scar, style='loose', tie=(.72, .60), tieR=.020, tieL=.030, tail=.40, r=.048, cards=90, spread=2.3, stiff=.42, drift=.25, hseed=77, hairtone='15100c', grey=.16, gain=1.35, height=1.72, browk=1.35, peak=1.0, ana=1.50, tone=.95, hlw=.012, hl=.002, wisps=46, layers=(60, 52, 66), browd=1.2,
        st2=dict(seed=1000, ecru='a3906c', red='5a2318', leather='3a2518', dark='1c1512', wood='54402c', cordc='5f4b30', knee='3b2a1e', ear='cdbf9f', ear2='a8906a', earc='2b2622', dust=1.25),
        skin2=dict(base='5e3f2f', flush=.45, lip='54372e', dust=.85, seed=307, age=.70, marks=True), macro2=dict(age=.62, muscle=1., weight=.52, proportions=.55),
        targets2={'nose-hump': .85, 'nose-curve': .6, 'nose-scale-vert': .25, 'nose-width2': .45, 'nose-flaring': .40, 'forehead-trans': -.30, 'head-square': .70, 'head-round': 0., 'head-scale-horiz': .15, 'cheek-bones': .95, 'cheek-inner': .60, 'cheek-volume': -.35, 'eye-scale': .0, 'eye-bag': .35, 'eyebrows-angle': .25, 'eyebrows-trans': -.45, 'mouth-lowerlip-volume': -.05, 'mouth-upperlip-volume': -.30, 'mouth-angles': -.40, 'mouth-scale-horiz': .35, 'chin-width': .65, 'chin-bones': .75, 'chin-prominent': .30, 'chin-jaw-drop': .45, 'neck-scale-horiz': .55, 'torso-scale-horiz': .50, 'upperarm-scale-horiz': .35, 'asym-nose-1-l': .8, 'asym-brown-1-l': .5},
        band=None, bandtail=False, temple=((-.036, .034, .15), (-.030, .028, .17), (-.024, .020, .16), (-.016, .012, .17), (-.034, .022, .14)), flare=.0085, flaremat=('bone', 'dark'), neck=(), tinkle=0, rosettes=(), kneeplumes=None, bracelet='', armL=(.35, .88), armR=(.55, .86), belt=dict(th_=1.05), front=(.33, .19), back=(.34, .20)))
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--python') + 2:]; k = a[0]; E.reset(); c = RIVALS[k](); D = build(k, c, extra=c['extra']); bake(D)
    if 'export' in a:
        lap('peinture'); n = c['name']; R_, G_ = D['s'].paint2(c['motif']); T.image(f'{n}_paint', np.stack([R_, G_, D['tint']], -1), True); webp(f'{n}_paint', 74); R_, G_ = D['sf'].paint2(c['motif']); T.image(f'{n}_paint_face', np.stack([R_, G_, R_ * 0], -1)[::2, ::2], True); webp(f'{n}_paint_face', 82); ship(D, (74, 64), 'nolod' not in a)
