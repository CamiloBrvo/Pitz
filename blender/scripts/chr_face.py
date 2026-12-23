"""Visage filmé à 1 m : modelé, teintes, sourcils, duvet, dents, bord humide de l'oeil, peinture au doigt."""
from chr_hd import *
import chr_hd as HD, chr_hair as HR
def gs(d, r): return np.exp(-(d / r) ** 2)
def marks(h):
    """repères du visage : oeil, bouche, bout du nez."""
    V = h.V[:NB]; e, er = h.eye['l']; lv = V[h.G['lips'][:NB] > .5]; mx, mz, my = np.abs(lv[:, 0]).max(), lv[:, 2].mean(), lv[:, 1].min(); hd = h.w('head') > .5
    nt = V[np.where(hd & (np.abs(V[:, 0]) < .02) & (V[:, 2] > mz + .012) & (V[:, 2] < e[2]), V[:, 1], 9).argmin()]; return dict(ex=e[0], ey=e[1], ez=e[2], er=er, mx=mx, mz=mz, my=my, nt=nt, nz=nt[2])
def sculpt(h, k=1., age=0., fem=0.):
    """arête du nez, pommettes, arcade, creux de l'orbite, menton."""
    m = marks(h); V = h.V[:NB]; N = h.N; X, Y, Z = V.T; A = np.abs(X); ex, ey, ez, er, mx, mz, nz = (m[q] for q in ('ex', 'ey', 'ez', 'er', 'mx', 'mz', 'nz')); fr = h.w('head') * sstep(ey + .075, ey + .035, Y) * sstep(.25, -.15, N[:, 1]); d = np.zeros(NB); b2 = lambda x, z, r: gs(np.hypot(A - x, Z - z), r); br = sstep(nz + .004, nz + .016, Z) * sstep(ez + .020, ez + .004, Z)
    d += .0020 * gs(A, .0055) * br - .0022 * gs(A - .0145, .0060) * br                                          # arête nette, flancs creusés
    d += .0036 * b2(ex * 1.62, ez - er * 1.75, .014) - .0034 * b2(ex * 1.42, mz + .012, .018) * (1 - .4 * fem)   # pommette, joue
    d += .0022 * gs(Z - ez - er * 1.45, .0060) * sstep(ex * .35, ex * .75, A) * sstep(ex * 2.0, ex * 1.5, A) * (1 - .6 * fem) - .0022 * b2(ex * .62, ez + er * .75, .0070)   # arcade, creux interne
    d += -.0016 * b2(0, mz - .0165, .0085) + .0018 * b2(0, mz - .034, .012) + .0016 * gs(A - .015, .005) * gs(Z - nz + .001, .006) - .0014 * age * b2(ex * .95, ez - er * 1.7, .008)
    d += .0024 * gs(Z - mz + .040 - .30 * A, .008) * sstep(.030, .050, A) * (1 - fem)                             # mâchoire
    adj = smooth_op(h); d = adj(d); V2 = h.V.copy(); V2[:NB] += N * (d * fr * k)[:, None]; set_verts(h.o, V2); h.pull()
def wild(hl, amp=.0045, seed=0):
    """naissance des cheveux irrégulière."""
    def fn(V): V = np.asarray(V, float); return hl(V) + ((vnoise(V, 75, seed + 61) - .5) * 1.3 + (vnoise(V, 210, seed + 62) - .5) * .8) * amp
    return fn
def line(h, high=0., side=1., peak=1.):
    """dessin de la naissance des cheveux : pointe au milieu du front, golfes aux tempes, favoris devant l'oreille."""
    f = HR.frame(h); ea = f['eay']; ys = [f['ey'] - .05, f['ey'] - .02, f['ey'] + .014, f['ey'] + .030, ea - .044, ea - .034, ea - .022, ea - .014, ea + .004, ea + .022, ea + .034, ea + .055, ea + .11]; zs = [.062 + high, .061 + high, .056 + high, .044 + high * .5, .026 * side + .030 * (1 - side), -.004 * side + .022 * (1 - side), -.012 * side + .014 * (1 - side), .010, f['eat'] - f['ez'] + .006, -.004, -.030, -.055, -.062]
    def fn(V): V = np.asarray(V, float); A = np.abs(V[:, 0]); z = np.interp(V[:, 1], ys, zs) + peak * (.0065 * gs(A - .043, .013) - .0045 * gs(A, .011)) * (V[:, 1] < f['ey'] + .03); return np.where(V[:, 2] > f['ez'] - .09, V[:, 2] - f['ez'] - z, -.05)
    return fn
