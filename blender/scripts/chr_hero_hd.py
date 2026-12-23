"""Héros de l'affiche : player_a repris en très haute définition (hero_hd.glb). Rien n'est téléchargé, aucun autre modèle n'est touché.
usage : chr_hero_hd.py [clay|export] ; HD_FACE, HD_SKIN, HD_GEAR : taille des planches (brouillon : 1024)."""
import sys, os, copy; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import chr_hero as HE
from chr_hero import *
from concurrent.futures import ThreadPoolExecutor
MODS = (sys.modules['chr_lib'], T, chr_skin, FC, HD, GR, HR, RG_, PL, HE, sys.modules[__name__])
SF, SS, SG = (int(os.environ.get(k, 1024)) for k in ('HD_FACE', 'HD_SKIN', 'HD_GEAR'))

# ---------- bruit : mêmes valeurs que chr_tex, en 32 bits et sur tous les coeurs ----------
POOL = ThreadPoolExecutor(10)
def split_(n, k=65536): return [slice(i, min(i + k, n)) for i in range(0, n, k)]
def par(fn, n, out, k=65536): list(POOL.map(lambda s: out.__setitem__(s, fn(s)), split_(n, k))); return out
def h32(x, y, z, s):
    n = x * np.uint32(374761393) + y * np.uint32(668265263) + z * np.uint32(1274126177) + np.uint32((s * 974634777) & 0xffffffff); n = (n ^ (n >> np.uint32(13))) * np.uint32(1103515245); return ((n ^ (n >> np.uint32(16))) & np.uint32(0xffff)).astype(np.float32) / 65535
def vnoise(P, f, seed=0):
    P = np.asarray(P)
    def go(s):
        Q = P[s] * f + 1000; I = np.floor(Q); t = (Q - I).astype(np.float32); t = t * t * (3 - 2 * t); I = I.astype(np.int64).astype(np.uint32); r = 0; q = [(I[:, k], I[:, k] + np.uint32(1)) for k in range(3)]; w = [(1 - t[:, k], t[:, k]) for k in range(3)]
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1): r = r + h32(q[0][a], q[1][b], q[2][c], seed) * w[0][a] * w[1][b] * w[2][c]
        return r
    return par(go, len(P), np.empty(len(P), np.float32))
def cells(P, f, seed=0):
    """cellules : (distance au plus proche germe, écart avec le second, tirage de la cellule)."""
    P = np.asarray(P)
    def go(s):
        Q = P[s] * f + 1000; I = np.floor(Q); t = (Q - I).astype(np.float32); I = I.astype(np.int64).astype(np.uint32); d1 = np.full(len(t), 9., np.float32); d2 = d1.copy(); k = d1.copy()
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for c in (-1, 0, 1):
                    J = [I[:, i] + np.uint32(v & 0xffffffff) for i, v in enumerate((a, b, c))]; g = [h32(*J, seed + i) for i in range(3)]; d = (a + g[0] - t[:, 0]) ** 2 + (b + g[1] - t[:, 1]) ** 2 + (c + g[2] - t[:, 2]) ** 2; m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); k = np.where(m, g[0], k); d1 = np.where(m, d, d1)
        d1, d2 = np.sqrt(d1), np.sqrt(d2); return np.stack([d1, d2 - d1, k], 1)
    return par(go, len(P), np.empty((len(P), 3), np.float32), 32768).T
def patch(**kv):
    for m in MODS:
        for k, v in kv.items():
            if hasattr(m, k): setattr(m, k, v)
patch(vnoise=vnoise)

