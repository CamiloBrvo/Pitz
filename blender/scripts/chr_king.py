"""K'ahk' Yipyaj Chan K'awiil, assis et animable. usage : chr_king.py [export]
Même chaîne que les joueurs : peau, visage, yeux, cheveux, expressions. Squelette assis, os d'yeux, panaches portés par des chaînes souples.
Portrait sculpté : stèle M (casque de crocodile, pagne de jaguar). La tenue de spectateur est une hypothèse (HYP)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_hero import *
import chr_hero as HE, chr_wear as W_, chr_crowd as K
from chr_crowd import seated, reach, ELITE, ft, M_, hidden
from chr_wear import cotton, bands, jaguar, raise_, put
GR = HE.GR; RIG = HE.RG_
# planche de l'équipement royal : (pixels), (mètres)
GR.R.update(jaguar=((0, 1404, 1020, 644), (.62, .39)), mantle=((1028, 1404, 1020, 644), (.80, .505)), croc=((0, 906, 1000, 490), (.42, .206)), plait=((1008, 906, 490, 490), (.20, .20)), front=((1506, 906, 260, 490), (.19, .36)), quetz=((1774, 906, 274, 490), (.10, .80)),
            mosaic=((0, 512, 700, 386), (.20, .11)), brief=((708, 512, 500, 386), (.95, .40)), redc=((1216, 712, 380, 186), (.27, .13)), fblue=((1216, 512, 190, 186), (.04, .3)), fred=((1412, 512, 190, 186), (.04, .3)))
ROLL = float(os.environ.get('ROLL', '1'))
PLUMES = (-72, -36, 0, 36, 72)                                                    # cinq faisceaux, en degrés autour du casque
def plait(X, Y, sx):
    """bandes d'étoffe nattées en diagonale, comme la coiffe des stèles."""
    s = .05; a = (X + Y) / s; b = (X - Y) / s; k = (np.floor(a) + np.floor(b)) % 2; e = np.where(k > 0, np.abs(a % 1 - .5), np.abs(b % 1 - .5)) * 2; M = cotton(X, Y, sx, 'd8c39a', 31); R = cotton(X, Y, sx, 'a8702f', 32); c = np.where((k > 0)[..., None], M[0], mix(M[0], R[0], .75)); c = c * (1 - .72 * sstep(.80, .98, e))[..., None]; st = sstep(.10, .05, np.abs(e - .62)); return mix(c, lin('7a2416'), st * .7), M[1] + .004 * np.sqrt(np.clip(1 - e * e, 0, 1)), M[2]
def croc(X, Y, sx):
    """peau de crocodile : rangs d'écailles décalés, crête au centre de chaque écaille."""
    h, w = X.shape; s = .0175; r = np.floor(Y / s); u = (X / s + .5 * (r % 2)) % 1 - .5; v = (Y / s) % 1 - .5; d = np.maximum(np.abs(u), np.abs(v)) * 2; n = band(h, w, 3, 40, 33); g = band(h, w, 30, 260, 34); H = np.sqrt(np.clip(1 - d ** 3, 0, 1)); cr = np.exp(-(u / .10) ** 2) * H; i = T._h(np.floor(X / s + .5 * (r % 2)).astype(int), r.astype(int), np.zeros(X.shape, int), 3)
    c = mix(lin('1d4d38') * np.ones((h, w, 1)), lin('5f9a72'), np.clip(H * .45 + i * .35 + n * .15, 0, 1)) * (.26 + .74 * H)[..., None]; c = mix(c, lin('c9b26a'), np.clip(cr * .35 + n * .08, 0, .5)); return c, .0022 * H + .0009 * cr + .00006 * g, np.full((h, w), .40, np.float32)
def mosaic(X, Y, sx):
    """plaques de jade ajustées, sciage mat, bords polis."""
    h, w = X.shape; s = .020; i0 = np.floor(Y / (s * .8)); ix = X / s + .37 * i0; u = ix % 1; v = (Y / (s * .8)) % 1; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v) * .8); i = T._h(np.floor(ix).astype(int), i0.astype(int), np.zeros(X.shape, int), 3); n = band(h, w, 5, 60, 6); c = mix(lin('1f6b4a') * np.ones((h, w, 1)), lin('7dbb98'), np.clip(i * .8 + n * .16, 0, 1)); c = mix(c, lin('0d3325'), np.clip(np.exp(-(np.abs(band(h, w, 4, 30, 7)) / .08) ** 2) * .5, 0, 1)); return c * (.25 + .75 * sstep(.0, .09, e))[..., None], .0016 * sstep(0, .16, e), np.full((h, w), .17, np.float32)
def barbs(base, mid, tip, n=2):
    """n plumes côte à côte, longueur vers le haut : barbes en chevrons, rachis clair, reflets changeants."""
    def f(X, Y, sx):
        h, w = X.shape; x = X / (X.max() + X.min()); v = Y / (Y.max() + Y.min()); k = np.minimum((x * n).astype(int), n - 1); u = (x * n) % 1 * 2 - 1; q = band(h, w, 3, 40, 35); b = np.sin((v * 150 - np.abs(u) * 9 + k * .4) * 2 * np.pi); t = np.clip(v + .08 * q, 0, 1); c = mix(lin(base) * np.ones((h, w, 1)), lin(mid), sstep(.0, .45, t)); c = mix(c, lin(tip), sstep(.55, 1., t) * .7); c = mix(c, lin('2f8fa0'), np.clip(q * .15 + .12 * k + .05, 0, .3)); c = c * (.86 + .16 * b + .07 * q)[..., None]; ra = np.exp(-(u / .055) ** 2) * (v < .96); return mix(c, lin('cdb98a') * .6, ra * .7), .00025 * b * (np.abs(u) > .07) + .0009 * ra, np.full((h, w), .38, np.float32)
    return f
def royal_maps(st):
    CG, NG, RG, TG = GR.maps(dict(st, seed=5)); Th = np.zeros_like(RG); extra_maps(st, CG, NG, RG, Th); d = .10
    pat = bands('d9c8a4', [(0, .035, '8f2a1c', ''), (.05, .125, '2f7c8c', 'pas'), (.14, .165, '8f2a1c', ''), (.18, .255, '8f2a1c', 'losange'), (.27, .285, '2f7c8c', ''), (.97, 1, '8f2a1c', '')], 13); sash = bands('8f2a1c', [(.0, .05, 'd9b766', ''), (.07, .20, 'e2d2ac', 'losange'), (.23, .26, '2f7c8c', ''), (.32, .44, 'd9b766', 'zig'), (.50, .52, 'e2d2ac', ''), (.60, .74, 'e2d2ac', 'pas'), (.82, .94, 'c58a35', 'losange')], 12)
    for k, fn, t, du in (('jaguar', jaguar, .12, .2), ('mantle', pat, .5, d), ('croc', croc, .05, .1), ('plait', plait, .3, d), ('front', sash, .6, d), ('quetz', barbs('0a2a1c', '0f5a3c', '3a8a55'), .92, 0), ('mosaic', mosaic, .12, .05), ('brief', lambda X, Y, sx: cotton(X, Y, sx, 'cbb48c', 3), .3, .3), ('redc', lambda X, Y, sx: cotton(X, Y, sx, '8f2a1c', 4), .3, .15), ('fblue', barbs('0c3350', '22709a', '5aa8a0', 1), .92, 0), ('fred', barbs('5a120c', 'a82c18', 'c8842c', 1), .92, 0)):
        (x, y, w, h), (Lw, Lh) = GR.R[k]; X, Y = np.meshgrid((np.arange(w) + .5) / w * Lw, (np.arange(h) + .5) / h * Lh); c, H, r = fn(X, Y, w / Lw); m = np.clip(.4 + band(h, w, 1.5, 9, 90) * .5, 0, 1) * du; CG[y:y + h, x:x + w] = mix(c, lin('b2946c'), m); NG[y:y + h, x:x + w] = T.normal_from(H, w / Lw, h / Lh); RG[y:y + h, x:x + w] = mix(r, .93, m); Th[y:y + h, x:x + w] = t
    # jade de Motagua : vert-gris, jamais menthe
    for k in ('jade', 'mosaic'): (x, y, w, h) = GR.R[k][0]; c = CG[y:y + h, x:x + w]; l = c @ np.array([.21, .72, .07]); CG[y:y + h, x:x + w] = mix(c, l[..., None] * np.array([.62, 1.08, .80]), .55) * .80
    (x, y, w, h) = GR.R['jaguar'][0]; CG[y:y + h, x:x + w] *= np.array([.80, .62, .48])
    return CG, NG, RG, Th

