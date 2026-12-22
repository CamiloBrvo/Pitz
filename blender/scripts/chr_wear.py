"""Matières répétables et vêtements paramétriques du public et du roi."""
from chr_lib import *
import chr_tex as T, chr_gear as GR
from chr_tex import mix, band
from chr_gear import cotton, leather, deer, wood, rope, put, hull_r
MATS = {}
def mat(name, fn, Lw=.5, Lh=.5, px=512, dust=.35):
    """fn(X, Y, sx) -> couleur, relief, rugosité ; tuile Lw x Lh mètres."""
    X, Y = np.meshgrid((np.arange(px) + .5) / px * Lw, (np.arange(px) + .5) / px * Lh); c, H, r = fn(X, Y, px / Lw); n = band(px, px, 1.5, 12, 99); c = mix(c, lin('b2946c'), np.clip(.08 + .12 * n, 0, .4) * dust); m = pbr('SRC_' + name, T.image('src_' + name + '_c', c), T.image('src_' + name + '_n', T.normal_from(H, px / Lw, px / Lh), True), T.image('src_' + name + '_o', np.stack([r * 0 + 1, r, r * 0], -1), True), double=True); MATS[name] = m; m['tile'] = (Lw, Lh); return m
def bands(base, rows, seed=0):
    """étoffe à motifs tissés : rows = (y0, y1, couleur, motif) en fraction de hauteur, motifs géométriques simples."""
    def f(X, Y, sx):
        M = cotton(X, Y, sx, base, seed); L = X.max() + X.min(); Hh = Y.max() + Y.min(); v = Y / Hh
        for y0, y1, c, k in rows:
            m = ((v >= y0) & (v < y1)).astype(np.float32); h = (y1 - y0) * Hh; t = (Y - y0 * Hh) / h; n = max(2, round(L / (h * 1.0))); u = (X / L * n) % 1
            if k == 'losange': m = m * (np.abs(u - .5) + np.abs(t - .5) < .42) * ~(np.abs(u - .5) + np.abs(t - .5) < .20)
            elif k == 'zig': m = m * (np.abs(t - .5 - (np.abs(u - .5) * 2 - .5) * .55) < .17)
            elif k == 'pas': m = m * (np.floor(t * 4) <= np.floor(np.abs(u - .5) * 8))
            elif k == 'point': m = m * (np.hypot(u - .5, (t - .5)) < .26)
            M = put(M, raise_(cotton(X, Y, sx, c, seed + 2), .0002), m)
        return M
    return f
def raise_(M, h): return (M[0], M[1] + h, M[2])
def straw(X, Y, sx):
    h, w = X.shape; a = np.sin(X / .008 * np.pi); b = np.sin(Y / .008 * np.pi); k = ((np.floor(X / .016) + np.floor(Y / .016)) % 2); H = np.where(k > 0, np.abs(a), np.abs(b)); c = lin('b8955a') * (.55 + .5 * H + .06 * band(h, w, 8, 90, 5))[..., None]; return c, .0012 * H, np.full((h, w), .8, np.float32)
def jade(X, Y, sx):
    h, w = X.shape; n = band(h, w, 3, 40, 6); s = .025; u = (X / s) % 1; v = (Y / s) % 1; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)); i = T._h(np.floor(X / s).astype(int), np.floor(Y / s).astype(int), np.zeros(X.shape, int), 3); c = mix(lin('2f7a5a') * np.ones((h, w, 1)), lin('8cc0a0'), np.clip(i * .7 + n * .12, 0, 1)) * (.35 + .65 * sstep(.0, .14, e))[..., None]; return c, .002 * sstep(0, .25, e), np.full((h, w), .22, np.float32)
def beads(col, D=.016):
    def f(X, Y, sx):
        h, w = X.shape; u = (X / D) % 1 - .5; v = (Y / D) % 1 - .5; r = np.hypot(u, v * .8) * 2; z = np.sqrt(np.clip(1 - r * r, 0, 1)); i = T._h(np.floor(X / D).astype(int), np.zeros(X.shape, int), np.zeros(X.shape, int), 3); c = lin(col) * (.75 + .5 * i + .06 * band(h, w, 5, 60, 7))[..., None] * (.25 + .75 * z)[..., None]; return c, .5 * D * z, np.full((h, w), .3, np.float32)
    return f