def split(h):
    """planche à part pour la tête : (faces de la tête, leur dépliage étiré sur le visage)."""
    par = {}
    def find(a):
        while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
        return a
    K = np.round(h.bUV * 8192).astype(int)
    for f in K:
        q = [find(tuple(x)) for x in f]
        for x in q[1:]: par[find(x)] = find(q[0])
    nt = marks(h)['nt']; v = int(np.argmin(np.linalg.norm(h.V[:NB] - nt, axis=1))); i, j = np.argwhere(h.bF == v)[0]; root = find(tuple(K[i, j])); on = np.array([find(tuple(f[0])) == root for f in K]); U = h.bUV[on]; lo, hi = U.reshape(-1, 2).min(0), U.reshape(-1, 2).max(0); t = (h.bUV - lo) / (hi - lo); W = np.stack([.008 + .984 * np.interp(t[..., 0], [0, .44, 1], [0, .28, 1]), .008 + .984 * np.interp(t[..., 1], [0, .23, .77, 1], [0, .07, .93, 1])], -1); W[~on] = -1; return on, W
def face_view(h):
    """le même corps, vu par la planche de la tête."""
    import copy
    on, W = split(h); q = copy.copy(h); q.bUV = W; q.tuv = np.concatenate([W[:, [0, 1, 2]], W[:, [0, 2, 3]]]); return on, W, q