MAP = dict(jaguar='jaguar', white='mantle', plait='plait', croc='croc', jade='mosaic', darkwood='wood', leather='leather', red='redc', shell='shell', bone='bone', stone='dark', patA='front', smooth='jade', coral='coral')
def cut(h, bn, a, d, L, t, e1, e2, th):
    """contour d'un membre à l'abscisse t : centre et rayon ; la tranche s'élargit là où le maillage est lâche."""
    q = h.V[:NB][h.w(*bn) > .4] - a; k = np.abs(q @ d - t * L); q = q[k < max(.010, np.sort(k)[13])]; c2 = np.array([q @ e1, q @ e2]); c2 = (c2.max(1) + c2.min(1)) / 2; return c2, GR.hull_r(np.stack([q @ e1 - c2[0], q @ e2 - c2[1]], 1), th)
def frame_of(h, a, b): a = J_(h, a); b = J_(h, b); d = b - a; L = np.linalg.norm(d); d = d / L; e1 = np.array([0, -1., 0]) if abs(d[1]) < .9 else np.array([0, 0, 1.]); e1 = e1 - d * (e1 @ d); e1 /= np.linalg.norm(e1); return a, d, L, e1, np.cross(d, e1)
def limb(h, P, bn):
    """poids pris sur un seul membre : un bracelet voisin de la hanche ne s'y accroche pas."""
    W = h.near(P).copy(); k = {'arm': ('upperarm', 'lowerarm', 'hand'), 'leg': ('thigh', 'calf', 'foot')}['arm' if 'arm' in bn[0] else 'leg']; no = [i for i, n in enumerate(h.bn) if not (n.startswith(k) and bn[0][-2:] in n)]; W[:, no] = 0; t = W.sum(1); W[t < .2] = h.bone((bn[0], 1)); return W / W.sum(1, keepdims=True)
class RichK(Rich):
    def ring(s, bones, a, b, ts, off, k, nu=16, uv_=True, W=None, flipv=False, push=None):
        a, d, L, e1, e2 = frame_of(s.h, a, b); th = np.arange(nu) / nu * 2 * np.pi; P = []; U = []
        for i, (t, o) in enumerate(zip(ts, off)): c2, r = cut(s.h, bones, a, d, L, t, e1, e2, th); r = r + o; P.append(a + d * t * L + np.outer(c2[0] + np.cos(th) * r, e1) + np.outer(c2[1] + np.sin(th) * r, e2)); vv = (t - ts[0]) / (ts[-1] - ts[0]); U.append(GR.uv(k, np.arange(nu + 1) / nu, np.full(nu + 1, .01 + .98 * vv)))
        s.g.grid(P, U, 'gear', lambda p: limb(s.h, p, bones), closed=True)
    def rosette(s, c, n, R, W, kinds=('jade', 'coral', 'shell'), beads=9):
        """disque de cuir ourlé d'une cordelette, couronne de perles, bouton de jade."""
        n = np.asarray(n, float); n /= np.linalg.norm(n); e1 = np.cross(n, [0, 0, 1.]); e1 /= np.linalg.norm(e1); e2 = np.cross(n, e1); a = np.arange(16) / 16 * 2 * np.pi; W = np.asarray(W)
        def disc(key, prof): P = [c + n * z + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * R * r for z, r in prof]; U = [GR.uv(key, .5 + np.append(np.cos(a), 1) * .45 * r, .5 + np.append(np.sin(a), 0) * .45 * r) for z, r in prof]; s._put(P, U, W, closed=True)
        disc('redc', ((-.004, .9), (.003, .98), (.0052, .94), (.0045, .60), (.003, .02))); q = c + n * .003 + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * R; s.twist(q, R * .085, np.tile(W, (16, 1)), 'cord', 2, R * .5, 3)
        for i in range(beads): t = i / beads * 2 * np.pi; s.bead(c + n * .0065 + (e1 * np.cos(t) + e2 * np.sin(t)) * R * .76, R * .14, ('shell', 'jade')[i % 2], W, n, .8, 6, 3)
        disc('jade', ((.002, .56), (.0080, .53), (.0125, .40), (.0138, .16), (.0132, .02)))
    def band(s, key, bones, a, b, t, off, r, k='cord', nu=34, pitch=.017, strands=2):
        a, d, L, e1, e2 = frame_of(s.h, a, b); th = np.arange(nu) / nu * 2 * np.pi; c2, R = cut(s.h, bones, a, d, L, t, e1, e2, th); R = R + off; P = a + d * t * L + np.outer(c2[0] + np.cos(th) * R, e1) + np.outer(c2[1] + np.sin(th) * R, e2); s.twist(P, r, limb(s.h, P, bones), k, strands, pitch, 3); return P, limb(s.h, P, bones)
