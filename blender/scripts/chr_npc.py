"""Public animé : chaque variante de chr_crowd est exportée AVEC son squelette (24 os), ses matières répétables et ses poids de souplesse.
Aucune cuisson : étoffes, bois, jade et plumes gardent leur trame de près ; le visage a sa couche à lui (cylindre, 0,7 mm par pixel).
usage : chr_npc.py [make v1 v2 ...|all] [cloth]     puis node chr_npc_pack.mjs
Sorties dans $CHR_TMP/npc : <variante>.json/.bin (maillage complet), <variante>_{b,f}{c,n}.png (peau, visage), m_<matière>{c,n}.png"""
import gzip
import sys, os, copy, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_lib import *
import chr_skin, chr_hair as HR, chr_tex as T, chr_crowd as CC, chr_wear as CW
from chr_crowd import VAR, stand, seated, HANG
from chr_players import inner
from chr_wear import Wear, materials, MATS
from chr_npc_looks import BIND, SLOT, MORE
DIR = TMP + '/npc'; os.makedirs(DIR, exist_ok=True); PX = 512
VAR.update(MORE)
BONES = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', *[f'{b}_{k}' for k in 'lr' for b in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'fingers', 'thigh', 'calf', 'foot')], 'item']; BI = {n: i for i, n in enumerate(BONES)}; NBN = len(BONES)
CLOTH = ['ecru', 'white', 'red', 'rust', 'blue', 'ochre', 'dark', 'green', 'border', 'patA', 'patB', 'patC', 'stripe', 'leather', 'deer', 'jaguar', 'wood', 'darkwood', 'rope', 'straw', 'jade', 'beadj', 'beadr', 'beadb', 'shell', 'bone', 'clay', 'gourd', 'rattle', 'turtle', 'stone', 'quetzal', 'fred', 'fwhite', 'fblue']; HAIRS = ['hair', 'hairg']; FEATH = ('quetzal', 'fred', 'fwhite', 'fblue'); WEAVE = CLOTH[:13]
def reduce_map(bn):
    M = np.zeros((len(bn), NBN), np.float32)
    for i, n in enumerate(bn):
        k = n[-1]; b = n[:-2] if n[-2] == '_' and k in 'lr' else n; t = 'root' if n == 'Root' else n if n in BI else f'foot_{k}' if b == 'ball' else f'hand_{k}' if b.startswith('thumb') else f'fingers_{k}'; M[i, BI[t]] = 1
    return M
def up(A, ax, closed, cubic=True):
    """double le nombre de rangs le long d'un axe (courbe de Catmull-Rom)."""
    A = np.moveaxis(np.asarray(A, float), ax, 0); n = len(A); g = (lambda i: A[i % n]) if closed else (lambda i: A[np.clip(i, 0, n - 1)]); i = np.arange(n if closed else n - 1); m = (g(i) + g(i + 1)) / 2
    if cubic: m = m * 1.125 - (g(i - 1) + g(i + 2)) * .0625
    o = np.empty((len(A) + len(m), *A.shape[1:])); o[::2] = A; o[1::2] = m; return np.moveaxis(o, 0, ax)