# ---------- peau ----------
def flesh(s, c):
    """teintes et reliefs fins du visage. À appeler après enrich, avant maps."""
    h = s.h; P = s.P; X, Y, Z = P.T; A = np.abs(X); ex, ey, ez, er = s.eyec; mx, mz, my = s.mouth; nz = s.nose[2]; sd = c.get('seed', 0) + 500; age = c.get('age', 0.); fem = c.get('fem', 0.); head = s.w('head'); fr = head * sstep(ey + .070, ey + .030, Y) * (s.Nn[:, 1] < .35); q = lambda x, z, r, sx=1.: gs(np.hypot((A - x) / sx, Z - z), r); nf = fbm(P, 95, 3, sd); nc = fbm(P, 30, 3, sd + 1); col = s.col
    def tint(m, t): nonlocal col; col = mix(col, np.clip(col * np.array(t, np.float32), 0, 1), np.clip(m, 0, 1) * fr)
    tint(.60 * sstep(ez + .022, ez + .050, Z), [1.10, 1.10, 1.06]); tint(.75 * sstep(mz + .020, mz - .012, Z) + .5 * q(ex * 2.2, mz + .01, .026), [.86, .90, .90])       # front clair, bas du visage plus mat
    fl = c.get('flush', 1.); tint(fl * .65 * (.55 + .7 * (nc - .4)) * q(ex * 1.30, ez - er * 2.2, .017, 1.25), [1.10, .80, .76]); tint(fl * (.60 * q(0, nz + .002, .011) + .75 * q(.0155, nz - .002, .0065)), [1.04, .76, .72]); tint(.55 * q(0, mz - .033, .012), [1.06, .86, .84])
    eye = np.hypot((A - ex) / 1.30, Z - ez); tint(.62 * gs(eye - er * .75, er * .55), [.72, .60, .60]); tint(.45 * q(ex * .80, ez - er * 1.35, .0065, 1.7), [.72, .62, .72]); tint(.5 * q(ex * .42, ez + er * .5, .006), [.72, .60, .58])
    col = mix(col, col * np.array([1.06, .80, .74], np.float32), .45 * s.g('ears'))
    if not fem: tint((.35 + .35 * sstep(.45, .7, nf)) * (q(0, mz + .0115, .0065, 2.2) + .7 * q(0, mz - .030, .014, 1.3)), [.74, .76, .82])                     # ombre de barbe rare
    if not age: nl = np.abs((A - .016) - (nz + .004 - Z) * .62); s.H += fr * .00032 * gs(nl, .0022) * (Z < nz + .003) * (Z > mz - .006)
    # narines et plis du nez
    hole = fr * gs(np.hypot((A - .0068) / 1.25, (Y - s.nose[1] - .0125) / 1.7), .0034) * sstep(-.25, -.62, s.Nn[:, 2]) * (np.abs(Z - nz) < .014); col = mix(col, lin('1d0906'), np.clip(hole * 1.5, 0, .96)); s.rough = mix(s.rough, .8, np.clip(hole, 0, 1))
    al = np.hypot((A - .0125) / 1.0, (Z - nz - .0005) / 1.15) - .0082; ala = fr * gs(al, .0014) * sstep(.0125, .0165, A) * (Z > nz - .008); col = mix(col, col * [.58, .42, .40], ala * .60); s.H -= ala * .0007
    # paupières : pli supérieur, bord humide ; philtrum ; bord des lèvres
    lid = fr * gs(eye - er * 1.02, .0011) * sstep(ez + er * .30, ez + er * .62, Z); col = mix(col, col * [.52, .40, .40], lid * .55); s.H -= lid * .0006
    low = fr * gs(np.hypot((A - ex) / 1.25, (Z - ez) * 1.1) - er * 1.18, .0014) * (Z < ez - er * .4); s.H -= low * .00030 * (.5 + age); col = mix(col, col * [.80, .70, .70], low * .30)
    ph = fr * sstep(mz + .0065, mz + .009, Z) * sstep(nz - .003, nz - .007, Z); s.H += ph * (.0006 * gs(A - .0048, .0017) - .0006 * gs(A, .0024)); col = mix(col, col * [.86, .80, .80], ph * gs(A, .0022) * .4)
    L = s.g('lips'); lp = sstep(.15, .70, L); rimv = lp * (1 - lp) * 4; tone = lin(c.get('lip', '74402f')); up = (Z > mz + .0004); cr = np.abs(vnoise(np.stack([X * 620 + 9, Z * 60, Y * 40], 1), 1, 7) - .5) * 2; lc = tone * (.72 + .30 * fbm(P, 180, 2, sd + 4) + .16 * cr)[:, None] * np.where(up, .78, 1.02)[:, None]; col = mix(col, lc, lp * .70 * fr); s.H -= lp * fr * (1 - cr) ** 3 * .00020; s.H += rimv * fr * .00022; col = mix(col, np.minimum(col * [1.22, 1.16, 1.14], 1), rimv * fr * .35 * up); s.rough = mix(s.rough, .50 + .16 * cr, lp * fr * .9)
    slit = fr * gs(Z - mz + .0002 - .05 * A, .0011) * (A < mx * .97); col = mix(col, lin('2a0d0a'), slit * .75); cor = fr * gs(np.hypot(A - mx * 1.0, Z - mz + .001), .0032); col = mix(col, col * [.60, .46, .44], cor * .7); s.H -= cor * .0004
    # grain : taches, grains de beauté, pores larges sur le nez et les joues
    sp = sstep(.74, .84, vnoise(P, 300, sd + 9)) * sstep(.48, .66, vnoise(P, 28, sd + 10)); tint(sp * .22, [.70, .60, .56]); r = np.random.default_rng(sd)
    for i in range(3 + int(age * 6)):
        x, z = r.uniform(-.045, .045), r.uniform(mz - .02, ez + .03)
        if np.hypot(abs(x) - ex, z - ez) < er * 1.8 or (abs(x) < mx and abs(z - mz) < .012): continue
        d = np.hypot(X - x, Z - z); mo = gs(d, r.uniform(.0007, .0013)) * fr; col = mix(col, lin('2c150e'), mo * .75); s.H += mo * .0002
    pz = fr * np.clip(q(0, nz + .004, .014) + .8 * q(ex * .95, nz + .010, .014), 0, 1); po = sstep(.66, .84, vnoise(P, 900, sd + 12)); s.H -= pz * po * .00022; col = mix(col, col * [.74, .66, .62], pz * po * .45); col = mix(col, col * (1 + (vnoise(P, 520, sd + 13) - .5)[:, None] * .16), fr)
    # sueur : perles fines au front, au nez et sur la lèvre
    zone = fr * np.clip(q(0, ez + .046, .026, 1.6) + .8 * q(0, nz + .002, .010) + .8 * q(0, mz + .012, .006, 2.) + .6 * q(ex * 1.6, ez - .012, .012), 0, 1); v = vnoise(P, 620, sd + 14); be = sstep(.80, .90, v) * sstep(.50, .66, fbm(P, 70, 2, sd + 15)) * zone; s.H += be * .00035; s.rough = mix(s.rough, .14, be * .9); s.rough = mix(s.rough, .42, zone * .45 * (1 - be))
    # sourcils : ombre douce sous les poils
    if c.get('browshade', 1.): u = (A - ex * .46) / (ex * 1.18); d = Z - brow_z(u, ez, er); th = brow_w(u) * .85; m = gs(d, np.maximum(th, .0008)) * sstep(-.05, .15, u) * sstep(1.05, .75, u) * fr; col = mix(col, lin('33201a'), m * .30 * c.get('browshade', 1.) * (.6 + .8 * vnoise(np.stack([(A * .8 - Z * .5) * 1200, Z * 300, X * 0], 1), 1, 5)))
    r2 = np.random.default_rng(sd + 77); od = np.argsort(X); Xo = X[od]                     # poils dessinés dans la peau, sous les poils en relief
    for sg in (-1, 1):
        for i in range(150):
            u = r2.random(); x = sg * (ex * .46 + u * ex * 1.18); z = brow_z(u, ez, er) + r2.uniform(-1, 1) * brow_w(u) * .72; le = np.interp(u, [0, .2, .5, 1], [.15, .75, 1.20, 1.55]) + r2.normal(0, .14); L_ = r2.uniform(.0045, .0075); dx, dz = sg * np.sin(le), np.cos(le); i0, i1 = np.searchsorted(Xo, x - .009), np.searchsorted(Xo, x + .009); j = od[i0:i1]; j = j[(np.abs(Z[j] - z) < .010) & (fr[j] > .5)]
            if not len(j): continue
            px, pz = X[j] - x, Z[j] - z; t = np.clip(px * dx + pz * dz, 0, L_); dd = np.hypot(px - t * dx, pz - t * dz); m = gs(dd, .00016 * (1.2 - .6 * t / L_)) * .62 * np.interp(u, [0, .12, .8, 1], [.55, 1, 1, .7]); col[j] = mix(col[j], lin('2e1d14'), m)
    # racines : le cuir chevelu se devine entre les poils, sans bord
    if s.hl is not None:
        st = vnoise(np.stack([X * 900, Z * 260 + Y * 260, Y * 500], 1), 1, 31); k = sstep(-.0075, .0085, s.hl + (st - .5) * .012); col = mix(col, lin(c.get('scalp', '20130d')), k * .82 * (.55 + .6 * st) * head * (1 - s.fav * .92)); s.rough = mix(s.rough, .7, k * head * (1 - s.fav)); col = strokes(s, col, c, head)
    s.col = np.clip(col, .002, 1); return s