class Royal(W_.Wear):
    """pièces de chr_wear, posées sur la planche royale et accrochées au squelette."""
    def __init__(s, h, g): super().__init__(h); s.g = g; s.r = RichK(h, g); s.r.gc = g; s.to = 'near'; s.i = 0
    def wt(s, P):
        P = np.asarray(P, float)
        if isinstance(s.to, str) and s.to == 'near': return s.h.near(P)
        w = s.to(P) if callable(s.to) else s.h.bone((s.to, 1)) if isinstance(s.to, str) else s.to; return np.tile(w, (len(P), 1)) if np.ndim(w) == 1 else w
    def on(s, to): s.to = to; return s
    def region(s, k, U):
        """mètres -> planche. Plus grand que la planche : la matière se replie en miroir, sans couture visible."""
        s.i += 1; (Lw, Lh) = GR.R[k][1]; r = np.random.default_rng(s.i); o = []
        for j, L in enumerate((Lw, Lh)):
            a = U[..., j] - U[..., j].min(); e = a.max(); t = a / L
            o.append(np.clip(t + r.random() * (1 - e / L), .004, .996) if e <= L else np.clip(np.abs((t + 1) % 2 - 1), .004, .996))
        return GR.uv(k, o[0], o[1])
    def grid(s, P, m, sway=None, closed=False, uvm=None, arm=0., out=None, tile=True, fit=False):
        P = np.asarray(P, float); n, k = P.shape[:2]; c = np.concatenate([P, P[:, :1]], 1) if closed else P
        if uvm is None: du = np.linalg.norm(np.diff(c, axis=1), axis=2).mean(0); dv = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1); uvm = np.stack(np.meshgrid(np.append(0, np.cumsum(du)), np.append(0, np.cumsum(dv))[::-1]), -1)
        U = np.asarray(uvm, float); q = MAP.get(m, m); U = GR.uv(q, np.clip(U[..., 0], .004, .996), np.clip(U[..., 1], .004, .996)) if not tile or fit else s.region(q, U); s.g.grid(P, U, 'gear', s.wt(P.reshape(-1, 3)), closed=closed, out=out)
    def box(s, a, b, m):
        x0, y0, z0 = a; x1, y1, z1 = b; c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
        for f in ([(x0, y0, z1), (x1, y0, z1), (x0, y1, z1), (x1, y1, z1)], [(x0, y0, z0), (x1, y0, z0), (x0, y0, z1), (x1, y0, z1)], [(x0, y1, z0), (x1, y1, z0), (x0, y1, z1), (x1, y1, z1)], [(x0, y0, z0), (x0, y1, z0), (x0, y0, z1), (x0, y1, z1)], [(x1, y0, z0), (x1, y1, z0), (x1, y0, z1), (x1, y1, z1)]):
            f = np.array(f, float); n = np.cross(f[1] - f[0], f[2] - f[0]); n = n * np.sign(n @ (f.mean(0) - c)); s.grid(f.reshape(2, 2, 3), m, out=[n, n])
    def disc(s, c, n, R, W=None): s.r.rosette(np.asarray(c, float), n, R, W if W is not None else s.wt(np.asarray(c)[None])[0], ('jade', 'coral'), 9)
    def beadcollar(s, rows, th=.0075):
        """collier de tubes de jade rayonnants, rang après rang, frangé de coquilles."""
        h = s.h; J = h.J; cz = J['clavicle_l'][2]; cy = J['neck_01'][1] + .004; a = np.linspace(0, 2 * np.pi, 240, endpoint=False); f = .5 + .5 * np.cos(a); R_ = []; snap = lambda P: np.array([np.array(h.bvh.find_nearest(Vector(p))[0]) for p in P]); roll = lambda P, ks: sum(w * np.roll(P, k, 0) for k, w in ks)
        for i in range(rows + 1):
            t = i / rows; wd = .062 + .108 * t; P = np.stack([np.sin(a) * wd, cy - np.cos(a) * (.070 + .045 * t), cz + .046 - (.018 + .125 * t) * f ** 1.6 - (.004 + .085 * t) * (1 - f) - .030 * t * np.sin(a) ** 2], 1)
            for _ in range(5): P = snap(P); P = roll(P, ((-5, .1), (-3, .2), (0, .4), (3, .2), (5, .1)))
            for _ in range(12): P = roll(P, ((-5, .25), (0, .5), (5, .25)))
            N = np.array([np.array(h.bvh.find_nearest(Vector(p))[1]) for p in P]); N = roll(N, ((-6, .2), (-3, .2), (0, .2), (3, .2), (6, .2))); N /= np.linalg.norm(N, axis=1, keepdims=True); d = np.array([(p - np.array(h.bvh.find_nearest(Vector(p))[0])) @ n for p, n in zip(P, N)]); R_.append((P + N * np.maximum(th - d, 0)[:, None], N))
        G_ = [P[::4] - N[::4] * .0045 for P, N in R_]; s.on('near').grid(G_, 'red', closed=True)
        for i in range(rows):
            (A, NA), (B, NB_) = R_[i], R_[i + 1]; Lg = np.linalg.norm(np.diff(np.vstack([(A + B) / 2, ((A + B) / 2)[:1]]), axis=0), axis=1); cum = np.append(0, np.cumsum(Lg)); r = .0054 + .0010 * i; n = int(cum[-1] / (r * 2.06)); q = np.arange(n) / n * cum[-1]; ip = lambda Q: np.stack([np.interp(q, cum, np.append(Q[:, j], Q[0, j])) for j in range(3)], 1); a_, b_ = ip(A), ip(B); mid = (a_ + b_) / 2; W = h.near(mid); kd = ('jade', 'jade', 'coral', 'jade', 'jade', 'shell')[i % 6]
            for p, x, y, w in zip(mid, a_, b_, W): L = np.linalg.norm(y - x); s.r.bead(p, r, kd, w, y - x, L * .48 / r, 6 if p[1] < 0 else 4, 3 if p[1] < 0 else 2)
        P, N = R_[-1]; W = h.near(P); m = 46
        for i in range(m): j = int(i / m * 240); s.r.bead(P[j] + N[j] * .001 + [0, 0, -.006], .0068, 'shell' if i % 2 else 'jade', W[j], N[j], .55, 7, 4)
        return R_
    def quetzal(s, o, d, L, w, ang, key='quetz', col=0, bend=(0, .25, -.9), n=13, seed=0, chain=True):
        """longue plume souple : monte, puis retombe sous son poids. ang : place dans l'éventail, pour choisir les chaînes."""
        r = np.random.default_rng(seed); p = np.asarray(o, float); d = np.asarray(d, float) / np.linalg.norm(d); b = np.asarray(bend, float); sd0 = np.array([np.cos(ang), .12, -np.sin(ang)]); P = []; nc = 2 if key == 'quetz' else 1; tw = r.normal(0, .25)
        for i in range(n):
            t = i / (n - 1); sd = sd0 - d * (sd0 @ d); sd /= np.linalg.norm(sd); up = np.cross(sd, d); sd = sd * np.cos(tw * t) + up * np.sin(tw * t); hw = w / 2 * np.interp(t, [0, .06, .3, .72, .90, .97, 1], [.22, .50, .92, 1, .92, .62, .20]) * (1 + r.normal(0, .07) * (0 < i < n - 1)); P.append([p - sd * hw - up * hw * .30, p - sd * hw * .5 - up * hw * .06, p, p + sd * hw * .5 - up * hw * .06, p + sd * hw - up * hw * .30]); d = d + b / (n - 1) * (.35 + 1.3 * t); d /= np.linalg.norm(d); p = p + d * L / (n - 1)
        P = np.array(P); t = np.linspace(0, 1, n); U = GR.uv(key, np.tile((col % nc + .5 + np.array([-.46, -.23, 0, .23, .46])) / nc, (n, 1)), np.tile(t[:, None] * .97 + .015, (1, 5))); e = np.degrees(ang); x = np.interp(e, PLUMES, range(5)); i0 = int(min(np.floor(x), 3)); f = x - i0; tt = np.clip(t * L / .74, 0, 1)
        W = along(s.h, f'plume{i0}', 3, tt, 'head') * (1 - f) + along(s.h, f'plume{i0 + 1}', 3, tt, 'head') * f if chain else np.tile(s.h.bone(('head', 1)), (n, 1)); s.r._put(P, U, np.repeat(W, 5, 0), out=[np.array([0, 1., .1])] * n)

def trunk(h, P):
    """poids du corps sans bras ni mains : une étoffe sur laquelle la main repose ne part pas avec elle."""
    W = h.near(P).copy(); no = [i for i, n in enumerate(h.bn) if any(k in n for k in ('arm', 'hand', 'thumb', *FINGERS, 'elbow', 'wrist'))]; W[:, no] = 0; t = W.sum(1); W[t < .05] = h.bone(('pelvis', 1)); return W / W.sum(1, keepdims=True)