def jaguar(X, Y, sx):
    h, w = X.shape; hr = band(h, w, 80, 260, 8, (1, 10)); c = lin('c08a45') * (1 + .16 * hr + .1 * band(h, w, 2, 8, 9))[..., None]; r = np.random.default_rng(4); L = X.max(); Hh = Y.max(); D = np.zeros((h, w), np.float32); I = np.zeros((h, w), np.float32)
    n = int(L / .052)
    for a in range(n):
        for b in range(int(Hh / .046)):
            cx, cy = (a + .5 * (b % 2) + r.normal(0, .1)) * L / n, (b + .5 + r.normal(0, .1)) * .046; dx = (X - cx + L / 2) % L - L / 2; dy = (Y - cy + Hh / 2) % Hh - Hh / 2; d = np.hypot(dx, dy * 1.15); an = np.arctan2(dy, dx); rr = .0155 + .002 * np.sin(an * 3 + a); gap = np.sin(an * (3 + (a + b) % 2) + b) > -.72; D = np.maximum(D, sstep(.0055, .0038, np.abs(d - rr)) * gap); I = np.maximum(I, sstep(.013, .009, d)); D = np.maximum(D, sstep(.0034, .0022, np.hypot(dx - .004, dy)) * ((a * 3 + b) % 3 == 0))
    c = mix(c, lin('8f5a2a'), I * .5); c = mix(c, lin('17110d'), D * .95); return c, .0003 * hr, np.full((h, w), .75, np.float32)
def feather(col, col2, tip=None):
    """plume : v = longueur, u = largeur (tuile entière = une plume)."""
    def f(X, Y, sx):
        h, w = X.shape; u = X / (X.max() + X.min()) - .5; v = Y / (Y.max() + Y.min()); b = np.sin((v * 1.0 + np.abs(u) * .9) * 260) * .5 + band(h, w, 20, 120, 10, (1, 1)) * .5; c = mix(lin(col) * np.ones((h, w, 1)), lin(col2), np.clip(sstep(.2, .9, v + .1 * band(h, w, 2, 10, 11)), 0, 1)) * (1 + .22 * b)[..., None]
        if tip: c = mix(c, lin(tip), sstep(.80, .86, v))
        q = np.exp(-(u / .022) ** 2); c = mix(c, lin('d9cfa8'), q * .6 * sstep(1, .6, v)); return c, .0003 * b + .002 * q, np.full((h, w), .42, np.float32)
    return f
def clay(col):
    def f(X, Y, sx): h, w = X.shape; n = band(h, w, 2, 20, 12); g = band(h, w, 3, 90, 13, (.2, 6)); return lin(col) * (1 + .12 * n + .05 * g)[..., None], .0003 * g, np.full((h, w), .6, np.float32)
    return f
def turtle(X, Y, sx):
    h, w = X.shape; s = .07; r = np.floor(Y / (s * .87)); u = (X / s + .5 * (r % 2)) % 1 - .5; v = (Y / (s * .87)) % 1 - .5; d = np.maximum(np.abs(v), np.abs(u) * .87 + np.abs(v) * .5); g = np.abs(np.sin(d * 34)) * sstep(.5, .3, d); c = mix(lin('5b4424') * np.ones((h, w, 1)), lin('2a2013'), sstep(.38, .5, d)) * (.8 + .4 * g + .08 * band(h, w, 5, 60, 14))[..., None]; return c, .001 * g - .003 * sstep(.42, .5, d), np.full((h, w), .45, np.float32)