def strokes(s, col, c, head, n=5200):
    """lisière dessinée poil par poil dans la peau : dense sous les mèches, duvet rare et clair vers le front, favoris couchés vers le bas."""
    tie = c.get('tie3')
    if tie is None: return col
    P = s.P; ez = s.eyec[2]; hl = s.hl; r = np.random.default_rng(c.get('seed', 0) + 811); near = np.nonzero((head > .5) & (hl > -.016) & (hl < .016))[0]
    if len(near) < 500: return col
    G = .008; key = lambda q: (np.floor(q / G).astype(np.int64) + 4096) @ np.array([1 << 28, 1 << 14, 1]); kk = key(P[near]); od = np.argsort(kk); near, kk = near[od], kk[od]; nb = np.array([[i, j, k] for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1)]); hz = hl[near]; fv = s.fav[near]
    w = np.where(hz < 0, np.exp(hz / .0042), 1.) * (1 - .62 * fv) * np.where((fv > .5) & (hz < 0), .5, 1); dark, down = lin('17100b'), lin(c.get('duvet', '3a271b'))
    for i in r.choice(len(near), n, p=w / w.sum()):
        p = P[near[i]]; N_ = s.Nn[near[i]]; f = fv[i]; out = np.clip(-hz[i] / .010, 0, 1); v = tie - p; v = v / np.linalg.norm(v) * (1 - f) + np.array([0, .45, -1.]) * f + r.normal(0, .16 + .22 * out, 3); v -= N_ * (v @ N_); v /= np.linalg.norm(v) + 1e-9; L = r.uniform(.006, .013) * (1 - .45 * f) * (1 - .35 * out); m0 = p + v * L * .5
        j = np.concatenate([near[a:b] for a, b in zip(*(np.searchsorted(kk, key(np.floor(m0 / G)[None] * G + nb * G + G * .5), side=q) for q in ('left', 'right')))]) 
        if not len(j): continue
        q = P[j] - p; t = np.clip(q @ v, 0, L); bow = r.normal(0, .06) * t * (1 - t / L); d = np.linalg.norm(q - v * t[:, None], axis=1) + np.abs(bow) * .3; m = sstep(1.35, .45, d / (.00013 * (1.15 - .75 * t / L))) * (.80 - .42 * out) * (1 - .30 * f); m[m < .02] = 0; col[j] = mix(col[j], mix(dark, down, out)[None] if np.ndim(out) else dark * (1 - out) + down * out, m)
    return col