class Rig(Wear):
    """Wear qui pèse chaque pièce sur le squelette : étoffes sur le corps, bijoux et coiffes rigides, objets tenus sur la main ou l'os « item »."""
    def __init__(s, h, seat=False):
        super().__init__(h); s.hold = None; s.ctx = 'rigid'; s.RM = reduce_map(h.bn); s.seat = seat; s.RW = []; s.cat = []; J = h.J; s.zh = J['thigh_l'][2]; s.zk = J['calf_l'][2]; s.pieces = 0; s.over = None; s.lay = []
    def outside(s, P, clear, rows):
        """écarte une pièce des étoffes déjà posées : même angle, même hauteur, rayon plus grand. rows : la pièce entière suit (ceinture), sinon point par point."""
        if not s.lay: return P
        Q = np.concatenate(s.lay); pol = lambda A: (np.arctan2(A[..., 0], -(A[..., 1] - .02)), np.hypot(A[..., 0], A[..., 1] - .02)); tq, rq = pol(Q); tp, rp = pol(P); D = np.zeros(rp.shape)
        for i in np.ndindex(rp.shape):
            k = (np.abs(Q[:, 2] - P[i][2]) < .028) & (np.abs((tq - tp[i] + np.pi) % (2 * np.pi) - np.pi) < .22)
            if k.any(): D[i] = max(0, rq[k].max() + clear - rp[i])
        if rows: D = np.broadcast_to(D[1:-1].max(0) if len(D) > 3 else D.max(0), D.shape).copy()
        for _ in range(2):
            a = np.pad(D, ((0, 0), (1, 1)), 'wrap' if rows else 'edge'); D = np.maximum(D, (a[:, :-2] + a[:, 2:]) / 2)
            if not rows: a = np.pad(D, ((1, 1), (0, 0)), 'edge'); D = np.maximum(D, (a[:-2] + a[2:]) / 2)
        d = P - [0, .02, 0]; d[..., 2] = 0; d /= np.linalg.norm(d, axis=-1, keepdims=True) + 1e-6; return P + d * np.minimum(D, .09)[..., None]
    def one(s, b): o = np.zeros(NBN, np.float32); o[BI[b]] = 1; return o
    def nearw(s, P): return s.h.near(P) @ s.RM
    def soft(s, W, closed, it=4):
        for _ in range(it):
            a = np.pad(W, ((1, 1), (0, 0), (0, 0)), 'edge'); W = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4; b = np.pad(W, ((0, 0), (1, 1), (0, 0)), 'wrap' if closed else 'edge'); W = (b[:, :-2] + 2 * b[:, 1:-1] + b[:, 2:]) / 4
        return W
    def clothw(s, P, closed, key):
        n, m = P.shape[:2]; Q = P.reshape(-1, 3); W = s.nearw(Q); q = lambda *b: [BI[f'{x}_{k}'] for x in b for k in 'lr']
        for k in 'lr':
            u, lo, ha, fi = (BI[f'{x}_{k}'] for x in ('upperarm', 'lowerarm', 'hand', 'fingers')); sp = BI['spine_03']; cl = BI[f'clavicle_{k}']; far = W[:, lo] + W[:, ha] + W[:, fi]
            if key == 'arms': W[:, u] = W[:, u] * .75 + far * .45; W[:, sp] += far * .55 + W[:, u] * .25
            else: W[:, cl] += W[:, u] * .5; W[:, sp] += W[:, u] * .5 + far; W[:, u] = 0
            W[:, [lo, ha, fi]] = 0
        W[:, BI['neck_01']] += W[:, BI['head']]; W[:, BI['head']] = 0
        if not s.seat:
            t = (s.zh - Q[:, 2]) / (s.zh - s.zk); on = sstep(-.35, .15, t)[:, None]; L = np.zeros_like(W); lg = .94 * sstep(-.12, .60, t); f = sstep(-.11, .11, Q[:, 0]); c = .55 * sstep(.9, 1.9, t); L[:, BI['pelvis']] = 1 - lg
            for k, x in (('l', f), ('r', 1 - f)): L[:, BI[f'thigh_{k}']] = lg * x * (1 - c); L[:, BI[f'calf_{k}']] = lg * x * c
            W = W * (1 - on) + L * on
        W /= np.maximum(W.sum(1, keepdims=True), 1e-6); return s.soft(W.reshape(n, m, -1), closed)
    def grid(s, P, m, sway=None, closed=False, uvm=None, arm=0., out=None, tile=True):
        P = np.asarray(P, float); n, k = P.shape[:2]; cloth = isinstance(s.ctx, tuple); S = np.zeros((n, k)) if sway is None else np.broadcast_to(np.asarray(sway, float).reshape(n, -1), (n, k)).copy(); wide = k >= 10
        if uvm is None: c = np.concatenate([P, P[:, :1]], 1) if closed else P; du = np.linalg.norm(np.diff(c, axis=1), axis=2).mean(0); dv = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1); uvm = np.stack(np.meshgrid(np.append(0, np.cumsum(du)), np.append(0, np.cumsum(dv))[::-1]), -1)
        uvm = np.asarray(uvm, float)
        if wide or cloth: P = up(P, 1, closed); S = up(S, 1, closed, False); uvm = up(uvm, 1, False, False)
        if cloth and n > 2:
            P = up(P, 0, False); S = up(S, 0, False, False); uvm = up(uvm, 0, False, False); s.pieces += 1; L = np.linalg.norm(np.diff(P[len(P) // 2], axis=0), axis=1).sum(); x = np.arange(P.shape[1]) / P.shape[1]; ce = P.mean(1, keepdims=True); d = P - ce; d[..., 2] = 0; d /= np.linalg.norm(d, axis=2, keepdims=True) + 1e-6; f = max(3, round(L / .075)); ph = s.pieces * 1.7
            if s.ctx[1] != 'flat': P = P + d * (.0052 * np.clip(S, 0, 1) ** .6 * (np.sin(x * 2 * np.pi * f + ph + 1.4 * np.sin(x * 2 * np.pi * 3 + ph))[None] + .5 * np.sin(x * 2 * np.pi * (f + 4) + ph * 2)[None] * S))[..., None]
            if s.ctx[1] != 'flat' or n > 4:                                          # ourlet : le bord se retourne, l'étoffe a une épaisseur
                e = P[-1].copy() - (d[-1] * .006 if s.ctx[1] != 'flat' else [0, 0, 0]) + [0, 0, .004]; P = np.concatenate([P, e[None]]); S = np.concatenate([S, S[-1:]]); uvm = np.concatenate([uvm, uvm[-1:] + (uvm[-2:-1] - uvm[-1:]) * .15])
        if s.over and not s.seat: P = s.outside(P, *s.over)
        if (cloth or s.over) and not s.hold: s.lay.append(P.reshape(-1, 3).copy())
        n, k = P.shape[:2]; Q = P.reshape(-1, 3)
        if s.hold == 'span': a, b = s.anchor(P[1])[0], s.one('spine_03'); t = sstep(0, .75, np.linspace(0, 1, n))[:, None, None]; W = np.broadcast_to(a * (1 - t) + b * t, (n, k, NBN))
        elif s.hold: W = np.broadcast_to(s.one(s.hold), (n, k, NBN))
        elif cloth: W = s.clothw(P, closed, s.ctx[1])
        elif s.ctx == 'limb':                                                       # un bracelet ne suit que le bras, même main posée sur la cuisse
            W = s.nearw(Q); ar = np.array([any(t in b for t in ('arm', 'hand', 'fingers')) for b in BONES]); W[:, ar if W[:, ar].sum() < W[:, ~ar].sum() else ~ar] = 0; m0 = W.mean(0); e = W.sum(1) < .05; W[e] = m0; W = (W / W.sum(1, keepdims=True)).reshape(n, k, NBN)
        elif s.ctx == 'head': W = np.broadcast_to(s.one('head'), (n, k, NBN))
        elif s.ctx == 'soft':                                                      # ceinture, col, collier : jamais tirés par une main qui pend à côté
            W = s.nearw(Q); low = Q[:, 2] < s.J['upperarm_l'][2] - .12; far = np.array([b[:-2] in ('lowerarm', 'hand', 'fingers') for b in BONES]); W[:, far] = 0
            for q in 'lr': u = BI[f'upperarm_{q}']; W[:, BI[f'clavicle_{q}']] += W[:, u] * .5; W[:, BI['spine_03']] += W[:, u] * .5; W[:, u] = 0     # mêmes poids que l'étoffe portée dessous
            W[np.ix_(low, [BI['upperarm_l'], BI['upperarm_r'], BI['clavicle_l'], BI['clavicle_r']])] = 0; e = W.sum(1) < .05; W[e] = s.one('pelvis' if Q[:, 2].mean() < s.zh + .2 else 'spine_03'); W /= W.sum(1, keepdims=True); W = s.soft(W.reshape(n, k, NBN), closed, 2)
        else: W = np.broadcast_to(s.anchor(Q)[0], (n, k, NBN))
        s.g.sw = lambda V: np.stack([np.zeros(n * k), S.ravel()], 1); s.g.grid(P, s.uv(m, uvm) if tile else uvm, m, s.zero, closed=closed, out=out); s.g.sw = None; s.g.W[-1] = np.asarray(W, np.float32).reshape(-1, NBN)
    def anchor(s, Q):
        b = min(((s.h.bvh.find_nearest(Vector(p))[3], i) for i, p in enumerate(Q[::max(1, len(Q) // 40)])))[1] * max(1, len(Q) // 40); w = s.nearw(Q[b:b + 1])[0]; j = w.argmax(); return (s.one(BONES[j]) if BONES[j] in ('head', 'hand_l', 'hand_r') or w[j] > .8 else w / w.sum()), b
    def _in(s, ctx, f, *a, **k):
        o = s.ctx; s.ctx = ctx
        try: return f(*a, **k)
        finally: s.ctx = o
    def tunic(s, zs, m, key='arms', *a, **k): return s._in(('cloth', key), super().tunic, zs, m, key, *a, **k)
    def flap(s, *a, **k):
        return s._over((.019, False), s._in, ('cloth', 'flat'), super().flap, *a, **k)      # le pan pend DEVANT l'étoffe du dessous
    def _over(s, o, f, *a, **k):
        s.over = o
        try: return f(*a, **k)
        finally: s.over = None
    def belt(s, *a, **k): return s._over((.007, True), s._in, 'soft', super().belt, *a, **k)
    def _above(s, f, *a, **k):                                                      # col et collier passent au-dessus des plis
        c = s.cl; s.cl = c + .011
        try: return s._in('soft', f, *a, **k)
        finally: s.cl = c
    def collar(s, *a, **k): return s._above(super().collar, *a, **k)
    def necklace(s, *a, **k): return s._above(super().necklace, *a, **k)
    def headring(s, *a, **k): return s._in('head', super().headring, *a, **k)
    def earflare(s, *a, **k): return s._in('head', super().earflare, *a, **k)
_ab = CC.armband
CC.armband = lambda w, *a, **k: w._in('limb', _ab, w, *a, **k)
_shawl = CC.shawl
CC.shawl = lambda w, *a, **k: w._over((.008, False), _shawl, w, *a, **k)
_lap = CC.lap
def lap(h, w, *a, **k):
    """le haut de l'étoffe tient au bassin : debout, rien ne s'ouvre sous la ceinture."""
    n = len(w.g.W); w._in(('cloth', 'flat'), _lap, h, w, *a, **k)
    for i in range(n, len(w.g.W)):
        W = w.g.W[i].copy(); r = 12; c = len(W) // r; W = W.reshape(r, c, NBN)
        for j, t in enumerate((1., .72, .36, .12)): W[j] = W[j] * (1 - t) + w.one('pelvis') * t
        w.g.W[i] = W.reshape(-1, NBN)
CC.lap = lap

def face_uv(h):
    """visage et crâne dépliés en cylindre : u = angle (230 degrés), v = hauteur ; le coin haut droit reste libre pour l'oeil."""
    hv = h.V[:NB][h.w('head') > .5]; ez = h.eye['l'][0][2]; cy = h.eye['l'][0][1] + .085; z0 = hv[:, 2].min() - .012; z1 = hv[:, 2].max(); k = (h.w('head') > .35)[h.tri].all(1); P = h.V[h.tri]; a = np.arctan2(P[..., 0], -(P[..., 1] - cy)); r = math.radians(115); u = np.clip(.5 + a / r * .5, .003, .997); v = (P[..., 2] - z0) / (z1 - z0) * .82 + .006
    w = u.max(1) - u.min(1) > .5; u[w] = np.where(P[w, :, 0].mean(1) > 0, .997, .003)[:, None]                 # couture de la nuque : le triangle ne traverse pas la planche
    return k, np.stack([u, v], -1)
def skins(name, h, c):
    k = dict(dust=.3); k.update(c['skin']); fk, fu = face_uv(h); hf = copy.copy(h); q = np.where(fk & ~inner(h)[h.tri].any(1))[0]; P = h.V[h.tri[q]].mean(1); q = q[np.argsort(np.hypot(P[:, 0], P[:, 1] - h.eye['l'][0][1] - .085))]; hf.tri = h.tri[q]; hf.tuv = fu[q]       # du dedans vers le dehors : la peau visible est peinte en dernier
    for tag, H in (('b', h), ('f', hf)):
        s = chr_skin.Skin(H, 1024 if tag == 'f' else 1024); s.make(hairline=HR.hairline(h), **k)
        if c.get('face'): c['face'](s)
        C, Nm, Rg = s.maps(eyes=tag == 'f'); C, Nm, Rg = (T.shrink(x, 2) for x in (C, Nm, Rg)); T.image(f'npc/{name}_{tag}c', C); T.image(f'npc/{name}_{tag}n', np.stack([Nm[..., 0], Nm[..., 1], Rg], -1), True)
    return fk, fu
def vnorm(V, F):
    """normales lissées, sommets confondus réunis."""
    q, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); inv = inv.ravel(); t = inv[F]; a = q[t]; n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); N = np.zeros_like(q); [np.add.at(N, t[:, i], n) for i in range(3)]; return (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12))[inv]
def occlusion(V, N, F, rays=36, R=.32):
    """part de ciel par sommet, contre le corps, les étoffes et les objets de la personne."""
    bv = BVHTree.FromPolygons(V.tolist(), F.tolist()); r = np.random.default_rng(5); D = r.normal(size=(rays, 3)); D /= np.linalg.norm(D, axis=1, keepdims=True); o = np.empty(len(V))
    for i in range(len(V)):
        n = N[i]; d = D + n * 1.02; d /= np.linalg.norm(d, axis=1, keepdims=True); p = Vector(V[i] + n * .0035); s = 0.
        for x in d: h = bv.ray_cast(p, Vector(x), R)[3]; s += 1 if h is None else (h / R) ** .8
        o[i] = s / rays
    return o
RELAX = ('noble_m1', 'noble_m3_seated', 'noble_f2_seated', 'villager_m1', 'villager_m2', 'villager_m4', 'villager_f1', 'villager_f3', 'villager_f4', 'child_m1', 'child_f1', 'musician_m2')
def shape(h, n):
    """déplacement d'une expression de la base (MPFB, CC0), en mètres, repère Blender."""
    from bl_ext.blender_org.mpfb.services.locationservice import LocationService
    D = np.zeros((NB, 3))
    for l in gzip.open(os.path.join(LocationService.get_mpfb_data('targets'), 'expression/units/asian', n + '.target.gz'), 'rt'):
        p = l.split()
        if len(p) == 4 and p[0].isdigit() and int(p[0]) < NB: D[int(p[0])] = [float(p[1]), -float(p[3]), float(p[2])]
    return D * .1 * h.k
def make(name):
    before = set(bpy.data.objects); c = VAR[name]; pose = BIND.get(name) or c['pose']; h = Hum(name, c['macro'], c['t'], c['H'], c.get('curl', .42 if name in RELAX else .75), pose, tone=c.get('sculpt', 0)); seat = bool(c.get('seat'))
    if seat: V = h.V[:NB]; b = V[h.w('pelvis') > .5]; h.shift(.452 - b[:, 2].min())
    fk, fu = skins(name, h, c); g0 = Geo(h); w = Rig(h, seat); w.g = g0; c['dress'](h, w, w.g); g = w.g; HW = h.bone(('head', 1)); ge = Geo(h); HR.eyes(h, ge, ns=12, rings=(12, 26, 42, 62, 90)); arm = (h.W @ w.RM)[:, [BI[f'{b}_{q}'] for b in ('upperarm', 'lowerarm', 'hand', 'fingers') for q in 'lr']].sum(1) > .3; raw = h.V[:NB].copy(); CC.tuck(h, g); h.V[:NB][arm] = raw[arm]; hid = CC.hidden(h, [g]) & ~arm; keep = ~(hid | inner(h)); V, W, S, F, U, M = [], [], [], [], [], []; n0 = 0; RM = w.RM
    def put(P, wt, sw, faces, uvs, mats):
        nonlocal n0
        V.append(P); W.append(wt); S.append(sw); n0_ = n0; n0 += len(P)
        for f, u, m in zip(faces, uvs, mats):
            for a, b, d in ([(0, 1, 2)] if len(f) == 3 else [(0, 1, 2), (0, 2, 3)]):
                if f[a] != f[b] and f[b] != f[d] and f[a] != f[d]: F.append((f[a] + n0_, f[b] + n0_, f[d] + n0_)); U.append((u[a], u[b], u[d])); M.append(m)
    kf = keep[h.tri].any(1); put(h.V[:NB], h.W @ RM, np.zeros(NB), h.tri[kf], np.where(fk[:, None, None], fu, h.tuv)[kf], np.where(fk[kf], 'face', 'body'))
    gw = [x if x.shape[1] == NBN else (x @ RM if x.sum() > .5 else np.broadcast_to(w.one('root'), (len(x), NBN))) for x in g.W]; put(np.concatenate(g.V), np.concatenate(gw), np.concatenate(g.S)[:, 1], g.F, g.U, g.M)
    put(np.concatenate(ge.V), np.broadcast_to(w.one('head'), (ge.n, NBN)), np.zeros(ge.n), ge.F, ge.U, ['eye'] * len(ge.F))
    V, W, S, F, U, M = np.concatenate(V), np.concatenate(W), np.concatenate(S), np.array(F), np.array(U), np.array(M); N = vnorm(V, F); lay = np.array([{'face': 101, 'eye': 101, 'body': 100}.get(m, 0) if m in ('face', 'eye', 'body') else (len(CLOTH) + (1 if c.get('hairtone', '1')[0] > '1' and int(c.get('hairtone', '15')[:2], 16) > 0x25 else 0)) if m == 'hair' else CLOTH.index(m) for m in M])
    # deux étoffes dominantes : ce sont elles que chaque personne recolore ou change de motif
    ar = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); tot = {m: ar[M == m].sum() for m in set(M) if m in WEAVE}; dom = SLOT.get(name) or sorted(tot, key=tot.get)[::-1][:2]
    slot = np.array([1 if len(dom) > 0 and m == dom[0] else 2 if len(dom) > 1 and m == dom[1] else 3 if m in ('face', 'body') else 4 if m == 'hair' else 5 if m in FEATH else 6 if m == 'eye' else 0 for m in M]); k = np.unique(F); A = np.ones(len(V)); A[k] = occlusion(V[k], N[k], np.searchsorted(k, F)); q = np.where(arm)[0]; A[q] = .62 + .38 * A[q]                 # un bras sort de la cape : pas de noir figé dessus
    co = np.concatenate([F.reshape(-1, 1), np.round(U.reshape(-1, 2) * 8192), np.repeat(lay, 3)[:, None], np.repeat(slot, 3)[:, None]], 1).astype(np.int64); un, ix, inv = np.unique(co, axis=0, return_index=True, return_inverse=True); vi = un[:, 0]; uu = U.reshape(-1, 2)[ix]; idx = inv.reshape(-1, 3)
    wt = W[vi].copy(); o = np.argsort(-wt, 1)[:, :4]; ww = np.take_along_axis(wt, o, 1); ww[ww < .02] = 0; ww /= np.maximum(ww.sum(1, keepdims=True), 1e-6); wq = np.floor(ww * 255 + .5).astype(int); wq[:, 0] += 255 - wq.sum(1); y = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    hb = h.w('head'); hz = np.zeros(len(vi), np.float32); hz[vi < NB] = hb[vi[vi < NB]]; hz[un[:, 4] == 6] = 1; ha = np.zeros(len(vi)); ha[vi < NB] = h.side('hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)])[vi[vi < NB]]
    mo, li = shape(h, 'mouth-open'), shape(h, 'eye-left-closure') + shape(h, 'eye-right-closure'); mv = np.zeros((len(vi), 4)); q = vi < NB; a, b = np.linalg.norm(mo, axis=1), np.linalg.norm(li, axis=1); m = np.where((b > a * .5)[:, None], np.c_[li, -1. * (b > 1e-4)], np.c_[mo, 1. * (a > 1e-4)]); mv[q] = m[vi[q]]; mv[:, :3] = np.stack([mv[:, 0], mv[:, 2], -mv[:, 1]], 1); print('  bouche', round(float(a.max()), 4), 'paupières', round(float(b.max()), 4))
    J = {b: h.J[b] for b in BONES if b in h.J}; J['root'] = np.zeros(3); hands = [h.J['hand_l'], h.J['hand_r']]; J['item'] = np.mean(hands, 0) if name != 'guard_m1' else hands[1]
    for q in 'lr': J[f'fingers_{q}'] = np.mean([h.J[f'{f}_01_{q}'] for f in FINGERS], 0)
    T_ = {f'toe_{q}': h.J[f'ball_{q}'] for q in 'lr'} | {f'tip_{q}': np.mean([h.J[f'{f}_03_{q}'] for f in FINGERS], 0) for q in 'lr'} | {'top': np.array([0, h.J['head'][1], h.V[:NB][:, 2].max()]), 'eye': (h.eye['l'][0] + h.eye['r'][0]) / 2, 'mouth': CC.mouth(h)}; r3 = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
    bufs = [y(V[vi]).astype('<f4'), y(N[vi]).astype('<f4'), uu.astype('<f4'), np.stack([un[:, 3], np.clip(A[vi], 0, 1) * 255, np.clip(S[vi], 0, 1) * 255, un[:, 4]], 1).astype('u1'), o.astype('u1'), np.clip(wq, 0, 255).astype('u1'), np.stack([hz, ha], 1).astype('<f4'), idx.astype('<u4'), mv.astype('<f4')]
    open(f'{DIR}/{name}.bin', 'wb').write(b''.join(b.tobytes() for b in bufs)); json.dump(dict(name=name, n=len(vi), f=len(idx), seat=seat, H=c['H'], female=c['macro'].get('gender', 1) == 0, joints=[r3(J[b]) for b in BONES], ends={a: r3(b) for a, b in T_.items()}, dom=list(dom), feet=[r3(h.J['foot_l']), r3(h.J['foot_r'])]), open(f'{DIR}/{name}.json', 'w')); print('PNJ', name, len(vi), 'sommets', len(idx), 'triangles, corps', int(kf.sum()))
    for o in set(bpy.data.objects) - before: bpy.data.objects.remove(o)
    for coll in (bpy.data.meshes, bpy.data.armatures):
        for x in list(coll):
            if not x.users: coll.remove(x)
def cloth():
    materials()
    def px(n): return T.pixels(bpy.data.images[n])
    def fit(a):
        while a.shape[0] < PX or a.shape[1] < PX: a = np.tile(a, (1 if a.shape[0] >= PX else 2, 1 if a.shape[1] >= PX else 2, 1)) if False else np.repeat(np.repeat(a, 2, 0), 2, 1)
        if a.shape[0] > PX: i = ((np.arange(PX) + .5) * a.shape[0] / PX).astype(int); a = a[i][:, i]
        return a
    for m in CLOTH: c, n, o = (fit(px(f'src_{m}_{q}'))[..., :3] for q in 'cno'); lc = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); T.image(f'npc/m_{m}c', lc); T.image(f'npc/m_{m}n', np.stack([n[..., 0], n[..., 1], o[..., 1]], -1), True)
    for i, (t, g) in enumerate((('15100c', 0.), ('2a2521', .65))): C, Nm, O, al = HR.hair_maps(PX, t, i, g); T.image(f'npc/m_{HAIRS[i]}c', C); T.image(f'npc/m_{HAIRS[i]}n', np.stack([Nm[..., 0], Nm[..., 1], al], -1), True)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; E.reset(); names = list(VAR) if 'all' in a else [n for n in VAR if n in a]
    if 'cloth' in a: cloth()
    elif names: materials()
    json.dump(dict(bones=BONES, layers=CLOTH + HAIRS, tiles={m: [float(x) for x in MATS[m]['tile']] for m in CLOTH}), open(f'{DIR}/_common.json', 'w')) if MATS else None
    for n in names: make(n)
    if 'faces' in a:
        for n in VAR: h = Hum(n, VAR[n]['macro'], VAR[n]['t'], VAR[n]['H'], .75, BIND.get(n) or VAR[n]['pose'], tone=VAR[n].get('sculpt', 0)); skins(n, h, VAR[n])