def royal_pose(h):
    """mains posées à plat sur les cuisses, près des genoux."""
    J = h.J; Lt = np.linalg.norm(J['calf_l'] - J['thigh_l']); sn = (.528 - J['calf_l'][2]) / Lt; sp = .24; cs = math.sqrt(max(1 - sn * sn - sp ** 2, .1))
    def at(sg): return lambda h: J['thigh_l' if sg > 0 else 'thigh_r'] + Lt * .60 * np.array([sg * sp, -cs, -sn]) + np.array([sg * .012, 0, .086])
    seated({'l': reach(at(1)), 'r': reach(at(-1))}, spread=sp)(h)
    for k, sg in (('l', 1), ('r', -1)): K.aim(h.arm, f'hand_{k}', f'middle_01_{k}', (sg * .10, -1, -.14 - sn))
    from mathutils import Matrix
    for k, sg in (('l', 1), ('r', -1)):
        for bn, dg in ((f'lowerarm_{k}', 22), (f'hand_{k}', 42)):
            bpy.context.view_layer.update(); b = h.arm.pose.bones[bn]; c = b.head.copy(); ax = (b.tail - b.head).normalized(); b.matrix = Matrix.Translation(c) @ Matrix.Rotation(math.radians(dg * ROLL * sg), 4, ax) @ Matrix.Translation(-c) @ b.matrix
    bpy.context.view_layer.update()
def plume_dirs():
    for a in np.radians(PLUMES): yield a, np.array([np.sin(a), .62, np.cos(a) * .95 + .1])
def walk(o, d, L, bend, n=13):
    p = np.asarray(o, float); d = d / np.linalg.norm(d); Q = [p]
    for i in range(1, n): t = (i - 1) / (n - 1); d = d + np.asarray(bend) / (n - 1) * (.35 + 1.3 * t); d /= np.linalg.norm(d); p = p + d * L / (n - 1); Q.append(p)
    return np.array(Q)
BEND = lambda d: (d[0] * .8, .55, -1.05)
def bones(h, name, at, to, parent='head'):
    select(h.arm); bpy.ops.object.mode_set(mode='EDIT'); E_ = h.arm.data.edit_bones; b = E_.new(name); b.head = Vector(at); b.tail = Vector(to); b.parent = E_[parent]; b.use_connect = False; b.use_deform = True; bpy.ops.object.mode_set(mode='OBJECT')