def brow_z(u, ez, er): u = np.clip(u, -.1, 1.1); return ez + er * 1.36 - .0042 + .0044 * np.sin(np.clip(u, 0, 1) * 2.2) - .0042 * u ** 2
def brow_w(u): return .0036 * np.interp(u, [-.1, 0, .18, .55, 1, 1.1], [.3, .85, 1., .85, .25, .1])
# ---------- poils ----------
def fine_hair(C, AL, OH, brow='45301f', N=1024, seed=3):
    """colonne 5 de la planche : cils à gauche, poils fins et bruns à droite. OH et AL modifiés sur place."""
    r = np.random.default_rng(seed); h = N // 2; x0, x1 = int(.8 * N), N; AL[h:, x0:x1] = 0; C[h:, x0:x1] = lin('0c0705'); m0 = int(.902 * N); C[h:, m0:x1] = lin(brow); t = 1 - (np.arange(h) + .5) / h; xs = np.arange(N)
    for a, b, n, wd, cv in ((x0 + 5, m0 - 6, 15, 2.0, 5.), (m0 + 5, x1 - 5, 15, 1.75, 6.)):
        for i in range(n):
            c = a + (i + .5 + r.normal(0, .2)) / n * (b - a); L = r.uniform(.62, .98); c_ = c + r.normal(0, cv) * t ** 2; w = wd * r.uniform(.8, 1.15) * np.clip((L - t) / L, 0, 1) ** .55; tn = r.uniform(.6, 1.5)
            for y in range(h):
                if w[y] < .2: continue
                p, q = max(int(c_[y] - w[y] - 1), a), min(int(c_[y] + w[y] + 2), b)
                if q <= p: continue
                cov = np.clip(w[y] - np.abs(xs[p:q] - c_[y]) + .5, 0, 1); k = cov > AL[h + y, p:q]; AL[h + y, p:q] = np.maximum(AL[h + y, p:q], cov); C[h + y, p:q][k] = np.clip((lin(brow) if a > m0 else lin('0c0705')) * tn, .002, 1)
    return C, AL
def card(g, p, dr, nn, L, w, a, W, side=.05, v=(.99, .52), lift=.0006, curl=0., root=.0001):
    """petite carte de poils : racine dans la peau, pointe soulevée."""
    s = np.cross(dr, nn); s /= np.linalg.norm(s) + 1e-9; P = []; U = []
    for i, t in enumerate((0, .45, 1.)): c = p + dr * L * t + nn * (root + lift * np.sin(t * 2.2)) + s * curl * L * t * t; ww = w * (1 - .25 * t); P.append([c - s * ww, c + s * ww]); vv = v[0] + (v[1] - v[0]) * t; U.append([(a, vv), (a + side, vv)])
    g.grid(P, U, 'hair', W, out=[nn] * 3)
