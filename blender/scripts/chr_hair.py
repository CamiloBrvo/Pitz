"""Cheveux : calotte peignée, mèches à bord transparent, queue de cheval ou chignon, franges coupées net."""
from chr_lib import *
import chr_tex as T
from chr_tex import mix
def frame(h):
    ea = h.V[:NB][h.G['ears'][:NB] > .5]; k = 'l'; e, r = h.eye['l']; return dict(ey=e[1], ez=e[2], ex=e[0], r=r, eay=ea[:, 1].mean(), eat=ea[:, 2].max(), eab=ea[:, 2].min(), eax=np.abs(ea[:, 0]).max(), ears=ea)
def hairline(h, high=0.):
    f = frame(h); ys = [f['ey'] - .05, f['ey'] - .02, f['ey'] + .018, f['eay'] - .034, f['eay'] - .020, f['eay'] + .004, f['eay'] + .022, f['eay'] + .034, f['eay'] + .055, f['eay'] + .11]
    zs = [.064 + high, .062 + high, .052 + high, .030, .014, f['eat'] - f['ez'] + .006, -.004, -.030, -.055, -.062]
    def fn(V): V = np.asarray(V); return np.where(V[:, 2] > f['ez'] - .09, V[:, 2] - f['ez'] - np.interp(V[:, 1], ys, zs), -.05)
    return fn
def hair_maps(N=1024, tone='0e0a08', seed=0, grey=0.):
    """bas : nappe opaque (v=0 bord effiloché) ; haut : 5 colonnes de mèches (racine v=1, pointe v=.5)."""
    h = N // 2; a = T.band(h, N, 60, 420, seed, (1, 30)); b = T.band(h, N, 12, 60, seed + 1, (1, 14)); c = T.band(h, N, 3, 14, seed + 2, (1, 6)); H = np.concatenate([a * .5 + b * .8 + c * .35] * 2, 0); H = H + np.concatenate([T.band(h, N, 200, 500, seed + 3, (1, 40))] * 2, 0) * .35
    base = lin(tone); C = base * (1 + .42 * H[..., None]); C = mix(C, lin('2a1b12'), np.clip(H * .4 - .45, 0, .45)); C = np.clip(C, .002, 1)
    if grey: q = np.concatenate([T.band(h, N, 150, 480, seed + 21, (1, 60)) * .6 + T.band(h, N, 8, 40, seed + 22, (1, 10)) * .6] * 2, 0); C = mix(C, lin('9a948a') * (1 + .15 * H[..., None]), np.clip((q + .2) * 1.1, 0, 1) * grey)     # fils blancs par paquets
    v = (np.arange(N) + .5) / N; u = v.copy(); U, V_ = np.meshgrid(u, v); al = np.ones((N, N), np.float32); st = np.concatenate([T.band(h, N, 90, 300, seed + 7, (1, 60))] * 2, 0) * .28 + .5
    lo = V_ < .5; al = np.where(lo, (st < sstep(.0, .075, V_) * 1.5 - .12).astype(np.float32), al)
    cx = (U * 5) % 1; ci = (U * 5).astype(int); t = (1 - V_) * 2                                                          # t 0 racine, 1 pointe
    edge = np.minimum(cx, 1 - cx) * 2; dens = np.clip(edge * 3.2, 0, 1)
    tip = np.where(ci < 3, sstep(1.0, .74, t + .16 * (1 - edge)), np.where(ci == 3, (t < .965).astype(float), 1.)); d = dens * tip; d = np.where((d < .46) & (t > .45) & (ci < 3), 0, d)      # pas de points isolés à la pointe
    lash = sstep(1., .1, t) * 1.0; d = np.where(ci == 4, lash * np.clip(edge * 6, 0, 1), d)
    st2 = np.where(ci == 4, (np.sin(U * 5 * 2 * np.pi * 26 + (1 - V_) * 6) * .5 + .5), st); al = np.where(lo, al, (st2 < d * 1.35 - .12).astype(np.float32)); al = np.clip(T.blur(al, .6) * 1.15, 0, 1); al[(U * 5 % 1 < .02) & ~lo] = 0
    nm = T.normal_from(H * .00016, 1900, 260); O = np.stack([.68 - np.clip(-H * .22, 0, .45), np.clip(.62 - H * .06, .45, .8), H * 0], -1); return C, nm, O, al