def dress(c, h, w, H):
    """tenue royale. HYP : allégée pour le match ; aucun signe écrit, aucun métal."""
    J = h.J; V = h.V[:NB]; z0 = J['pelvis'][2]; ez = h.eye['l'][0][2]; hv = V[w.head]; hy = hv[:, 1].mean(); r = w.r; hb = h.bone(('head', 1))
    # banc de bois plein, peau de jaguar jetée dessus (fixes : portés par la racine)
    w.on('Root'); X, Y0, Y1, Hh = .38, -.14, .32, .45
    w.box((-X, Y0, Hh - .055), (X, Y1, Hh), 'darkwood'); w.box((-X + .02, Y0 + .02, Hh - .075), (X - .02, Y1 - .02, Hh - .055), 'darkwood')
    for sx in (-1, 1): w.box((sx * (X - .05) - .03, Y0 + .02, 0), (sx * (X - .05) + .03, Y1 - .02, Hh - .075), 'darkwood')
    n = 25; x = np.linspace(-.34, .34, n); P = []
    for y, z in ((.350, .17), (.346, .30), (.340, .42), (.325, .462), (.26, .470), (.12, .470), (-.02, .470), (-.12, .468), (-.152, .455), (-.168, .40), (-.172, .30), (-.176, .16)):
        e = .012 * np.sin(x * 21 + z * 9) * (z < .45); P.append(np.stack([x * (1 - .16 * sstep(.40, .16, z)), np.full(n, y) + e * np.sign(y + .001), np.full(n, z) + (.022 * np.sin(x * 15 + y * 3) if z < .2 else 0)], 1))
    w.grid(P, 'jaguar', out=[np.array([0, np.sign(p[0, 1]) * (1 if p[0, 2] < .46 else 0), 1. if p[0, 2] >= .45 else .1]) for p in P])
    # pagne de jaguar sur les cuisses, écharpe tissée entre les genoux
    def kilt(P):
        W = trunk(h, P); f = np.clip((J['pelvis'][1] - P[:, 1]) / .25, 0, 1)[:, None]; return W * (1 - .4 * (1 - f)) + h.bone(('pelvis', 1)) * .4 * (1 - f)
    w.on(kilt); kn = (J['calf_l'] + J['calf_r']) / 2; hp = (J['thigh_l'] + J['thigh_r']) / 2; T_ = V[h.side('thigh', 'calf') + h.w('pelvis') > .5]; hx = np.abs(T_[:, 0]).max() + .012; lk = (h.side('thigh', 'calf') + h.w('pelvis') > .6)[h.tri].all(1); bv = BVHTree.FromPolygons(V.tolist(), h.tri[lk].tolist()); yk = J['calf_l'][1] - .055; nx = 31; u = np.linspace(-1, 1, nx); P = []; ys = np.linspace(hp[1] - .075, yk, 9)
    for i, y in enumerate(ys):
        xx = u * (hx * np.interp(i, [0, 3, 8], [.88, 1.0, 1.02])); z = []
        for q in xx: hh = bv.ray_cast(Vector((q * .97, y, .90)), Vector((0, 0, -1)))[0]; z.append(hh[2] if hh and hh[2] > .36 else -1)
        z = np.array(z); zm = z.max() if z.max() > 0 else zm - .012; top = np.maximum(z, np.interp(np.abs(u), [0, .25, .8, 1], [zm - .055, zm - .040, zm - .05, zm - .10])); top = np.convolve(np.pad(top, 2, 'edge'), [.1, .22, .36, .22, .1], 'valid'); P.append(np.stack([xx, np.full(nx, y), top + .016 + .003 * np.sin(u * 17 + i)], 1))
    zt = P[-1][:, 2]
    for k, (dy, dz) in enumerate(((-.018, -.022), (-.024, -.07), (-.022, -.125), (-.018, -.175))): P.append(np.stack([u * hx * 1.03, np.full(nx, yk + dy) + .006 * np.sin(u * 15 + k), zt + dz + (.012 * np.sin(u * 23) if k == 3 else 0)], 1))
    P = np.array(P); w.grid(P, 'jaguar', out=[np.array([0, 0, 1.])] * 9 + [np.array([0, -1., .1])] * 4)
    for sd in (0, -1):                                                              # côtés tombants
        e = P[:, sd].copy(); m_ = e.copy(); o = e.copy(); m_[:, 2] -= .055; m_[:, 0] *= 1.03; o[:, 2] = np.maximum(e[:, 2] - .13, .30); o[:, 0] *= 1.035; w.grid(np.stack([e, m_, o]), 'jaguar', out=[np.array([np.sign(e[0, 0]), 0, .1])] * 3)
    # écharpe tombante
    xs = np.linspace(-.5, .5, 9) * .15; Q = []; mid = np.abs(P[0][:, 0]) < .10; sy = np.append(P[:9][:, 15, 1], yk - .016); sz = np.append([p_[mid][:, 2].max() for p_ in P[:9]], P[8][mid][:, 2].max() - .012); c0 = sz[-1]
    for i, t in enumerate(np.linspace(0, 1, 12)):
        if t < .45: y = sy[0] + (sy[-1] - sy[0]) * t / .45; z = np.interp(-y, -sy, sz) + .010
        else: y = yk - .036; z = c0 + .004 - (t - .45) / .55 * .30
        Q.append(np.stack([xs, np.full(9, y) + .004 * np.sin(xs * 60 + t * 3), np.full(9, z) + .002 * np.cos(xs * 40)], 1))
    Q = np.array(Q); tq = np.linspace(0, 1, 12); Wq = np.repeat(np.array([h.bone(('pelvis', 1))] * 5 + [x_ for x_ in along(h, 'sash', 3, np.linspace(0, 1, 7), 'pelvis')]), 9, 0); r.slab(Q, GR.uv('front', np.tile(np.linspace(.01, .99, 9), (12, 1)), np.tile(1 - tq[:, None] * .985 - .005, (1, 9))), Wq, .0035, np.stack([Q[..., 0] * 0, Q[..., 0] * 0 - np.where(tq < .45, .1, 1)[:, None], Q[..., 0] * 0 + np.where(tq < .45, 1, .05)[:, None]], -1))
    # ceinture : boudin rouge, plaques de jade, masques lisses
    w.sets['taille'] = (h.w('pelvis', 'spine_01', 'spine_02') > .85) & (V[:, 1] > J['pelvis'][1] - .16); w.on(lambda P: trunk(h, P)); zb = z0 + .100
    for zz, off, hh, m in ((zb, .020, .080, 'red'), (zb, .026, .046, 'jade')): tour(w, zz, m, off, hh, 44)
    th = np.arange(72) / 72 * 2 * np.pi
    for dz in (-.040, .040): q = w.pt(w.hull('taille', zb + dz, th, tol=.045) + .021, th, zb + dz); r.twist(q, .0066, trunk(h, q), 'headb', 2, .030, 4, scale=2)
    for a in (0, .62, -.62, 1.25, -1.25): R0 = w.hull('taille', zb, np.array([a]), tol=.045)[0] + .030; w.disc(w.pt(np.array(R0), np.array(a), zb), [np.sin(a), -np.cos(a), .05], .040 if a == 0 else .028)
    # demi-cape de coton derrière les épaules
    w.on(lambda P: trunk(h, P)); zc = J['upperarm_l'][2] + .030; w.tunic(list(np.linspace(zc - .035, .50, 10)), 'white', off=.016, flare=.20, nu=40, nf=9, fold=.010, open_=1.38, key='body', top=False, zsh=zc)
    # collier, barre pectorale
    R_ = w.beadcollar(5); P5, N5 = R_[-1]; c = P5[0] + [0, -.010, -.034]; Wc = h.near(P5[:1])[0]; w.on(Wc); a = np.linspace(-1, 1, 13); w.tube([c + [t * .100, .020 * t * t, .004 * t * t] for t in a], .001 + np.array([.012, .017, .019, .020, .021, .021, .021, .021, .021, .020, .019, .017, .012]), 'smooth', 14)
    for sg in (-1, 1):
        w.lathe(c + [sg * .107, .020, .004], [(.0005, -.004), (.026, -.004), (.031, .004), (.026, .012), (.012, .013), (.0005, .015)], 'shell', 18, axis=(sg, .1, 0)); r.cord([c + [sg * .06, .008, .014], c + [sg * .066, .010, .032], P5[int(sg * 18) % 240] + N5[int(sg * 18) % 240] * .004], .0045, Wc, 'rope', 5)
    for i, x_ in enumerate((-.066, -.033, 0, .033, .066)): r.bead(c + [x_, .004 + 1.2 * x_ * x_, -.036 - .010 * (i in (1, 3)) - .018 * (i == 2)], .0085, 'jade' if i % 2 == 0 else 'coral', Wc, (0, 0, 1), 1.9, 10, 7)
    # oreilles : ornements carrés à bouton (stèle N), pendant
    ea = V[h.G['ears'][:NB] > .5]; w.on('head')
    for sg in (-1, 1):
        e = ea[ea[:, 0] * sg > 0]; lo = e[e[:, 2] < e[:, 2].min() + .012].mean(0); ax = np.array([sg * .84, -.54, 0.]); ax /= np.linalg.norm(ax); e1 = np.array([0, 0, 1.]); e2 = np.cross(ax, e1); q = np.arange(24) / 24 * 2 * np.pi; sq = 1 / np.maximum(np.abs(np.cos(q)), np.abs(np.sin(q))) ** .80; P = []
        for t, k in ((-.010, .30), (.002, .34), (.004, .90), (.008, 1.), (.011, .96), (.010, .74), (.006, .62), (.006, .3)): P.append(lo + [sg * .005, -.004, 0] + ax * t + (np.outer(np.cos(q) * sq, e1) + np.outer(np.sin(q) * sq, e2)) * .029 * k)
        w.grid(P, 'smooth', closed=True); w.lathe(lo + [sg * .005, -.004, 0] + ax * .006, [(.012, 0), (.012, .006), (.008, .010), (.0005, .012)], 'coral', 14, axis=ax)
        for i in range(8): t = (i + .5) / 8 * 2 * np.pi; s_ = 1 / max(abs(np.cos(t)), abs(np.sin(t))) ** .8; r.bead(lo + [sg * .005, -.004, 0] + ax * .0105 + (e1 * np.cos(t) + e2 * np.sin(t)) * .0245 * s_, .0022, 'shell', hb, ax, 1, 6, 4)
        r.bead(lo + [sg * .010, -.010, -.046], .0055, 'coral', hb, (0, 0, 1), 2.2, 9, 7); r.bead(lo + [sg * .010, -.010, -.064], .0072, 'jade', hb, (0, 0, 1), 1, 10, 7)
    # poignets, bras, mollets
    for k in 'lr':
        bn = (f'lowerarm_{k}', f'hand_{k}'); r.ring(bn, bn[0], bn[1], [.66, .665, .69, .94, .965, .97], [-.001, .006, .0075, .0075, .006, -.001], 'redc', 26)
        for i, t in enumerate(np.linspace(.71, .925, 4)): r.band(None, bn, bn[0], bn[1], t, .0085, .0012, 'cord', 28, .012); bone_beads(h, r, bn, t, .0120, .0072, 17, ('jade', 'jade', 'coral') if i in (0, 3) else ('jade',), 1.25)
        bn = (f'upperarm_{k}', f'lowerarm_{k}'); r.ring(bn, bn[0], bn[1], [.60, .605, .62, .70, .715, .72], [-.001, .005, .0065, .0065, .005, -.001], 'mosaic', 28)
        for t in (.60, .72): r.band(None, bn, bn[0], bn[1], t, .0065, .0034, 'headb', 30, .02)
        bn = (f'calf_{k}', f'foot_{k}'); r.ring(bn, bn[0], bn[1], [.60, .605, .64, .74, .86, .90, .905], [-.001, .007, .009, .010, .009, .008, -.001], 'jaguar', 26)
        for t in (.625, .885): r.band(None, bn, bn[0], bn[1], t, .0125, .0036, 'headb', 34, .02); bone_beads(h, r, bn, t + .018, .0135, .0062, 20, ('jade', 'shell'), 1.)
    # sandales : semelle, talonnière, lanières
    for k in 'lr':
        w.on('near'); F = V[h.w(f'foot_{k}', f'ball_{k}') > .5]; Lw_ = F[F[:, 2] < .05]; cx = Lw_[:, :2].mean(0); q = np.arange(28) / 28 * 2 * np.pi; rr = GR.hull_r(Lw_[:, :2] - cx, q) + .007; C2 = np.stack([cx[0] + np.cos(q) * rr, cx[1] + np.sin(q) * rr], 1); zb_ = Lw_[:, 2].min(); w.grid([np.column_stack([z_, np.full(28, y)]) for z_, y in ((C2 * .02 + cx * .98, zb_ + .003), (C2, zb_ + .003), (C2 * 1.0, zb_ - .012), (C2 * .02 + cx * .98, zb_ - .012))], 'leather', closed=True)
        f = J[f'foot_{k}']; q = np.linspace(-1.35, 1.35, 13); w.grid([[[f[0] + np.sin(x_) * r_, f[1] + .010 + np.cos(x_) * r_ * 1.25, z] for x_ in q] for z, r_ in ((zb_, .038), (zb_ + .04, .041), (zb_ + .085, .044))], 'jaguar', out=(f[0], f[1], .04)); bl = J[f'ball_{k}']; ztop = lambda y: F[np.abs(F[:, 1] - y) < .012][:, 2].max()
        p = [np.array([bl[0] + x_, bl[1] + .012, zb_ + .004 + (ztop(bl[1] + .012) - zb_ + .004) * (1 - (x_ / .052) ** 4)]) for x_ in np.linspace(-.052, .052, 13)]; r.twist(np.array(p), .0062, h.near(np.array(p)), 'headb', 2, .025, 5, closed=False, scale=2); ym = (bl[1] + f[1]) / 2 - .01; w.disc([f[0], ym, ztop(ym) + .004], (0, -.5, 1), .022)
    headdress(h, w, ez, hy)