def brows(h, g, eye, dens=1., thick=1., seed=1, fem=False):
    """sourcils poil par poil : la tête pousse vers le haut, la queue se couche vers la tempe."""
    r = np.random.default_rng(seed); ex, ey, ez, er = eye; W = h.bone(('head', 1)); n = int(52 * dens)
    for sg in (-1, 1):
        for i in range(n * 2):
            u = ((i % n) + r.random()) / n; s = r.uniform(-1, 1); x = ex * .46 + u * ex * 1.18; z = brow_z(u, ez, er) + s * brow_w(u) * .62 * thick; q = h.bvh.ray_cast(Vector((sg * x, ey - .06, z)), Vector((0, 1, 0)))
            if q[0] is None or r.random() > np.interp(u, [0, .12, .7, 1], [.45, 1, 1, .6]): continue
            p, nn = np.array(q[0]), np.array(q[1]); lean = np.interp(u, [0, .2, .5, 1], [.15, .75, 1.20, 1.55]) + s * .30 * u + r.normal(0, .10); dr = np.array([sg * np.sin(lean), .20 * u, np.cos(lean)]); dr -= nn * (dr @ nn); dr /= np.linalg.norm(dr)
            card(g, p - dr * .0012, dr, nn, r.uniform(.0050, .0074) * (1 - .20 * u) * (.9 if fem else 1), .00034, .912 + r.random() * .066, W, .012, lift=.0004, curl=r.normal(0, .10) + sg * .05)
def lashes(h, g):
    """cils du haut, fins et relevés, et quelques cils du bas."""
    n0 = len(g.U); HD.lashes(h, g)
    for i in range(n0, len(g.U)): u = g.U[i]; k = (u[:, 0] - .806) / .186; u[:, 0] = .806 + .089 * (1 - np.abs(1 - 2 * np.clip(k, 0, 1)))
def rim(h, g):
    """bord humide de la paupière du bas : fine lame entre la peau et l'oeil."""
    out = []
    for k in 'lr':
        c, r0 = h.eye[k]; W = h.bone(('head', 1)); P = np.concatenate([h.V[np.nonzero(h.G.get(f'helper-{k}-eyelashes-{q}', np.zeros(1)) > 0)[0]] for q in (1, 2)]); P = P[P[:, 2] < c[2] - .0005]
        if len(P) < 6: continue
        d = np.linalg.norm(P - c, axis=1); X = np.linspace(P[:, 0].min(), P[:, 0].max(), 13); R = []
        for t in X: j = np.argsort(np.abs(P[:, 0] - t))[:5]; R.append(P[j[np.argmin(d[j])]])
        R = np.array(R)
        for _ in range(2): R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
        u = R + [0, 0, .0010] - c; I = c + u / np.linalg.norm(u, axis=1, keepdims=True) * r0 * 1.004; M = (R + I) / 2 + [0, -.0001, .0002]; a = np.linspace(-1, 1, 13); U = [np.stack([.5 + .3 * a, np.full(13, .2915)], 1)] * 3
        n0 = g.n; g.grid([R, M, I], U, 'eye', W, out=[np.array([0, -.6, .8])] * 3); out.append((n0, g.n))
    return out
# ---------- yeux, dents ----------
def eye_map(N=512, iris='1f110b', age=0., seed=0):
    C = HD.eye_map(N, iris, age); v, u = np.meshgrid((np.arange(N) + .5) / N, (np.arange(N) + .5) / N, indexing='ij'); X, Y = (u - .5) / .32, (v - .66) / .32; d = np.hypot(X, Y); up = v > .30; out = sstep(.44, .52, d); f = 1 - out * .36 - .52 * sstep(-.05, .40, Y) * (.45 + .55 * out) - .18 * out * sstep(-.18, -.45, Y); C[up] = (C * np.clip(f, .15, 1)[..., None])[up]; cn = sstep(.60, .86, np.abs(X)) * up; C = mix(C, lin('8a4438'), cn * .70 * (d < 1.4)); 
    w_ = (v > .275) & (v < .305); C[w_] = lin('6b3229')                                 # bord humide de la paupière
    # dents : une seule matière, ivoire usé, gencive au-dessus
    b = v < .16; tv = v / .16; n = band(N, N, 6, 60, seed + 3, (1, .3)); tooth = lin('b9a684') * (1.0 - .22 * sstep(.45, .02, tv) + .05 * n)[..., None]; tooth = mix(tooth, lin('8f6f45'), sstep(.45, .74, tv) * .55); C[b] = mix(tooth, lin('6a2a26') * (1 + .12 * n)[..., None], sstep(.80, .84, tv))[b]; C[up] *= (1 - .34 * sstep(.42, .60, d) * (1 - .3 * sstep(-.1, .3, Y)))[up][..., None]; return C.astype(np.float32)
