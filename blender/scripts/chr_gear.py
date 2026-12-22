"""Équipement du joueur : ceinture rembourrée, peau de cerf, pagne, genouillère, bandes, ornements d'oreilles. Une planche 2K."""
from chr_lib import *
import chr_tex as T
from chr_tex import mix, band
G = 2048
# (x, y, largeur, hauteur) en pixels ; (largeur, hauteur) réelles en mètres
R = dict(belt=((0, 1404, 2048, 644), (1.20, .33)), hide=((0, 906, 1400, 490), (1.00, .30)), front=((1412, 906, 308, 490), (.19, .36)), back=((1732, 906, 308, 490), (.20, .34)), brief=((0, 512, 700, 386), (.95, .40)),
         knee=((712, 512, 500, 386), (.42, .19)), armL=((1224, 712, 380, 186), (.27, .13)), armR=((1224, 512, 380, 186), (.27, .13)), ankle=((1616, 712, 424, 186), (.30, .09)), rope=((0, 446, 1400, 56), (1.0, .040)), cord=((0, 380, 1400, 56), (1.0, .040)),
         tie=((1412, 380, 300, 120), (.10, .04)), headb=((0, 290, 1400, 80), (.56, .035)), ear=((1616, 512, 190, 186), (.05, .05)), wood=((0, 0, 1000, 280), (.6, .17)), leather=((1012, 0, 700, 280), (.42, .17)))
def uvr(k, pad=3): (x, y, w, h), _ = R[k]; return ((x + pad) / G, (y + pad) / G, (w - 2 * pad) / G, (h - 2 * pad) / G)
def uv(k, u, v): x, y, w, h = uvr(k); return np.stack([x + np.asarray(u) * w, y + np.asarray(v) * h], -1)

# ---------- matières 2D (mètres) ----------
def cotton(X, Y, sx, base, seed=0, thread=.0026, stain=1.):
    h, w = X.shape; wv = np.sin(X / thread * np.pi) * np.sin(Y / thread * np.pi); ox = band(h, w, 2, 60, seed, (6, 1)); oy = band(h, w, 2, 60, seed + 1, (1, 6)); sp = band(h, w, 2, 14, seed + 2)
    H = .00016 * wv + .00008 * (ox + oy); c = lin(base) * (1 + .055 * (ox + oy) + .05 * wv + .07 * sp)[..., None]; c = mix(c, lin('9a7a52'), np.clip(sp * .5 - .45, 0, .45) * stain); return c, H, np.full((h, w), .92, np.float32)
def leather(X, Y, sx, base, seed=0, wear=.5):
    h, w = X.shape; a = band(h, w, 6, 40, seed); b = band(h, w, 60, 260, seed + 1); g = band(h, w, 200, 700, seed + 2); cr = np.exp(-(np.abs(band(h, w, 14, 70, seed + 3, (1, 2))) / .06) ** 2); c = lin(base) * (1 + .16 * a + .07 * b)[..., None]; c = mix(c, lin('a9764a'), np.clip(a * .35 + b * .25 - .25, 0, .6) * wear); c = mix(c, c * .5, cr * .55)
    return c, .00010 * g + .00016 * b - .0004 * cr, np.clip(.60 - .07 * a + .08 * b, .4, .9)
def deer(X, Y, sx, seed=0, base='8a5630'):
    """peau de cerf : poils courts couchés, taches claires alignées."""
    h, w = X.shape; hr = band(h, w, 120, 600, seed, (1, 14)); a = band(h, w, 2, 12, seed + 1); c = lin(base) * (1 + .20 * hr + .16 * a)[..., None]; c = mix(c, lin('5a331c'), np.clip(a * .4, 0, .5)); r = np.random.default_rng(seed); m = np.zeros((h, w), np.float32)
    y = .02
    while y < Y.max():
        x = r.random() * .03
        while x < X.max(): cx, cy, rr = x + r.normal(0, .004), y + r.normal(0, .005), .0055 + r.random() * .004; d = np.hypot((X - cx) / 1., (Y - cy) / 1.25) + .0012 * hr; m = np.maximum(m, sstep(rr + .0015, rr - .0025, d)); x += .030 + r.random() * .022
        y += .030
    c = mix(c, lin('dcc29a') * (1 + .12 * hr)[..., None], m * .85); return c, .00022 * hr + .0001 * a, np.clip(.82 - .05 * hr, .6, .95)