def materials():
    C = lambda b, s: (lambda X, Y, sx: cotton(X, Y, sx, b, s, stain=.12 if b in ('3a2a22', '2f7c8c', '8f2a1c', '4d6e46') else .5)); m = mat
    m('ecru', C('cbb48c', 1)); m('white', C('e6dcc6', 2)); m('red', C('8f2a1c', 3)); m('rust', C('9a5230', 4)); m('blue', C('2f7c8c', 5), dust=.12); m('ochre', C('b98238', 6)); m('dark', C('3a2a22', 7), dust=.08); m('green', C('4d6e46', 8))
    m('border', bands('cbb48c', [(0, .10, '8f2a1c', ''), (.13, .16, '8f2a1c', ''), (.84, .87, '8f2a1c', ''), (.9, 1, '8f2a1c', '')], 11), .4, 1.)
    m('patA', bands('8f2a1c', [(.0, .05, 'd9b766', ''), (.06, .22, 'e2d2ac', 'losange'), (.24, .27, 'd9b766', ''), (.34, .46, 'c58a35', 'zig'), (.52, .55, 'e2d2ac', ''), (.60, .74, 'e2d2ac', 'losange'), (.82, .94, 'c58a35', 'pas')], 12), .5, 1.)
    m('patB', bands('e0d3b5', [(.0, .06, '2f7c8c', ''), (.08, .22, '2f7c8c', 'pas'), (.24, .26, '8f2a1c', ''), (.32, .44, '8f2a1c', 'losange'), (.50, .53, '2f7c8c', ''), (.60, .70, '2f7c8c', 'zig'), (.80, .90, '8f2a1c', 'point'), (.95, 1, '2f7c8c', '')], 13), .5, 1.)
    m('patC', bands('3c6b72', [(.0, .05, 'd9b766', ''), (.07, .20, 'e6dcc0', 'point'), (.23, .26, '8f2a1c', ''), (.40, .54, 'd9b766', 'losange'), (.70, .80, 'e6dcc0', 'zig'), (.92, .96, 'd9b766', '')], 14), .5, 1.)
    m('stripe', bands('cbb48c', [(k / 6, k / 6 + .06, c, '') for k, c in enumerate(('9a5230', '8f2a1c', '5a3a28', '9a5230', '8f2a1c', '5a3a28'))], 15), .5, .6)
    m('leather', lambda X, Y, sx: leather(X, Y, sx, '6b3d22', 16)); m('deer', lambda X, Y, sx: deer(X, Y, sx, 17), .4, .4); m('jaguar', jaguar, .416, .414, 768); m('wood', lambda X, Y, sx: wood(X, Y, sx, '7a5030', 18), .3, .3); m('darkwood', lambda X, Y, sx: wood(X, Y, sx, '4a2d1b', 19), .3, .3)
    m('rope', lambda X, Y, sx: rope(X, Y, sx, 'a9854f', 20, .016, .02), .2, .04, 256); m('straw', straw, .256, .256); m('jade', jade, .2, .2, dust=.1); m('beadj', beads('3f8a66'), .128, .016, 256, .1); m('beadr', beads('a53a26'), .128, .016, 256, .1); m('beadb', beads('d8c9a4'), .128, .016, 256, .1)
    m('shell', clay('b8402a'), .2, .2, 256); m('bone', clay('d9cba6'), .2, .2, 256); m('clay', clay('9a5a38')); m('gourd', clay('b0803f')); m('rattle', clay('7e2b1d')); m('turtle', turtle, .28, .2436); m('stone', clay('4a4d4a'), .2, .2, 256)
    m('quetzal', feather('1f5a34', '2f8f5e', None), dust=.05); m('fred', feather('7a1f16', 'b5402a', '2b2320'), dust=.1); m('fwhite', feather('d8cdb4', 'efe6d2', '3a2c24'), dust=.1); m('fblue', feather('1f5f78', '3f93a5', None), dust=.1)
    return MATS