def teeth(h, g, mouth):
    """deux arcades de dents séparées, gencive et langue ; tranches (début, fin, part de mâchoire)."""
    mx, mz, my = mouth; W = h.bone(('head', 1)); out = []; cy = my + .047; wid = (1., .82, .92, .86, .86); 
    for up in (1, 0):
        n0 = g.n; k = np.array(wid) * (1 if up else .80); s_ = 0; rx, ry = mx * (.75 if up else .70), .0275 * (1 if up else .95); z0, z1 = (.0078, .0002) if up else (-.0098, -.0036); tot = k.sum()
        for sg in (-1, 1):
            s_ = 0
            for i, w in enumerate(k):
                a0, a1 = s_ / tot * 1.22, (s_ + w) / tot * 1.22; s_ += w; am = np.linspace(a0 + .008, a1 - .008, 5); P = []; U = []; O = []; ln = (1.0, .90, 1.0, .88, .85)[i]
                for j, t in enumerate((0, .35, .8, 1.)):                                # t : gencive -> bord libre
                    x = np.linspace(-1, 1, 5); nar = np.interp(t, [0, .5, 1], [.80, 1., .94]); aa = (am - am.mean()) * nar + am.mean(); bulge = .0009 * (1 - x ** 2) * (1 if t < 1 else .3) + .0006 * np.sin(t * 2.2) - (.0007 if t == 1 else 0); zz = z0 + (z1 - z0) * t * ln + (.0006 if up else -.0006) * (x ** 2) * (t == 1); P.append(np.stack([sg * np.sin(aa) * (rx + bulge), cy - np.cos(aa) * (ry + bulge), mz + zz], 1)); U.append(np.stack([np.full(5, (i + .5 + 5 * up) / 12) + x * .03, np.full(5, .118 - .112 * t)], 1)); O.append(np.stack([sg * np.sin(aa), -np.cos(aa), aa * 0], 1))
                g.grid(P, U, 'eye', W, out=np.stack(O))
        a = np.linspace(-1.25, 1.25, 17); D = np.stack([np.sin(a), -np.cos(a), a * 0], 1); g.grid([[np.array([np.sin(t) * (rx + b), cy - np.cos(t) * (ry + b), mz + z]) for t in a] for z, b in (((.0125, .0016), (.0076, .0010), (.0058 , -.0006)) if up else ((-.0140, .0012), (-.0092, .0008), (-.0078, -.0006)))], [np.stack([np.linspace(.05, .95, 17), np.full(17, .15)], 1)] * 3, 'eye', W, out=np.stack([D] * 3)); out.append((n0, g.n, 0. if up else 1.))
    P = []; U = []
    for i, y in enumerate(np.linspace(-.021, .012, 6)): x = np.linspace(-1, 1, 7); P.append(np.stack([x * mx * .55 * (1 - .3 * (i == 0)), np.full(7, cy + y), mz - .0100 + .004 * (1 - x ** 2) - .0012 * np.exp(-(x / .15) ** 2) - .004 * (i == 0)], 1)); U.append(np.stack([x * .5 + .5, np.full(7, .18 + i * .015)], 1))
    n0 = g.n; g.grid(P, U, 'eye', W, out=[np.array([0, 0, 1.])] * 6); out.append((n0, g.n, .85)); return out