def wood(X, Y, sx, base='7a4d2c', seed=0):
    h, w = X.shape; g = band(h, w, 30, 200, seed, (1, 22)); k = band(h, w, 5, 24, seed + 1, (1, 8)); c = lin(base) * (1 + .20 * g + .22 * k)[..., None]; return c, .00016 * g + .0002 * k, np.clip(.58 - .05 * g, .4, .8)
def rope(X, Y, sx, base='b08a54', seed=0, D=.014, pitch=.017):
    """toron : X le long, Y autour."""
    h, w = X.shape; ph = (X / pitch + Y / D * .9) % 1; s = np.abs(np.sin(ph * np.pi)); f = band(h, w, 80, 500, seed, (3, 3)); c = lin(base) * (.35 + .75 * s ** .6 + .10 * f)[..., None]; return c, .0016 * s ** .7 + .00012 * f, np.full((h, w), .88, np.float32)
def put(dst, src, m): m = np.clip(m, 0, 1); return tuple(mix(a, b, m) for a, b in zip(dst, src))
def raise_(M, h): return (M[0], M[1] + h, M[2])

def maps(st):
    """st : style (couleurs). -> couleur, normale, orm, teinte"""
    C = np.full((G, G, 3), .1, np.float32); Nm = np.full((G, G, 3), [.5, .5, 1], np.float32); Ro = np.full((G, G), .8, np.float32); Ti = np.zeros((G, G), np.float32); sd = st.get('seed', 0)
    def go(k, fn):
        (x, y, w, h), (Lw, Lh) = R[k]; X, Y = np.meshgrid((np.arange(w) + .5) / w * Lw, (np.arange(h) + .5) / h * Lh); sx = w / Lw; c, H, r, t = fn(X, Y, sx, Lw, Lh); n1 = band(h, w, 1.5, 9, sd + 90); n2 = band(h, w, 20, 160, sd + 91)
        du = np.clip(.10 + .16 * n1 + .10 * n2, 0, .55) * st.get('dust', .8); c = mix(c, lin('b2946c'), du); r = mix(r, .93, du)
        C[y:y + h, x:x + w] = c; Nm[y:y + h, x:x + w] = T.normal_from(H, sx, h / Lh); Ro[y:y + h, x:x + w] = r; Ti[y:y + h, x:x + w] = t * (1 - du * .8)
    ecru, red, lea, dk = st['ecru'], st['red'], st['leather'], st['dark']
    def belt(X, Y, sx, W, Hh):
        v = Y / Hh; u = X / W; M = leather(X, Y, sx, lea, sd + 1); t = np.zeros_like(X)
        # boudins du bas : cuir cousu
        for y0 in (.165,): s = np.abs((X / .011) % 1 - .5) * 2; d = np.abs(Y - y0 * Hh); M = put(M, raise_(rope(X, Y, sx, 'c9b087', 5, .003, .011), .0004), sstep(.0024, .0012, d) * sstep(.75, .6, s)); M = raise_(M, -.0009 * np.exp(-(d / .003) ** 2))
        M = put(M, deer(X, Y, sx, sd + 7), sstep(.004, .0, np.abs(((u + .25) % .5) - .25) * W - .115 + .004 * band(*X.shape, 6, 40, 77)) * sstep(.315, .305, v))
        # lattes de bois liées
        lat = .026; p = (X / lat) % 1; i = np.floor(X / lat); wd = wood(X + i * .37, Y, sx, st['wood'], sd + 2); tone = .8 + .4 * T._h(i.astype(int), i.astype(int) * 0, i.astype(int) * 0, 5); wd = (wd[0] * tone[..., None], wd[1] + .0032 * np.sqrt(np.clip(1 - (2 * p - 1) ** 2, 0, 1)), wd[2]); wd = (wd[0] * (.35 + .65 * sstep(0, .16, np.minimum(p, 1 - p)))[..., None], wd[1], wd[2]); mw = sstep(.322, .328, v) * sstep(.602, .596, v); M = put(M, wd, mw)
        for y0 in (.385, .54): d = (Y - y0 * Hh); ro = rope(X, d + .1, sx, 'b89a68', 6, .010, .013); on = sstep(.0056, .0046, np.abs(d)); M = put(M, raise_(ro, .003), on)
        # boudin de coton ligaturé
        co = cotton(X, Y, sx, ecru, sd + 3); q = (X / .062) % 1; pinch = np.exp(-((q - .5) / .09) ** 2); fold = np.sin((v - .73) * 60 + 3 * np.sin(q * 6.28)) * np.exp(-((q - .5) / .3) ** 2); co = (co[0] * (1 - .30 * pinch)[..., None], co[1] - .004 * pinch + .0007 * fold, co[2]); m = sstep(.605, .612, v) * sstep(.862, .856, v); M = put(M, co, m); bnd = m * sstep(.10, .085, np.abs(q - .5)) ; ro = rope(Y, X, sx, st['cordc'], 7, .008, .010); M = put(M, raise_(ro, .002), bnd)
        stripe = m * (sstep(.012, .010, np.abs(((q) % 1) - .02)) * 0); 
        # rebord : bande de tissu rouge torsadée
        rc = cotton(X, Y, sx, red, sd + 4); tw = ((X * .8 + Y * 1.6) / .034) % 1; rc = (rc[0] * (.55 + .45 * np.sin(tw * np.pi))[..., None], rc[1] + .003 * np.sin(tw * np.pi), rc[2]); m = sstep(.866, .872, v); M = put(M, rc, m); t = np.maximum(t, m)
        # sangles verticales de cuir sombre, noeud arrière et avant
        for uu, ww in ((.09, .012), (.18, .010), (.32, .010), (.41, .012), (.5, .017), (.59, .012), (.68, .010), (.82, .010), (.91, .012), (.0, .017), (1., .017)):
            d = np.abs(u - uu) * W + .0015 * band(*X.shape, 3, 20, 55); m = sstep(ww + .001, ww - .001, d) * sstep(.02, .04, v) * sstep(.90, .885, v); le = leather(X, Y, sx, dk, sd + 5, .35); M = put(M, (le[0], le[1] + M[1] * .3 + .0025, le[2]), m); e = np.exp(-((d - ww) / .0018) ** 2) * sstep(.02, .04, v) * sstep(.90, .885, v); M = (M[0] * (1 - .55 * e)[..., None], M[1], M[2]); s = sstep(.0014, .0007, np.abs(d - ww + .004)) * (np.abs((Y / .009) % 1 - .5) < .28) * sstep(.04, .06, v) * sstep(.88, .87, v); M = put(M, (np.broadcast_to(lin('cbb48c'), M[0].shape), M[1] + .0004, M[2]), s)
        for y0 in (.0, .318, .604, .864, 1.): e = np.exp(-((v - y0) * Hh / .006) ** 2); M = (M[0] * (1 - .55 * e)[..., None], M[1], M[2])
        return (*M, t)
    def hide(X, Y, sx, W, Hh):
        M = deer(X, Y, sx, sd + 11); e = np.minimum(np.minimum(X, W - X), Y); m = sstep(.020, .006, e + .004 * band(*X.shape, 6, 60, 12)); M = put(M, deer(X, Y, sx, 3, 'd6bd92'), m * .8); return (*M, X * 0)
    def flap(seed, W0):
        def f(X, Y, sx, W, Hh):
            M = cotton(X, Y, sx, ecru, sd + seed); e = np.minimum(X, W - X); b = np.maximum(sstep(.019, .0185, e), sstep(.052, .0515, Y)); ln_ = np.maximum(sstep(.0014, .0008, np.abs(e - .024)), sstep(.0014, .0008, np.abs(Y - .058)) * (e > .024)); rc = cotton(X, Y, sx, red, sd + seed + 3)
            zig = np.abs(((X - W / 2) / .024) % 1 - .5) * .024; z = sstep(.0016, .0008, np.abs(np.abs(Y - .029) - zig)) * (e > .022); b2 = np.clip(np.maximum(b, ln_) - z, 0, 1); dia = sstep(.0015, .0005, np.abs((X - W / 2 + .5 * .024) % .024 - .012) + np.abs(Y - .029) - .0035); M = put(M, rc, b2); fr = Y < .012; ph = np.abs((X / .0045) % 1 - .5); M = (M[0] * np.where(fr, .55 + ph * .9, 1)[..., None], M[1] + np.where(fr, ph * .001, 0), M[2])
            st_ = band(*X.shape, 1, 5, seed + 9, (1, .2)); M = (M[0] * (1 + .07 * st_)[..., None], M[1], M[2]); return (*M, b2)
        return f
    def brief(X, Y, sx, W, Hh): M = cotton(X, Y, sx, ecru, sd + 21); f = band(*X.shape, 4, 22, 22, (1, 2.5)); return (M[0] * (1 + .10 * f)[..., None], M[1] + .0012 * f, M[2], X * 0)
    def knee(X, Y, sx, W, Hh):
        v = Y / Hh; M = leather(X, Y, sx, st['knee'], sd + 31); q = (v - .12) / .76 * 4; g = np.exp(-((q - np.round(q)) * .19 * .19 / .0035 * 1.0) ** 2) * (np.abs(v - .5) < .40); M = (M[0] * (1 - .5 * g)[..., None], M[1] + .0025 * np.abs(np.sin(np.pi * np.clip(q, 0, 4))), M[2]); dd = np.abs((X / .02) % 1 - .5); s = g * (dd < .3); M = put(M, (np.broadcast_to(lin('cbb48c'), M[0].shape), M[1], M[2]), s * .9)
        for y0 in (.055, .945): ro = rope(X, Y, sx, 'b89a68', 8, .009, .011); M = put(M, raise_(ro, .002), np.abs(v - y0) < .055)
        return (*M, X * 0)
    def wrap(seed, tinted):
        def f(X, Y, sx, W, Hh):
            M = cotton(X, Y, sx, ecru, sd + seed); y = Y + X * .06 + .0012 * np.sin(X * 60 + seed); p = (y / .021) % 1; e = np.exp(-(np.minimum(p, 1 - p) / .07) ** 2); M = (M[0] * (1 - .5 * e)[..., None] * (1.06 - .14 * p)[..., None], M[1] + .0018 * p, M[2]); t = X * 0
            m = np.maximum(sstep(.0065, .006, np.abs(Y - .012)), sstep(.0065, .006, np.abs(Y - (Hh - .012)))); M = put(M, cotton(X, Y, sx, red, sd + seed + 1), m * tinted); return (*M, m * tinted)
        return f
    go('belt', belt); go('hide', hide); go('front', flap(41, 0)); go('back', flap(51, 0)); go('brief', brief); go('knee', knee); go('armL', wrap(61, 1)); go('armR', wrap(66, 1)); go('ankle', wrap(69, 1))
    go('rope', lambda X, Y, sx, W, Hh: (*rope(X, Y, sx, 'b6945f', 71, .020, .022), X * 0)); go('cord', lambda X, Y, sx, W, Hh: (*rope(X, Y, sx, ecru, 72, .020, .022), X * 0))
    def tie(X, Y, sx, W, Hh): M = cotton(X, Y, sx, ecru, 73); p = (Y / .0046) % 1; s = np.sin(p * np.pi); m = ((Y / Hh > .34) & (Y / Hh < .66)).astype(np.float32); M = put(M, cotton(X, Y, sx, red, 74), m); return (M[0] * (.4 + .6 * s)[..., None], M[1] + .0012 * s, M[2], m)
    go('tie', tie)
    def headb(X, Y, sx, W, Hh): M = cotton(X, Y, sx, ecru, 75); m = np.maximum(sstep(.0042, .0038, np.abs(Y - .009)), sstep(.0042, .0038, np.abs(Y - Hh + .009))); return (*put(M, cotton(X, Y, sx, red, 76), m), m)
    go('headb', headb); go('wood', lambda X, Y, sx, W, Hh: (*wood(Y, X, sx, st['wood'], 81), X * 0)); go('leather', lambda X, Y, sx, W, Hh: (*leather(X, Y, sx, dk, 82), X * 0))
    def ear(X, Y, sx, W, Hh):
        d = np.hypot(X - W / 2, Y - Hh / 2) / (W / 2); n = band(*X.shape, 3, 30, 83); c = lin(st['ear']) * (1 + .22 * n)[..., None]; c = mix(c, lin(st['ear2']), np.clip(n * .4 - .1, 0, .6)); c = mix(c, lin(st['earc']) * (1 + .1 * n)[..., None], sstep(.30, .27, d)); c = c * (1 - .5 * np.exp(-((d - .30) / .03) ** 2))[..., None]; return c, X * 0, np.full_like(X, .22), X * 0
    go('ear', ear)
    return C, Nm, Ro, Ti