def bone_beads(h, r, bn, t, off, rad, n, kinds, long):
    a, d, L, e1, e2 = frame_of(h, *bn); th = np.arange(n) / n * 2 * np.pi; c2, R = cut(h, bn, a, d, L, t, e1, e2, th); R = R + off; P = a + d * t * L + np.outer(c2[0] + np.cos(th) * R, e1) + np.outer(c2[1] + np.sin(th) * R, e2); W = limb(h, P, bn)
    for i in range(n): r.bead(P[i], rad, kinds[i % len(kinds)], W[i], P[(i + 1) % n] - P[i - 1], long, 6, 4)
def tour(w, z, m, off, hh, nu):
    th = np.arange(nu) / nu * 2 * np.pi; r = w.hull('taille', z, th, tol=.045); w.grid([w.pt(r + o, th, z + a * hh) for a, o in ((.52, -.012), (.44, off - .004), (.2, off + .003), (-.2, off + .003), (-.44, off - .002), (-.52, -.004))], m, closed=True)
def helm(h):
    ez = h.eye['l'][0][2]; hv = h.V[:NB][h.w('head') > .5]; b0 = np.array([0, hv[:, 1].mean() + .045, ez + .156]); f = np.array([0, -1., .10]); f /= np.linalg.norm(f); up = np.cross(f, [1., 0, 0]); up *= np.sign(up[2]); return b0, f, up
def headdress(h, w, ez, hy):
    r = w.r; hb = h.bone(('head', 1)); w.on('head'); b0, f, up = helm(h); e3 = np.array([1., 0, 0])
    P = w.headring([.034, .038, .066, .070], [.008, .019, .020, .010], 'jade', 44, tilt=.012)                         # diadème
    for q in (P[0], P[3]): L_ = np.array(q); c = L_.mean(0); d = (L_ - c) * [1, 1, 0]; d /= np.linalg.norm(d, axis=1, keepdims=True); r.twist(np.repeat(L_ + d * .008, 1, 0), .0050, hb, 'headb', 2, .024, 4, scale=2)
    front = P[1][0]; w.disc(front + [0, -.004, .013], (0, -1, .15), .027)
    for a in (.55, -.55): i = int(a / (2 * np.pi) * 44) % 44; w.disc(P[1][i] + [np.sin(a) * .004, -np.cos(a) * .004, .013], (np.sin(a), -np.cos(a), .1), .017)
    w.headring([.068, .078, .125, .165, .172], [.012, .028, .036, .030, .012], 'plait', 40, cap=True, tilt=.012)
    # crocodile : museau long, crête, naseaux, dents d'os, yeux sous arcade
    sec = ((0, .058, .048, .012), (.02, .084, .074, .013), (.06, .098, .090, .015), (.10, .100, .093, .016), (.145, .094, .083, .016), (.175, .077, .062, .012), (.205, .062, .048, .010), (.245, .054, .042, .010), (.285, .050, .039, .013), (.315, .053, .046, .019), (.340, .052, .050, .024), (.358, .040, .042, .026), (.368, .018, .020, .026)); q = np.arange(28) / 28 * 2 * np.pi; Sx = lambda t, j: np.interp(t, [x[0] for x in sec], [x[j] for x in sec]); S = []
    for t in np.linspace(0, .368, 20): wd, ht, li = Sx(t, 1), Sx(t, 2), Sx(t, 3); S.append(b0 + f * t + up * li + np.outer(np.cos(q) * wd, e3) + np.outer(np.where(np.sin(q) > 0, np.sin(q) * ht * (1 + .10 * np.exp(-((q - np.pi / 2) / .25) ** 2)), np.sin(q) * .016), up))
    w.grid(S, 'croc', closed=True); w.lathe(S[0].mean(0), [(.0005, 0), (.03, .002), (.045, 0)], 'croc', 14, axis=-f); w.lathe(S[-1].mean(0), [(.017, -.002), (.0005, .006)], 'croc', 12, axis=f)
    for i in range(9): t = .02 + i * .034; p = b0 + f * t + up * (Sx(t, 3) + Sx(t, 2) * 1.08); w.lathe(p, [(.010, -.004), (.007, .006), (.0004, .016 - .0010 * i)], 'croc', 7, axis=up - f * .5, sx=.6, sy=1.2)
    for sg in (-1, 1):
        p = b0 + f * .148 + up * .078 + e3 * sg * .052; w.lathe(p, [(.034, -.03), (.037, -.004), (.029, .012), (.0005, .021)], 'croc', 16, axis=(sg * .55, -.35, .8)); o = p + np.array([sg * .55, -.55, .30]) * .027; ax = (sg * .55, -.6, .3); w.lathe(o, [(.0165, 0), (.0155, .005), (.008, .009), (.0005, .010)], 'smooth', 16, axis=ax); w.lathe(o + np.array(ax) / np.linalg.norm(ax) * .0085, [(.0095, 0), (.007, .003), (.0005, .004)], 'stone', 12, axis=ax, sx=.42)
        w.lathe(b0 + f * .345 + up * .072 + e3 * sg * .021, [(.014, -.012), (.014, .003), (.008, .006), (.004, .002), (.0005, .0)], 'croc', 12, axis=up)
        for i in range(10): t = .165 + i * .0205; w.lathe(b0 + f * t + up * (Sx(t, 3) - .012) + e3 * sg * Sx(t, 1) * .90, [(.0065, 0), (.005, .009), (.0025, .017), (.0003, .023 if i % 2 else .017)], 'bone', 7, axis=-up + f * .12)
        c = b0 + f * .05 + up * .030 + e3 * sg * .104; w.disc(c, (sg, -.25, 0), .036)
        for j, (key, L) in enumerate((('fred', .17), ('fred', .15), ('fblue', .13))): w.quetzal(c + [0, .01, -.015 - .004 * j], (sg * (.45 - .12 * j), .10 + .14 * j, -1), L, .040, 0., key, 0, (0, 0, -.4), 7, j + 7, chain=False)
    # panaches : deux rangs de quetzal, un rang bleu, un rang rouge ; ils retombent en arc
    c = b0 + np.array([0, .035, .035]); g = np.random.default_rng(8); lim = np.radians(74)
    for q_, (key, n, L, tl, wd, nn) in enumerate((('quetz', 31, .86, .62, .034, 10), ('quetz', 27, .68, .44, .034, 9), ('fblue', 17, .34, .26, .040, 8), ('fred', 15, .21, .12, .038, 6))):
        for i in range(n): a = (i / (n - 1) - .5) * 2 * lim + g.normal(0, .02); a = float(np.clip(a, -lim * .97, lim * .97)); d = np.array([np.sin(a), tl, np.cos(a) * .95 + .1]); w.quetzal(c + [np.sin(a) * .075, .035 - .014 * q_, np.cos(a) * .035], d, L * g.uniform(.88, 1.08) * (.86 + .14 * np.cos(a)), wd * g.uniform(.85, 1.1), a, key, i, (d[0] * .8, .55 - .12 * q_, -1.05 + .20 * q_), nn, q_ * 40 + i)
    for i in range(11): x = (i - 5) * .020; w.quetzal(c + [x, .07, -.03], (x * 3, .8, -.25), 0.64 - .02 * abs(i - 5), .036, x * 3, 'quetz', i, (0, -.25, -1.3), 10, 200 + i)
    a = np.arange(30) / 30 * 2 * np.pi; q = b0 + up * .012 - f * .002 + np.outer(np.cos(a) * .070, e3) + np.outer(np.sin(a) * .056 + .02, up); r.twist(q, .0095, hb, 'headb', 3, .05, 5, scale=2)

