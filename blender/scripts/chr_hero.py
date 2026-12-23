"""Personnages principaux haute définition : quatre joueurs. usage : chr_hero.py a|b|c|d [export]"""
import sys, os, time; T0 = time.time(); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_hd import *
import chr_hd as HD, chr_face as FC, chr_rig as RG_, chr_skin, chr_cast as CP, chr_players as PL
gs = chr_skin.gs

# ---------- peau ----------
class Flesh(chr_skin.Skin):
    def enrich(s, c):
        """tons de chair, creux et arêtes, sueur, finesse de la peau (contre-jour)."""
        h = s.h; R = s.R; P = s.P; X, Y, Z = P.T; sd = c.get('seed', 0) + 300; n1 = fbm(P, 7, 3, sd); n2 = fbm(P, 26, 3, sd + 1); n3 = fbm(P, 120, 2, sd + 2); fine, wide = [R.at(np.clip(q, -1.5, 1.5)) for q in curvature(h)]; head = s.w('head'); J = h.J; ex, ey, ez, er = s.eyec; mx, mz, my = s.mouth; A = np.abs(X); front = head * (Y < ey + .07)
        col = s.col
        # plaques de teinte : olive, ocre, rouge
        col = mix(col, col * [1.10, 1.02, .82], pos((n1 - .48) * 3.2) * .55); col = mix(col, col * [1.18, .88, .86], pos((n2 - .52) * 3.4) * .50); col = mix(col, col * [.84, .92, .98], pos((.42 - n1) * 3.2) * .45)
        shade = np.clip(-.55 * fine - .60 * wide, 0, 1.4); ridge = np.clip(.40 * fine + .55 * wide, 0, 1.2); soft = 1 - .55 * front
        col = mix(col, col * [.50, .36, .32], np.clip(shade * .48 * soft, 0, .58)); col = mix(col, np.minimum(col * [1.42, 1.30, 1.20] + .012, 1), np.clip(ridge * .50 * soft, 0, .6))
        up = pos(s.Nn[:, 2]); sun = up * (1 - head * .4) * s.w('head', 'neck_01', 'clavicle_l', 'clavicle_r', 'spine_03', 'upperarm_l', 'upperarm_r'); col = mix(col, col * [.86, .72, .66], sun * .30 * (.6 + n2))       # hâle des épaules
        lid = front * gs(np.hypot((A - ex) / 1.25, Z - ez) - er * .98, er * .20); col = mix(col, col * [.60, .42, .40], lid * .55); s.rough = mix(s.rough, .34, lid * .6)
        tz = front * gs(np.hypot(A - ex - .012, Z - ez + .030), .020); col = mix(col, col * [1.18, .86, .80], tz * .5)
        # bouche : lèvre humide, trait sombre, intérieur
        inn = R.at(s.mouth_in.astype(np.float32)); col = mix(col, lin('4a1712') * (.6 + .5 * n3)[:, None], inn * .97); s.rough = mix(s.rough, .30, inn)
        lp = sstep(.3, .9, s.g('lips')); s.rough = mix(s.rough, .36 + .16 * n3, lp * .8); col = mix(col, col * [.55, .42, .42], lp * gs(Z - mz, .0022) * (A < mx) * .7)
        # sueur : film sur les zones hautes, gouttes en relief, coulures
        zc = J['clavicle_l'][2]; film = np.clip(front * (.9 * gs(np.hypot(X * .8, Z - ez - .045), .030) + .9 * gs(np.hypot(X, Z - s.nose[2] - .006), .014) + .5 * tz + .5 * gs(np.hypot(X, Z - mz - .012), .010)) + s.w('neck_01') * .7 + s.w('spine_03') * .75 * sstep(-.24, -.03, Z - zc) + s.sd('clavicle') * .8 + s.sd('upperarm') * .55 * up + s.w('spine_02') * .45 + s.sd('thigh') * .25, 0, 1) * sstep(.30, .62, n2 * .6 + n1 * .4); s.rough = np.clip(mix(s.rough, .33, film * .80 * (1 - s.du)), .22, .95)
        dr = vnoise(P, 340, sd + 5); drop = sstep(.80, .90, dr) * film * sstep(.45, .6, fbm(P, 40, 2, sd + 6)); s.H += drop * .00045; s.rough = mix(s.rough, .16, drop * .9)
        run = sstep(.66, .80, vnoise(P * [1, 1, .07], 170, sd + 7)) * film * (np.abs(s.Nn[:, 2]) < .6); s.H += run * .00020; s.rough = mix(s.rough, .22, run * .7); col = mix(col, col * [.80, .76, .74], run * .35)
        ft = np.zeros(len(P), np.float32)
        for q in 'lr':
            a = J[f'foot_{q}'] + [0, -.012, .012]; b = J[f'ball_{q}']
            for i in (-2, -1, 0, 1, 2): d, t = seg(P, a + [i * .004, 0, 0], b + [i * .013, 0, .012]); ft += gs(d, .0032) * sstep(-.1, .2, t) * sstep(1.15, .85, t)
            for jn, ax_, bk in ((f'lowerarm_{q}', J[f'hand_{q}'] - J[f'lowerarm_{q}'], .035), (f'calf_{q}', J[f'foot_{q}'] - J[f'calf_{q}'], -.055)):
                e_ = ax_ / np.linalg.norm(ax_); u_ = (P - J[jn]) @ e_; dd = np.linalg.norm(P - J[jn] - [0, bk, 0], axis=1); cz = gs(dd, .026) * (.5 + .5 * np.sin(u_ * 1500 + 5 * n2)) ** 3; s.H -= cz * .00045; col = mix(col, col * [.70, .60, .58], cz * .5)       # plis du coude et du genou
        ft = np.clip(ft, 0, 1) * s.sd('foot', 'ball') * up; s.H += ft * .0011; col = mix(col, np.minimum(col * [1.12, 1.08, 1.05], 1), ft * .4); s.col = col
        s.H += fine * .0004 + (vnoise(P * [1, 1, .35], 260, sd + 8) - .5) * .00016 * (1 - head)
        thin = np.clip(1.0 * s.g('ears') + .45 * front * gs(np.hypot(X, Z - s.nose[2]), .013) + .5 * s.sd('hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)]) + .10, 0, 1); s.thin = thin; g_ = c.get('gain', 1.); s.col = np.clip(col * g_, 0, 1); return s
    def paint2(s, motif=0):
        """peinture posée à la main, portée depuis des heures : traits inégaux, trous, sueur, frottements. motif : variante par joueur."""
        h = s.h; P = s.P; X, Y, Z = P.T; A = np.abs(X); J = h.J; R = s.R; k = motif * 50; ex, ey, ez, er = s.eyec; mx, mz, my = s.mouth; nz = s.nose[2]; n0 = np.zeros(len(P), np.float32); w1 = (fbm(P, 22, 2, 71 + k) - .5) * .016; w2 = (fbm(P, 90, 2, 72 + k) - .5) * .0042; St, Dt = n0.copy(), n0.copy(); head = s.w('head') * (Y < ey + .06); arm = s.sd('upperarm', 'lowerarm'); leg = s.sd('thigh', 'calf'); tor = s.w('spine_01', 'spine_02', 'spine_03') + s.sd('clavicle'); front = (s.Nn[:, 1] < 0); zc = J['clavicle_l'][2]
        def stroke(d, w, key, gap=.40):                                              # largeur qui varie, trait qui lâche par endroits
            q = w * (1.15 + 1.05 * vnoise(P, 30, key + k)); return sstep(q + .0014, q - .0012, np.abs(d + w1 + w2)) * sstep(gap - .16, gap - .07, fbm(P, 15, 2, key + 1 + k))
        def add(v, m): np.maximum(St, v * np.clip(m, 0, 1), out=St)
        sets = (dict(ch=((-.070, .42, .0060), (-.092, .42, .0036), (-.168, .20, .0050)), bk=((-.095, -.30, .0062), (-.120, -.30, .0036), (-.215, .22, .0052)), ar=(.050, .070, .168), lg=(.275, .297), ca=(.36, .20), sh=1),
                dict(ch=((-.060, -.55, .0070), (-.150, -.10, .0050)), bk=((-.080, .35, .0066), (-.180, .35, .0044), (-.200, .35, .0032)), ar=(.090, .150, .172), lg=(.255, .330), ca=(.34, .318), sh=-1),
                dict(ch=((-.085, .80, .0044), (-.105, .80, .0044), (-.125, .80, .0030)), bk=((-.110, .70, .0044), (-.132, .70, .0044), (-.250, .10, .0040)), ar=(.045, .060, .075, .190), lg=(.290, .305, .320), ca=(.22, .205), sh=1),
                dict(ch=((-.075, .10, .0080), (-.185, .10, .0050)), bk=((-.100, .05, .0080), (-.205, .05, .0056)), ar=(.060, .160), lg=(.270,), ca=(.35, .19), sh=-1))[motif % 4]
        for i, (dz, sl, w) in enumerate(sets['ch']): add(stroke(Z - zc - dz - sl * A + 1.2 * A * A, w, 200 + i * 3), tor * front * sstep(.010, .022, A + w1) * sstep(.150, .120, A + w1 * 2))
        for i, (dz, sl, w) in enumerate(sets['bk']): add(stroke(Z - zc - dz - sl * A, w, 220 + i * 3), tor * ~front * sstep(.012, .026, A + w1) * sstep(.160, .125, A + w1 * 2))
        for q, sg in (('l', 1), ('r', -1)):
            on = (X * sg > 0).astype(np.float32); a, c = J[f'upperarm_{q}'], J[f'lowerarm_{q}']; L = np.linalg.norm(c - a); t = s.limb(a, c)[0] * L; t2 = s.limb(c, J[f'hand_{q}'])[0]; t = np.where(t2 > .03, 9., t)
            for i, x in enumerate(sets['ar']): add(stroke(t - x - (.0 if q == 'l' else .012), .0050 - .0008 * i, 240 + i * 3 + sg), on * s.sd('upperarm') * 1.4)
            d = J[f'thigh_{q}'][2] - Z
            for i, x in enumerate(sets['lg']): add(stroke(d - x - .010 * sg, .0054, 260 + i * 3 + sg), on * leg)
            for i, x in enumerate(sets['ca']): add(stroke(Z - x - .008 * sg, .0046, 270 + i * 3 + sg), on * leg)
        # épaule lavée de pigment, l'autre porte la trace des doigts
        sh = sets['sh']; c = J['upperarm_l' if sh > 0 else 'upperarm_r'] + [sh * .012, 0, .030]; wash = sstep(.088, .050, np.linalg.norm((P - c) * [.8, .9, 1.05], axis=1) + w1 * 1.6) * (.62 + .45 * fbm(P * [1, 1, 3], 26, 3, 300 + k)); wash = wash * (X * sh > 0)
        c2 = J['upperarm_r' if sh > 0 else 'upperarm_l'] + [-sh * .015, 0, .012]
        for i in range(3): add(stroke(Z - c2[2] - .018 + i * .021 - .5 * (np.abs(P[:, 1] - c2[1])), .0060, 310 + i * 3, .34), (X * -sh > .10) * (np.linalg.norm(P - c2, axis=1) < .075))
        # visage
        ck = head * (np.hypot(A - ex, Z - ez) > er * 1.30) * (s.g('lips') < .3); u = A - ex * .55
        faces = (                                                                      # (points x, z depuis l'oeil et la bouche ; demi-largeur ; sèche à partir de)
            [([(.62, -1.80), (1.05, -2.00), (1.95, -1.65)], .0037, .45), ([(.78, -2.66), (1.15, -2.80), (1.80, -2.42)], .0033, .35)],
            [([(.35, .10), (1.0, -1.45), (2.05, .25)], .0060, .55)],
            [([(.62, -1.35), (.70, -2.6), (.86, -3.7)], .0028, .5), ([(1.00, -1.45), (1.10, -2.6), (1.24, -3.5)], .0028, .45), ([(1.38, -1.40), (1.50, -2.4), (1.62, -3.1)], .0026, .4)],
            [([(.45, -1.55), (1.2, -1.75), (2.1, -1.0)], .0062, .5)])[motif % 4]
        for sg in (-1, 1):
            for i, (pt, w, e) in enumerate(faces): j_ = .0006 * sg * (1 + i); add(FC.finger(s, [(sg * x * ex, ez + z * er + j_) for x, z in pt], w * (1 + .06 * sg), 330 + i * 7 + sg + k, e), ck * (X * sg > .004))
        ch = ([(0., -.012, -.036), (-.0095, -.015, -.029), (.0098, -.0145, -.031)], [(0., -.012, -.030)], [(0., -.012, -.034)], [(-.006, -.013, -.032), (.006, -.013, -.034)])[motif % 4]
        for i, (x, a, b) in enumerate(ch): add(FC.finger(s, [(x, mz + a), (x * 1.08 + .0006, mz + b)], .0030, 360 + i * 5 + k, .45), ck)
        # points : bouts de doigts trempés, tailles inégales, par petits groupes
        r = np.random.default_rng(11 + motif); V = h.V[:NB]; cs = s.dots((.050, .058, .046, .062)[motif % 4]); body = np.clip(arm + leg + tor, 0, 1) * (1 - sstep(.3, .5, s.w('head', 'neck_01'))) * (Z > .10); grp = fbm(cs, 7, 2, 350 + k); od = np.argsort(X); Xo = X[od]
        if body.max() < .02: cs = cs[:0]
        for c, g in zip(cs, grp):
            if g < .40 or r.random() < .10: continue
            rr = r.uniform(.0085, .0155) * (1.2 if g > .60 else 1); m = od[np.searchsorted(Xo, c[0] - .03):np.searchsorted(Xo, c[0] + .03)]; m = m[np.abs(P[m] - c).max(1) < .03]
            if not len(m): continue
            ax = r.normal(0, 1, 3) * .25; q = P[m] - c; d = np.linalg.norm(q * (1 + ax), axis=1) + w2[m] * 1.1; v = sstep(rr + .0016, rr - .0012, d) * (.62 + .38 * sstep(rr * .3, rr * .85, d)); Dt[m] = np.maximum(Dt[m], v * r.uniform(.65, 1.)*body[m])
        fc = [(ex * (1.0 + .32 * i), nz + .020 - .003 * i + .002 * (i == 2), .0044 - .0005 * i) for i in range(3)] if motif % 2 == 0 else [(ex * 1.25, nz + .014, .0058), (ex * 1.5, nz - .002, .0042)]
        for x, z, rr in (*fc, (0, ez + .036, .0050), (.013, ez + .043, .0036), (0, mz - .026, .0046)): Dt = np.maximum(Dt, sstep(rr + .0009, rr - .0007, np.hypot((A - x) * (1.08 + .1 * np.sign(X)), Z - z - .0008 * np.sign(X)) + w2 * 1.1 + (vnoise(P, 260, 9) - .5) * rr * .5) * ck * (.7 + .3 * vnoise(P, 300, 5)))
        St = np.maximum(St, wash); Dt = np.maximum(Dt, wash * .95)
        # usure
        fine, wide = [R.at(np.clip(q, -1.5, 1.5)) for q in curvature(h)]; n = fbm(P, 60, 3, 101 + k); n2 = fbm(P, 330, 2, 102); br = vnoise(P * [.35, .35, 6.], 170, 103); crack = gs(np.abs(vnoise(P, 210, 105) - .5), .022) * sstep(.45, .65, fbm(P, 24, 2, 106)); run = sstep(.68, .80, vnoise(P * [1, 1, .06], 150, 107)) * sstep(.40, .56, fbm(P, 12, 2, 108)); rub = np.clip(.6 * pos(wide - .1) + .35 * pos(fine - .3), 0, .85)
        f = np.clip(1.10 + .45 * (br - .5) - .45 * sstep(.44, .28, n) - .30 * sstep(.44, .28, n2) - rub * .42 - .40 * crack - .40 * run - .25 * s.du, 0, 1); f = np.maximum(sstep(.05, .85, f), .45 * n + .10); hd = 1 if s.hl is None else sstep(.003, -.003, s.hl)
        return R.full(np.clip(St * f * hd, 0, 1)), R.full(np.clip(Dt * f * hd, 0, 1))

# ---------- coiffures ----------
def braid(H, path, r, ch='hair', n0=4, turns=9., W=None, tips=True):
    """tresse à trois brins."""
    n = int(turns * 6.5); t = np.linspace(0, 1, n); src = np.linspace(0, 1, len(path)); P = np.stack([np.interp(t, src, path[:, j]) for j in range(3)], 1); tg = np.gradient(P, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); e1 = np.array([1., 0, 0]); W = along(H.h, ch, n0, t, 'head') if W is None else np.tile(W, (n, 1)); rr = r * np.interp(t, [0, .08, .5, 1], [.8, 1., .92, .55])
    for k in range(3):
        ph = t * turns * 2 * np.pi / 1.5 + k * 2 * np.pi / 3; e2 = np.cross(tg, e1); q = P + e1 * (np.sin(ph) * rr * .82)[:, None] + e2 * (np.sin(ph * 2) * rr * .40)[:, None]; H.tube(q, rr * .62, .82, 6, W, bump=.05, v0=.5, v1=.05)
    if tips:
        for i in range(12): a = i / 12 * 2 * np.pi; u = e1 * np.cos(a) + np.cross(tg[-1], e1) * np.sin(a); q = [P[-1] + u * r * .45, P[-1] + u * r * .75 + tg[-1] * .02, P[-1] + u * r * .7 + tg[-1] * .045, P[-1] + u * r * .3 + tg[-1] * .075]; H.ribbon(q, [u] * 4, r * .9, i % 3, W=W[[-1] * 4])
def wrap_tie(H, b, o, d, r, L, W=None, k='headb', turns=5):
    """lien de coton enroulé, vrais tours."""
    m = turns * 14; a = np.linspace(0, turns * 2 * np.pi, m); e1 = np.array([1., 0, 0]); e2 = np.cross(d, e1); rr = r * (1.0 + .12 * np.cos(np.linspace(0, 1, m) * 2 * np.pi)); P = o + np.outer(np.linspace(0, L, m), d) + np.outer(np.cos(a) * rr, e1) + np.outer(np.sin(a) * rr, e2); g = b.gc; b.gc = b.g; b.cord(P, L / turns * .60, H.hw if W is None else W, k, 5, scale=1.2); b.gc = g
def root_of(h, hl, c): H = Mane(h, Geo(h), hl, c['tie'], thick=c.get('thick', .011), seed=c.get('hseed', 1)); return H, *H.root()
def temple(H, sets, wd=.013):
    f = H.f
    for sg in (-1, 1):
        for i, (dy, dz, L) in enumerate(sets): H.lock(sg, f['eay'] + dy, f['ez'] + dz, L, wd * (.8 + .3 * (i % 2)), off=.0035 + .0014 * (i % 3), n=9, flat=True, col=int(H.rg.integers(0, 3)))
def press(H, dz, wd, front, off, tilt=.10):
    """le bandeau serre les cheveux : sur le devant, rien ne dépasse de l'étoffe."""
    f = H.f; n = 0
    for V in H.g.V:
        q = V - [0, H.c[1], 0]; a = np.abs(np.arctan2(q[:, 0], -q[:, 1])); zb = f['ez'] + dz + tilt * .09 * np.cos(a)
        for i in np.nonzero((a < 1.75) & (np.abs(V[:, 2] - zb) < wd * .5 + .020))[0]:
            d = np.array([q[i, 0], q[i, 1], 0]); r = np.linalg.norm(d); d /= r; h = H.bv.ray_cast(Vector(np.array([0, H.c[1], V[i, 2]]) + d * .3), Vector(-d))[0]
            if h is None: continue
            sk = np.linalg.norm(np.array(h)[:2] - [0, H.c[1]]); lim = sk + front + (off - front) * float(sstep(.55, 1.25, a[i])) * .72 - .0032 + max(0., abs(V[i, 2] - zb[i]) - wd * .5 - .004) * .7; lim = max(lim, sk + .0006)
            if r > lim: V[i, :2] = np.array([0, H.c[1]]) + d[:2] * lim; n += 1
    print('cheveux serrés sous le bandeau', n)
def do_hair(c, H, b, path, o, d):
    st = c['style']; f = H.f; g = b.g; h = H.h; H.cap2(84, 12); H.layers(c.get('layers', (64, 60, 84))); FC.hairline_cards(H, c.get('roots', 300), baby=c.get('baby', 230), seed=c.get('hseed', 1)); H.wisps(c.get('wisps', 22)); tr, tl = c['tieR'], c['tieL']; wrap_tie(H, b, o + d * .002, d, tr, tl); o2 = path[0]
    if st == 'pony': H.tail(path, c['r'], c.get('cards', 120), c.get('spread', 1.), .80, deep=True)
    elif st == 'braid':
        braid(H, path, c['r'], turns=c.get('turns', 11)); W = along(h, 'hair', 4, np.array([.05, .52, .93]), 'head'); src = np.linspace(0, 1, len(path))
        for t, w in zip((.05, .52, .93), W): p = np.array([np.interp(t, src, path[:, j]) for j in range(3)]); q = np.array([np.interp(min(t + .03, 1), src, path[:, j]) for j in range(3)]) - np.array([np.interp(max(t - .03, 0), src, path[:, j]) for j in range(3)]); q /= np.linalg.norm(q); wrap_tie(H, b, p - q * .010, q, c['r'] * .98, .020, w, turns=4)
    elif st == 'bun':
        R = c['r']; H.bun(o + d * (tl - .004), d, R=R * 1.55, r=R * .92)
        for i in range(18): a = i / 18 * 2 * np.pi; m = np.array([np.cos(a), 0, 0]) + np.cross(d, [1., 0, 0]) * np.sin(a); q = [o2 + m * R * k + d * (R * 2.9 * x) for x, k in ((.0, .85), (.3, 1.42), (.62, 1.45), (.95, .7), (1.08, .1))]; H.ribbon(q, [m, m, m, m + d, d + m * .2], .019, i % 3)
        H.tail(path, R * .62, 30, 1.5, .7, core=False, deep=True)
    elif st == 'loose':
        H.tube(np.array([o - d * .024, o + d * tl * .35, o + d * tl * .7, o + d * tl]), tr * np.array([1.05, 1.02, .97, .80]), .82, 10, bump=.05, v0=.5, v1=.3)
        H.tail(path, c['r'], c.get('cards', 120), c.get('spread', 1.6), .62, deep=True)
    for s_ in c.get('temple', ()): pass
    if c.get('temple'): temple(H, c['temple'])
    if c.get('band'): g2 = H.g; H.g = b.g; H.headband(*c['band'], tail=c.get('bandtail', False), nu=44, front=.0068, off=.023); H.g = g2; press(H, *c['band'], .0068, .023)
    fe = c.get('plumes')
    if fe:                                                                          # plumes piquées dans le lien
        e1 = np.array([1., 0, 0]); e2 = np.cross(d, e1)
        for i in range(fe['n']): a = (i / max(fe['n'] - 1, 1) - .5) * fe.get('fan', 1.6); dr = d * fe.get('up', .5) + np.array([np.sin(a), 0, np.cos(a)]) * 1.0 + np.array([0, fe.get('back', .35), 0]); b.feather(o + d * tl * .5 + e1 * np.sin(a) * tr, dr, [0, -1, .2], fe['L'] * (1 - .18 * abs(a)), fe['w'], fe['col'][i % len(fe['col'])], H.hw, fe.get('bend', .25), 8, jag=.6)

# ---------- équipement ----------
def dress_up(c, h, b, lod=0):
    n0 = [0]; cnt = lambda t: (print('   ', t, 2 * (len(b.g.F) - n0[0])), n0.__setitem__(0, len(b.g.F))) if not lod else None
    """habille le corps ; lod 1 : même équipement, volumes simples."""
    q = lambda k, *d: c.get(k, d[0] if d else None); wrapL, wrapR = q('armL', (.40, .86)), q('armR', (.50, .86)); kn = q('knee', 'r'); fr, ba = q('front', (.36, .165)), q('back', (.36, .17))
    if lod:
        b.belt(**{k: v for k, v in q('belt', {}).items() if k in ('th_', 'z1')}); b.lacing(); b.hide(nu=22, nv=5, **q('hide', {})); b.cloth('front', False, *fr, nu=5, nv=8, off=.040, ch='loin_f', fringe=0); b.cloth('back', True, *ba, nu=5, nv=8, off=.049, seed=2., ch='loin_b', fringe=0); b.kneepad(kn); b.arm('l', *wrapL); b.arm('r', *wrapR)
        for e in q('ankles', 'lr'): b.ankle(e)
        b.ears(r=q('flare', .0175)); return
    b.yoke(q('st'), **{k: v for k, v in q('belt', {}).items() if k in ('th_', 'z1')}); b.lacing(); b.hide(nu=44, nv=8, **q('hide', {})); b.cloth('front', False, *fr, off=.040, ch='loin_f'); b.cloth('back', True, *ba, off=.049, seed=2., ch='loin_b'); b.knee_rich(kn, q('kneeplumes'))
    cnt('ceinture, pagne, genou')
    for k, w in (('l', wrapL), ('r', wrapR)): b.wrap(k, *w, turns=max(4, int((w[1] - w[0]) * 16)), jade=k in q('bracelet', 'r'))
    for e in q('ankles', 'lr'):
        b.ring((f'calf_{e}', f'foot_{e}'), f'calf_{e}', f'foot_{e}', [.795, .80, .83, .86, .89, .92, .925], [-.001, .0050, .0062, .0052, .0064, .0050, -.001], 'ankle', 24)
        for t in (.815, .905): b.band(None, (f'calf_{e}', f'foot_{e}'), f'calf_{e}', f'foot_{e}', t, .0085, .0026, 'rope', 28, .014)
    cnt('bandes')
    b.flares(q('flare', .0175), *q('flaremat', ('jade', 'coral')))
    for nk in q('neck', ()): b.necklace(**nk)
    cnt('oreilles, colliers')
    if q('tinkle'): b.tinklers(q('tinkle'))
    bb = q('beltbeads')
    if bb: b.beads(.865, .0065, bb[0], .0062, bb[1])
    for a in q('rosettes', ()): n = np.array([np.sin(a), -np.cos(a), .05]); b.rosette(b.belt_at(.46, a, .012), n, .036, b.bW(.46))
    cnt('ornements de ceinture')
    bp = q('beltplumes')
    if bp:
        for sg in (-1, 1):
            for i in range(bp['n']): t = sg * (1.15 + i * .13); o = b.belt_at(.20, t % (2 * np.pi), .010); n = np.array([np.sin(t), -np.cos(t), 0]); b.feather(o, np.array([0, 0, -1.]) + n * .22, n, bp['L'] * (1 - .05 * abs(i - 2)), .026, bp['col'][i % len(bp['col'])], h.bone(('pelvis', 1)), .10, 7, jag=.5)

def dye(TG):
    """pagnes teints à la couleur de l'équipe : c'est ce qui se lit de loin. Teinture inégale, liserés clairs gardés."""
    for i, q in enumerate(('front', 'back')):
        (x, y, w, h), (Lw, Lh) = GR.R[q]; X, Y = np.meshgrid((np.arange(w) + .5) / w * Lw, (np.arange(h) + .5) / h * Lh); e = np.minimum(X, Lw - X); t = TG[y:y + h, x:x + w]; line = np.maximum(sstep(.0032, .0022, np.abs(e - .0215)) * (Y > .05), sstep(.0032, .0022, np.abs(Y - .0555)) * (e > .02)); field = ((e > .0245) & (Y > .0600)) * np.clip(.86 + .05 * band(h, w, 2, 12, 400 + i) + .05 * band(h, w, 10, 60, 402 + i, (1, 3)), .45, 1); TG[y:y + h, x:x + w] = np.where(line > .3, 0, np.maximum(t, field))
    return TG
# ---------- personnages ----------
def build(k, c, extra=None):
    h = Hum('H', c['macro'], c['targets'], c['height'], tone=c.get('tone', 1.)); anatomy(h, c.get('ana', 1.), c.get('fem', 0.)); FC.sculpt(h, c.get('face', 1.), c.get('skin', {}).get('age', 0.), c.get('fem', 0.)); hl = FC.wild(FC.line(h, c.get('hl', 0), c.get('side', 1.), c.get('peak', 1.)), c.get('hlw', .0045), c.get('hseed', 1)); H, o, d = root_of(h, hl, c); path = fall(o + d * (c['tieL'] - .004), d, c['tail'], stiff=c.get('stiff', .80), back=c.get('drift', .10)); b0 = Rich(h, Geo(h)); idx = np.linspace(0, len(path) - 1, 5).round().astype(int)
    # chaînes souples : pagne devant, derrière, cheveux
    for nm, back, L in (('loin_f', False, c.get('front', (.36, .165))[0]), ('loin_b', True, c.get('back', (.36, .17))[0])):
        zt = b0.zp + (0 if back else .025); y = b0.cy + (1 if back else -1) * (b0.rad(b0.zp - .06, [np.pi if back else 0.], .014)[0] + (.049 if back else .040)); chain(h, nm, [(0, y, zt - L * i / 3) for i in range(4)], 'pelvis')
    chain(h, 'hair', path[idx], 'head'); RG_.twist_bones(h); h.pull(); FX = RG_.correctives(h); H.hw = h.bone(('head', 1)); V = h.V[:NB]; D = morphs(h); f = HR.frame(h)
    lap('corps, os, formes')
    # bouche : intérieur gardé, il se voit quand on crie
    sk = dict(c.get('skin', {}), tie3=np.array(o, float)); s = Flesh(h); li = V[h.G['lips'][:NB] > .5] if 'lips' in h.G else None; cav = (h.w('head') > .5) & inner_mouth(h, f); cav &= smooth_op(h)(cav.astype(float)) > .60; cav &= V[:, 2] > V[h.G['lips'][:NB] > .5][:, 2].mean() - .028; s.mouth_in = cav; s.make(hairline=hl, **{k_: v_ for k_, v_ in dict(sk, brow=0.).items() if k_ not in ('flush', 'tie3')}); s.enrich(sk | dict(gain=c.get('gain', 1.))); FC.flesh(s, sk | dict(fem=c.get('fem', 0.), browshade=c.get('browk', 1.))); c['flesh2'](s) if c.get('flesh2') else None; C, Nm, Rg = s.maps(eyes=False); Th = s.R.full(s.thin, 0); mx, mz, my = s.mouth
    on, wuv, hf = FC.face_view(h); sf = Flesh(hf); sf.mouth_in = cav; sf.make(hairline=hl, **{k_: v_ for k_, v_ in dict(sk, brow=0.).items() if k_ not in ('flush', 'tie3')}); sf.enrich(sk | dict(gain=c.get('gain', 1.))); FC.flesh(sf, sk | dict(fem=c.get('fem', 0.), browshade=c.get('browk', 1.))); c['flesh2'](sf) if c.get('flesh2') else None; CF, NF, RF = sf.maps(eyes=False); TF = sf.R.full(sf.thin, 0)
    lap('peau'); g = Geo(h); b = Rich(h, g); b.gc = g; dress_up(c, h, b); zp = b.zp; b.briefs(h.bF, h.bUV)
    tor = h.w('pelvis', 'spine_01', 'spine_02', 'spine_03') > .5; hid = tor & (V[:, 2] > zp + .035) & (V[:, 2] < zp + .125); hv = hl(V); hid |= (hv > .024) & (h.G['ears'][:NB] < .1) & (h.w('head') > .5); inn = PL.inner(h)
    for e in 'lr': ce, r = h.eye[e]; hid |= (np.linalg.norm(V - ce, axis=1) < r * 1.6) & (V[:, 1] > ce[1] + .001) & inn
    # cuisses et fesses rentrées de 8 mm sous la peau de cerf : elles ne la percent plus quand la hanche plie
    q = np.abs(np.arctan2(V[:, 0], -(V[:, 1] - b.cy))); tk, tz = c.get('tuck', (.008, .185)); In = tk * sstep(.80, 1.05, q) * sstep(zp - tz, zp - tz + .065, V[:, 2]) * sstep(zp + .06, zp + .02, V[:, 2]) * (h.w('pelvis', 'thigh_l', 'thigh_r', 'spine_01') > .6); VB = V - h.N[:NB] * In[:, None]
    if c.get('hid'): hid |= c['hid'](h, b)
    keep = ~hid[h.bF].all(1); gb = Geo(h); gb.add(VB, h.bF[keep], h.bUV[keep], 'skin', h.W)
    for i, (o_, w_) in enumerate(zip(on[keep], wuv[keep])):
        if o_: gb.M[i] = 'face'; gb.U[i] = w_
    ge = Geo(h); HR.eyes(h, ge, uv=(.5, .66), r=.32, mat='eye', ns=20); ne = ge.n; jaw = FC.teeth(h, ge, s.mouth); wet = FC.rim(h, ge); gh = Geo(h); FC.lashes(h, gh); FC.brows(h, gh, s.eyec, c.get('browd', 1.), c.get('browk', 1.), c.get('hseed', 1), c.get('fem', 0) > .5); nb = gh.n; H.g = gh; do_hair(c, H, b, path, o, d)
    if extra: extra(c, h, b, H)
    # expressions portées par chaque pièce
    ix = {tuple(np.round(p, 6)): i for i, p in enumerate(h.V)}; lp = np.concatenate(gh.V)[:nb]; li = np.array([ix.get(tuple(np.round(p, 6)), -1) for p in lp]); chin = int(np.argmin(np.linalg.norm(V - [0, my + .010, mz - .035], axis=1))); mo = {}
    for m, dv in D.items():
        a = np.zeros((nb, 3)); q = li >= 0; a[q] = dv[li[q]]; a[~q] = follow(h, dv[:NB], lp[~q]); hh = np.zeros((gh.n, 3)); hh[:nb] = a; ee = np.zeros((ge.n, 3))
        for n0, n1, sh in jaw: ee[n0:n1] = dv[chin] * sh * .92
        for n0, n1 in wet: ee[n0:n1] = follow(h, dv[:NB], np.concatenate(ge.V)[n0:n1])
        mo[m] = (dv[:NB], ee, hh)
    for m, dv in FX.items(): mo[m] = (dv, np.zeros((ge.n, 3)), np.zeros((gh.n, 3)))
    RG_.share_geo(h, gb, ge, gh, g)
    print('os', len(h.bn), 'morphs', {m: round(float(np.abs(v[0]).max()), 4) for m, v in mo.items()})
    lap('formes'); st = c['st']; CG, NG, RG, TG = GR.maps(st); TG = dye(TG); TB = np.zeros_like(RG); extra_maps(st, CG, NG, RG, TB); c['maps'](CG, NG, RG, TG) if c.get('maps') else None; matte(st, TB); CH, NH, OH, AH = HD.hair_maps(1024, c.get('hairtone', '140d09'), c.get('grey', 0.), 1, deep=True); CH, AH = FC.fine_hair(CH, AH, OH, c.get('browtone', '2b1b14')); CE = FC.eye_map(1024, c.get('iris', '2e180d'), c.get('skin', {}).get('age', 0)); one = lambda x: x * 0 + 1; pn = c.get('name', f'player_{k}')
    I = dict(fc=T.image(f'{pn}_face_col', CF), fn=T.image(f'{pn}_face_nrm', NF, True), fo=T.image(f'{pn}_face_orm', np.stack([one(RF), RF, TF], -1), True), sc=T.image(f'{pn}_skin_col', C), sn=T.image(f'{pn}_skin_nrm', Nm, True), so=T.image(f'{pn}_skin_orm', np.stack([one(Rg), Rg, Th], -1), True), gc=T.image(f'{pn}_gear_col', CG), gn=T.image(f'{pn}_gear_nrm', NG, True), go=T.image(f'{pn}_gear_orm', np.stack([one(RG), RG, TB], -1), True), hc=T.image(f'{pn}_hair_col', CH, alpha=AH), hn=T.image(f'{pn}_hair_nrm', NH, True), ho=T.image(f'{pn}_hair_orm', OH, True), ec=T.image(f'{pn}_eye_col', CE))
    M = dict(face=pbr('MAT_player_face', I['fc'], I['fn'], I['fo'], thin=True), skin=pbr('MAT_player_skin', I['sc'], I['sn'], I['so'], thin=True), gear=pbr('MAT_player_gear', I['gc'], I['gn'], I['go'], double=True, thin=True), hair=pbr('MAT_player_hair', I['hc'], I['hn'], I['ho'], double=True, alpha=True), eye=pbr('MAT_player_eye', I['ec'], None, None))
    ob = gb.build('body', M, h.arm, True); oe = ge.build('eyes', M, h.arm, True); oh = gh.build('hair', M, h.arm, True); og = g.build('gear', M, h.arm, True)
    for ob_, j in ((ob, 0), (oe, 1), (oh, 2)):
        for m in mo: a = ob_.data.attributes.new('m_' + m, 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', mo[m][j].astype(np.float32).ravel())
    left = c.get('budget', 59500) - tris(oe) - tris(oh) - tris(og)
    if left < 10500: print('ALERTE : corps à', left, 'triangles, équipement ou cheveux trop lourds', flush=True)
    w_ = np.clip(.14 + .95 * h.w('head', 'neck_01') + .45 * h.side('hand', 'foot', 'ball', *[f'{x}_0{i}' for x in (*FINGERS, 'thumb') for i in (1, 2, 3)]) + .15 * h.side('clavicle', 'upperarm') + .15 * h.w('spine_03'), 0, 1); PL.decimate(ob, c.get('budget', 59500) - tris(oe) - tris(oh) - tris(og), w_)
    print('triangles : corps', tris(ob), 'yeux', tris(oe), 'cheveux', tris(oh), 'équipement', tris(og)); h.o.hide_render = True
    return dict(h=h, s=s, sf=sf, c=c, obs=dict(body=ob, eyes=oe, hair=oh, gear=og), I=I, M=M, tint=TG, hl=hl, path=path, o=o, d=d, keep=keep, name=pn)
def inner_mouth(h, f):
    """sommets de la cavité buccale : derrière les lèvres, à l'intérieur du visage."""
    V = h.V[:NB]; li = V[h.G['lips'][:NB] > .5]; c = li.mean(0); near = (np.abs(V[:, 0]) < np.abs(li[:, 0]).max() * 1.5) & (np.abs(V[:, 2] - c[2]) < .035) & (V[:, 1] > li[:, 1].min() + .006) & (V[:, 1] < f['ey'] + .10); r = np.zeros(NB, bool)
    for i in np.nonzero(near)[0]:                                                   # caché dans les quatre directions de face
        ok = 0
        for a in ((0, -1, 0), (.7, -.7, 0), (-.7, -.7, 0), (0, -.8, .6)): d = Vector(a).normalized(); ok += h.bvh.ray_cast(Vector(V[i]) + d * .002, d, .15)[0] is not None
        r[i] = ok >= 3
    return r
def lap(t): print(f'  [{time.time() - T0:.0f} s] {t}', flush=True)
def bake(D, size=1024):
    lap('cuisson')
    obs = D['obs']; o4 = [obs['body'], obs['gear'], obs['hair'], obs['eyes']]; e = D['M'].pop('eye'); PL.bake_ao(dict(obs=o4, M=D['M'], I=D['I']), size, .30, 48); D['M']['eye'] = e; fold_uv(obs['gear'])
def light(D):
    """version légère : ancien habillage aux volumes simples, mêmes planches."""
    h, c, hl = D['h'], D['c'], D['hl']; g = Geo(h); b = Rich(h, g); b.gc = g; dress_up(c, h, b, 1); b.briefs(h.bF, h.bUV); gb = Geo(h); gb.add(h.V[:NB], h.bF[D['keep']], h.bUV[D['keep']], 'skin', h.W); HR.eyes(h, gb, uv=(.5, .66), r=.32, mat='eye', ns=8, rings=(20, 45, 70, 95)); gh = Geo(h); H = Mane(h, gh, hl, c['tie'], thick=c.get('thick', .011), seed=c.get('hseed', 1)); H.cap(36, 7); H.strands(16)
    # la mèche part du crâne, serrée dans un vrai lien : sans eux elle flotte derrière la tête
    o, d = H.root(); p0 = np.asarray(D['path'], float); root = np.linspace(o - d * .006, p0[0], 4)[:-1]; H.tail(np.vstack([root, p0]), c['r'], 14, 1.2, .75); gt = Geo(h); L = np.linalg.norm(p0[0] - o); e1 = np.array([1., 0, 0]); e2 = np.cross(d, e1); a = np.arange(8) / 8 * 2 * np.pi; Pt = []; Ut = []
    for v, q in ((0, 1.05), (.12, 1.55), (.88, 1.46), (1, .95)): Pt.append(o - d * .004 + d * (L + .010) * v + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * c['tieR'] * q); Ut.append(GR.uv('headb', np.arange(9) / 8 * .5, np.full(9, .04 + .92 * v)))
    gt.grid(Pt, Ut, 'gear', H.hw, closed=True); b.g = gt; nk = c.get('neck', ())
    for q in nk: b.necklace(**(q | dict(n=30 // len(nk), pend=None, simple=1)))
    b.g = g
    if c.get('band'): H.g = g; H.headband(*c['band'], nu=16, tail=False)
    if c.get('extra'): H.g = gh; c['extra'](c, h, b, H, 1)
    RG_.share_geo(h, gb, g, gh, gt)
    ob = gb.build('body', D['M'], h.arm); f = HR.frame(h); V = np.concatenate(gb.V); W = np.concatenate(gb.W); wh = W[:, h.bn.index('head')]; hands = sum(W[:, i] for i, n in enumerate(h.bn) if any(n.startswith(q) for q in ('hand', *FINGERS, 'thumb'))); PL.decimate(ob, 2850, np.clip(.30 + .55 * wh * (V[:, 1] < f['ey'] + .03) + .12 * wh - .16 * hands, .02, 1)); og = g.build('gear', D['M'], h.arm); oh = gh.build('hair', D['M'], h.arm); PL.decimate(og, 1730); PL.decimate(oh, 1050); ot = gt.build('tie', D['M'], h.arm); select(ob, og, oh, ot); bpy.context.view_layer.objects.active = ob; bpy.ops.object.join(); return ob
def ship(D, q=(82, 72), lod=True, size=2048):
    lap('export'); h = D['h']; n = D['name']; obs = D['obs']; bpy.context.scene.collection.objects.unlink(h.o) if h.o.name in bpy.context.scene.collection.objects else None
    L1 = light(D) if lod else None; select(obs['eyes'], obs['hair'], obs['body']); bpy.context.view_layer.objects.active = obs['body']; bpy.ops.object.join(); o = obs['body']; o.name = o.data.name = f'CHR_{n}_LOD0'; me = o.data; mo = {}
    NM = [*MORPHS, *(f'{n}_{q}' for n in RG_.CORR for q in 'lr')]
    for m in NM: a = me.attributes['m_' + m]; v = np.empty(len(me.vertices) * 3, np.float32); a.data.foreach_get('vector', v); mo[m] = v.reshape(-1, 3).copy()
    for m in NM: me.attributes.remove(me.attributes['m_' + m])
    keys(o, mo); g = obs['gear']; g.name = g.data.name = f'CHR_{n}_LOD0_gear'; V = np.concatenate([verts(o), verts(g)]); assert np.abs(V).max() < 2.6 and np.isfinite(V).all(), 'sommet perdu'; print('LOD0', tris(o) + tris(g), 'bornes', V.min(0).round(3), V.max(0).round(3)); export(n, [o, g, h.arm], size, q[0])
    if L1: bpy.data.objects.remove(o); bpy.data.objects.remove(g); L1.name = L1.data.name = f'CHR_{n}_LOD1'; V = verts(L1); assert np.abs(V).max() < 2.6, 'sommet perdu LOD1'; export(f'{n}_lod1', [L1, h.arm], 1024, q[1])
def hero(k):
    """réglages : base de chr_cast, silhouettes poussées."""
    c = dict(getattr(CP, k.upper())); c['st'] = dict(PL.ST[k], seed=PL.ST[k]['seed']); c.update(HEROES[k]); c['macro'] = dict(c['macro'], **c.pop('macro2', {})); c['targets'] = dict(c['targets'], **c.pop('targets2', {})); c['skin'] = dict(c.get('skin', {}), **c.pop('skin2', {})); return c
HEROES = dict(
    a=dict(style='pony', tie=(.90, .44), tieR=.018, tieL=.050, tail=.44, r=.036, cards=90, stiff=.84, hseed=1, hairtone='140d0a', gain=1.20, ana=1.55, tone=1.35, hlw=.0080, skin2=dict(dust=.75, base='765340', lip='6b4338'), plumes=dict(n=5, L=.21, w=.024, col=('green',), fan=1.1, up=.75, back=.55, bend=.4), flare=.0205, neck=(dict(drop=.055, r=.0062, n=48, kinds=('jade', 'jade', 'jade', 'coral')),), tinkle=26, rosettes=(0.,), kneeplumes='green', macro2=dict(muscle=.97), hl=-.006, targets2={'head-square': .05, 'head-oval': .15, 'head-scale-horiz': -.12, 'chin-width': .30, 'chin-bones': .55, 'chin-prominent': .1, 'eye-scale': .38, 'eye-height2': .25, 'nose-flaring': .25, 'nose-hump': .85, 'mouth-cupidsbow': .4, 'mouth-lowerlip-volume': -.30, 'mouth-upperlip-volume': -.45, 'mouth-upperlip-height': -.40, 'mouth-lowerlip-height': -.35, 'mouth-scale-horiz': .1, 'eyebrows-angle': -.2, 'cheek-volume': -.25}, front=(.37, .165), back=(.38, .17)),
    b=dict(style='bun', tie=(.42, .90), tieR=.017, tieL=.020, tail=.12, r=.0215, stiff=.45, drift=.35, hseed=8, hairtone='100b09', gain=1.20, browk=1.15, height=1.60, peak=-.3, ana=1.35, tone=1.05, hlw=.0070, hl=-.010, skin2=dict(base='614231', lip='573830', flush=.45), macro2=dict(weight=.64, muscle=.98, proportions=.34), targets2={'mouth-lowerlip-volume': -0.1, 'mouth-upperlip-volume': -0.25, 'mouth-upperlip-height': -0.35, 'mouth-lowerlip-height': -0.2, 'nose-flaring': .45, 'cheek-volume': .35, 'chin-bones': .35, 'torso-scale-horiz': .55, 'neck-scale-horiz': .55, 'upperarm-scale-horiz': .3}, band=(.050, .027), bandtail=True, temple=((-.036, .034, .075), (-.028, .030, .088), (-.020, .026, .080)), flare=.0225, flaremat=('bone', 'coral'), neck=(dict(drop=.040, r=.0085, n=34, kinds=('bone', 'dark')),), beltbeads=(46, ('shell', 'dark')), kneeplumes=None, bracelet='', front=(.32, .19), back=(.33, .20), belt=dict(th_=1.10), hide=dict(a0=.60, zb=(.255, .235), seed=3)),
    c=dict(style='braid', tie=(.62, .78), tieR=.016, tieL=.058, tail=.62, r=.024, turns=13, stiff=.86, hseed=21, hairtone='140e0b', gain=1.12, height=1.69, browk=.85, peak=.9, ana=1.35, tone=1.35, hlw=.0085, hl=-.007, skin2=dict(base='85604b', flush=.7, lip='7a4d40', dust=.55), targets2={'mouth-lowerlip-volume': -0.05, 'mouth-upperlip-volume': -0.15, 'mouth-upperlip-height': -0.25, 'mouth-lowerlip-height': -0.25, 'head-oval': .45, 'chin-bones': .45, 'chin-width': .15, 'cheek-volume': -.35, 'nose-hump': .55, 'eye-scale': .20}, macro2=dict(weight=.20, proportions=.85), temple=((-.036, .034, .090), (-.028, .030, .105), (-.020, .024, .085)), plumes=dict(n=5, L=.17, w=.026, col=('red', 'pale'), fan=1.9, up=.45, back=.30), flare=.0185, flaremat=('coral', 'jade'), layers=(56, 48, 70), neck=(dict(drop=.075, r=.0058, n=48, kinds=('coral', 'coral', 'shell')),), tinkle=0, bracelet='lr', kneeplumes='red', front=(.44, .135), back=(.46, .130)),
    d=dict(tuck=(.017, .270), style='loose', tie=(.98, -.18), tieR=.0145, tieL=.026, tail=.33, r=.038, cards=100, spread=1.5, stiff=.60, hseed=33, gain=1.25, browk=1.2, grey=.34, hairtone='1a1411', peak=1.6, ana=1.35, tone=.9, hlw=.0090, skin2=dict(base='6c4a39', lip='5a3a32', flush=.7), targets2={'mouth-lowerlip-volume': -0.35, 'mouth-upperlip-volume': -0.45, 'mouth-upperlip-height': -0.3, 'mouth-lowerlip-height': -0.3, 'chin-bones': .6, 'nose-flaring': .3, 'neck-scale-horiz': .4}, temple=((-.040, .040, .150), (-.032, .036, .172), (-.024, .032, .165), (-.016, .026, .155), (-.036, .038, .130)), band=(.050, .023), flare=.0245, neck=(dict(drop=.045, r=.0084, n=32, kinds=('jade', 'bone')), dict(drop=.115, r=.0108, n=32, kinds=('jade', 'shell'), pend=.026)), tinkle=20, rosettes=(0., np.pi), beltplumes=dict(n=5, L=.20, col=('pale', 'red')), kneeplumes='pale', bracelet='r', macro2=dict(weight=.56), back=(.33, .20), front=(.33, .20)))
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--python') + 2:]; k = a[0]; E.reset(); D = build(k, hero(k)); bake(D)
    if 'export' in a:
        lap('peinture'); mo_ = 'abcd'.index(k); R_, G_ = D['s'].paint2(mo_); T.image(f'player_paint_{k}', np.stack([R_, G_, D['tint']], -1), True); webp(f'player_paint_{k}', 78); R_, G_ = D['sf'].paint2(mo_); T.image(f'player_paint_{k}_face', np.stack([R_, G_, R_ * 0], -1)[::2, ::2], True); webp(f'player_paint_{k}_face', 82)
        ship(D, (82, 72) if k in 'ab' else (76, 66), 'nolod' not in a)