class Hair:
    nape = ()                                                                       # os ajoutés au crâne pour que les mèches trouvent la nuque
    def __init__(s, h, geo, hl, tie, thick=.012, seed=1):
        """tie : direction (y, z) du point d'attache depuis le centre du crâne."""
        s.h, s.g, s.hl = h, geo, hl; s.f = f = frame(h); s.c = np.array([0, f['eay'] - .012, f['ez'] + .028]); s.a = np.array([0, *tie], float); s.a /= np.linalg.norm(s.a); s.rg = np.random.default_rng(seed); s.th = thick
        hw = h.w('head', *s.nape) > .5; ear = h.G['ears'][:NB] > .3; k = hw[h.tri].all(1) & ~ear[h.tri].any(1); s.bv = BVHTree.FromPolygons(h.V[:NB].tolist(), h.tri[k].tolist()); s.e1 = np.array([1., 0, 0]); s.e2 = np.cross(s.a, s.e1); s.hw = h.bone(('head', 1))
        s.n = 48; ph = np.arange(s.n) / s.n * 2 * np.pi; s.tm = np.zeros(s.n)
        for i, p in enumerate(ph):
            t = np.radians(np.arange(4, 172, 2.)); q = np.array([s.hit(p, x) for x in t]); o = s.hl(q) < 0; s.tm[i] = t[o.argmax()] if o.any() else t[-1]
        k = np.array([1, 2, 3, 2, 1]) / 9.; s.tm = sum(w * np.roll(s.tm, i - 2) for i, w in enumerate(k))
    def dir(s, p, t): return s.a * np.cos(t) + (s.e1 * np.cos(p) + s.e2 * np.sin(p)) * np.sin(t)
    def hit(s, p, t, far=.4):
        d = s.dir(p, t); q = s.bv.ray_cast(Vector(s.c + d * far), Vector(-d)); return np.array(q[0]) if q[0] else s.c + d * .09
    def tmax(s, p): return np.interp(p % (2 * np.pi), np.arange(s.n + 1) / s.n * 2 * np.pi, np.append(s.tm, s.tm[0]))
    def lift(s, p, x):
        """épaisseur au-dessus du crâne ; x 0 attache, 1 lisière."""
        cl = np.sin(p * 11 + 1.3 * np.sin(p * 3)) * .0017 + np.sin(p * 23 + 2 * np.sin(p * 5)) * .0011; return .0004 + s.th * sstep(1.0, .55, x) * (1 + .15 * np.sin(p * 2)) + cl * sstep(1, .75, x)
    def cap(s, nu=60, nv=10):
        P = np.zeros((nv, nu, 3)); U = np.zeros((nv, nu + 1, 2)); xs = np.linspace(0, 1, nv) ** .9
        for i, x in enumerate(xs):
            for j in range(nu + 1):
                p = j / nu * 2 * np.pi; U[i, j] = (j / nu, .5 - .492 * x)
                if j < nu: t = .06 + (s.tmax(p) - .06 + .02) * x; P[i, j] = s.hit(p, t) + s.dir(p, t) * s.lift(p, x)
        s.g.grid(P, U, 'hair', s.hw, closed=True, flip=False)
    def ribbon(s, pts, nrm, wd, col, W=None, v0=.995, v1=.505, taper=.0, roll=None):
        """mèche plate : pts (n,3), nrm (n,3), largeur wd."""
        pts = np.asarray(pts, float); nrm = np.asarray(nrm, float); n = len(pts); tg = np.gradient(pts, axis=0); sd = np.cross(tg, nrm); sd /= np.linalg.norm(sd, axis=1, keepdims=True) + 1e-9; t = np.linspace(0, 1, n); w = wd * (1 - taper * t) * .5
        if roll is not None: r_ = np.clip(roll, -.6, .6)[:, None]; sd = sd * np.cos(r_) + nrm * np.sin(r_)
        P = np.stack([pts - sd * w[:, None], pts + sd * w[:, None]], 1)
        U = np.zeros((n, 2, 2)); U[:, 0, 0] = col / 5 + .008; U[:, 1, 0] = (col + 1) / 5 - .008; U[:, :, 1] = (v0 + (v1 - v0) * t)[:, None]; s.g.grid(P, U, 'hair', s.hw if W is None else np.repeat(W[:, None], 2, 1), flip=True, out=nrm)
    def strands(s, n=26, wd=.026, rise=.0045, seg=6):
        for i in range(n):
            p = (i + s.rg.random() * .8) / n * 2 * np.pi; x1 = .90 + s.rg.random() * .07; x0 = .03; xs = np.linspace(x1, x0, seg); dp = (s.rg.random() - .5) * .16; pts = []; nr = []
            for x in xs: q = p + dp * (x - .5); t = .06 + (s.tmax(q) - .06) * x; d = s.dir(q, t); pts.append(s.hit(q, t) + d * (s.lift(q, x) + .0010 + rise * np.sin(np.pi * np.clip((x1 - x) / (x1 - x0), 0, 1)) * (.5 + s.rg.random() * .7))); nr.append(d)
            s.ribbon(pts, nr, wd * (.8 + s.rg.random() * .5) * np.sin(max(s.tmax(p) * .6, .6)), int(s.rg.integers(0, 3)), v0=.52, v1=.99)
    def root(s): d = s.a; return s.hit(0, .001) + d * s.th * .6, d
    def tie(s, r=.016, L=.034, mat='gear', rect=(0, 0, 1, 1), turns=9):
        o, d = s.root(); e1 = np.array([1., 0, 0]); e2 = np.cross(d, e1); m = 12; P = []; U = []; prof = [(0, r * 1.25), (.10, r * 1.32), (.35, r), (.6, r * .97), (.85, r * 1.05), (1, r * .9)]
        for t, q in prof: P.append([o + d * (L * t - .004) + (e1 * np.cos(a) + e2 * np.sin(a)) * q for a in np.arange(m) / m * 2 * np.pi]); U.append([(rect[0] + rect[2] * j / m, rect[1] + rect[3] * t) for j in range(m + 1)])
        s.g.grid(P, U, mat, s.hw, closed=True); return o + d * (L - .006), d
    def tube(s, path, rad, flat=.8, sides=10, W=None, bump=.12, v0=.5, v1=.03, ref=(1., 0, 0)):
        path = np.asarray(path, float); n = len(path); tg = np.gradient(path, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); P = []; U = []; ph = np.arange(sides) / sides * 2 * np.pi
        for i in range(n):
            e1 = np.array(ref, float); e1 -= tg[i] * (e1 @ tg[i]); e1 /= np.linalg.norm(e1); e2 = np.cross(tg[i], e1); r = rad[i] * (1 + bump * np.sin(ph * 3 + i * .5) + bump * .6 * np.sin(ph * 5 + i * .31)); P.append(path[i] + np.outer(np.cos(ph) * r, e1) + np.outer(np.sin(ph) * r * flat, e2)); U.append([(j / sides * .5, v0 + (v1 - v0) * i / (n - 1)) for j in range(sides + 1)])
        s.g.grid(P, U, 'hair', np.repeat((np.tile(s.hw, (n, 1)) if W is None else W)[:, None], sides, 1), closed=True)
    def tail_w(s, t, k=.6): return np.array([s.h.bone(('head', 1 - k * sstep(.15, .9, x)), ('spine_03', k * sstep(.15, .9, x))) for x in t])
    def pony(s, o, d, L=.30, r=.026, n=13, cards=13, out=.05):
        """queue : part dans l'axe d'attache puis retombe."""
        t = np.linspace(0, 1, n); p = [np.array(o)]; v = np.array(d, float)
        for i in range(1, n): v = v * .52 + np.array([0, .10, -1.]) * .48; v = v / np.linalg.norm(v); p.append(p[-1] + v * L / (n - 1))
        p = np.array(p); W = s.tail_w(t); rad = r * np.interp(t, [0, .12, .4, .75, 1], [.55, .85, 1, .72, .12]); rad[-3:] = r * np.array([.42, .16, .01]); s.tube(p[:-1], np.append(rad[:-2], .001), .72, 10, W[:-1], v1=.03); tg = np.gradient(p, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True)
        for i in range(cards):
            a = i / cards * 2 * np.pi + s.rg.random() * .4; k = .86 + s.rg.random() * .30; q = []; nr = []; ww = s.rg.random(3) * 6
            for j in range(0, n, 2):
                x = min(j * k, n - 1); x0 = int(min(x, n - 2)); c = p[x0] + (p[x0 + 1] - p[x0]) * (j * k - x0); e1 = np.array([1., 0, 0]); e2 = np.cross(tg[j], e1); rr = np.interp(t[j], [0, .12, .4, .75, 1], [.55, .9, 1.06, 1.0, .75]) * r + .0025; m = e1 * np.cos(a) + e2 * np.sin(a) * .74; q.append(c + m * rr + e1 * .005 * np.sin(j * .5 + ww[0]) * t[j]); nr.append(m)
            s.ribbon(q, nr, .028 + s.rg.random() * .012, int(s.rg.integers(0, 3)), W=W[::2])
        return p
    def bound(s, o, d, L=.34, r=.026, ties=(.28, .52, .74), rect=(0, 0, 1, 1), n=25, back=.10):
        """longue queue ligaturée : renflements entre des liens de coton."""
        t = np.linspace(0, 1, n); p = [np.array(o)]; v = np.array(d, float)
        for i in range(1, n): v = v * .72 + np.array([0, back, -1.]) * .28; v /= np.linalg.norm(v); p.append(p[-1] + v * L / (n - 1))
        p = np.array(p); W = s.tail_w(t); kn = (0., *ties, 1.); rad = np.zeros(n)
        for a, b in zip(kn[:-1], kn[1:]): m = (t >= a) & (t <= b); q = (t[m] - a) / (b - a); rad[m] = r * (1 - .28 * a) * (.52 + .52 * np.sin(np.pi * q) ** .7 if b < 1 else np.interp(q, [0, .25, .7, 1], [.52, .92, .62, .02]))
        s.tube(p, rad, .84, 10, W, bump=.09); tg = np.gradient(p, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); e1 = np.array([1., 0, 0])
        for x in ties:
            i = int(round(x * (n - 1))); e2 = np.cross(tg[i], e1); a = np.arange(10) / 10 * 2 * np.pi; P = []; U = []
            for u, q in ((-.009, .80), (-.008, 1.02), (0, 1.12), (.008, 1.02), (.009, .80)): P.append([p[i] + tg[i] * u + (e1 * np.cos(b) + e2 * np.sin(b) * .86) * (rad[i] + .0028) * q for b in a]); U.append([(rect[0] + rect[2] * j / 10, rect[1] + rect[3] * (.5 + u * 45)) for j in range(11)])
            s.g.grid(P, U, 'gear', W[i], closed=True)
        for (a, b), c in ((ab, c) for ab in zip(kn[:-1], kn[1:]) for c in range(7)):
            f = c / 7 * 2 * np.pi + s.rg.random() * .3; q = []; nr = []; end = b == 1.
            for y in np.linspace(.03, 1.12 if end else .97, 5):
                x = min(a + (b - a) * y, 1.); g_ = np.array([np.interp(x, t, p[:, j]) for j in range(3)]) + (tg[-1] * L * max(a + (b - a) * y - 1, 0)); i = min(int(x * (n - 1)), n - 1); m = e1 * np.cos(f) + np.cross(tg[i], e1) * np.sin(f) * .84; q.append(g_ + m * ((np.interp(x, t, rad) if not end else r * .5 * (1.1 - .5 * y)) + .0018)); nr.append(m)
            s.ribbon(q, nr, .021, c % 3, W=np.array([s.tail_w([min(a + (b - a) * y, 1.)])[0] for y in np.linspace(.03, 1, 5)]))
        return p
    def bun(s, o, d, R=.034, r=.019):
        """cheveux repliés en boucle au-dessus du lien, pointes libres."""
        u = np.asarray(d, float) + [0, .25, 0]; u /= np.linalg.norm(u); w = np.cross(u, [1., 0, 0]); w *= np.sign(w[1]) or 1; L = R * 2.5; t = np.linspace(0, 1, 9); path = o + np.outer(t * L, u) + np.outer(np.sin(t * np.pi) * .008, w)
        s.tube(path, r * np.array([.72, 1.05, 1.32, 1.42, 1.40, 1.25, .95, .52, .02]), .82, 10, bump=.07, v0=.5, v1=.12)
        for i in range(11):                                                         # mèches repliées par-dessus
            a = i / 11 * np.pi * 2; m = np.cos(a) * np.array([1., 0, 0]) + np.sin(a) * w * .84; q = []; nr = []
            for x, k in ((.04, .80), (.25, 1.32), (.5, 1.52), (.75, 1.34), (.93, .82), (1.03, .18)): q.append(o + u * L * x + m * r * k + w * .008 * np.sin(x * np.pi)); nr.append(m + u * (x - .5) * 1.5)
            s.ribbon(q, nr, .021, i % 3, v0=.97, v1=.62)
        for i in range(8):
            a = i / 8 * 2 * np.pi; v = np.array([np.cos(a), 0, 0]) + w * np.sin(a) * .9 - u * .15; q = [o - u * .004]; n0 = u.copy()
            for j in range(3): v = v / np.linalg.norm(v); q.append(q[-1] + v * .013); v = v + np.array([0, .05, -.55])
            s.ribbon(q, [u, u, v * [1, 1, 0] + u * .5, v * [1, 1, 0]], .017, i % 3)
    def lock(s, sg, y, z, L, wd, off=.004, n=5, col=3, fwd=0., flat=False):
        """mèche coupée net qui pend devant l'oreille ou sur le front (départ sur le crâne)."""
        q = []; nr = []; raw = None
        for j in range(n):
            zz = z - L * j / (n - 1); o = Vector((sg * .25, y + fwd * j / (n - 1), zz)); c = s.bv.ray_cast(o, Vector((-sg, 0, 0)))[0]; x = c[0] if c else q[-1][0] if q else s.bv.find_nearest(Vector((sg * .07, y, zz)))[0][0]; p_ = raw if flat else q[-1][0] if q else None; x = sg * max(abs(x) if c or not flat else 0, abs(p_) - .004 if q else 0); raw = x; q.append(np.array([x + sg * (off + (.0004 if flat else .0015) * j), o[1], zz])); nr.append(np.array([sg, -.15, .1]))
        s.ribbon(q, nr, wd, col)
    def headband(s, dz=.058, wd=.026, tilt=.10, off=.026, nu=28, tail=True, front=.003):
        """bandeau de coton noué derrière."""
        from chr_gear import uv
        P = []; U = []; f = s.f; th = np.arange(nu) / nu * 2 * np.pi
        for i, (v, e) in enumerate(((0, -.006), (.03, .0), (.5, .0014), (.97, .0), (1, -.006))):
            q = []
            for a in th:
                d = np.array([np.sin(a), -np.cos(a), 0]); c0 = np.array([0, s.c[1], f['ez'] + dz]); y = 0.
                for _ in range(2): o = c0 + [0, 0, -tilt * d[1] * -.0 + tilt * (-.09 * d[1]) + wd * (v - .5)]; h = s.bv.ray_cast(Vector(o + d * .3), Vector(-d))[0]
                b = np.array(h) if h else o + d * .09; q.append(b + d * (e + front + (off - front) * float(sstep(.55, 1.25, min(a, 2 * np.pi - a)) * .72 + sstep(1.5, 2.6, min(a, 2 * np.pi - a)) * .28)))
            P.append(q); U.append(uv('headb', np.arange(nu + 1) / nu, np.full(nu + 1, .02 + .96 * v)))
        P = np.array(P); k = np.array([1, 2, 1]) / 4; P = sum(w * np.roll(P, i - 1, 1) for i, w in enumerate(k)); s.g.grid(P, U, 'gear', s.hw, closed=True)
        if tail:
            b = P[2, nu // 2]
            for sg in (-1, 1):
                q = np.array([b + [sg * .004, .004, 0], b + [sg * .012, .014, -.02], b + [sg * .016, .016, -.055], b + [sg * .02, .012, -.095 + sg * .008]]); w = .0095; Pq = np.stack([q - [w, 0, 0], q + [w, 0, 0]], 1); W = np.repeat(s.tail_w(np.linspace(0, .55, 4))[:, None], 2, 1); s.g.grid(Pq, uv('headb', np.stack([np.linspace(.02, .2, 4)] * 2, 1), np.array([[.02, .98]] * 4)), 'gear', W)
    def fringe(s, xs, z, L, wd=.02, col=3):
        for i, x in enumerate(xs):
            q = []; nr = []
            for j in range(5):
                zz = z - L * j / 4; o = Vector((x * (1 + .05 * j), -.4, zz)); c = s.bv.ray_cast(o, Vector((0, 1, 0)))[0]; y = c[1] if c else q[-1][1]; q.append(np.array([o[0], y - .0035 - .0012 * (i % 2) - .001 * np.sin(np.pi * j / 4), zz])); nr.append(np.array([x * 4, -1, .15]))
            s.ribbon(q, nr, wd, col)
def eyes(h, g, uv=(.915, .915), r=.062, mat='skin', ns=16, rings=(10, 20, 30, 40, 55, 72, 95)):
    for k in 'lr':
        c, R0 = h.eye[k]; R0 = R0 * .985; W = h.bone(('head', 1)); P = [[c + [0, -R0 * 1.045, 0]] * ns]; U = [[uv] * (ns + 1)]
        for a in rings:
            t = np.radians(a); b = R0 * (1 + .045 * sstep(32, 12, a)); q = np.arange(ns + 1) / ns * 2 * np.pi; P.append([c + b * np.array([np.cos(x) * np.sin(t), -np.cos(t), np.sin(x) * np.sin(t)]) for x in q[:ns]]); U.append([(uv[0] + r * np.cos(x) * min(np.sin(t), 1) * .99, uv[1] + r * np.sin(x) * np.sin(t) * .99) for x in q])
        g.grid(P, U, mat, W, closed=True, flip=False)
def lashes(h, g):
    """cils supérieurs : bande d'aide de MPFB, une rangée."""
    for k in 'lr':
        for q in (1, 2):
            n = f'helper-{k}-eyelashes-{q}'; ids = np.nonzero(h.G.get(n, np.zeros(1)) > 0)[0]
            F = [f for f in h.F if set(f) <= set(ids)]
            if not F: continue
            P = h.V[ids]; m = P[:, 2].mean() > h.eye[k][0][2]
            if not m: continue
            yy = P[:, 1]; ix = {v: i for i, v in enumerate(ids)}; cx = P[:, 0]; u = (cx - cx.min()) / (np.ptp(cx) + 1e-9); front = {}
            ed = {}
            for i in range(len(P)): j = np.argsort(np.hypot(cx - cx[i], 0))[1]; ed[i] = 1. if yy[i] < yy[j] else 0.
            g.add(P, [[ix[v] for v in f] for f in F], [[(.8 + .008 + u[ix[v]] * .184, (.99 - .45 * ed[ix[v]]) if m else (.80 - .27 * ed[ix[v]])) for v in f] for f in F], 'hair', h.bone(('head', 1)))