class Wear:
    """habille un Hum déjà posé ; toutes les pièces vont dans une même Geo avec leurs poids d'animation (bras, souplesse)."""
    def __init__(s, h, q=1.):
        s.h = h; s.g = Geo(h); s.q = q; V = s.V = h.V[:NB]; s.J = h.J; s.cl = 0.; s.zero = np.zeros(len(h.bn), np.float32); s.head = h.w('head') > .5; k = ~(h.w('head') > .3)[h.tri].any(1) & ~(h.side('hand') > .3)[h.tri].any(1); s.bv = BVHTree.FromPolygons(V.tolist(), h.tri[k].tolist())
        nk = h.J['neck_01']; k = k & ~((V[:, 1] < nk[1] - .045) & (V[:, 2] > nk[2] - .004))[h.tri].any(1); s.bv = BVHTree.FromPolygons(V.tolist(), h.tri[k].tolist()); k2 = k & ~(h.side('upperarm', 'lowerarm') > .4)[h.tri].any(1); s.bvt = BVHTree.FromPolygons(V.tolist(), h.tri[k2].tolist()); s.arms = h.side('upperarm', 'lowerarm', 'hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)]) > .5; s.sets = {'body': ~s.arms & ~s.head & (h.w('neck_01') < .5), 'arms': ~s.head & (h.w('neck_01') < .5), 'neck': h.w('neck_01') > .4, 'head': s.head}
        s.u = np.concatenate
    def armw(s, V):
        """0 à l'épaule, 1 à la main."""
        V = np.asarray(V); o = np.zeros(len(V)); J = s.J
        for k in 'lr': a, b, c = J[f'upperarm_{k}'], J[f'lowerarm_{k}'], J[f'hand_{k}']; L1, L2 = np.linalg.norm(b - a), np.linalg.norm(c - b); t1 = np.clip((V - a) @ (b - a) / L1 ** 2, 0, 1); t2 = np.clip((V - b) @ (c - b) / L2 ** 2, 0, 1.3); o = np.where(V[:, 0] * (1 if k == 'l' else -1) > 0, (t1 * L1 + t2 * L2) / (L1 + L2), o)
        return np.clip(o, 0, 1)
    def body_sway(s): w = np.clip(s.h.side('upperarm', 'lowerarm', 'hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)]) * 1.15, 0, 1); return np.stack([s.armw(s.V) * w, 0 * w], 1)
    def uv(s, m, U): t = MATS[m]['tile']; return np.asarray(U, float) / t
    def grid(s, P, m, sway=None, closed=False, uvm=None, arm=0., out=None, tile=True):
        """sway : souplesse par ligne ; uvm : UV en mètres."""
        P = np.asarray(P, float); n, k = P.shape[:2]; c = np.concatenate([P, P[:, :1]], 1) if closed else P
        if uvm is None: du = np.linalg.norm(np.diff(c, axis=1), axis=2).mean(0); dv = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1); uvm = np.stack(np.meshgrid(np.append(0, np.cumsum(du)), np.append(0, np.cumsum(dv))[::-1]), -1)
        S = np.zeros((n, k, 2)); S[..., 0] = arm if np.ndim(arm) == 0 else np.asarray(arm).reshape(n, -1); S[..., 1] = 0 if sway is None else np.asarray(sway, float).reshape(n, -1); s.g.sw = lambda V: S.reshape(-1, 2); s.g.grid(P, s.uv(m, uvm) if tile else uvm, m, s.zero, closed=closed, out=out); s.g.sw = None
    def hull(s, key, z, th, c=(0, .02), tol=.014):
        V = s.V[s.sets[key]]; p = V[np.abs(V[:, 2] - z) < tol]; p = p if len(p) > 3 else V[np.argsort(np.abs(V[:, 2] - z))[:30]]; return hull_r(np.stack([-(p[:, 1] - c[1]), p[:, 0] - c[0]], 1), th)
    def pt(s, r, th, z, c=(0, .02)): return np.stack([c[0] + np.sin(th) * r, c[1] - np.cos(th) * r, np.broadcast_to(z, np.shape(r))], -1)
    def tunic(s, zs, m, key='arms', off=.012, flare=0., nu=22, neck=.066, fold=.006, open_=0., top=True, zsh=None, nf=8, uvs=None, c=(0, .02), seed=0.):
        """robe, blouse ou cape : part du cou, épouse les épaules, tombe en plis. open_ : demi-ouverture devant (radians)."""
        J = s.J; zsh = zsh or J['upperarm_l'][2] - .02; zs = [z for z in zs if z < zsh - .025]; th = np.linspace(open_, 2 * np.pi - open_, nu + (1 if open_ else 0)) if open_ else np.arange(nu) / nu * 2 * np.pi; P = []; ro = s.hull(key, zsh, th, c) + off
        nk = J['neck_01'] + [0, .004, 0]
        if top:
            s.cl = max(s.cl, off + .014)
            for t in (0., .33, .7):
                a = s.pt(np.full(len(th), neck), th, 0, (0, nk[1])); b = s.pt(ro * .985, th, 0, c); q = a * (1 - t) + b * t; z = []
                for p in q: h = s.bv.ray_cast(Vector((p[0], p[1], nk[2] + .06)), Vector((0, 0, -1)))[0]; z.append(h[2] if h else zsh)
                z = np.array(z) + off + .012 * np.sin(np.pi * min(t + .15, 1)); z = np.maximum(z, zsh); z = np.maximum(z, (np.roll(z, 1) + np.roll(z, -1)) / 2) if not open_ else z; q[:, 2] = z + (.004 if t == 0 else 0); P.append(q)
        P.append(s.pt(ro, th, zsh, c)); prev = ro; z1 = zs[-1]; r = ro
        for z in zs: k = min(max((zsh - z) / max(zsh - z1, .01), 0), 1); dz = np.abs(np.diff([zsh, *zs])).max(); r = np.maximum(s.hull(key, z + .15 * dz, th, c, min(max(.014, .55 * dz), .06)) + off, prev * (1 - .10 * k) if flare >= 0 else 0) + flare * k * .1; prev = r; P.append(s.pt(r + fold * k ** .7 * np.sin(th * nf + seed + np.sin(th * 3) * .8), th, z + .006 * k * np.sin(th * 5 + seed), c))
        n = len(P); y = np.array([p[:, 2].mean() for p in P]); sw = np.clip((zsh - y) / max(zsh - z1, .01), 0, 1) ** 1.6 * .85; uvm = None
        if uvs: vv = np.clip((y - y[-1]) / (y[0] - y[-1]), 0, 1); uvm = np.stack(np.meshgrid(np.linspace(0, 1, len(th) + (0 if open_ else 1)) * uvs, vv * MATS[m]['tile'][1] * .995), -1)
        s.grid(P, m, sw, closed=not open_, uvm=uvm); return P
    def skirt(s, z0, z1, m, off=.012, nu=20, nv=5, flare=.0, fold=.006, uvs=None, open_=0., key='body', nf=7, seed=0., c=(0, .02)): return s.tunic(list(np.linspace(z0 - .01, z1, nv)), m, key, off, flare, nu, fold=fold, top=False, zsh=z0, uvs=uvs, open_=open_, nf=nf, seed=seed, c=c)
    def flap(s, z0, L, w, m, back=False, off=.022, nv=5, uvs=None, nu=5):
        P = []; x = np.linspace(-.5, .5, nu) * w; ym = 0
        for i in range(nv): z = z0 - L * i / (nv - 1); r = s.hull('body', z, np.array([np.pi if back else 0.]), tol=.04)[0] + (off + .006 * i / nv if i else .006); ym = max(ym - .012, r); P.append(np.stack([x, np.full(nu, .02) + (ym if back else -ym) + .004 * np.sin(x / w * 9 + i * .6), np.full(nu, z)], 1))
        v = np.linspace(1, 0, nv) * MATS[m]['tile'][1] * .995; s.grid(P, m, np.linspace(0, .8, nv), uvm=np.stack(np.meshgrid(np.linspace(0, w, nu), v), -1))
    def tube(s, path, r, m, sides=8, sway=None, arm=0., flat=1., ref=(0.3, .5, .8), caps=True):
        path = np.asarray(path, float); n = len(path); r = np.broadcast_to(r, n).astype(float)
        if caps: path = np.concatenate([path[:1], path, path[-1:]]); r = np.concatenate([[.0004], r, [.0004]]); n += 2; sway = None if sway is None else np.concatenate([[sway[0]], sway, [sway[-1]]])
        q = path.copy(); 
        if caps: q[0] = path[1] - (path[2] - path[1]) * .01; q[-1] = path[-2] + (path[-2] - path[-3]) * .01
        tg = np.gradient(q, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9; a = np.arange(sides) / sides * 2 * np.pi; e1 = np.cross(tg[0], ref); P = []
        for i in range(n): e1 = e1 - tg[i] * (e1 @ tg[i]); e1 /= np.linalg.norm(e1); e2 = np.cross(tg[i], e1); P.append(path[i] + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2) * flat) * r[i])
        L = np.append(0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))); R = r.max() * 2 * np.pi; U = np.stack(np.meshgrid(np.linspace(0, R, sides + 1), L), -1); U = U[..., ::-1] if m in ('rope', 'beadj', 'beadr', 'beadb') else U
        if m.startswith('bead'): U[..., 1] = np.linspace(0, .032, sides + 1)[None]
        s.grid(P, m, sway, closed=True, uvm=U, arm=arm)
    def ringtube(s, c, rx, ry, r, m, n=20, sides=6, tilt=0., z=None):
        a = np.arange(n + 1) / n * 2 * np.pi; p = np.stack([c[0] + np.sin(a) * rx, c[1] - np.cos(a) * ry, c[2] + tilt * np.cos(a)], 1); s.tube(p, r, m, sides, caps=False)
    def lathe(s, c, prof, m, n=14, axis=(0, 0, 1), arm=0., sway=None, sx=1., sy=1.):
        """profil (rayon, hauteur) autour de l'axe."""
        ax = np.asarray(axis, float); ax /= np.linalg.norm(ax); e1 = np.cross(ax, [0, 1., 0] if abs(ax[1]) < .9 else [1., 0, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1); a = np.arange(n) / n * 2 * np.pi; s.grid([np.asarray(c) + ax * z + np.outer(np.cos(a) * r * sx, e1) + np.outer(np.sin(a) * r * sy, e2) for r, z in prof], m, sway, closed=True, arm=arm)
    def plume(s, base, d, L, w, m, bend=(0, 0, -.5), nv=5, side=None, base_sw=.0):
        """plume plate, courbée ; souplesse croissante vers la pointe."""
        p = np.asarray(base, float); d = np.asarray(d, float) / np.linalg.norm(d); P = []; b = np.asarray(bend, float); sd = np.cross(d, [0, 1., 0]) if side is None else np.asarray(side, float)
        for i in range(nv):
            t = i / (nv - 1); q = np.asarray(sd) - d * (np.asarray(sd) @ d); q /= np.linalg.norm(q) + 1e-9; ww = w * (.35 + .65 * np.sin(np.pi * min(.12 + .80 * t, 1)) ** .7) * (.42 if i == nv - 1 else 1); P.append([p - q * ww / 2, p + q * ww / 2]); d = d + b / (nv - 1); d /= np.linalg.norm(d); p = p + d * L / (nv - 1)
        U = np.stack(np.meshgrid([.02, .98], np.linspace(.01, .99, nv)), -1); s.grid(P, m, base_sw + (1 - base_sw) * np.linspace(0, 1, nv) ** 1.3, uvm=U, tile=False, out=(0, 0, 0))
    def collar(s, r0, r1, m, off=.012, nu=20, th=.008):
        """collier large posé sur les épaules."""
        nk = s.J['neck_01']; a = np.arange(nu) / nu * 2 * np.pi; P = []
        for t, o in ((0, off), (.33, off + th), (.66, off + th), (1., off + th * .6), (1.03, off - .004)):
            r = r0 + (r1 - r0) * t; q = s.pt(np.full(nu, r) * (1 + .22 * np.abs(np.sin(a)) * t), a, 0, (0, nk[1] - .012 * t)); z = []
            for p in q: h = s.bv.ray_cast(Vector((p[0], p[1], nk[2] + .06)), Vector((0, 0, -1)))[0]; z.append(h[2] if h else -9.)
            z = np.maximum(np.array(z), nk[2] - .035 - (r - r0) * 1.55); z = (z * 2 + np.roll(z, 1) + np.roll(z, -1)) / 4; r2 = np.linalg.norm(q[:, :2] - [0, nk[1]], axis=1)
            for i, x in enumerate(a):                                                # le bord épouse la poitrine au lieu de flotter
                d = np.array([np.sin(x), -np.cos(x), 0]); h = s.bvt.ray_cast(Vector(np.array([0, nk[1], z[i] - .004]) + d * .4), Vector(-d))[0]
                if h: r2[i] = min(r2[i], (np.array(h) - [0, nk[1], 0]) @ d + .010 + (o - off) * .8 + s.cl)
            r2 = (r2 * 2 + np.roll(r2, 1) + np.roll(r2, -1)) / 4; q = np.stack([np.sin(a) * r2, nk[1] - np.cos(a) * r2, z + o + s.cl * (1 - .6 * t)], 1); P.append(q)
        s.grid(P, m, closed=True)
    def necklace(s, L, r, m, n=18, pend=None):
        """rang de perles qui tombe à L sous le cou."""
        nk = s.J['neck_01']; a = np.arange(n + 1) / n * 2 * np.pi; P = []; f = .5 + .5 * np.cos(a)
        for x, k in zip(a, f):
            p = np.array([np.sin(x) * (.068 + .012 * k), nk[1] + .008 - np.cos(x) * .06, 0]); z = nk[2] - L * k ** 1.5 + .0; h = s.bvt.ray_cast(Vector((p[0], -.6, z)), Vector((0, 1, 0)))[0]
            if k > .35 and h: P.append([p[0], h[1] - r - .010 - s.cl, z])
            else: h = s.bvt.ray_cast(Vector((p[0], p[1], nk[2] + .06)), Vector((0, 0, -1)))[0]; P.append([p[0], p[1], (h[2] if h else z) + r + .010 + s.cl])
        s.tube(P, r, m, 6, caps=False)
        if pend: q = np.array(P[0]); s.lathe(q + [0, -.004, -.02], [(.0005, -.006), (.020, -.004), (.022, .002), (.014, .007), (.0005, .008)], pend, 10, axis=(0, -1, 0))
    def earflare(s, m='jade', r=.02):
        ea = s.h.V[:NB][s.h.G['ears'][:NB] > .5]
        for sg in (1, -1): e = ea[ea[:, 0] * sg > 0]; lo = e[e[:, 2] < e[:, 2].min() + .010]; s.lathe(lo.mean(0) + [sg * .003, -.002, 0], [(r * .4, -.006), (r * .45, .002), (r, .005), (r, .008), (r * .45, .006), (r * .3, .014), (.0004, .015)], m, 10, axis=(sg * .93, -.36, 0))
    def headring(s, zs, off, m, nu=20, cap=False, uvs=None, sway=None, tilt=.0, key='head'):
        """anneaux horizontaux autour du crâne : turban, bandeau, haut bonnet. zs relatif aux yeux ; off = surépaisseur."""
        ez = s.h.eye['l'][0][2]; hv = s.V[s.head]; cy = (hv[:, 1].min() + .03 + hv[:, 1].max()) / 2; th = np.arange(nu) / nu * 2 * np.pi; top = hv[:, 2].max(); P = []; sk = s.sets['head'] & (s.h.G['ears'][:NB] < .2)
        for z, o in zip(zs, off):
            zz = min(ez + z, top - .035); p = s.V[sk]; p = p[np.abs(p[:, 2] - zz) < .010]; r = hull_r(np.stack([-(p[:, 1] - cy), p[:, 0]], 1), th) + o; P.append(np.stack([np.sin(th) * r, cy - np.cos(th) * r, np.full(nu, ez + z) + tilt * np.cos(th)], 1))
        if cap: c = P[-1].mean(0); P.append(P[-1] * .5 + c * .5 + [0, 0, .008]); P.append(P[-1] * .02 + (c + [0, 0, .010]) * .98)
        s.grid(P, m, sway, closed=True); return P

    def scallop(s, c, r, m='shell', n=11):
        """valve de spondyle : éventail côtelé, charnière en haut."""
        c = np.asarray(c, float); a = np.linspace(-2.25, 2.25, n); hg = c + [0, -.004, r * .75]; e = [r * (1 + .07 * (-1) ** i) * (1 - .10 * abs(x) / 2.25) for i, x in enumerate(a)]
        O = np.array([c + [np.sin(x) * q, .002, -np.cos(x) * q] for x, q in zip(a, e)]); Mi = np.array([c + [np.sin(x) * q * .62, -.011 - .003 * (-1) ** i, -np.cos(x) * q * .62 + r * .10] for i, (x, q) in enumerate(zip(a, e))]); s.grid([O, Mi, np.repeat(hg[None], n, 0) + (Mi - hg) * .06], m, out=tuple(c + [0, .1, 0]))

    def belt(s, z, m, off=.03, h=.05, nu=20):
        """ceinture nouée : bords rentrés vers le corps."""
        th = np.arange(nu) / nu * 2 * np.pi; r = s.hull('body', z, th, tol=.045); zz = lambda a: z + a * h + .003 * np.sin(th * 3); s.grid([s.pt(r + o, th, zz(a)) for a, o in ((.52, -.004), (.44, off - .004), (0, off + .005), (-.44, off), (-.52, .004))], m, closed=True)