# ---------- maillage dense ----------
def catmull(F, n):
    """opérateur de subdivision : (quads fils, fonction qui subdivise n'importe quel tableau par sommet)."""
    F = np.asarray(F); m = len(F); e = np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2); key = np.sort(e, 1); E_, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(m, 4); fe = np.zeros(len(E_)); np.add.at(fe, inv.ravel(), 1); val = np.zeros(n); np.add.at(val, E_.ravel(), 1); bord = np.zeros(n, bool); bord[E_[fe != 2].ravel()] = True; nf = np.zeros(n); np.add.at(nf, F.ravel(), 1); be = E_[fe != 2]
    ei = n + inv; ci = n + len(E_) + np.arange(m); ch = np.stack([np.stack([F[:, k], ei[:, k], ci, ei[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4)
    def up(X, sharp=False):
        X = np.asarray(X); one = X.ndim == 1; X = X[:, None] if one else X; X = X.astype(np.float64); c = X[F].mean(1); mid = (X[E_[:, 0]] + X[E_[:, 1]]) / 2
        if sharp: v, ep = X, mid
        else:
            s = np.zeros((len(E_), X.shape[1])); np.add.at(s, inv.ravel(), np.repeat(c, 4, 0)); ep = np.where((fe == 2)[:, None], (mid * 2 + s) / 4, mid); Q = np.zeros_like(X); np.add.at(Q, F.ravel(), np.repeat(c, 4, 0)); Q /= np.maximum(nf, 1)[:, None]; R = np.zeros_like(X)
            for i in (0, 1): np.add.at(R, E_[:, i], mid)
            R /= np.maximum(val, 1)[:, None]; k = np.maximum(val, 3)[:, None]; v = (Q + 2 * R + (k - 3) * X) / k; B = np.zeros_like(X); nb = np.zeros(n)
            for i in (0, 1): np.add.at(B, be[:, i], mid[fe != 2]); np.add.at(nb, be[:, i], 1)
            v = np.where(bord[:, None], (X + B / np.maximum(nb, 1)[:, None]) / 2, v); v = np.where((val == 0)[:, None], X, v)
        o = np.concatenate([v, ep, c]); return o[:, 0] if one else o
    return ch, up
def quad_uv(U): m = (U + np.roll(U, -1, 1)) / 2; c = U.mean(1); return np.stack([np.stack([U[:, k], m[:, k], c, m[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4, 2)
def refresh(h):
    n = len(h.V) - h.nh; h.tri = np.concatenate([h.bF[:, [0, 1, 2]], h.bF[:, [0, 2, 3]]]); h.tuv = np.concatenate([h.bUV[:, [0, 1, 2]], h.bUV[:, [0, 2, 3]]]); renew(h)
def smoother(h):
    F = h.bF; n = HD.NB; a = np.concatenate([F[:, 0], F[:, 1], F[:, 2], F[:, 3]]); b = np.concatenate([F[:, 1], F[:, 2], F[:, 3], F[:, 0]]); c = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1)
    def f(x, it=1):
        for _ in range(it): x = .5 * x + .5 * (np.bincount(a, x[b], n) + np.bincount(b, x[a], n)) / c
        return x
    return f
def renew(h): n = len(h.V) - h.nh; h.N = vnormals(h.V[:n], h.tri); h.bvh = BVHTree.FromPolygons(h.V[:n].tolist(), h.tri.tolist())
def densify(h, extra, levels=2):
    """subdivise le corps ; les sommets d'origine gardent leur numéro. extra : {nom: tableau par sommet du corps}. Change NB partout."""
    n = HD.NB; h.nh = len(h.V) - n; help_ = h.V[n:]; B = h.V[:n]; h.bF0, h.bUV0 = h.bF, h.bUV; G0 = h.G; lv = [h.bF]
    for _ in range(levels):
        ch, up = catmull(h.bF, len(B)); B = up(B); h.W = up(h.W, True).astype(np.float32); h.G = {k: np.concatenate([up(v[:-h.nh], True), v[-h.nh:]]).astype(np.float32) for k, v in h.G.items()}; extra = {k: up(v) for k, v in extra.items()}; h.bF = ch; h.bUV = quad_uv(h.bUV); lv.append(ch)
    h.W /= np.maximum(h.W.sum(1, keepdims=True), 1e-6); h.V = np.concatenate([B, help_]); h.lv = lv; patch(NB=len(B)); refresh(h); h.sm = smoother(h); return extra
def adapt(h, lev):
    """maillage à densité variable, sans fente : lev 0, 1 ou 2 par quad d'origine. -> [(sommets, [(quad fin, coin)])]"""
    F0, F1 = h.lv[0], h.lv[1]; lev = np.asarray(lev).copy(); near = np.zeros(len(h.V), int); near[F0[lev == 2]] = 1; lev = np.where((lev == 0) & near[F0].any(1), 1, lev); out = []; ek = lambda F: np.sort(np.stack([F, np.roll(F, -1, 1)], -1), -1)
    e0 = ek(F0); cut0 = {tuple(q) for q in e0[lev >= 1].reshape(-1, 2).tolist()}; l1 = np.repeat(lev, 4); e1 = ek(F1); cut1 = {tuple(q) for q in e1[l1 == 2].reshape(-1, 2).tolist()}; F2 = h.lv[2]
    for f in np.nonzero(lev == 0)[0]:
        r = []
        for k in range(4):
            r.append((16 * f + 4 * k, 0))
            if tuple(e0[f, k].tolist()) in cut0: r.append((16 * f + 4 * k + 1, 0))
        out.append(r)
    for g in np.nonzero(l1 == 1)[0]:
        r = []
        for j in range(4):
            r.append((4 * g + j, 0))
            if tuple(e1[g, j].tolist()) in cut1: r.append((4 * g + j, 1))
        out.append(r)
    out += [[(int(q), j) for j in range(4)] for q in np.nonzero(np.repeat(lev, 16) == 2)[0]]
    return [([int(F2[a, b]) for a, b in r], r) for r in out]
def brow_z(u, ez, er): u = np.clip(u, -.1, 1.1); return ez + er * 1.36 - .0058 + .0072 * np.sin(np.clip(u, 0, 1) * 2.0) - .0040 * u ** 2
patch(brow_z=brow_z)
# ---------- argile ----------
def clay(h, tag, F=None, V=None, eyes=True):
    """rendu neutre des formes : face, trois quarts, profil."""
    sc = bpy.context.scene
    for o in list(sc.collection.objects): o.hide_render = True
    m = bpy.data.materials.new('argile'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.42, .27, .19, 1); b.inputs['Roughness'].default_value = .48; dark = bpy.data.materials.new('oeil'); dark.use_nodes = True; dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.05, .04, .035, 1); dark.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .12
    F = [q for q, _ in F] if F is not None else h.bF.tolist(); V = h.V[:HD.NB] if V is None else V; me = bpy.data.meshes.new('argile'); me.from_pydata(V.tolist(), [], F); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(m); o = bpy.data.objects.new('argile', me); sc.collection.objects.link(o); obs = [o]
    if eyes: g = Geo(h); HR.eyes(h, g, uv=(.5, .66), r=.32, mat='eye', ns=40); q = g.build('yeux', dict(eye=dark)); obs.append(q)
    e = h.eye['l'][0]; ez = e[2] - .025; setup_view(sun=(38, 40), strength=3.2, sky=.42, res=(820, 1000), samples=40); L = 85
    for n, a in (('f', 0), ('q', 42), ('p', 88)): t = math.radians(a); shot(f'{TMP}/{tag}_{n}.jpg', (math.sin(t) * .95, ez + .02, math.cos(t) * .95 - .0), (0, ez, .06), L, q=90)
    shot(f'{TMP}/{tag}_y.jpg', (.16, ez + .035, .62), (.004, ez + .020, .10), 190, q=90); shot(f'{TMP}/{tag}_m.jpg', (.16, ez - .03, .62), (.004, ez - .035, .10), 190, q=90)
    shot(f'{TMP}/{tag}_c.jpg', (.09, ez - .075, .33), (.022, ez - .072, .12), 95, q=92); shot(f'{TMP}/{tag}_i.jpg', (.0, ez + .0, .36), (.016, ez - .0, .11), 110, q=92)
    for q in obs: bpy.data.objects.remove(q)
def base():
    """même homme que player_a : mêmes réglages, mêmes os, même pose au repos."""
    c = hero('a'); h = Hum('H', c['macro'], c['targets'], c['height'], tone=c.get('tone', 1.)); anatomy(h, c.get('ana', 1.), 0.); FC.sculpt(h, 1., 0., 0.); hl = FC.wild(FC.line(h, c.get('hl', 0), 1., 1.), c['hlw'], c['hseed']); H, o, d = root_of(h, hl, c); path = fall(o + d * (c['tieL'] - .004), d, c['tail'], stiff=c['stiff'], back=.10); b0 = Rich(h, Geo(h)); idx = np.linspace(0, len(path) - 1, 5).round().astype(int)
    for nm, back, L in (('loin_f', False, c['front'][0]), ('loin_b', True, c['back'][0])):
        zt = b0.zp + (0 if back else .025); y = b0.cy + (1 if back else -1) * (b0.rad(b0.zp - .06, [np.pi if back else 0.], .014)[0] + (.049 if back else .040)); chain(h, nm, [(0, y, zt - L * i / 3) for i in range(4)], 'pelvis')
    chain(h, 'hair', path[idx], 'head'); RG_.twist_bones(h); h.pull(); return c, h, o, d, path
# ---------- sculpture ----------
def ell(A, Z, x, z, rx, rz): return np.exp(-((A - x) / rx) ** 2 - ((Z - z) / rz) ** 2)
def lane(X, Z, pts):
    """distance (signée à gauche du tracé) et abscisse 0..1 à une ligne brisée (x, z) adoucie."""
    p = np.asarray(pts, float); t = np.linspace(0, len(p) - 1, 40); i = np.minimum(t.astype(int), len(p) - 2); f = t - i; g = lambda k: p[np.clip(k, 0, len(p) - 1)]; f = f[:, None]; a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2); q = .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3); L = np.append(0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))); L /= L[-1]; best = np.full(len(X), 9.); S = np.zeros(len(X)); T_ = np.zeros(len(X))
    for k in range(39):
        v = q[k + 1] - q[k]; l = v @ v; u = np.clip(((X - q[k, 0]) * v[0] + (Z - q[k, 1]) * v[1]) / l, 0, 1); dx, dz = X - q[k, 0] - u * v[0], Z - q[k, 1] - u * v[1]; e = np.hypot(dx, dz); m = e < best; best = np.where(m, e, best); S = np.where(m, np.sign(dz * v[0] - dx * v[1]) * e, S); T_ = np.where(m, L[k] + (L[k + 1] - L[k]) * u, T_)
    return S, T_
def slit(h, m):
    """fente entre les lèvres, mesurée au rayon : (x, bord bas de la lèvre du haut, bord haut de la lèvre du bas)."""
    xs = np.linspace(-m['mx'] * .98, m['mx'] * .98, 41); zs = np.arange(m['mz'] - .008, m['mz'] + .008, .00012); out = []
    for x in xs:
        y = np.array([(lambda q: q[0].y if q[0] else 9)(h.bvh.ray_cast(Vector((x, m['my'] - .05, z)), Vector((0, 1, 0)))) for z in zs]); k = y > np.minimum.accumulate(y)[-1] + 9; f = np.median(np.sort(y)[:60]); o = y > f + .0085; mid = np.argmax(y - 200 * np.abs(zs - m['mz']) * 0)
        if o.any(): out.append((x, zs[o].max(), zs[o].min()))
        else: out.append((x, zs[mid], zs[mid]))
    return np.array(out)
def carve(h, D, vec=0.):
    """D : déplacement selon la normale (m) ; vec : déplacement libre."""
    n = HD.NB; V = h.V.copy(); V[:n] += h.N * np.asarray(D)[:, None] + vec; h.V = V; renew(h)
def sculpt_hd(h):
    """même visage, vraie sculpture : os, muscles, plis. Déplacements en mètres, dissymétrie voulue."""
    n = HD.NB; m = FC.marks(h); ex, ey, ez, er, mx, mz, my, nz = (m[k] for k in ('ex', 'ey', 'ez', 'er', 'mx', 'mz', 'my', 'nz')); J = h.J; h.mk = m
    fr = lambda V: h.w('head') * sstep(ey + .078, ey + .045, V[:, 1])
    # 1. lèvres jointes : la fente est refermée, la lèvre du haut recouvre à peine celle du bas
    sl = slit(h, m); V = h.V[:n]; X, Y, Z = V.T; k = np.abs(sl[:, 0]) < .0208; sx, su, sd_ = sl[k].T; zu, zd = np.interp(X, sx, su), np.interp(X, sx, sd_); zs = (zu * .45 + zd * .55); in_ = fr(V) * sstep(.0240, .0185, np.abs(X)) * sstep(my + .030, my + .016, Y); up = Z > (zu + zd) / 2; q = np.where(up, Z - zu, zd - Z); fall_ = np.exp(-(pos(q / .0052)) ** 2 * 2.) ; dz = np.where(up, zs - zu - .00022, zs - zd + .00016); dy = np.where(up, -.00035, .00025) * np.exp(-(q / .0022) ** 2)
    carve(h, np.zeros(n), np.stack([X * 0, dy, dz], 1) * (in_ * fall_)[:, None]); h.zs = lambda x: np.interp(x, sx, su * .45 + sd_ * .55)
    # 2. os et grandes masses
    V = h.V[:n]; X, Y, Z = V.T; A = np.abs(X); L = X > 0; g = lambda d, r: np.exp(-(d / r) ** 2); N = h.N; F = fr(V); front = F * sstep(.35, -.10, N[:, 1]); z = Z - ez; d = np.zeros(n); as_ = np.where(L, 1., -1.)
    brow = lambda a: .0205 + .0030 * np.sin(np.clip((a - .010) / .042, 0, 1) * 2.4) - .0052 * np.clip((a - .010) / .042, 0, 1.3) ** 2
    d += front * .0021 * g(z - brow(A) + .0015, .0062) * sstep(.006, .016, A) * sstep(.052, .040, A)                      # arcade
    d += front * (.0011 * ell(A, z, 0, .0170, .010, .009) - .0012 * ell(A, z, 0, .0045, .011, .006))                       # glabelle, racine du nez
    d -= front * .0021 * ell(A, z, .0125, .0065, .0055, .0085)                                                            # creux entre l'oeil et le nez
    d -= F * .0036 * np.exp(-((A - .066) / .014) ** 2 - ((z - .022) / .020) ** 2) * sstep(ey + .075, ey + .03, Y)          # tempe
    d += front * .0009 * ell(A, z, .024, .052, .018, .016)                                                               # bosses du front
    d += F * (.0024 * ell(A, z, .0500, -.0220, .0125, .0070) + .0016 * ell(A, z, .0385, -.0255, .010, .0065) + .0014 * np.exp(-((A - .063) / .010) ** 2 - ((z + .0185) / .0055) ** 2))   # pommette et arcade zygomatique
    d -= F * .0023 * ell(A, z, .0480, -.0500, .0140, .0170)                                                              # joue creusée
    d += F * .0011 * np.exp(-((A - .0600) / .013) ** 2 - ((z + .066) / .018) ** 2)                                         # masséter
    jl, _ = lane(A, Z, [(.012, mz - .0480), (.030, mz - .0430), (.046, mz - .028), (.058, mz - .008)]); d += h.w('head') * sstep(ey + .085, ey + .06, Y) * (.0016 * g(jl - .0010, .0045) - .0016 * g(jl + .0075, .0055))         # bord de la mâchoire
    # 3. nez
    d += front * (.0010 * g(A, .0034) * sstep(-.040, -.030, z) * sstep(.004, -.006, z) - .0012 * g(A - .0098, .0040) * sstep(-.034, -.024, z) * sstep(.002, -.008, z))    # arête et flancs
    d += front * (.0009 * ell(A, z, .0044, nz - ez + .0010, .0036, .0044) - .0006 * ell(A, z, 0, nz - ez + .0002, .0014, .0050))                                         # deux dômes à la pointe
    d += front * .0011 * ell(A, z, .0165, nz - ez - .0005, .0044, .0060); al, tl = lane(A, z, [(.0095, nz - ez + .0100), (.0150, nz - ez + .0098), (.0208, nz - ez + .0040), (.0215, nz - ez - .0030), (.0195, nz - ez - .0075)]); d -= front * .0019 * g(al, .0017) * sstep(0, .30, tl)               # aile et son sillon
    # 4. sillon nasogénien, philtrum, bouche, menton
    ns, tn = lane(A, z, [(.0205, nz - ez + .004), (.0275, nz - ez - .010), (.0325, mz - ez + .010), (.0340, mz - ez - .004)]); d += front * (-.0009 * g(ns, .0021) * (1 - .75 * tn) + .0008 * g(ns - .0060, .0055) * (1 - .8 * tn))
    top = mz - ez + .0088; ph = sstep(top - .002, top + .001, z) * sstep(nz - ez - .0045, nz - ez - .0090, z); d += front * ph * (.0010 * g(A - .0050 - .10 * (nz - ez - .006 - z), .0016) - .0011 * g(A, .0026))
    lip = np.clip(h.G['lips'][:n], 0, 1); zz = Z - h.zs(X); upl = zz > 0; d += front * lip * (np.where(upl, .0005 * ell(A, zz, 0, .0040, .0050, .0030) - .0004 * ell(A, zz, .0120, .0060, .0090, .0040), .0007 * ell(A, zz, .0085, -.0050, .0070, .0036) - .0004 * ell(A, zz, 0, -.0050, .0022, .004)))
    d += front * .00040 * g(4 * lip * (1 - lip) - 1, .55) * (np.abs(zz) > .002) * sstep(mx, mx * .8, A) * (lip > .02)                                                      # ourlet des lèvres
    d -= front * (.0012 * ell(A, z, mx + .0016, mz - ez - .0022, .0036, .0036) - .0005 * ell(A, z, mx + .0070, mz - ez - .0010, .0042, .0060))                              # commissure et son bourrelet
    d += front * (-.0016 * ell(A, z, 0, mz - ez - .0165, .015, .0042) + .0021 * ell(A, z, .0070, mz - ez - .0310, .0085, .0085) - .0008 * ell(A, z, 0, mz - ez - .0325, .0026, .0065) - .0010 * ell(A, z, .0225, mz - ez - .0205, .0055, .010))   # sillon et houppe du menton
    # 5. paupières : pli, bourrelet, épaisseur du bord, cerne
    e = np.hypot((A - ex) / 1.30, z * 1.05); lid = front * sstep(.0310, .0270, np.abs(A - ex) * 1.15 + .002); hi = z > .001
    cr, tc = lane(A, z, [(ex - .0135, .0050), (ex - .008, .0082), (ex + .001, .0096), (ex + .011, .0082), (ex + .0195, .0025)]); on = sstep(.0, .10, tc) * sstep(1., .88, tc); d += front * on * (-.0011 * g(cr, .00105) + .0010 * g(cr - .0032, .0024) + .0004 * g(cr + .0022, .0014))
    lo, tw = lane(A, z, [(ex - .0130, -.0075), (ex - .007, -.0103), (ex + .004, -.0118), (ex + .016, -.0085)]); on = sstep(.0, .12, tw) * sstep(1., .8, tw); d += front * on * (.0006 * g(lo + .0030, .0026) - .0007 * g(lo - .0008, .0016)); tr, tt = lane(A, z, [(ex - .0120, -.0100), (ex - .005, -.0152), (ex + .010, -.0190)]); d -= front * .0010 * g(tr, .0026) * sstep(1.05, .55, tt)
    # 6. cou : cordes, larynx, trachée, clavicules, fourchette
    zc = J['clavicle_l'][2]; nk = h.w('neck_01') + .8 * h.w('spine_03') + .5 * h.w('head') * (Z < mz - .045); fn = sstep(.55, .05, N[:, 1])
    for sg in (-1, 1):
        P0 = np.array([sg * .060, -.030, ez - .070]); P1 = np.array([sg * .034, -.052, (ez - .07 + zc) / 2]); P2 = np.array([sg * .013, J['clavicle_l'][1] - .055, zc + .004]); w = 0
        for a, b in ((P0, P1), (P1, P2)): dd, t = seg(V, a, b); w = np.maximum(w, g(dd, .0125 if sg > 0 else .0115) * (t > -.15) * (t < 1.15))
        d += np.clip(nk, 0, 1) * fn * .0030 * w; q, t = seg(V, P1 + [sg * .016, .012, .0], np.array([sg * .070, J['clavicle_l'][1] - .030, zc + .022])); d -= np.clip(nk, 0, 1) * .0022 * g(q, .014)
        a = np.array([sg * .017, J['clavicle_l'][1] - .060, zc - .002]); b = np.array([sg * .070, J['clavicle_l'][1] - .046, zc + .010]); c = J['upperarm_l'] * [sg, 1, 1] + [sg * -.020, -.012, .040]; w = 0
        for a_, b_ in ((a, b), (b, c)): dd, t = seg(V, a_, b_); w = np.maximum(w, g(dd, .0095) * (t > -.05) * (t < 1.05))
        d += .0022 * w * pos(N[:, 2] * .6 - N[:, 1] * .8 + .3); d -= .0026 * gs2(V, (b + c) / 2 + [0, .016, .020], .022)
    mid = V[(h.w('neck_01') > .5) & (A < .006) & (Y < J['neck_01'][1])]; zl = ez - .118; yl = np.interp(zl, *[q[np.argsort(mid[:, 2])] for q in (mid[:, 2], mid[:, 1])]) if len(mid) > 5 else -.06
    d += .0034 * np.exp(-(X / .0078) ** 2 - ((Z - zl) / .0095) ** 2) * (Y < yl + .02) * np.clip(nk, 0, 1) + .0010 * np.exp(-(X / .0095) ** 2) * sstep(zl, zl - .012, Z) * sstep(zc + .004, zc + .018, Z) * (Y < 0) * np.clip(nk, 0, 1) - .0030 * gs2(V, np.array([0, J['clavicle_l'][1] - .062, zc + .004]), .0105)
    # 7. vie : la chair n'est jamais lisse
    d += F * ((fbm(V, 42, 3, 911) - .5) * .0011 + (fbm(V, 120, 2, 912) - .5) * .0005) * (1 - .8 * lip) * sstep(.75, 1.1, e / er); calm = (1 - .97 * np.exp(-(((A - ex + .0175) / .0062) ** 2 + ((z + .0015) / .0058) ** 2) ** 2)) * (1 - .9 * np.exp(-(((A - mx + .0005) / .0042) ** 2 + ((z - mz + ez + .004) / .0065) ** 2) ** 2)); d = h.sm(d * h.open * calm, 5)
    # 8. dissymétrie : sourcil, coin de bouche, arête et mâchoire ne sont jamais jumeaux
    v = np.zeros((n, 3)); d = np.asarray(d); v[:, 2] += front * (.0011 * ell(X, z, .030, .020, .020, .010) - .0005 * ell(X, z, -.030, .018, .018, .010) + .0007 * ell(X, z, .024, mz - ez, .010, .009) - .0005 * ell(X, z, -.024, mz - ez, .010, .010)); v[:, 0] += front * (.0011 * ell(A, z, 0, nz - ez + .004, .016, .014) - .0007 * ell(A, z, 0, -.014, .010, .010) + .0009 * ell(A, z, 0, mz - ez - .030, .022, .016)); v[:, 2] += front * (-.0021 * ell(A, z, .0135, .0165, .0100, .0085) + .0012 * ell(A, z, .040, .0165, .012, .0080)); v[:, 2] -= F * .0010 * np.exp(-((X + .052) / .016) ** 2 - ((z + .022) / .014) ** 2)
    carve(h, d, v)
    # 9. coin interne de l'oeil : le repli profond de la base est détendu
    V = h.V[:n].copy(); w = np.minimum(1, sum(np.exp(-(np.hypot(np.abs(V[:, 0]) - ex - x_, V[:, 2] - ez - z_) / r_) ** 4) for x_, z_, r_ in ((-.0140, -.0020, .0036), (-.0116, -.0080, .0042), (-.0136, .0034, .0030)))) * h.w('head') * (V[:, 1] < ey + .012); Q = V.copy()
    w = np.maximum(w, .85 * np.exp(-(np.hypot(np.abs(V[:, 0]) - .0228, V[:, 2] - mz + .0014) / .0022) ** 4) * h.w('head') * (V[:, 1] < my + .016)); ix = np.nonzero(w > 1e-4)[0]
    for _ in range(420): Q[ix] += (np.stack([h.sm(q) for q in Q.T], 1)[ix] - Q[ix]) * w[ix, None]
    h.V[:n] = Q; renew(h); return m
# ---------- peau ----------
def ridge(P, f, w, seed, warp=.35):
    """réseau de lignes fines et sinueuses (veines, gerçures)."""
    q = P + (np.stack([vnoise(P, f * .7, seed + i) for i in range(3)], 1) - .5) * warp / f; return gs(np.abs(vnoise(q, f, seed + 9) - .5), w)
def groove(X, Z, pts, w, end=.18):
    p = np.asarray(pts); k = np.nonzero((X > p[:, 0].min() - .004) & (X < p[:, 0].max() + .004) & (Z > p[:, 1].min() - .004) & (Z < p[:, 1].max() + .004))[0]; o = np.zeros(len(X), np.float32); d, t = lane(X[k], Z[k], pts); o[k] = gs(d, w * (.55 + .9 * np.sin(np.pi * np.clip(t, .02, .98)) ** .6)) * sstep(0, end, t) * sstep(1, 1 - end, t); return o
class Fine(Flesh):
    def dots(s, d):
        V = s.h.V[:13380]; r = np.random.default_rng(3); out = np.zeros((0, 3))
        for p in V[r.permutation(len(V))]:
            if not len(out) or ((out - p) ** 2).sum(1).min() > d * d: out = np.vstack([out, p])
        return out
    def tone(s, m, t): t = np.asarray(t, np.float32); s.col = s.col * (1 + (t - 1) * np.clip(m, 0, 1).astype(np.float32)[:, None])
    def detail(s, c, face):
        """relief moyen et fin, variable selon la zone. Hauteurs en mètres."""
        h = s.h; P = s.P; X, Y, Z = P.T; A = np.abs(X); J = h.J; ex, ey, ez, er = s.eyec; m = h.mk; mx, mz, nz = m['mx'], m['mz'], m['nz']; head = s.w('head'); up = pos(s.Nn[:, 2]); n1 = vnoise(P, 38, 951); n2 = vnoise(P, 150, 952)
        cv = s.R.at(h.cav); s.tone(np.clip(-cv, 0, 1) * .42, [.62, .46, .42]); s.tone(np.clip(cv, 0, 1) * .30, [1.16, 1.10, 1.06])
        fol = cells(P, 640, 960); ck = np.exp(-((fol[1]) / .10) ** 2)
        if not face:
            s.body(cv, fol, ck, n1, n2)
            hd = np.clip(s.sd('hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)]), 0, 1); fa = s.sd('lowerarm'); ua = s.sd('upperarm'); ft = s.sd('foot', 'ball'); bk = hd * sstep(-.1, .4, s.Nn[:, 2]); pl = hd * sstep(.1, -.4, s.Nn[:, 2])
            v = np.clip(ridge(P * [1, 1, .6], 30, .055, 970) * (.9 * fa + .35 * ua) + ridge(P, 44, .06, 971) * (bk + .7 * ft * up), 0, 1); s.H += v * .00055; s.tone(v * .5, [.86, .95, 1.02])
            s.H -= ck * (.00004 + .00012 * bk + .00010 * ft); s.H += (n2 - .5) * .00016 * (bk + fa * .6); s.tone(ck * (bk * .5 + ft * .4 + .12), [.74, .66, .62])       # damier de la peau, plus creusé sur le dos des mains
            for k in 'lr':
                for f in (*FINGERS, 'thumb'):
                    for i in (2, 3):
                        a = J[f'{f}_0{i}_{k}']; b = J[f'{f}_0{i - 1}_{k}']; e = (a - b) / np.linalg.norm(a - b); u = (P - a) @ e; near = np.exp(-(((P - a) ** 2).sum(1)) / .0095 ** 2); q = 0
                        for o in (-.0034, -.0016, .0002, .0018, .0036): q = q + gs(u - o + (vnoise(P, 260, 40 + i) - .5) * .0011, .00030)
                        s.H -= near * q * bk * .00042; s.tone(near * q * bk * .7, [.60, .48, .45]); q = gs(u - .0006, .0005) + .8 * gs(u + .0022, .0004); s.H -= near * q * pl * .00045; s.tone(near * q * pl * .8, [.66, .46, .42])
            pr = np.sin((P @ np.array([.4, .75, .5]) + .004 * vnoise(P, 90, 33)) * 2 * np.pi / .00052); s.H += pr * pl * .000028                                                 # empreintes
            na = s.g('fingernails') + s.g('toenails'); nl = sstep(.45, .8, na); ed = sstep(.08, .4, na) * sstep(.85, .5, na); s.col = mix(s.col, lin('a9826a') * (1 + (vnoise(P * [1, 1, 1], 700, 4) - .5)[:, None] * .22), nl * .75); s.H += nl * .00012 - ed * .00035; s.tone(ed * .9, [.42, .30, .27]); s.rough = mix(s.rough, .30, nl * .9)
            for a, b, w in ((J['lowerarm_r'] + [-.05, -.030, -.03], J['lowerarm_r'] + [-.085, -.035, -.055], .0013), (J['hand_l'] + [.03, -.01, .012], J['hand_l'] + [.055, .008, .004], .0009), (J['upperarm_l'] + [.03, -.045, .0], J['upperarm_l'] + [.065, -.04, -.035], .0016)):
                d, t = seg(P, a, b); d = np.minimum(d, 9); q = gs(((P - a) @ np.cross((b - a) / np.linalg.norm(b - a), [0, 0, 1.])) + (n2 - .5) * .002, w) * (d < .02) * sstep(-.05, .1, t) * sstep(1.05, .9, t); s.col = mix(s.col, lin('b48a70'), q * .55); s.H += q * .00022
            return s
        F = head * sstep(ey + .078, ey + .045, Y); fr = F * sstep(.35, 0, s.Nn[:, 1]); z = Z - ez; q = lambda x, zz, r, sx=1.: gs(np.hypot((A - x) / sx, z - zz), r)
        hq = s.hl + .0075; hz = head * sstep(-.0135, .0030, hq + (n2 - .5) * .006) * sstep(.060, .040, hq); hp = np.exp(-(cells(P * [1.6, .8, .55], 900, 969)[0] / .22) ** 2); s.col = mix(s.col, lin('2b1d16'), np.clip(hz * (.34 + .60 * hp), 0, .9) * .82)      # cuir chevelu : racines éparses, puis serrées
        k_ = fr * sstep(.0062, .0042, np.abs(Z - mz)) * sstep(mx * .84, mx * .90, A) * sstep(mx * 1.20, mx * 1.06, A); ref = (fr > .5) & (np.abs(np.abs(Z - mz) - .0075) < .0012) & (np.abs(A - mx) < .004) & (s.g('lips') < .1)      # ancien trait de bouche effacé hors des lèvres
        if ref.any(): s.col = mix(s.col, np.median(s.col[ref], 0) * (.95 + .10 * n2)[:, None], k_); s.H = mix(s.H, float(np.median(s.H[ref])), k_)
        # lèvres : repeintes autour de la vraie ligne de contact
        zz = Z - h.zs(X); lp = sstep(.22, .62, np.clip(s.g('lips'), 0, 1)) * fr; upl = zz > 0; bow = X + (vnoise(np.stack([X * 160, zz * 260, X * 0], 1), 1, 983) - .5) * .0011; pli = .5 + (vnoise(np.stack([bow * 760, zz * 150, X * 0], 1), 1, 981) - .5) * (.45 + .75 * vnoise(np.stack([X * 210, zz * 420, X * 0], 1), 1, 984)); pl2 = vnoise(np.stack([X * 430, zz * 60, X * 0], 1), 1, 982); fold = (np.abs(pli - .5) * 2) ** .7; lc = lin(c.get('lip', '74402f')) * np.array([1.02, .94, .92]) * (.70 + .34 * fold + .26 * pl2)[:, None] * np.where(upl, .80, 1.06)[:, None]; lc = mix(lc, lin('9a6a58'), np.clip(gs(zz + .0052, .0022) * (.4 + .5 * n2), 0, .5)); s.col = mix(s.col, lc, lp * .82); s.H = mix(s.H, 0., lp * .8); s.H += lp * (-(1 - fold) ** 2 * .00026 + (pl2 - .5) * .00022); s.rough = mix(s.rough, .43 + .16 * fold, lp * .9)
        w = F * sstep(.0245, .0215, A); con = w * np.exp(-(zz / .00085) ** 2); s.col = mix(s.col, lin('1a0705'), np.clip(con * 1.15, 0, .96)); s.tone(w * gs(zz, .0030) * .75, [.55, .42, .40]); cor = fr * q(mx + .0012, mz - ez - .0010, .0034); s.tone(cor * .55, [.52, .38, .36])
        # le rouge cuit au nez et aux pommettes s'efface : la peinture reste la seule tache rouge
        rk = head * sstep(ey + .055, ey + .015, Y) * (.75 * gs(np.hypot(A - ex * 1.25, Z - (ez - .032)), .021) + .7 * gs(np.hypot(X, Z - nz), .016)); rk = np.clip(rk, 0, 1) * .80 * (1 - lp); s.col = s.col / (1 + rk[:, None] * (np.array([1.22, .80, .74], np.float32) - 1))
        # pores : gros et ronds au nez et aux joues, serrés au front, presque absents aux paupières
        eye = np.hypot((A - ex) / 1.35, z); thinz = sstep(.030, .018, eye); zn = np.clip(1.2 * q(0, nz - ez + .004, .017) + q(.024, nz - ez + .012, .017) * .95 + .55 * q(0, .040, .030, 1.5) + .5 * q(0, mz - ez - .030, .016), 0, 1.2) * (1 - thinz) * (1 - lp)
        a = cells(P, 860, 961); p1 = gs(a[0], .20 + .10 * a[2]) * (a[2] > .25); p2 = gs(fol[0], .17) * (fol[2] > .45); po = fr * (p1 * zn * .9 + p2 * np.clip(q(.030, nz - ez + .008, .020) + .8 * q(0, nz - ez + .003, .012), 0, 1) * 1.1); s.H -= po * .00016; s.tone(po * .85, [.55, .44, .40]); s.H += fr * (1 - thinz) * (1 - lp) * ((a[1] - .3) * .00003 + (vnoise(P, 480, 963) - .5) * .00007 + (n2 - .5) * .00016)
        fin = ridge(P * [1, .6, 1], 420, .09, 964, .8); s.H -= fin * thinz * fr * .00009; s.tone(fin * thinz * fr * .4, [.80, .70, .70])
        # rides fines
        W = np.zeros(len(P), np.float32)
        for i, (z0, x0, x1, k) in enumerate(((.0365, -.031, .027, .8), (.0455, -.026, .034, 1.), (.0545, -.029, .022, .7))): W += k * groove(X, z, [(x0, z0 - .003), (x0 * .5, z0 + .0012), (.002, z0 - .0008), (x1 * .5, z0 + .0016), (x1, z0 - .0022)], .00062) * sstep(.30, .55, vnoise(P, 90, 965 + i) + .15)
        for x0, k in ((-.0085, 1.), (.0076, .75)): W += k * groove(X, z, [(x0, .0085), (x0 * 1.06, .0150), (x0 * .92, .0225)], .00070)
        for sg in (-1, 1):
            for dz, dl, k in ((.0040, .012, .7), (-.0010, .015, .9), (-.0062, .012, .75)): W += k * groove(X, z, [(sg * (ex + .0205), dz * .55 + .0004), (sg * (ex + .0205 + dl * .5), dz * 1.0), (sg * (ex + .0205 + dl), dz * 1.55 - .0012)], .00048)
            W += .8 * groove(X, z, [(sg * .0212, nz - ez + .003), (sg * .0282, nz - ez - .011), (sg * .0328, mz - ez + .008)], .00075) + .55 * groove(X, z, [(sg * (ex - .010), -.0150), (sg * (ex + .001), -.0178), (sg * (ex + .013), -.0160)], .00055)
        W = np.clip(W, 0, 1.2) * F; s.H -= W * .00030; s.tone(W * .55, [.62, .50, .47])
        # veine de la tempe, capillaires, rougeurs
        v = F * (gs(np.abs(vnoise(P * [1, 1, .55], 40, 966) - .5), .035) * np.exp(-((A - .062) / .010) ** 2 - ((z - .026) / .016) ** 2)); s.H += v * .00032; s.tone(v * .45, [.86, .93, 1.0]); cap = ridge(P, 230, .07, 967, .9) * fr * np.clip(q(.022, nz - ez + .001, .012) + .5 * q(.045, -.030, .016), 0, 1); s.tone(cap * .28, [.98, .78, .74])
        s.tone(fr * q(.0205, nz - ez - .003, .005) * .5, [.80, .66, .60]); s.tone(fr * sstep(.55, .75, n1) * .28, [1.10, .92, .86]); s.tone(fr * sstep(.45, .28, n1) * .30, [.84, .84, .88])
        # cicatrices : sourcil gauche, pommette droite, menton
        for pts, wd in ((((.036, .0275), (.0385, .0205), (.0400, .0135)), .00075), (((-.0560, -.0270), (-.0470, -.0305), (-.0395, -.0375)), .00065), (((.0060, mz - ez - .0270), (.0105, mz - ez - .0300)), .0006)):
            d, t = lane(X, z, pts); g1 = gs(d + (n2 - .5) * .0010, wd) * sstep(0, .15, t) * sstep(1, .85, t) * fr; s.col = mix(s.col, lin('a77a62'), g1 * .60); s.H += g1 * .00016 - gs(np.abs(d) - wd * 1.7, wd * .6) * fr * sstep(0, .15, t) * sstep(1, .85, t) * .00012; s.rough = mix(s.rough, .42, g1 * .6)
        # barbe à peine visible : quelques poils rasés à l'obsidienne
        bz = fr * np.clip(q(0, mz - ez + .0125, .0060, 2.4) + .85 * q(0, mz - ez - .031, .0135, 1.35) + .35 * q(.040, mz - ez - .020, .016), 0, 1) * (1 - lp); b = cells(P * [1, 1, .72], 560, 968); dot = gs(b[0], .115) * (b[2] > .52); s.col = mix(s.col, lin('2a1b17'), np.clip(dot * bz * .8, 0, .7)); s.H += dot * bz * .00007; s.tone(bz * .22, [.82, .84, .90])
        co = fr * np.clip(gs(np.hypot(A - ex + .0140, z + .0020), .0032) + gs(np.hypot(A - ex + .0116, z + .0080), .0036), 0, 1); s.corner = np.clip(co * 1.5, 0, 1); ref = (np.abs(A - ex + .0125) < .005) & (np.abs(z + .0145) < .0022) & (fr > .5)
        if ref.any(): s.col = mix(s.col, np.median(s.col[ref], 0) * np.array([.94, .84, .80]) * (.94 + .12 * n2)[:, None], s.corner * .85); s.H = mix(s.H, float(np.median(s.H[ref])), s.corner * .8)
        # teint continu : le rapport rouge/vert est ramené vers celui du front, partout sauf aux lèvres
        ref = (fr > .5) & (z > .030) & (z < .055) & (A < .035); rg = s.col[:, 0] / np.maximum(s.col[:, 1], 1e-4); bg = s.col[:, 2] / np.maximum(s.col[:, 1], 1e-4); m_ = np.clip(head * 1.5, 0, 1) * (1 - np.clip(lp * 1.5, 0, 1)) * (s.col.mean(1) > .02); lum = s.col @ np.array([.3, .6, .1], np.float32); r0, b0 = np.median(rg[ref]), np.median(bg[ref]); nw = np.stack([s.col[:, 0] * np.clip(r0 / rg, .45, 1.25) ** .85, s.col[:, 1], s.col[:, 2] * np.clip(b0 / bg, .6, 1.6) ** .7], 1); nw *= (lum / np.maximum(nw @ np.array([.3, .6, .1], np.float32), 1e-4))[:, None]; s.col = mix(s.col, nw.astype(np.float32), m_)
        s.rough = np.clip(s.rough + (vnoise(P, 300, 969) - .5) * .10 * F + .09 * F * sstep(.55, .35, s.rough) * (1 - lp) + .10 * thinz * fr, .30, .95); s.thin = np.clip(np.maximum(s.thin, np.maximum(.95 * s.g('ears'), .85 * fr * np.clip(.50 * q(.0165, nz - ez - .001, .0070) + .10 * q(0, nz - ez, .009), 0, 1))), 0, 1); return s
    def body(s, cv, fol, ck, n1, n2):
        """torse, cou, épaules et bras : mêmes soins que le visage."""
        h = s.h; P = s.P; X, Y, Z = P.T; J = h.J; tr = s.w('spine_01', 'spine_02', 'spine_03'); ua = s.sd('upperarm', 'clavicle'); nk = s.w('neck_01'); leg = s.sd('thigh', 'calf'); t = np.clip(tr + ua + nk, 0, 1); al_ = np.clip(t + s.sd('lowerarm') + .6 * leg, 0, 1); fr = sstep(.2, -.3, s.Nn[:, 1])
        s.tone(np.clip(-cv, 0, 1) * .30 * al_, [.66, .52, .47]); s.tone(np.clip(cv, 0, 1) * .22 * al_, [1.14, 1.09, 1.05])
        b1 = vnoise(P, 21, 1001); b2 = vnoise(P, 74, 1002); q = .6 * b1 + .4 * b2; s.tone(sstep(.56, .74, q) * .42 * al_, [1.14, .96, .88]); s.tone(sstep(.46, .28, q) * .42 * al_, [.82, .80, .82]); s.tone((b2 - .5) * .9 * al_ * (b2 > .5), [.90, .80, .76])
        g1 = ridge(P * [1, 1, .7], 135, .085, 1003, .9); g2 = ridge(P * [.7, 1, 1.2], 330, .10, 1004, .9); s.H -= al_ * (1 - .45 * nk) * (g1 * .00015 + g2 * .00010); s.tone(al_ * (g1 * .24 + g2 * .20), [.74, .63, .58])      # réseau de plis de la peau
        s.H += al_ * ((n2 - .5) * .00040 + (vnoise(P, 420, 1005) - .5) * .00022); po = gs(fol[0], .20) * (fol[2] > .40) * al_ * (.6 + .4 * fr); s.H -= po * .00024; s.tone(po * .80, [.56, .44, .39]); s.H -= ck * t * .00005
        v = np.clip(ridge(P * [1, 1, .55], 24, .042, 1006) * (.75 * ua + .55 * nk + .30 * tr * fr), 0, 1) * sstep(.40, .62, vnoise(P, 13, 1007)); s.H += v * .00075; s.tone(v * .55, [.84, .94, 1.02])
        for k, sg in (('l', 1), ('r', -1)):                                         # plis de l'aisselle, devant et derrière
            c = J[f'upperarm_{k}'] + [-.016 * sg, 0, -.040]
            for f_ in (-1, 1):
                for j, (dx, L) in enumerate(((-.030, .052), (-.016, .060), (-.003, .050), (.010, .036))):
                    a = c + [dx * .35 * sg, f_ * .030, -.012 * j]; b = a + np.array([(dx * .8 + .004) * sg, f_ * .012, L]); d, u = seg(P, a, b); e = (b - a) / np.linalg.norm(b - a); w = gs((P - a) @ np.cross(e, [0, 1., 0]) + (n2 - .5) * .0030, .0014) * (np.abs(np.minimum(d, 9)) < .034) * (Y * f_ > (c[1] - .02) * f_) * sstep(-.02, .20, u) * sstep(1.05, .55, u) * np.clip(tr + ua, 0, 1); s.H -= w * .00060; s.tone(w * .36, [.68, .54, .48])
        z0 = J['neck_01'][2]
        for i, dz in enumerate((.012, .034, .058)): w = gs(Z - z0 - dz - Y * .45 - (vnoise(P, 40, 1010 + i) - .5) * .006, .00065) * nk * sstep(.40, .60, vnoise(P, 55, 1013 + i)); s.H -= w * .00034; s.tone(w * .42, [.70, .57, .52])
        r = np.random.default_rng(1020); V = h.V[:HD.NB]; N_ = h.N[:HD.NB]; ok = np.nonzero((h.w('spine_02', 'spine_03') + h.side('upperarm', 'lowerarm', 'clavicle') > .7) & (N_[:, 1] < .2))[0]
        for i in r.choice(ok, 13): a = V[i]; e = np.cross(N_[i], r.normal(0, 1, 3)); e /= np.linalg.norm(e); L = r.uniform(.009, .026); d, u = seg(P, a, a + e * L); w = gs((P - a) @ np.cross(e, N_[i]) + (n2 - .5) * .0022, r.uniform(.00055, .00095)) * (d < .012) * sstep(-.05, .15, u) * sstep(1.05, .85, u); s.col = mix(s.col, lin('b08a72'), w * r.uniform(.35, .6)); s.H += w * .00020; s.rough = mix(s.rough, .42, w * .5)
        for i in r.choice(ok, 22): d = np.linalg.norm(P - V[i], axis=1); w = gs(d, r.uniform(.0008, .0016)); s.col = mix(s.col, lin('2e1a12'), w * .70); s.H += w * .00016
        s.rough = np.clip(s.rough + (vnoise(P, 260, 1030) - .5) * .13 * al_ + (b2 - .5) * .10 * al_, .30, .95)
    def paint2(s, motif=0):
        """la peinture sèche craquelle, s'écaille et garde la trace des doigts."""
        a, b = Flesh.paint2(s, motif); P = s.P; n = vnoise(P, 26, 990); big = cells(P, 300, 991); sm = cells(P, 760, 992); wear = vnoise(P, 85, 993); lines = np.exp(-(big[1] / (.05 + .05 * n)) ** 2) * sstep(.38, .56, n) + .7 * np.exp(-(sm[1] / .10) ** 2) * sstep(.55, .40, n); chip = (big[2] > .80) * sstep(.46, .66, wear); st = vnoise(P * [1, 1, 7.], 260, 994); f = np.clip(1 - .85 * lines - .85 * chip, 0, 1) * (.62 + .55 * st); f *= .55 + .45 * sstep(.22, .46, wear); f = s.R.full(f.astype(np.float32)); return np.clip(a * f, 0, 1), np.clip(b * f, 0, 1)
def flesh_of(hh, c, hl, o, N, face):
    sk = dict(c['skin'], tie3=np.array(o, float)); s = Fine(hh, N); s.mouth_in = hh.cavity; s.make(hairline=lambda V: hl(V) - .0075, **{k: v for k, v in dict(sk, brow=0.).items() if k not in ('flush', 'tie3')}); lap(f'  peau {N}'); s.enrich(sk | dict(gain=c['gain'])); mo_ = s.mouth; s.mouth = (mo_[0] * .8, *mo_[1:]) if face else mo_; FC.flesh(s, sk | dict(flush=.12, fem=0., browshade=c.get('browk', 1.))) if face else None; s.mouth = mo_; s.detail(sk, face); return s
# ---------- cheveux ----------
class HairHD(Mane):
    """cheveux tirés, plaqués au crâne : couches de mèches fines, lisière qui s'éclaircit, queue faite de vraies mèches."""
    def tuft(s, p):
        """mèches larges et inégales : 0 au creux, 1 au sommet."""
        q = p * 27 + 2.1 * np.sin(p * 5 + .6) + 1.2 * np.sin(p * 11 + 2); return .62 * (.5 + .5 * np.sin(q)) ** .8 + .38 * (.5 + .5 * np.sin(p * 71 + 2.4 * np.sin(p * 8)))
    def lift(s, p, x): return .0005 + s.th * sstep(1.0, .60, x) + .0038 * (s.tuft(p) - .45) * sstep(1, .80, x) * sstep(.02, .18, x) + (np.sin(p * 19 + 1.7 * np.sin(p * 4)) * .0005 + np.sin(p * 47 + 2 * np.sin(p * 9)) * .0003) * sstep(1, .8, x)
    def strand(s, p, x1, x0, n, dp, hi, wd, col, bow=0., root=0., v=(.515, .992), roll=0.):
        """une mèche, de la lisière (x1) vers l'attache (x0). root : hauteur du départ, 0 = planté dans la peau."""
        r = s.rg; f = np.linspace(0, 1, n) ** 1.15; q = []; nr = []; w0 = r.random() * 6
        for a in f:
            x = x1 + (x0 - x1) * a; pp = p + dp * a + bow * np.sin(a * 4 + w0) * a; t = .05 + (s.tmax(pp) - .05) * x; d = s.dir(pp, t); e = s.lift(pp, min(x, 1)) * (root + (1 - root) * sstep(0, .22, a)) + hi * np.sin(np.pi * min(a * .9 + .08, 1)); q.append(s.hit(pp, t) + d * (e if a > 0 or root else -.0004)); nr.append(d)
        g_ = s.tuft(p + dp * .5); col = (0 if g_ < .34 else 1 if g_ < .62 else 2) if col < 3 else col; s.ribbon(q, nr, wd * np.interp(f, [0, .12, .5, 1], [.62, 1, 1, .6]), col, v0=v[0], v1=v[1], roll=roll * np.sin(np.pi * f))
    def crown(s, dens=1.):
        r = s.rg; s.g.sw = None; s.cap2(84, 12, back=.16); N = lambda k: int(k * dens)
        for i in range(N(480)): s.strand((i + r.random()) / N(480) * 2 * np.pi, .89 - .08 * r.random(), .02, 7, r.normal(0, .03), .0003, r.uniform(.0050, .0085), 0, .010)
        for i in range(N(640)): p = (i + r.random()) / N(640) * 2 * np.pi; s.strand(p, .93 - .14 * r.random(), .02 + .10 * r.random(), 7, r.normal(0, .035), r.uniform(.0004, .0015), r.uniform(.0035, .0065), 1, .012, roll=r.normal(0, .22))
        for i in range(N(170)): p = r.random() * 2 * np.pi; x = .96 - .60 * r.random() ** 1.3; s.strand(p, x, max(.02, x - r.uniform(.35, .9)), 7, r.normal(0, .05), r.uniform(.0010, .0026), r.uniform(.0018, .0040), 2, .016, root=1., v=(.53, .97), roll=r.normal(0, .35))
    def border(s, n=1660, baby=390):
        """lisière poil par poil : dense derrière, rare et fine devant."""
        r = s.rg; s.g.sw = None
        for i in range(n): p = (i + r.random()) / n * 2 * np.pi; x = 1.05 - .16 * r.random() ** .62; s.strand(p, x, x - r.uniform(.25, .50), 5, r.normal(0, .045), r.uniform(.0002, .0014), r.uniform(.0040, .0085), 4 if i % 5 > 2 or x > .985 else 3, .01, v=(.62 + .09 * r.random(), .992) if i % 5 > 2 or x > .985 else (.515 + .03 * r.random(), .99))       # racines séparées, départs décalés
        W = s.hw; fy = s.f['ey']; ea = s.f['eay']
        for i in range(baby):
            p = r.random() * 2 * np.pi; o = s.hit(p, s.tmax(p)); side = ea - .046 < o[1] < ea - .010; nape = o[1] > ea; x = 1. + abs(r.normal(0, .022)) + (.004 if not nape else 0); t = .05 + (s.tmax(p) - .05) * x; d = s.dir(p, t); o = s.hit(p, t)
            if s.hl(o[None])[0] < -.016: continue
            v = s.dir(p + r.normal(0, .30), t - .15) - d; v = v / (np.linalg.norm(v) + 1e-9) + (np.array([0, .3, -1.]) * r.uniform(.2, 1.1) if side else r.normal(0, .25, 3)); nn = np.array(s.bv.find_nearest(Vector(o))[1]); nn = nn if nn @ d > 0 else -nn; v -= nn * (v @ nn); v /= np.linalg.norm(v); FC.card(s.g, o, v, nn, r.uniform(.004, .011), .00013, .912 + r.random() * .066, W, .012, lift=r.uniform(.0004, .0022), curl=r.normal(0, .35))
    def flyaway(s, n=170):
        r = s.rg
        for i in range(n):
            p = r.random() * 2 * np.pi; x = r.uniform(.25, .98); t = .05 + (s.tmax(p) - .05) * x; d = s.dir(p, t); o = s.hit(p, t) + d * s.lift(p, x) * .8; v = s.dir(p, t - .1) - d; v = v / np.linalg.norm(v) + r.normal(0, .22, 3) + d * r.uniform(.02, .20); v /= np.linalg.norm(v); L = r.uniform(.014, .046); q = [o + v * L * a + d * r.normal(0, .0006) + np.array([0, .001, -.10 * L]) * a * a * r.uniform(0, 1.6) for a in (0, .3, .65, 1.)]; s.g.sw = lambda V, o=o, L=L: np.stack([np.full(len(V), .3), np.clip(np.linalg.norm(V - o, axis=1) / L, 0, 1) * .35], 1)
            sd = np.cross(v, d); sd /= np.linalg.norm(sd) + 1e-9; a0 = .912 + r.random() * .06; s.g.grid([[c - sd * w, c + sd * w] for c, w in zip(q, (.00018, .00018, .00015, .00008))], [[(a0, y), (a0 + .012, y)] for y in (.99, .85, .70, .53)], 'hair', s.hw, out=[d] * 4)
        s.g.sw = None
    def horse(s, path, r0, locks=30, per=14, m=13):
        """queue de cheval : coeur sombre, puis des mèches groupées qui ondulent, se séparent et s'effilent."""
        r = s.rg; path = np.asarray(path, float); n = len(path); t = np.linspace(0, 1, n); tg = np.gradient(path, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); e1 = np.array([1., 0, 0]); at = lambda x, A: np.array([np.interp(x, t, A[:, j]) for j in range(3)]); prof = lambda x: np.interp(x, [0, .11, .20, .42, .72, 1, 1.2], [.36, .40, .74, .92, .72, .30, .10]); fl = .80
        rad = r0 * .60 * prof(t); k = max(3, n // 4); rad[-k:] *= np.linspace(.85, .03, k); s.g.sw = None; s.tube(path, rad, fl, 16, along(s.h, 'hair', 4, t, 'head'), bump=.05); z0, z1 = path[0][2], path[-1][2]
        for l in range(locks):
            a0 = l / locks * 2 * np.pi * 2.618; lay = np.sqrt((l + .5) / locks); ph = r.random(4) * 6; amp = r.uniform(.05, .16); ln = r.uniform(.74, 1.14)
            for i in range(per):
                da, dr_ = r.normal(0, .20), r.normal(0, .10); x0 = 0. if r.random() < .75 else r.uniform(.05, .45); x1 = ln * r.uniform(.80, 1.04) if x0 == 0 else min(ln, x0 + r.uniform(.4, .6)); xs = np.linspace(x0, x1, m if x0 == 0 else 9); q = []; nr = []
                for x in xs:
                    xc = min(x, 1.); c = at(xc, path) + tg[-1] * max(x - 1, 0) * np.linalg.norm(path[-1] - path[0]); g1 = at(xc, tg); e2 = np.cross(g1, e1); aa = a0 + da * (1 - .55 * sstep(.4, 1, x)) + amp * 3 * np.sin(x * 4.2 + ph[0]) * x; k_ = np.clip(.42 + .60 * lay + dr_ * (1 - .5 * x) + amp * .7 * np.sin(x * 6 + ph[1]) * sstep(.1, .6, x), .30, 1.35); u = e1 * np.cos(aa) + e2 * np.sin(aa) * fl; q.append(c + u * r0 * prof(x) * k_ + e1 * .006 * np.sin(x * 5 + ph[2]) * x); nr.append(u)
                f = ph[3] / 6; s.g.sw = lambda V, f=f: np.stack([np.full(len(V), f), np.clip((z0 - V[:, 2]) / (z0 - z1 + 1e-6), 0, 1) ** 2 * .7], 1); s.ribbon(q, nr, r.uniform(.0024, .0062) * np.interp(np.linspace(0, 1, len(xs)), [0, .15, .7, 1], [.7, 1, .95, .45]), min(int(np.clip(k_ - .42, 0, .59) / .2), 2), W=np.array([along(s.h, 'hair', 4, x, 'head')[0] for x in np.clip(xs, 0, 1)]), roll=r.normal(0, .30) * np.sin(np.linspace(.3, 2.8, len(xs))), v0=.992, v1=.51)
        s.g.sw = None
# ---------- yeux ----------
def lid_edges(h, k, n=44):
    """bord visible des paupières, cherché au rayon devant l'oeil : (haut, bas), points du coin interne au coin externe."""
    c, r0 = h.eye[k]; r = r0 * .985; xs = np.linspace(c[0] - .0185, c[0] + .0185, 75); zs = np.arange(c[2] - .010, c[2] + .010, .00010); U = []; L = []
    for x in xs:
        s2 = r * r - (x - c[0]) ** 2 - (zs - c[2]) ** 2; ye = np.where(s2 > 0, c[1] - np.sqrt(np.maximum(s2, 0)), 9); ys = np.array([(lambda q: q[0].y if q[0] else 9)(h.bvh.ray_cast(Vector((x, c[1] - .06, z)), Vector((0, 1, 0)))) for z in zs]); o = ys > ye + .0001
        if o.sum() < 4: continue
        i = np.nonzero(o)[0]; a, b = i[0] - 1, i[-1] + 1
        if a < 0 or b >= len(zs) or ys[a] > 8 or ys[b] > 8: continue
        U.append((x, ys[b], zs[b])); L.append((x, ys[a], zs[a]))
    out = []
    for P in (np.array(U), np.array(L)):
        for _ in range(4): P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        P = P if k == 'l' else P[::-1]; t = np.append(0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))); out.append(np.stack([np.interp(np.linspace(0, t[-1], n), t, P[:, j]) for j in range(3)], 1))
    return out
def lids(h, gl, gt, seed=4):
    """cils un à un et film humide des deux paupières. Renvoie les racines, pour suivre le clignement."""
    r = np.random.default_rng(seed); W = h.bone(('head', 1)); Rl = []; Rt = []
    for k in 'lr':
        c, r0 = h.eye[k]; sg = 1 if k == 'l' else -1; U, L = lid_edges(h, k); print('paupières', k, len(U), 'ouverture', round(float((U[:, 2] - L[:, 2]).max() * 1e3), 2), 'mm')
        for E_, up, n in ((U, 1, 105), (L, 0, 46)):
            m = len(E_)
            for i in range(n):
                u = np.clip((i + r.random()) / n * .93 + .06, 0, .999) * (m - 1); j = int(u); p = E_[j] + (E_[min(j + 1, m - 1)] - E_[j]) * (u - j); f = u / (m - 1); o = p - c; o /= np.linalg.norm(o); fan = (f - .38) * 1.0; d = np.array([sg * fan, -1., (-.30 if up else -.55)]) + r.normal(0, .07, 3); d /= np.linalg.norm(d); ln = (r.uniform(.0052, .0074) * np.interp(f, [0, .25, .75, 1], [.45, .85, 1.1, .85]) if up else r.uniform(.0020, .0034)); cu = (1.05 if up else -.12) * r.uniform(.8, 1.15); q = [p - d * .0003 + np.array([0, -.0002, .0002 if up else -.0002])]
                for a in (.33, .66, 1.): q.append(p + d * ln * a + np.array([0, 0, 1.]) * ln * cu * a * a * .62)
                sd = np.cross(d, [0, 0, 1.]); sd /= np.linalg.norm(sd); wd = np.array([.000085, .000080, .000055, .000008]) * (1 if up else .75); gl.grid([[a - sd * w, a + sd * w] for a, w in zip(q, wd)], [[(.1, y), (.2, y)] for y in (0, .3, .6, 1)], 'lash', W, out=[np.array([0, -.3, 1.])] * 4); Rl += [p] * 8
            z = 1 if up else -1; I = E_ - c; I = c + I / np.linalg.norm(I, axis=1, keepdims=True) * r0 * 1.003 - np.array([0, 0, z * .00055]); M = (E_ + I) / 2 + np.array([0, -.00012, 0]); Q = [E_ + np.array([0, -.00003, z * .00022]), M, I]; gt.grid(Q, [np.stack([np.linspace(.1, .9, m), np.full(m, y)], 1) for y in (.2, .5, .8)], 'tear', W, out=[np.array([0, -1., 0])] * 3); Rt += [*E_, *E_, *E_]
    return np.array(Rl), np.array(Rt)
def caruncle(h, g, uvp):
    """petit bourrelet rose au coin interne."""
    W = h.bone(('head', 1)); R_ = []
    for k in 'lr':
        U, L = lid_edges(h, k); sg = 1 if k == 'l' else -1; p = (U[0] + L[0]) / 2 + np.array([-sg * .0002, .0012, -.0002]); a = np.arange(12) / 12 * 2 * np.pi; P = []; 
        for t in np.linspace(.05, .5, 5) * np.pi: P.append(p + np.stack([np.cos(a) * np.sin(t) * .0026, np.full(12, -np.cos(t) * .0014), np.sin(a) * np.sin(t) * .0020], 1))
        g.grid(P, [[uvp] * 13] * 5, 'face', W, closed=True, out=np.stack([np.stack([np.cos(a), a * 0 - 1, np.sin(a)], 1)] * 5)); R_ += [p] * 60
    return np.array(R_)
# ---------- équipement ----------
class HRich(Rich):
    """mêmes pièces, arêtes plus fines."""
    def ring(s, bones, a, b, ts, off, k, nu=16, **q): Rich.ring(s, bones, a, b, ts, off, k, max(nu, 36), **q)
    def hide(s, nu=40, nv=8, **q): Rich.hide(s, 56, 9, **q)
    def cloth(s, k, back, L, w, nu=11, nv=18, **q): return Rich.cloth(s, k, back, L, w, 19, 25, **q)
    def slab(s, P, U, W, th, side):
        """étoffe vivante : plis tombants et faux plis en biais."""
        P = np.asarray(P, float); n, m = P.shape[:2]
        if np.ndim(side) == 1 and n > 20: v = np.linspace(0, 1, n)[:, None]; u = np.linspace(-.5, .5, m)[None]; a = .0052 * sstep(.05, .6, v) * (np.sin(u * 13 + 1.1 + v * 1.7) + .5 * np.sin(u * 29 - v * 2.6)) + .0016 * np.sin(u * 9 + v * 34 + 2 * np.sin(v * 7)) * sstep(0, .15, v); P = P + np.asarray(side)[None, None] * a[..., None]
        Rich.slab(s, P, U, W, th, side)
    def twist(s, pts, r, W, k='cord', strands=2, pitch=.03, sides=5, closed=True, scale=6., fat=.60, phase=0.):
        P = np.asarray(pts, float); big = strands == 3 or np.max(r) > .010
        if big and closed:                                                          # gros bourrelets : deux fois plus de points, torons ronds
            f = lambda A: np.stack([A, (9 * (A + np.roll(A, -1, 0)) - np.roll(A, 1, 0) - np.roll(A, -2, 0)) / 16], 1).reshape(2 * len(A), -1); P = f(P); W = np.repeat(W, 2, 0) if np.ndim(W) == 2 else W; sides += 3; pitch = .115 if strands == 2 else pitch
        Rich.twist(s, P, r, W, k, strands, pitch, sides, closed, scale, fat, phase)
    def cord_(s, pts, r, W, k='rope', sides=5, closed=False, scale=1., cap=True): Rich.cord_(s, pts, r, W, k, max(sides, 7), closed, scale, cap)
    def wrap(s, k, t0, t1, key=None, turns=7, jade=0):
        """bande de coton d'un seul tenant, enroulée du coude au poignet : chaque tour serre le précédent, bord effiloché, lien et noeud."""
        h = s.h; bn = (f'lowerarm_{k}', f'hand_{k}'); a = h.J[bn[0]]; b = h.J[bn[1]]; d = b - a; L = np.linalg.norm(d); d = d / L; e1 = np.array([0, -1., 0]); e1 -= d * (e1 @ d); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); V = h.V[:HD.NB][h.w(*bn) > .4] - a; ts = np.linspace(t0 - .05, min(t1 + .05, .99), 30); th_ = np.arange(65) / 64 * 2 * np.pi; Ra = []; Ce = []
        for t in ts: q = V[np.abs(V @ d - t * L) < .007]; q = np.stack([q @ e1, q @ e2], 1); c = (q.max(0) + q.min(0)) / 2; Ra.append(hull_r(q - c, th_)); Ce.append(c)
        Ra, Ce = (np.stack([np.convolve(np.pad(A[:, j], 2, 'edge'), np.ones(5) / 5, 'valid') for j in range(A.shape[1])], 1) for A in (np.array(Ra), np.array(Ce))); dt = ts[1] - ts[0]; r = np.random.default_rng(91 if k == 'l' else 92); key = f'arm{k.upper()}'
        def at(t, th, off):
            t, th, off = np.broadcast_arrays(np.asarray(t, float), th, off); f = np.clip((t - ts[0]) / dt, 0, len(ts) - 1.001); i = f.astype(int); f = f - i; g_ = (th % (2 * np.pi)) / (2 * np.pi) * 64; j = np.minimum(g_.astype(int), 63); g_ = g_ - j; R_ = (Ra[i, j] * (1 - g_) + Ra[i, j + 1] * g_) * (1 - f) + (Ra[i + 1, j] * (1 - g_) + Ra[i + 1, j + 1] * g_) * f + off; c = Ce[i] * (1 - f)[..., None] + Ce[i + 1] * f[..., None]; N_ = np.cos(th)[..., None] * e1 + np.sin(th)[..., None] * e2
            return a + d * (t * L)[..., None] + c[..., 0:1] * e1 + c[..., 1:2] * e2 + N_ * R_[..., None], N_
        put = lambda P, U, N_: s.g.grid(P, U, 'gear', h.near(P.reshape(-1, 3)), out=N_); wd = .0290 / L; turns = 7; st = (t1 - t0 - wd) / turns; C_ = np.array([.03, 0, .10, .42, .78, 1.]); O_ = np.array([.0008, .0032, .0039, .0032, .0020, .0011]); th0 = r.uniform(0, 6); edge = lambda s_: .0010 / L * (np.sin(s_ * 9.1 + th0) + .7 * np.sin(s_ * 21.7)) + .0012 / L * np.sin(s_ * 2.3 + 1)
        nu = 26
        for i in range(turns + 1):
            x = np.linspace(0, 1, nu + 1); S_ = i + x; th = th0 + x * 2 * np.pi; T_ = t0 + st * np.minimum(S_, turns)[None] + wd * C_[:, None] + edge(S_)[None] * (1 - C_[:, None]); wr = .00042 * np.sin(C_[:, None] * 11 + S_[None] * 7.3) * np.sin(S_[None] * 17 + 1) + .0005 * np.sin(S_[None] * 5.1 + 2); P, N_ = at(T_, th[None], O_[:, None] + wr * np.array([0, 1, 1, 1, .7, .2])[:, None] + .0004 * (i == turns)); v0 = .17 + .22 * (i % 3); put(P, uv(key, np.broadcast_to(.02 + .96 * x, T_.shape), v0 + .20 * np.broadcast_to(C_[:, None], T_.shape)), N_)
        def thread(t, th, dt_, dh, off):                                            # fil tiré du bord
            f = np.array([0, .5, 1.]); P, N_ = at(t + dt_ * f, th + dh * f ** 1.5, off + .0012 * f * r.random()); sd = np.cross(P[-1] - P[0], N_[0]); sd /= np.linalg.norm(sd) + 1e-9; w = np.array([.00022, .00020, .00008])[:, None] * sd; q = r.uniform(.2, .8); put(np.stack([P - w, P + w], 1), np.stack([uv(key, np.array([q, q + .003]), np.full(2, .3 + .03 * y)) for y in f]), np.stack([N_, N_], 1))
        for _ in range(75): s_ = r.uniform(0, turns + .9); thread(t0 + st * min(s_, turns) + edge(s_), th0 + s_ * 2 * np.pi, -r.uniform(.0018, .0055) / L, r.normal(0, .06), .0034)
        # lien étroit, noeud plat et deux bouts qui pendent
        q = h.J[f'thumb_01_{k}'] - b; tk = np.arctan2(q @ e2, q @ e1) + (.35 if k == 'l' else -.35); t = t1 - .085; x = np.linspace(0, 1, 37)
        for dz, sl in ((0, .010), (.0042 / L, -.012)):
            c_ = np.array([-1, -.8, 0, .8, 1.]); P, N_ = at(t + dz + sl * np.sin(x * 2 * np.pi)[None] + c_[:, None] * .0030 / L, (tk + x * 2 * np.pi)[None], np.array([.0030, .0052, .0060, .0052, .0030])[:, None] + .0002 * np.sin(x * 40)[None]); put(P, uv(key, np.broadcast_to(.02 + .96 * x, P.shape[:2]), np.broadcast_to(.45 + .04 * c_[:, None], P.shape[:2])), N_)
        O, N0 = at(t, tk, .0056); tx = np.cross(d, N0); u_ = np.linspace(0, 2 * np.pi, 15); P = []; Nn = []
        for f in np.linspace(.02, .60, 6) * np.pi: v_ = np.outer(np.cos(u_), d) * .0058 + np.outer(np.sin(u_), tx) * .0072; P.append(O + v_ * np.sin(f) * (1 + .12 * np.sin(u_ * 3 + 1))[:, None] + N0 * .0052 * np.cos(f)); Nn.append(v_ / .006 * np.sin(f) + N0 * np.cos(f))
        put(np.array(P), np.stack([uv(key, .3 + .06 * np.cos(u_) * y, .5 + .10 * np.sin(u_) * y) for y in np.linspace(.05, 1, 6)]), np.array(Nn))
        for sg, ln, dh in ((1, .040, .55), (-1, .031, .85)):
            f = np.linspace(0, 1, 9); wv = (.0030 + .0030 * f ** .6)[None] * np.array([-1, -.4, .4, 1])[:, None]; P, N_ = at(t - sg * .001 / L + (-.55 if sg > 0 else -.9) * ln / L * f[None] + wv / L * .75, tk + sg * dh * f[None] ** .9 + wv * .6 / .03, .0066 - .0010 * f[None] + .0014 * np.sin(f * 7 + sg)[None] + .0006 * np.sin(wv * 900)); put(P, uv(key, np.broadcast_to(.2 + .12 * f, P.shape[:2]), np.broadcast_to(.6 + .07 * np.array([-1, -.4, .4, 1])[:, None], P.shape[:2])), N_)
            for _ in range(9): e = r.uniform(-1, 1) * .0055; thread(t - sg * .001 / L + (-.55 if sg > 0 else -.9) * ln / L + e / L * .75, tk + sg * dh + e * .6 / .03, -r.uniform(.002, .006) / L, sg * r.uniform(0, .12), .0060)
        if jade:
            P, W = s.band(None, bn, bn[0], bn[1], t1 + .030, .0045, .0012, 'cord', 28, .012)
            for i in range(0, 28, 2): s.bead(P[i], .0052, ('jade', 'jade', 'coral')[(i // 2) % 3], W[i], P[(i + 1) % 28] - P[i - 1], 1.2, 6, 4)
    def bead(s, c, r, k='jade', W=None, ax=(0, 0, 1), long=1., n=8, m=5): Rich.bead(s, c, r, k, W, ax, long, max(n, 10) if r > .0045 else n, max(m, 6) if r > .0045 else m)
    def feather(s, o, d, up, L, w, col='green', W=None, bend=.25, n=7, jag=0, wfn=None): Rich.feather(s, o, d, up, L, w, col, W, bend, max(n, 12), jag * 1.6, wfn)
def hair_all(c, H, b, path, o, d):
    H.crown(); H.border(); H.flyaway(); lap('  crâne'); e1 = np.array([1., 0, 0]); e2 = np.cross(d, e1); tr = c['tieR']; ax_ = [o - d * .013, o - d * .006, o + d * .001, o + d * .010, o + d * c['tieL']]; H.tube(np.array(ax_), tr * np.array([1.35, 1.25, 1.04, .93, .80]), 1., 28, bump=.03, v0=.5, v1=.25)
    for i in range(90):                                                             # les cheveux remontent du crâne dans le lien
        a = i / 90 * 2 * np.pi + H.rg.normal(0, .05); u = e1 * np.cos(a) + e2 * np.sin(a); k = H.rg.uniform(.98, 1.10); S0 = lambda q, e: (lambda z: np.array(z[0]) + np.array(z[1]) * (1 if np.array(z[1]) @ d > 0 else -1) * e)(H.bv.find_nearest(Vector(ax_[0] + u * tr * q))); H.ribbon([S0(3.4, .0030), S0(2.3, .0046), ax_[2] + u * tr * k * 1.14, ax_[3] + u * tr * k * .94], [u * .4 + d, u * .7 + d * .7, u, u], H.rg.uniform(.004, .007), int(H.rg.integers(0, 3)), v0=.515, v1=.97)
    wrap_tie(H, b, o + d * .002, d, c['tieR'] * .92, c['tieL'], turns=7); H.horse(np.vstack([np.linspace(o + d * .004, path[0], 4)[:-1], path]), c['r'] * .74); fe = c.get('plumes')
    e1 = np.array([1., 0, 0]); tr, tl = c['tieR'], c['tieL']
    for i in range(fe['n']): a = (i / max(fe['n'] - 1, 1) - .5) * fe.get('fan', 1.6); dr = d * fe.get('up', .5) + np.array([np.sin(a), 0, np.cos(a)]) + np.array([0, fe.get('back', .35), 0]); b.feather(o + d * tl * .5 + e1 * np.sin(a) * tr, dr, [0, -1, .2], fe['L'] * (1 - .18 * abs(a)), fe['w'], fe['col'][i % len(fe['col'])], H.hw, fe.get('bend', .25), 18, jag=.6)
# ---------- assemblage ----------
def plain(name, rgb, r):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = 0; m.use_backface_culling = False; return m
def build_hd():
    c, h, o, d, path = base(); f = HR.frame(h); hl0 = FC.wild(FC.line(h, c.get('hl', 0), 1., .8), .0042, c['hseed']); hl = lambda V: (lambda V: hl0(V) + .0075 * gs(np.abs(V[:, 0]) - .052, .014) * (V[:, 1] < f['ey'] + .045) + .017 * gs(V[:, 1] - f['eay'] + .030, .017) * (np.abs(V[:, 0]) > .05) * sstep(f['ez'] - .035, f['ez'] - .010, V[:, 2]))(np.asarray(V, float)); FX = RG_.correctives(h); D = {k: v[:13380] for k, v in morphs(h).items()}; V = h.V[:13380]; inn = PL.inner(h); fine, wide = HD.curvature(h); on0, wuv0 = FC.split(h)
    cav = (h.w('head') > .5) & HE.inner_mouth(h, f); cav &= smooth_op(h)(cav.astype(float)) > .60; cav &= V[:, 2] > V[h.G['lips'][:13380] > .5][:, 2].mean() - .028; lap('base, os, formes')
    X_ = densify(h, dict(inn=inn.astype(float), cav=cav.astype(float), fine=fine, wide=wide, **{'D' + k: v for k, v in D.items()}, **{'F' + k: v for k, v in FX.items()})); NB_ = HD.NB; h.open = sstep(.55, .15, h.sm(X_['inn'], 3)); h.cavity = X_['cav'] > .5; inn = X_['inn'] > .5; patch(curvature=lambda _: (X_['fine'], X_['wide']), smooth_op=lambda _: lambda x: h.sm(x) if np.ndim(x) == 1 else np.stack([h.sm(q) for q in x.T], 1)); h.V[:NB_] += X_['Dblink'] * .15; X_['Dblink'] = X_['Dblink'] * .85; renew(h); sculpt_hd(h); lap('sculpture')
    q = h.V[:NB_]; Q = q.copy(); 
    for _ in range(6): Q = np.stack([h.sm(x) for x in Q.T], 1)
    cv = ((q - Q) * h.N).sum(1); h.cav = np.clip(h.sm(cv, 2) / .00022, -1.5, 1.5); V = h.V[:NB_]
    # peau : visage puis corps
    on = np.repeat(on0, 16); wuv = quad_uv(quad_uv(wuv0)); hf = copy.copy(h); hf.bUV = wuv; hf.tuv = np.concatenate([wuv[:, [0, 1, 2]], wuv[:, [0, 2, 3]]]); I = {}; pn = 'hero'; one = lambda x: x * 0 + 1
    R_, G_ = None, None; paints = {}
    for key, hh, N, face, nm in (('f', hf, SF, 1, 'face'), ('s', h, SS, 0, 'skin')):
        cache = [f'{TMP}/pre_{key}_{t}.npy' for t in ('c', 'n', 'o', 'p', 'm')]
        if key in os.environ.get('HD_KEEP', '') and os.path.exists(cache[-1]):          # reprise : planches de peau déjà calculées
            for t, nq in (('c', 'col'), ('n', 'nrm'), ('o', 'orm')): A_ = np.load(f'{TMP}/pre_{key}_{t}.npy').astype(np.float32) / 65535; I[key + t] = T.image(f'{pn}_{nm}_{nq}', A_ ** 2.2 if t == 'c' else A_, t != 'c')
            paints[key] = tuple(np.load(cache[3]).astype(np.float32) / 255); z = np.load(cache[4])
            if face: car, mouth, eyec = tuple(z[:2]), tuple(z[2:5]), tuple(z[5:9])
            lap(f'planche {nm} reprise'); continue
        s = flesh_of(hh, c, hl, o, N, face); C, Nm, Rg = s.maps(eyes=False); Th = s.R.full(s.thin, 0)
        if face:                                                                    # coin libre : rose de la caroncule
            fr = s.R.idx < 0; b = N // 64; free = fr[:N // b * b, :N // b * b].reshape(N // b, b, N // b, b).all((1, 3)); y, x = np.argwhere(free)[0]; C[y * b:(y + 1) * b, x * b:(x + 1) * b] = lin('8e4a40'); Nm[y * b:(y + 1) * b, x * b:(x + 1) * b] = [.5, .5, 1]; Rg[y * b:(y + 1) * b, x * b:(x + 1) * b] = .30; Th[y * b:(y + 1) * b, x * b:(x + 1) * b] = .6; car = ((x + .5) * b / N, (y + .5) * b / N); mouth = s.mouth; eyec = s.eyec
        I[key + 'c'] = T.image(f'{pn}_{nm}_col', C); I[key + 'n'] = T.image(f'{pn}_{nm}_nrm', Nm, True); I[key + 'o'] = T.image(f'{pn}_{nm}_orm', np.stack([one(Rg), Rg, Th], -1), True)
        for t, A_ in (('c', np.clip(C, 0, 1) ** (1 / 2.2)), ('n', Nm), ('o', np.stack([one(Rg), Rg, Th], -1))): np.save(f'{TMP}/pre_{key}_{t}.npy', (np.clip(A_, 0, 1) * 65535).astype(np.uint16))
        if face: np.save(f'{TMP}/pre_f_k.npy', s.R.full(s.corner.astype(np.float32)))
        del C, Nm, Th, Rg, A_; a, b_ = s.paint2(0); paints[key] = (a, b_); np.save(cache[3], (np.stack([a, b_]) * 255).astype(np.uint8)); np.save(cache[4], np.array([*car, *mouth, *eyec]) if face else np.zeros(1)); del s; lap(f'planche {nm}')
    # équipement
    g = Geo(h); b = HRich(h, g); b.gc = g; dress_up(c, h, b); zp = b.zp; b.briefs(h.bF0, h.bUV0); lap('équipement')
    tor = h.w('pelvis', 'spine_01', 'spine_02', 'spine_03') > .5; hid = tor & (V[:, 2] > zp + .035) & (V[:, 2] < zp + .125); hv = hl(V); hid |= (hv > .030) & (h.G['ears'][:NB_] < .1) & (h.w('head') > .5)
    for e, (u0, u1) in (('l', c.get('armL', (.40, .86))), ('r', c.get('armR', (.50, .86)))):                                 # peau cachée sous les bandes
        a_, b_ = h.J[f'lowerarm_{e}'], h.J[f'hand_{e}']; u = (V - a_) @ (b_ - a_) / ((b_ - a_) @ (b_ - a_)); hid |= (np.linalg.norm(V - a_ - u[:, None] * (b_ - a_), axis=1) < .075) & (u > u0 + .02) & (u < u1 - .02)
    for e in 'lr': ce, r = h.eye[e]; hid |= (np.linalg.norm(V - ce, axis=1) < r * 1.6) & (V[:, 1] > ce[1] + .001) & inn
    q = np.abs(np.arctan2(V[:, 0], -(V[:, 1] - b.cy))); In = .008 * sstep(.80, 1.05, q) * sstep(zp - .185, zp - .12, V[:, 2]) * sstep(zp + .06, zp + .02, V[:, 2]) * (h.w('pelvis', 'thigh_l', 'thigh_r', 'spine_01') > .6); VB = V - h.N * In[:, None]
    # densité du corps : visage au plus fin, tronc caché au plus simple
    B0 = V[h.bF0].mean(1); ex, ey, ez, er = eyec; mx, mz, my = mouth; hd = h.w('head')[h.bF0].mean(1) > .5; A = np.abs(B0[:, 0]); lev = np.zeros(len(B0), int); hands = h.side('hand', *[f'{x}_0{i}' for x in (*FINGERS, 'thumb') for i in (1, 2, 3)])[h.bF0].mean(1) > .3; lev[hd | hands | (h.w('neck_01', 'spine_03')[h.bF0].mean(1) + h.side('clavicle', 'upperarm', 'lowerarm')[h.bF0].mean(1) > .5)] = 1; ff = hd & (B0[:, 1] < ey + .022) & (B0[:, 2] > mz - .050) & (B0[:, 2] < ez + .030) & ((np.hypot((A - ex) / 1.35, B0[:, 2] - ez) < .0138) | ((A < .0170) & (np.abs(B0[:, 2] - (mz + .025)) < .017)) | ((A < .030) & (np.abs(B0[:, 2] - mz) < .0105))) & ~h.cavity[h.bF0].all(1) & (h.N[h.bF0].mean(1)[:, 1] < .3); bas = h.w('neck_01', 'spine_03')[h.bF0].mean(1) + h.side('clavicle', 'upperarm')[h.bF0].mean(1); lev[(bas > .5) & (h.N[h.bF0].mean(1)[:, 1] > .0)] = 0; lev[hands & (h.N[h.bF0].mean(1)[:, 2] < .0)] = 0; lev[hd & h.cavity[h.bF0].all(1)] = 0; lev[hd & (hv[h.bF0].min(1) > .012)] = 0; lev[ff] = 2; hq = hid[h.bF0].all(1); lev[hq] = 0; print('quads fins', (lev == 2).sum(), 'moyens', (lev == 1).sum(), 'tête', ((lev == 1) & hd).sum(), 'mains', ((lev == 1) & hands).sum(), 'simples', (lev == 0).sum())
    P_ = adapt(h, lev); P_ = [(a, r) for a, r in P_ if not hid[a].all()]; ids = np.unique(np.concatenate([a for a, _ in P_])); mp = np.full(NB_, -1); mp[ids] = np.arange(len(ids)); gb = Geo(h); fu = on; gb.add(VB[ids], [mp[a] for a, _ in P_], [[(wuv if fu[r[0][0]] else h.bUV)[i, j] for i, j in r] for _, r in P_], 'skin', h.W[ids]); gb.M = ['face' if fu[r[0][0]] else 'skin' for _, r in P_]; nbody = gb.n; rc = caruncle(h, gb, car); lap('corps adapté')
    ge = Geo(h); HR.eyes(h, ge, uv=(.5, .66), r=.32, mat='eye', ns=44, rings=(6, 12, 18, 24, 29, 34, 40, 50, 62, 76, 95)); jaw = FC.teeth(h, ge, mouth); ne = ge.n; gl = Geo(h); gt = Geo(h); rl, rt = lids(h, gl, gt); gh = Geo(h); FC.brows(h, gh, eyec, 1.9, c.get('browk', 1.), c['hseed']); nb = gh.n; lap('yeux, cils, sourcils'); H = HairHD(h, gh, hl, c['tie'], thick=.0042, seed=c['hseed']); hair_all(c, H, b, path, o, d); lap('cheveux')
    n0 = len(V); lb = np.concatenate(gh.V)[:nb]; chin = int(np.argmin(np.linalg.norm(V - [0, my + .010, mz - .035], axis=1))); mo = {}; tr = KD(V)
    def foll(dv, P): j, w = tr(P); return (dv[j] * w[..., None]).sum(1)
    for k in D:
        dv = X_['D' + k]; ee = np.zeros((ge.n, 3)); hh = np.zeros((gh.n, 3)); hh[:nb] = foll(dv, lb)
        for a, e, sh in jaw: ee[a:e] = dv[chin] * sh * .92
        mo[k] = (np.concatenate([dv[ids], foll(dv, rc)]), ee, hh, foll(dv, rl), foll(dv, rt))
    for k in FX: mo[k] = (np.concatenate([X_['F' + k][ids], rc * 0]), np.zeros((ge.n, 3)), np.zeros((gh.n, 3)), rl * 0, rt * 0)
    RG_.share_geo(h, gb, ge, gh, g, gl, gt); st = c['st']; CG, NG, RG, TG = GR.maps(st); TG = dye(TG); TB = np.zeros_like(RG); extra_maps(st, CG, NG, RG, TB); matte(st, TB); wear_gear(CG, NG, RG, TB); CH, NH, OH, AH = HD.hair_maps(2048, '0b0807', 0., 1, deep=True); CH, AH = FC.fine_hair(CH, AH, OH, c.get('browtone', '2b1b14'), N=2048); CH, OH = strands_look(CH, OH, AH); CE = FC.eye_map(2048, '0d0604', 0); v_ = (np.arange(2048) + .5) / 2048; ir = np.hypot((v_[None] - .5) / .32, (v_[:, None] - .66) / .32); CE = CE * (1 - .52 * sstep(.475, .43, ir) * (v_ > .32)[:, None])[..., None]      # iris presque noir
    I |= dict(gc=T.image(f'{pn}_gear_col', CG), gn=T.image(f'{pn}_gear_nrm', NG, True), go=T.image(f'{pn}_gear_orm', np.stack([one(RG), RG, TB], -1), True), hc=T.image(f'{pn}_hair_col', CH, alpha=AH), hn=T.image(f'{pn}_hair_nrm', NH, True), ho=T.image(f'{pn}_hair_orm', OH, True), ec=T.image(f'{pn}_eye_col', CE)); lap('planches')
    M = dict(face=pbr('MAT_player_face', I['fc'], I['fn'], I['fo'], thin=True), skin=pbr('MAT_player_skin', I['sc'], I['sn'], I['so'], thin=True), gear=pbr('MAT_player_gear', I['gc'], I['gn'], I['go'], double=True, thin=True), hair=pbr('MAT_player_hair', I['hc'], I['hn'], I['ho'], double=True, alpha=True), eye=pbr('MAT_player_eye', I['ec'], None, None), lash=plain('MAT_player_lash', (.012, .008, .006), .6), tear=plain('MAT_player_tear', (.3, .2, .17), .05))
    ob = dict(body=gb.build('body', M, h.arm, True), eyes=ge.build('eyes', M, h.arm, True), hair=gh.build('hair', M, h.arm, True), lash=gl.build('lash', M, h.arm, True), tear=gt.build('tear', M, h.arm, True), gear=g.build('gear', M, h.arm, True))
    for j, k in enumerate(('body', 'eyes', 'hair', 'lash', 'tear')):
        for m in mo: a = ob[k].data.attributes.new('m_' + m, 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', mo[m][j].astype(np.float32).ravel())
    print('TRIANGLES', {k: tris(q) for k, q in ob.items()}, 'total', sum(tris(q) for q in ob.values())); h.o.hide_render = True; return dict(h=h, c=c, obs=ob, I=I, M=M, tint=TG, paints=paints)
def KD(V):
    from mathutils.kdtree import KDTree
    t = KDTree(len(V))
    for i, p in enumerate(V): t.insert(p, i)
    t.balance()
    def f(P):
        J = []; W = []
        for p in P: q = t.find_n(Vector(p), 4); J.append([x[1] for x in q]); w = np.array([1 / (x[2] + 1e-5) for x in q]); W.append(w / w.sum())
        return np.array(J), np.array(W)
    return f
def wear_gear(C, Nm, Ro, Th):
    """usure et fibres au plus près : fils tirés, poils de corde, griffures, crasse dans les creux, arêtes polies."""
    for j, (k, ((x, y, w, h), (Lw, Lh))) in enumerate(GR.R.items()):
        sl = (slice(y, y + h), slice(x, x + w)); X, Y = np.meshgrid((np.arange(w) + .5) / w * Lw, (np.arange(h) + .5) / h * Lh); per = lambda m: max(Lw / m, 3); hi = band(h, w, per(.0016), per(.0005), 700 + j); md = band(h, w, per(.016), per(.004), 720 + j); lo = band(h, w, per(.12), per(.03), 740 + j)
        if k in ('jade', 'coral', 'shell', 'bone', 'ear', 'plume', 'dark'): Ro[sl] = np.clip(Ro[sl] + .05 * md + .03 * hi, .10, .95); C[sl] *= (1 + .05 * md)[..., None]; continue
        if k in ('armL', 'armR'): c_, H_, r_ = GR.cotton(X, Y, w / Lw, 'cdb88e', 640 + j, .0013, .8); C[sl] = np.clip(c_ * (1 + .10 * lo - .10 * md)[..., None], 0, 1); Nm[sl] = T.normal_from(H_ * 1.3, w / Lw, h / Lh); Ro[sl] = r_                    # bandes : toile unie, les tours sont modelés
        fib = band(h, w, per(.006), per(.0008), 760 + j, (6, 1) if k in ('rope', 'cord') else (1, 1)); soil = np.clip(.5 * lo + .4 * md - .35, 0, .7); worn = np.clip(.6 * md - .5 * lo - .55, 0, .6); cl_ = k in ('front', 'back'); soil, worn = (soil * .38, worn * .35) if cl_ else (soil, worn); H = .00006 * hi + .00010 * fib * (k in ('rope', 'cord', 'headb', 'front', 'back', 'armL', 'armR', 'ankle', 'brief'))
        if k in ('belt', 'leather', 'knee', 'wood'):                               # griffures
            r = np.random.default_rng(780 + j); sc = np.zeros((h, w), np.float32)
            for _ in range(int(700 * Lw * Lh / .1)):
                x0, y0, a, L, q = r.uniform(0, Lw), r.uniform(0, Lh), r.normal(.5, .7), r.uniform(.004, .022), r.uniform(.3, 1); n = int(L / Lw * w * 1.4) + 2; t = np.linspace(0, 1, n); i = ((x0 + np.cos(a) * L * t) / Lw * w).astype(int); jj = ((y0 + np.sin(a) * L * t + .0006 * np.sin(t * 5)) / Lh * h).astype(int); o = (i >= 0) & (i < w) & (jj >= 0) & (jj < h); sc[jj[o], i[o]] = np.maximum(sc[jj[o], i[o]], q * np.sin(np.pi * t[o]))
            sc = np.clip(T.blur(sc, .7) * 1.6, 0, 1); C[sl] = mix(C[sl], np.minimum(C[sl] * 1.7 + .02, 1), sc * .55); H = H - sc * .00012; Ro[sl] = np.clip(Ro[sl] + .10 * sc, 0, 1)
        C[sl] = np.clip(mix(mix(C[sl], C[sl] * np.array([.52, .43, .35]), soil), np.minimum(C[sl] * 1.28 + .015, 1), worn) * (1 + .07 * hi + .06 * fib)[..., None], .002, 1); Ro[sl] = np.clip(Ro[sl] - .10 * worn + .05 * soil + .03 * hi, .2, .97); q = T.normal_from(H, w / Lw, h / Lh); Nm[sl] = np.clip(Nm[sl] + (q - [.5, .5, 1]) * [1, 1, 0], 0, 1)
def strands_look(C, O, A):
    """cheveux noirs : creux sombres et mats, brins inégaux en reflet, pour que la lumière se brise d'une mèche à l'autre."""
    N = C.shape[0]; r = np.random.default_rng(70); h = N // 2; w = N // 5; x = np.repeat(r.normal(0, 1, N // 3 + 1), 3)[:N].astype(np.float32); C = C * np.array([.74, .71, .72], np.float32) * (1 + .22 * x)[None, :, None]; O = O.copy(); O[..., 1] = np.clip(O[..., 1] + .13 + .10 * x[None], .42, .92)
    for c, (kc, ka, kr) in enumerate(((.50, .45, .16), (.95, .82, .04), (1.45, 1., -.05))): s_ = (slice(h, N), slice(c * w, (c + 1) * w)); C[s_] *= kc; O[s_ + (0,)] *= ka; O[s_ + (1,)] = np.clip(O[s_ + (1,)] + kr, .42, .95)
    return np.clip(C, .0015, 1), O
def bake_hd(D):
    """occlusion : visage 2048, le reste 1024, agrandie en douceur puis mêlée au canal R et un peu à la couleur."""
    sc = cycles(40); w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.light_settings.distance = .30; im = {}; ob = D['obs']
    for k in ('face', 'skin', 'gear', 'hair'):
        m = D['M'][k]; z = 2048 if k == 'face' and SF > 1024 else 1024; i = bpy.data.images.new('ao_' + k, z, z); i.colorspace_settings.name = 'Non-Color'; i.generated_color = (1, 1, 1, 1); n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = i; m.node_tree.nodes.active = n; im[k] = (i, n)
    for k in ('eyes', 'lash', 'tear'): ob[k].hide_render = True
    select(ob['body'], ob['gear'], ob['hair']); sc.render.bake.target = 'IMAGE_TEXTURES'; sc.render.bake.margin = 6; sc.render.bake.use_clear = True; bpy.ops.object.bake(type='AO')
    for k in ('eyes', 'lash', 'tear'): ob[k].hide_render = False
    for k, (i, n) in im.items():
        A = T.blur(T.pixels(i)[..., 0], 1.); D['M'][k].node_tree.nodes.remove(n); z = i.size[0]; bpy.data.images.remove(i)
        if k == 'hair':                                                             # mèches moins traversées par le contre-jour
            I = D['I']['ho']; P = T.pixels(I); P[..., 2] *= .35; I.pixels.foreach_set(P.ravel()); I.update(); I.save(); del P; continue
        if k == 'skin': A = .38 + .62 * A                                           # cuisses à l'ombre, jamais noires
        if k == 'face':
            A = .36 + .64 * A; co = np.load(f'{TMP}/pre_f_k.npy'); co = T.shrink(co, co.shape[0] // z) if co.shape[0] > z else co; A = 1 - (1 - A) * (1 - np.clip(co, 0, 1))      # coin de l'oeil : aucun creux noirci
        if k == 'gear':
            for q in ('rope', 'cord'): (x, y, w_, h_), _ = GR.R[q]; A[y * z // GR.G:(y + h_) * z // GR.G + 1, x * z // GR.G:(x + w_) * z // GR.G + 1] = .9
        for t in 'co':
            I = D['I'][k[0] + t]; P = T.pixels(I); r = P.shape[0] // z; B = zoom(A, r)
            if t == 'c': f = 1 - .34 * (1 - B); P[..., :3] *= np.stack([f, f ** 1.12, f ** 1.2], -1) ** (1 / 1.6)
            else: P[..., 0] *= B
            I.pixels.foreach_set(P.ravel()); I.update(); I.save(); del P
    fold_uv(ob['gear']); lap('occlusion')
def zoom(A, r):
    if r == 1: return A
    for ax in (0, 1): n = A.shape[ax]; x = np.clip((np.arange(n * r) + .5) / r - .5, 0, n - 1); i = np.minimum(x.astype(int), n - 2); f = (x - i).astype(np.float32); f = f[:, None] if ax == 0 else f[None]; A = np.take(A, i, ax) * (1 - f) + np.take(A, i + 1, ax) * f
    return A
def run(js, *a):
    import subprocess
    r = subprocess.run(['zsh', '-c', f'source ~/.nvm/nvm.sh >/dev/null; cd "{ROOT}"; nvm use >/dev/null; node blender/scripts/{js} "$@"', 'x', *map(str, a)], capture_output=True, text=True); print(r.stdout[-4000:], r.stderr[-1500:]); assert r.returncode == 0
def ship_hd(D):
    h = D['h']; ob = D['obs']; L = bpy.context.scene.collection.objects
    if h.o.name in L: L.unlink(h.o)
    a, b = D['paints']['s']; k = max(1, a.shape[0] // 2048); tint = D['tint']; T.image('hero_paint', np.stack([T.shrink(a, k), T.shrink(b, k), tint if tint.shape[0] == a.shape[0] // k else T.shrink(tint, tint.shape[0] // (a.shape[0] // k))], -1), True); a, b = D['paints']['f']; k = max(1, a.shape[0] // 2048); a, b = T.shrink(a, k), T.shrink(b, k); T.image('hero_paint_face', np.stack([a, b, a * 0], -1), True)
    select(ob['eyes'], ob['hair'], ob['lash'], ob['tear'], ob['body']); bpy.context.view_layer.objects.active = ob['body']; bpy.ops.object.join(); o = ob['body']; o.name = o.data.name = 'CHR_hero_hd_LOD0'; me = o.data; mo = {}; NM = [*MORPHS, *(f'{n}_{q}' for n in RG_.CORR for q in 'lr')]
    for m in NM: at = me.attributes['m_' + m]; v = np.empty(len(me.vertices) * 3, np.float32); at.data.foreach_get('vector', v); mo[m] = v.reshape(-1, 3).copy()
    for m in NM: me.attributes.remove(me.attributes['m_' + m])
    keys(o, mo); g = ob['gear']; g.name = g.data.name = 'CHR_hero_hd_LOD0_gear'; V = np.concatenate([verts(o), verts(g)]); assert np.abs(V).max() < 2.6 and np.isfinite(V).all(), 'sommet perdu'; print('bornes', V.min(0).round(3), V.max(0).round(3)); raw = f'{TMP}/hero_hd_raw.glb'; select(o, g, h.arm)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT', export_vertex_color='NONE', export_animations=False, export_image_format='AUTO', export_cameras=False, export_lights=False, export_extras=False, export_skins=True, export_influence_nb=4, export_def_bones=False, export_morph_normal=False); lap('glb brut'); run('chr_hero_hd_pack.mjs', raw, OUT, TMP); lap('compressé')
if SG > 2048:
    GR.G = SG
    for k_, ((x_, y_, w_, h_), m_) in list(GR.R.items()): GR.R[k_] = ((x_ * 2, y_ * 2, w_ * 2, h_ * 2), m_)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--python') + 2:]; E.reset()
    if 'clay' in a: c, h, o, d, path = base(); X_ = densify(h, dict(inn=PL.inner(h).astype(float))); h.open = sstep(.55, .15, h.sm(X_['inn'], 3)); sculpt_hd(h); clay(h, 'clay'); lap('argile')
    else: D = build_hd(); bake_hd(D); ship_hd(D)