# ---------- volumes ----------
def hull_r(P2, th):
    """rayon de l'enveloppe convexe des points 2D (centrés) dans les directions th."""
    a = np.linspace(0, 2 * np.pi, 180, endpoint=False); n = np.stack([np.cos(a), np.sin(a)], 1); s = (P2 @ n.T).max(0); d = np.asarray(th)[:, None] - a[None]; c = np.cos(d); return np.where(c > .05, s[None] / np.maximum(c, .05), 9).min(1)
class Body:
    def __init__(s, h, g, detail=1.):
        s.h, s.g = h, g; s.gc = Geo(h); V = h.V[:NB]; s.k = detail; tw = h.w('pelvis', 'spine_01', 'spine_02', 'spine_03') + h.side('thigh'); s.T = V[tw > .55]; s.cy = V[(tw > .9) & (np.abs(V[:, 2] - h.J['spine_01'][2]) < .03)][:, 1]; s.cy = (s.cy.max() + s.cy.min()) / 2; s.zp = h.J['pelvis'][2]
    def rad(s, z, th, tol=.010): """th mesuré depuis l'avant (-Y), vers sa gauche (+X)."""; p = s.T[np.abs(s.T[:, 2] - z) < tol][:, :2] - [0, s.cy]; return hull_r(np.stack([-p[:, 1], p[:, 0]], 1), th)
    def pt(s, r, th, z): return np.stack([np.sin(th) * r, s.cy - np.cos(th) * r, np.broadcast_to(z, np.shape(r))], -1)
    def pelvis_w(s, z, x, top): 
        return None
    def belt(s, z0=-.018, z1=.215, nu=60, th_=1.):
        h = s.h; prof = [(0, .010), (.02, .028), (.07, .047), (.16, .055), (.25, .048), (.305, .036), (.33, .038), (.46, .043), (.59, .038), (.615, .034), (.66, .046), (.73, .052), (.80, .046), (.855, .032), (.875, .032), (.92, .040), (.965, .034), (.99, .018), (1., -.002)]; th = np.arange(nu + 1) / nu * 2 * np.pi; P = []; U = []; W = []
        front = np.exp(-((np.minimum(th, 2 * np.pi - th)) / .75) ** 2); hip = np.exp(-((np.abs(np.sin(th)) - 1) / .22) ** 2)
        s.belt_r = {}
        def wf(v): k = float(sstep(.20, 1., v)); q = max(0., 2 * k - 1); return h.bone(('pelvis', 1 - k), ('spine_01', k - .55 * q), ('spine_02', .30 * q), ('spine_03', .25 * q))
        for v, d in prof:
            z = s.zp + z0 + (z1 - z0) * v + front * .030 * (1 - v) + .008 * np.sin(th) ** 2 * (v - .5); r = np.array([s.rad(zz, [t])[0] for zz, t in zip(z[:-1], th[:-1])]); r = (r + np.roll(r, 1) + np.roll(r, -1)) / 3; r = np.append(r, r[0]); dd = d * th_ * (1 + .22 * hip * (v < .62) - .12 * front) + .0014 * np.sin(th * 13 + v * 9); q = r + dd; P.append(s.pt(q, th, z)[:-1]); U.append(uv('belt', (th / (2 * np.pi) + .0), np.full(nu + 1, .006 + v * .988))); k = float(sstep(.25, 1., v)); w = wf(v); W.append([w] * nu); s.belt_r[v] = (q, z)
        s.g.grid(P, U, 'gear', np.array(W), closed=True); s.bW = wf; s.bz = lambda v, t: s.zp + z0 + (z1 - z0) * v + np.exp(-(min(t, 2 * np.pi - t) / .75) ** 2) * .030 * (1 - v)
    def belt_at(s, v, t, off=0.):
        ks = sorted(s.belt_r); a = max([k for k in ks if k <= v]); b = min([k for k in ks if k >= v]); f = 0 if a == b else (v - a) / (b - a); th = np.arange(len(s.belt_r[a][0])) / (len(s.belt_r[a][0]) - 1) * 2 * np.pi; t = t % (2 * np.pi); i = lambda k: (np.interp(t, th, s.belt_r[k][0]), np.interp(t, th, s.belt_r[k][1])); (r0, y0), (r1, y1) = i(a), i(b); return s.pt(np.array(r0 + (r1 - r0) * f + off), np.array(t), y0 + (y1 - y0) * f)
    def cord(s, *a, **k): g = s.g; s.g = s.gc; s.cord_(*a, **k); s.g = g
    def cord_(s, pts, r, W, k='rope', sides=5, closed=False, scale=1., cap=True):
        P = np.asarray(pts, float); n = len(P); tg = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9; L = np.append(0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))); r = np.broadcast_to(r, n); G_ = []; U = []; ref = np.array([.31, .52, .79]); a = np.arange(sides) / sides * 2 * np.pi
        e1 = np.cross(tg[0], ref)
        for i in range(n):
            e1 = e1 - tg[i] * (e1 @ tg[i]); e1 /= np.linalg.norm(e1); e2 = np.cross(tg[i], e1); G_.append(P[i] + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * r[i]); U.append(uv(k, np.full(sides + 1, min(L[i] * scale, .999)), np.arange(sides + 1) / sides))
        W = np.asarray(W, np.float32); W = np.tile(W, (n * sides, 1)) if W.ndim == 1 else np.repeat(W, sides, 0); s.g.grid(G_, U, 'gear', W, closed=True)
    def lacing(s):
        """laçage arrière et bouts de corde pendants : visibles pendant toute la partie."""
        pi = np.pi
        for v0, v1, a, b in ((.20, .46, -.13, .13), (.46, .73, -.13, .13), (.20, .46, .13, -.13), (.46, .73, .13, -.13)):
            t = np.linspace(0, 1, 6); s.cord([s.belt_at(v0 + (v1 - v0) * x, pi + a + (b - a) * x, .007 + .003 * np.sin(x * pi)) for x in t], .0048, np.array([s.bW(v0 + (v1 - v0) * x) for x in t]))
        for a in (-1, 1):
            p0 = s.belt_at(.20, pi + a * .05, .012); q = [p0 + [0, 0, .012], p0 + [a * .006, .012, 0], p0 + [a * .012, .012, -.05], p0 + [a * .016, .008, -.11], p0 + [a * .018, .006, -.165 + .02 * a]]; s.cord(q, [.005, .005, .0048, .0048, .0062], s.h.bone(('pelvis', 1)))
        c = s.belt_at(.20, pi, .010); s.cord([c + [.018 * np.cos(x), .004 * np.sin(2 * x), .012 * np.sin(x)] for x in np.linspace(0, 2 * pi, 9)], .0055, s.h.bone(('pelvis', 1)))
    def thighw(s, P, share, soft):
        x = P[:, 0]; l = sstep(-soft, soft, x); W = np.zeros((len(P), len(s.h.bn)), np.float32); b = s.h.bn.index; W[:, b('thigh_l')] = share * l; W[:, b('thigh_r')] = share * (1 - l); W[:, b('pelvis')] = 1 - share; return W
    def drape(s, P, W0, k, it=2):
        """mélange du pli calculé et des poids de la peau dessous, lissé dans les deux sens."""
        n, m = P.shape[:2]; W = s.h.near(P.reshape(-1, 3)).reshape(n, m, -1)
        for _ in range(it): W = np.pad(W, ((1, 1), (1, 1), (0, 0)), 'edge'); W = (W[1:-1, 1:-1] * 2 + W[:-2, 1:-1] + W[2:, 1:-1] + W[1:-1, :-2] + W[1:-1, 2:]) / 6
        return (W * k + W0.reshape(n, m, -1) * (1 - k)).reshape(n * m, -1)
    def hide(s, nu=40, nv=8, a0=.72, zb=(.225, .205), seed=0, th_=1.):
        """peau de cerf : hanches et fesses, ouverte devant."""
        th = np.linspace(a0, 2 * np.pi - a0, nu); r = np.random.default_rng(seed); q = np.minimum(th, 2 * np.pi - th); side = np.exp(-((q - 1.6) / .6) ** 2); L = zb[1] + (zb[0] - zb[1]) * side - .08 * np.exp(-((q - a0) / .22) ** 2) + r.normal(0, .0065, nu) * sstep(0, .25, q - a0); P = []; U = []; zt = s.zp + .012; prev = 0
        for i in range(nv):
            v = i / (nv - 1); z = zt + .012 * np.exp(-((q - a0) / .3) ** 2) - L * v; R0 = np.array([s.rad(max(zz, s.zp - .30), [t], .014)[0] for zz, t in zip(z, th)]); R0 = np.convolve(np.pad(R0, 2, 'edge'), np.ones(5) / 5, 'valid'); fold = (.0015 + .0075 * v) * np.sin(th * 9 + .8 * np.sin(th * 3)); R1 = np.maximum(R0 + .010 + .008 * v + fold, prev - .004 if i else 0); prev = R1; P.append(s.pt(R1, th, z)); U.append(uv('hide', np.linspace(.004, .996, nu), np.full(nu, 1 - v * .992 - .004)))
        P = np.array(P); f = P.reshape(-1, 3); sh = .88 * sstep(.0, .17, zt - f[:, 2]); s.g.grid(P, U, 'gear', s.drape(P, s.thighw(f, sh, .07), .75), flip=True)
    def flap(s, k, back, L, w, nu=7, nv=9, off=.028, seed=0):
        """pan du pagne, retenu sous la ceinture."""
        P = []; U = []; zt = s.zp + (.0 if back else .025); a = np.pi if back else 0.; prev = None
        for i in range(nv):
            v = i / (nv - 1); z = zt - L * v; x = np.linspace(-.5, .5, nu) * w * (.86 + .14 * v); ths = np.arctan2(x, .12) if not back else np.pi - np.arctan2(x, .12); zc = max(z, s.zp - .33); y = np.array([s.rad(zc, [t], .014)[0] * np.cos(t) for t in ths]); y = np.abs(y); y = y * .5 + y.max() * .5 + off + .010 * v + (.002 + .006 * v) * np.sin(x / w * 13 + seed + v * 1.2)
            if prev is not None: y = np.maximum(y, prev - .010)
            prev = y; P.append(np.stack([x, s.cy + (y if back else -y), np.full(nu, z) - .006 * v * np.cos(x / w * 7 + seed)], 1)); u = np.linspace(.004, .996, nu); U.append(uv(k, u if back else u, np.full(nu, 1 - v * .992 - .004)))
        P = np.array(P); f = P.reshape(-1, 3); sh = .82 * sstep(.02, .26, zt - f[:, 2]); s.g.grid(P, U, 'gear', s.drape(P, s.thighw(f, sh, .07 if back else .034), .85 if back else .55, 2 if back else 1), flip=back)
    def ring(s, bones, a, b, ts, off, k, nu=16, uv_=True, W=None, flipv=False, push=None):
        """manchon autour d'un membre a->b ; ts : positions, off : épaisseurs."""
        h = s.h; a = h.J[a] if isinstance(a, str) else a; b = h.J[b] if isinstance(b, str) else b; d = b - a; L = np.linalg.norm(d); d = d / L; e1 = np.array([0, -1., 0]); e1 -= d * (e1 @ d); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); V = h.V[:NB][h.w(*bones) > .4]; th = np.arange(nu) / nu * 2 * np.pi; P = []; U = []
        for i, (t, o) in enumerate(zip(ts, off)):
            q = V - a; k_ = np.abs(q @ d - t * L) < .010; q = q[k_]; c = q.mean(0); c2 = np.array([c @ e1, c @ e2]); r = hull_r(np.stack([q @ e1 - c2[0], q @ e2 - c2[1]], 1), th); o_ = o + (push(th, i / (len(ts) - 1)) if push else 0); r = r + o_; P.append(a + d * t * L + np.outer(c2[0] + np.cos(th) * r, e1) + np.outer(c2[1] + np.sin(th) * r, e2)); vv = i / (len(ts) - 1); U.append(uv(k, np.arange(nu + 1) / nu, np.full(nu + 1, .01 + .98 * (1 - vv if flipv else vv))))
        s.g.grid(P, U, 'gear', W if W is not None else (lambda p: h.near(p)), closed=True, flip=False)
    def kneepad(s, k='r'):
        J = s.h.J; push = lambda th, v: .020 * np.exp(-((np.minimum(th, 2 * np.pi - th)) / 1.0) ** 2) * np.sin(np.pi * np.clip(v, .02, .98)) ** .5
        a, b = J[f'thigh_{k}'], J[f'foot_{k}']; m = np.linalg.norm(J[f'calf_{k}'] - a) / np.linalg.norm(b - a); ts = m + np.array([-.115, -.11, -.085, -.055, -.025, .005, .035, .065, .09, .115, .12]); s.ring((f'thigh_{k}', f'calf_{k}'), a, b, ts, [-.001, .006, .007, .0065, .008, .008, .008, .0065, .007, .006, -.001], 'knee', 20, push=push)
    def arm(s, k, t0=.40, t1=.86, key=None): t = np.linspace(t0, t1, 7); s.ring((f'lowerarm_{k}', f'hand_{k}'), f'lowerarm_{k}', f'hand_{k}', [t0 - .004, *t, t1 + .004], [-.001, .0045, .005, .0045, .005, .0045, .005, .0045, -.001], key or f'arm{k.upper()}', 14)
    def ankle(s, k, t0=.80, t1=.93): s.ring((f'calf_{k}', f'foot_{k}'), f'calf_{k}', f'foot_{k}', [t0 - .004, t0, (t0 + t1) / 2, t1, t1 + .004], [-.001, .006, .007, .006, -.001], 'ankle', 14)
    def ears(s, r=.0165, prof=None):
        h = s.h; ea = h.V[:NB][h.G['ears'][:NB] > .5]
        for sg in (1, -1):
            e = ea[ea[:, 0] * sg > 0]; lo = e[e[:, 2] < e[:, 2].min() + .010]; c = lo.mean(0) + [sg * .004, -.002, .001]; ax = np.array([sg * .93, -.36, -.05]); ax /= np.linalg.norm(ax); e1 = np.array([0, 0, 1.]); e1 -= ax * (e1 @ ax); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1); a = np.arange(14) / 14 * 2 * np.pi; P = []; U = []
            for x, q in prof or ((-.012, .35), (.001, .42), (.004, .98), (.0065, 1.), (.0072, .92), (.0045, .42), (.0085, .34), (.0115, .20), (.012, .01)):
                P.append(c + ax * x + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * r * q); aa = np.arange(15) / 14 * 2 * np.pi; U.append(uv('ear', .5 + np.cos(aa) * .49 * q, .5 + np.sin(aa) * .49 * q))
            s.g.grid(P, U, 'gear', h.bone(('head', 1)), closed=True)
    def briefs(s, F, UVf):
        """linge entre les jambes, tiré de la surface du corps."""
        h = s.h; V = h.V[:NB]; zb = s.zp - .118 + .55 * np.clip(np.abs(V[:, 0]) - .035, 0, 1); inn = (V[:, 2] > zb) & (V[:, 2] < s.zp + .03) & (h.side('hand', 'lowerarm', 'upperarm') < .2); k = inn[F].all(1); f = F[k]; u = UVf[k]; ids = np.unique(f); mp = np.full(NB, -1); mp[ids] = np.arange(len(ids)); a, b = u.reshape(-1, 2).min(0), u.reshape(-1, 2).max(0); (x, y, w, hh) = uvr('brief'); u = (u - a) / (b - a) * [w, hh] + [x, y]; cnt = np.zeros(NB); np.add.at(cnt, f.ravel(), 1); tot = np.zeros(NB); np.add.at(tot, F.ravel(), 1); e = (cnt[ids] < tot[ids]) & (V[ids, 2] < s.zp - .0); o = np.where(e, .0005, .007)
        s.g.add(V[ids] + h.N[ids] * o[:, None], mp[f], u, 'gear', h.W[ids]); full = cnt == tot; return (full & (V[:, 2] > zb + .008))