KING = dict(macro=M_(.60, .56, .52), targets=ft(**dict(ELITE, nose_hump=.7), mouth_scale_horiz=.12, chin_width=.25, chin_bones=.35, eye_scale=.18), height=1.65, tone=.55, ana=.85, style='loose', tie=(.98, -.18), tieR=.016, tieL=.026, tail=.36, r=.034, cards=60, spread=1.3, stiff=.6, hseed=52, gain=1.05, browk=1.05, grey=.10, hairtone='150e0a', peak=.2, hlw=.005,
            skin=dict(base='7a4f35', seed=77, age=.85, bruises=False, scars=False, dust=.05, lip='74432f', flush=.25), st=dict(PL.ST['a'], seed=PL.ST['a']['seed']), name='king', budget=60000)
def build_king(c):
    MORPHS_ = MORPHS; h = Hum('H', c['macro'], c['targets'], c['height'], tone=c['tone']); anatomy(h, c['ana'], 0.); FC.sculpt(h, 1., c['skin']['age'], 0.); hl = FC.wild(FC.line(h, 0, 1., c['peak']), c['hlw'], c['hseed']); f = HR.frame(h); V = h.V[:NB]; lap('corps')
    # la peau se peint debout ; la pose assise vient ensuite, tête droite : elle ne fait que descendre
    s = Flesh(h); li = h.G['lips'][:NB] > .5; cav = (h.w('head') > .5) & inner_mouth(h, f); cav &= smooth_op(h)(cav.astype(float)) > .60; cav &= V[:, 2] > V[li][:, 2].mean() - .028; s.mouth_in = cav; sk = c['skin']; kw = {k: v for k, v in dict(sk, brow=0.).items() if k != 'flush'}; k2 = sk | dict(fem=0., browshade=c['browk'])
    fc = f'{TMP}/king_skin.npz'; on, wuv, hf = FC.face_view(h)
    if os.environ.get('CHR_CACHE') and os.path.exists(fc):
        z = np.load(fc); C, Nm, Rg, Th, CF, NF, RF, TF = (z[k] for k in ('C', 'Nm', 'Rg', 'Th', 'CF', 'NF', 'RF', 'TF')); s.mouth, s.eyec = tuple(z['mouth']), tuple(z['eyec']); sf = s
    else:
        s.make(hairline=hl, **kw); s.enrich(sk | dict(gain=c['gain'])); FC.flesh(s, k2); C, Nm, Rg = s.maps(eyes=False); Th = s.R.full(s.thin, 0); sf = Flesh(hf); sf.mouth_in = cav; sf.make(hairline=hl, **kw); sf.enrich(sk | dict(gain=c['gain'])); FC.flesh(sf, k2); CF, NF, RF = sf.maps(eyes=False); TF = sf.R.full(sf.thin, 0); np.savez(fc, C=C, Nm=Nm, Rg=Rg, Th=Th, CF=CF, NF=NF, RF=RF, TF=TF, mouth=s.mouth, eyec=s.eyec)
    lap('peau')
    hd0 = V[h.w('head') > .95].copy(); pose_rest(h.o, h.arm, lambda: royal_pose(h)); h.pull(); V = h.V[:NB]; dz = .456 - V[h.w('pelvis') > .5][:, 2].min(); h.arm.location = (0, 0, 0)
    select(h.arm); bpy.ops.object.mode_set(mode='EDIT')
    for b in h.arm.data.edit_bones: b.head.z += dz if not b.use_connect else 0; b.tail.z += dz
    bpy.ops.object.mode_set(mode='OBJECT'); set_verts(h.o, h.V + [0, 0, dz]); h.pull(); V = h.V[:NB]; mv = V[h.w('head') > .95] - hd0; print('tête déplacée de', mv.mean(0).round(4), 'écart', float(mv.std(0).max()), 'pieds z', V[:, 2].min()); off = mv.mean(0)
    s.mouth = tuple(np.array(s.mouth) + [off[0], off[2], off[1]]); hl0 = hl; hl = lambda P: hl0(np.asarray(P, float) - off); print('bouche', s.mouth, 'yeux', type(s.eyec))
    H, o, d = root_of(h, hl, c); path = fall(o + d * (c['tieL'] - .004), d, c['tail'], stiff=c['stiff']); idx = np.linspace(0, len(path) - 1, 5).round().astype(int); chain(h, 'hair', path[idx], 'head'); b0, fw, up = helm(h); ce = b0 + np.array([0, .035, .035])
    for i, (a, d_) in enumerate(plume_dirs()): Q = walk(ce + [np.sin(a) * .075, .03, np.cos(a) * .035], d_, .74, BEND(d_)); chain(h, f'plume{i}', Q[[0, 4, 8, 12]], 'head')
    yk = h.J['calf_l'][1] - .09; zk = h.J['calf_l'][2] + .05; chain(h, 'sash', [(0, yk, zk - .10 * i) for i in range(4)], 'pelvis')
    for k in 'lr': e, r_ = h.eye[k]; bones(h, f'eye_{k}', e, e + np.array([0, -.03, 0]))
    RIG.twist_bones(h); h.pull(); H.hw = h.bone(('head', 1)); V = h.V[:NB]; D = morphs(h); f = HR.frame(h); mx, mz, my = s.mouth
    g = Geo(h); w = Royal(h, g); dress(c, h, w, H); lap('tenue')
    hv = hl(V); hid = hidden(h, [g], 26) & (h.w('head') < .5); hid |= (hv > .024) & (h.G['ears'][:NB] < .1) & (h.w('head') > .5); inn = PL.inner(h)
    for e in 'lr': ce_, r_ = h.eye[e]; hid |= (np.linalg.norm(V - ce_, axis=1) < r_ * 1.6) & (V[:, 1] > ce_[1] + .001) & inn
    keep = ~hid[h.bF].all(1); gb = Geo(h); gb.add(V, h.bF[keep], h.bUV[keep], 'skin', h.W)
    for i, (o_, w_) in enumerate(zip(on[keep], wuv[keep])):
        if o_: gb.M[i] = 'face'; gb.U[i] = w_
    ge = Geo(h); HR.eyes(h, ge, uv=(.5, .66), r=.32, mat='eye', ns=20); ne = ge.n
    for i in range(len(ge.V)): L_ = np.asarray(ge.V[i])[:, 0] > 0; ge.W[i] = np.where(L_[:, None], h.bone(('eye_l', 1)), h.bone(('eye_r', 1))).astype(np.float32)
    jaw = FC.teeth(h, ge, s.mouth); wet = FC.rim(h, ge); gh = Geo(h); FC.lashes(h, gh); ex_, ey_, ez_, er_ = s.eyec; ec = (ex_, ey_ + off[1], ez_ + off[2], er_); FC.brows(h, gh, ec, 1., c['browk'], c['hseed'], False); nb = gh.n; H.g = gh; do_hair(dict(c, layers=(34, 32, 44), wisps=6, roots=200, baby=60), H, w.r, path, o, d)
    # sous la coiffe, les cheveux ne servent à rien
    zc = h.eye['l'][0][2] + .105; Va = np.concatenate(gh.V); cut = [i for i, q in enumerate(gh.F) if min(q) >= nb and Va[list(q), 2].min() > zc]; ck = set(cut); gh.F, gh.U, gh.M = ([x for i, x in enumerate(l) if i not in ck] for l in (gh.F, gh.U, gh.M)); print('mèches cachées retirées', len(cut))
    ix = {tuple(np.round(p, 6)): i for i, p in enumerate(h.V)}; lp = np.concatenate(gh.V)[:nb]; li = np.array([ix.get(tuple(np.round(p, 6)), -1) for p in lp]); chin = int(np.argmin(np.linalg.norm(V - [0, my + .010, mz - .035], axis=1))); mo = {}
    for m, dv in D.items():
        a = np.zeros((nb, 3)); q = li >= 0; a[q] = dv[li[q]]; a[~q] = follow(h, dv[:NB], lp[~q]); hh = np.zeros((gh.n, 3)); hh[:nb] = a; ee = np.zeros((ge.n, 3))
        for n0, n1, sh in jaw: ee[n0:n1] = dv[chin] * sh * .92
        for n0, n1 in wet: ee[n0:n1] = follow(h, dv[:NB], np.concatenate(ge.V)[n0:n1])
        mo[m] = (dv[:NB], ee, hh)
    RIG.share_geo(h, gb, ge, gh, g); print('os', len(h.bn))
    CG, NG, RG, TB = royal_maps(c['st']); CH, NH, OH, AH = HD.hair_maps(1024, c['hairtone'], c['grey'], c['hseed'], deep=True); CH, AH = FC.fine_hair(CH, AH, OH, '2b1b14'); CE = FC.eye_map(1024, '2a170d', sk['age']); one = lambda x: x * 0 + 1; pn = 'king'
    I = dict(fc=T.image(f'{pn}_face_col', CF), fn=T.image(f'{pn}_face_nrm', NF, True), fo=T.image(f'{pn}_face_orm', np.stack([one(RF), RF, TF], -1), True), sc=T.image(f'{pn}_skin_col', C), sn=T.image(f'{pn}_skin_nrm', Nm, True), so=T.image(f'{pn}_skin_orm', np.stack([one(Rg), Rg, Th], -1), True), gc=T.image(f'{pn}_gear_col', CG), gn=T.image(f'{pn}_gear_nrm', NG, True), go=T.image(f'{pn}_gear_orm', np.stack([one(RG), RG, TB], -1), True), hc=T.image(f'{pn}_hair_col', CH, alpha=AH), hn=T.image(f'{pn}_hair_nrm', NH, True), ho=T.image(f'{pn}_hair_orm', OH, True), ec=T.image(f'{pn}_eye_col', CE))
    M = dict(face=pbr('MAT_player_face', I['fc'], I['fn'], I['fo'], thin=True), skin=pbr('MAT_player_skin', I['sc'], I['sn'], I['so'], thin=True), gear=pbr('MAT_player_gear', I['gc'], I['gn'], I['go'], double=True, thin=True), hair=pbr('MAT_player_hair', I['hc'], I['hn'], I['ho'], double=True, alpha=True), eye=pbr('MAT_player_eye', I['ec'], None, None))
    ob = gb.build('body', M, h.arm, True); oe = ge.build('eyes', M, h.arm, True); oh = gh.build('hair', M, h.arm, True); og = g.build('gear', M, h.arm, True)
    for ob_, j in ((ob, 0), (oe, 1), (oh, 2)):
        for m in mo: a = ob_.data.attributes.new('m_' + m, 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', mo[m][j].astype(np.float32).ravel())
    left = c['budget'] - tris(oe) - tris(oh) - tris(og); print('reste pour le corps', left, 'plein', tris(ob)); left = max(left, 12000)
    w_ = np.clip(.14 + .95 * h.w('head', 'neck_01') + .45 * h.side('hand', 'foot', 'ball', *[f'{x}_0{i}' for x in (*FINGERS, 'thumb') for i in (1, 2, 3)]) + .15 * h.side('clavicle', 'upperarm') + .15 * h.w('spine_03'), 0, 1); PL.decimate(ob, min(left, 14000), w_); print('triangles : corps', tris(ob), 'yeux', tris(oe), 'cheveux', tris(oh), 'équipement', tris(og)); h.o.hide_render = True
    return dict(h=h, s=s, sf=sf, c=c, obs=dict(body=ob, eyes=oe, hair=oh, gear=og), I=I, M=M, hl=hl, keep=keep, name=pn)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--python') + 2:]; E.reset(); RIG.CORR = (); D = build_king(KING)
    if 'export' in a:
        big = [GR.R[k][0] for k in ('jaguar', 'mantle', 'croc', 'plait', 'mosaic', 'redc', 'wood', 'leather', 'rope', 'cord', 'headb', 'jade', 'shell', 'coral', 'bone')]; px = {k: T.pixels(D['I'][k]) for k in ('gc', 'go')}; bake(D)
        for k, p in px.items():
            q = T.pixels(D['I'][k])
            for x, y, w_, h_ in big: q[y:y + h_, x:x + w_] = p[y:y + h_, x:x + w_]; q[y:y + h_, x:x + w_, 0] *= .82 if k == 'go' else 1
            D['I'][k].pixels.foreach_set(q.astype(np.float32).ravel()); D['I'][k].update()
        ship(D, (72, 66), False, 1024)