# ---------- naissance des cheveux ----------
def hairline_cards(H, n=300, L=.20, baby=150, seed=5):
    """racines une à une, chaque mèche file de la lisière à l'attache et s'affine : pas de bout coupé au milieu du crâne."""
    r = np.random.default_rng(seed); g = H.g; g.sw = None; F = np.array((0, .05, .16, .36, .60, .82, 1.))
    for i in range(n):
        p = (i + r.random()) / n * 2 * np.pi; x1 = 1.0 + r.normal(.000, .017); l = (x1 - .03) * (1. if i % 3 else r.uniform(.55, .9)); dp = r.normal(0, .034); q = []; nr = []; hi = r.uniform(.0004, .0052); w0 = r.random() * 6
        for j, f in enumerate(F): x = x1 - l * f; pp = p + dp * f + .010 * np.sin(f * 5 + w0) * f; t = .05 + (H.tmax(pp) - .05) * x; d = H.dir(pp, t); q.append(H.hit(pp, t) + d * (-.0003 if j == 0 else H.lift(pp, min(x, 1)) + .0010 + hi * np.sin(np.pi * min(f + .15, 1)) - (.0035 if j == 6 else 0))); nr.append(d)
        H.ribbon(q, nr, r.uniform(.0035, .0080) * np.interp(F, [0, .06, .16, .6, 1], [.10, .45, 1., .9, .45]), (1, 2, 2, 1)[i % 4], v0=r.uniform(.51, .55), v1=.96, roll=r.normal(0, .28) * np.sin(np.pi * F))
    fy = H.f['ey']; ea = H.f['eay']
    for i in range(baby):
        p = r.random() * 2 * np.pi; o = H.hit(p, H.tmax(p)); sideb = ea - .046 < o[1] < ea - .010
        nape = o[1] > ea; x = 1.0 + (r.normal(-.004, .004) if nape or sideb else r.normal(.004, .013)); t = .05 + (H.tmax(p) - .05) * x; d = H.dir(p, t); o = H.hit(p, t)
        if abs(H.hl(o[None])[0]) > .014: continue
        v = H.dir(p + r.normal(0, .16), t - .15) - d; v /= np.linalg.norm(v) + 1e-9; nn = np.array(H.bv.find_nearest(Vector(o))[1]); nn = nn if nn @ d > 0 else -nn; v -= nn * (v @ nn); v /= np.linalg.norm(v); card(g, o, v, nn, r.uniform(.008, .019), .00030, .912 + r.random() * .066, H.hw, .012, lift=.0011, curl=r.normal(0, .22))
# ---------- peinture au doigt ----------
def finger(s, pts, w, key, end=.55, mask=1.):
    """trait d'un doigt trempé : bout rond et chargé, puis la peau reparaît en filets."""
    P = s.P; X, Y, Z = P.T; pts = np.asarray(pts, float); best = np.full(len(P), 9., np.float32); T_ = np.zeros(len(P), np.float32); S = np.zeros(len(P), np.float32); Ls = np.linalg.norm(np.diff(pts, axis=0), axis=1); tot = Ls.sum(); acc = 0
    for a, b, L in zip(pts[:-1], pts[1:], Ls):
        v = (b - a) / L; t = np.clip((X - a[0]) * v[0] + (Z - a[1]) * v[1], 0, L); dx, dz = X - a[0] - t * v[0], Z - a[1] - t * v[1]; d = np.hypot(dx, dz); k = d < best; best = np.where(k, d, best); T_ = np.where(k, (acc + t) / tot, T_); S = np.where(k, dx * -v[1] + dz * v[0], S); acc += L
    n1 = fbm(P, 130, 2, key) - .5; n2 = fbm(P, 420, 2, key + 1) - .5; hw = w * (1.02 - .30 * T_) * (1 + .55 * (vnoise(P, 95, key + 5) - .5)); e = sstep(.0009, -.0007, best - hw + n1 * w * .55 + n2 * .0012); streak = vnoise(np.stack([S * 1500, T_ * 5, S * 0 + key], 1), 1, key + 2); dry = sstep(end, 1.02, T_); cov = e * sstep(dry * .95 - .10, dry * .95 + .12, streak * .75 + .25 * vnoise(P, 520, key + 3)); body = .80 + .25 * (streak - .5) + .20 * sstep(.55, .95, best / np.maximum(hw, 1e-5)) - .25 * dry; return np.clip(cov * body * mask, 0, 1)
