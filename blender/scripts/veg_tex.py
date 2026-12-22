"""Planches peintes de la végétation (numpy seul, aucune source extérieure).
  atlas_col.png   2048² : rameaux, palmes, feuilles, fleurs, touffes, à découpe. Couleur étendue sous la transparence.
  bark_col/nrm    2048x1024 : quatre écorces côte à côte (ceiba, commune, pin, palmier), sans raccord dans leur colonne.
usage : python3 blender/scripts/veg_tex.py   (ou depuis Blender). Sortie : $VEG_TMP."""
import numpy as np, math, os, zlib, struct
TMP = os.environ.get('VEG_TMP', '/tmp/pitz_veg'); os.makedirs(TMP, exist_ok=True)
N = 2048; SS = 2; M = N * SS
SLOTS = dict(
    ceiba=(0, 0, 512, 512), oval=(512, 0, 1024, 512), pinnate=(1024, 0, 1536, 512), pine=(1536, 0, 2048, 512),
    cacao=(0, 512, 512, 1024), clumpA=(512, 512, 1024, 1024), clumpB=(1024, 512, 1536, 1024), pineC=(1536, 512, 2048, 1024),
    palm=(0, 1024, 384, 2048), heli=(384, 1024, 576, 2048), fern=(576, 1024, 832, 2048), vine=(832, 1024, 1024, 2048), maize=(1024, 1024, 1120, 2048),
    grass=(1120, 1024, 1632, 1536), seed=(1120, 1536, 1632, 2048), xantho=(1632, 1024, 2048, 1440), marigold=(1632, 1440, 1840, 1648), plumeria=(1840, 1440, 2048, 1648),
    bract=(1632, 1648, 1840, 2048), moss=(1840, 1648, 2000, 2048), green=(2000, 1648, 2048, 1848), brown=(2000, 1848, 2048, 2048))

def png(path, a):
    a = np.clip(a * 255 + .5, 0, 255).astype(np.uint8); h, w, c = a.shape; raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, -1)], 1).tobytes()
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, {3: 2, 4: 6}[c], 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 5)) + ch(b'IEND', b''))
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def vnoise(h, w, cy, cx, seed):
    """bruit de valeur périodique dans les deux sens"""
    g = np.random.default_rng(seed).random((cy, cx)).astype(np.float32); y = np.arange(h) * cy / h; x = np.arange(w) * cx / w; i = y.astype(int); j = x.astype(int)
    fy = (y - i).astype(np.float32); fx = (x - j).astype(np.float32); fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx); a = g[i % cy] * (1 - fy)[:, None] + g[(i + 1) % cy] * fy[:, None]
    return a[:, j % cx] * (1 - fx)[None] + a[:, (j + 1) % cx] * fx[None]

col = np.zeros((M, M, 3), np.float32); alp = np.zeros((M, M), np.float32); rng = np.random.default_rng(7)
NOI = .55 * vnoise(M, M, 60, 60, 1) + .3 * vnoise(M, M, 170, 170, 2) + .15 * vnoise(M, M, 520, 520, 3); BIG = vnoise(M, M, 26, 26, 4)
C = lambda c: np.array(c, np.float32) / 255
def over(sl, c, m):
    A = alp[sl]; K = col[sl]; o = m + A * (1 - m); K[:] = np.where(o[..., None] > 1e-4, (c * m[..., None] + K * (A * (1 - m))[..., None]) / np.maximum(o, 1e-4)[..., None], K); A[:] = o
PROF = dict(oval=lambda u: np.sin(np.pi * u ** .78) ** .8, lance=lambda u: np.sin(np.pi * u ** .85) ** 1.0, obov=lambda u: np.sin(np.pi * u ** 1.35) ** .8,
            strap=lambda u: np.clip(1 - u ** 3, 0, 1) ** .8 * np.clip(.55 + u * 3, 0, 1), paddle=lambda u: np.clip(np.sin(np.pi * np.clip(u * .93 + .07, 0, 1) ** .8), 0, 1) ** .42,
            drop=lambda u: np.sin(np.pi * u ** 1.8) ** .7, heart=lambda u: np.sin(np.pi * np.clip(u * .85 + .15, 0, 1) ** .62) ** .8)
def leaf(x, y, ang, L, W, prof='oval', base=(74, 104, 38), tip=None, vein=(140, 160, 84), nv=0, slope=1.1, vs=.45, rib=1.2, curve=0., lit=1., sh=.42, clip=None, two=.12, torn=0., var=.3):
    """feuille partant de (x, y), cap ang (90 = vers le haut). two : un côté du limbe est plus clair que l'autre."""
    x, y, L, W = x * SS, y * SS, L * SS, W * SS; a = math.radians(ang); dx, dy = math.cos(a), -math.sin(a); nx, ny = -dy, dx; R = W / 2 + abs(curve) * L + 6 * SS; q = 5 * SS
    xs = [x + dx * t + nx * s for t in (-q, L + q) for s in (-R, R)]; ys = [y + dy * t + ny * s for t in (-q, L + q) for s in (-R, R)]; lim = [v * SS for v in (clip or (0, 0, N, N))]
    x0, x1, y0, y1 = max(lim[0], int(min(xs))), min(lim[2], int(max(xs)) + 1), max(lim[1], int(min(ys))), min(lim[3], int(max(ys)) + 1)
    if x1 <= x0 or y1 <= y0: return
    sl = (slice(y0, y1), slice(x0, x1)); Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32); X += .5 - x; Y += .5 - y
    u = (X * dx + Y * dy) / L; v = ((X * nx + Y * ny) - curve * L * u * u) / (W / 2); av = np.abs(v); uc = np.clip(u, 0, 1); n = NOI[sl]; w = np.nan_to_num(PROF[prof](np.clip(u, 1e-4, .9999))) * (1 + .1 * (n - .5))
    inside = (u > 0) & (u < 1)
    if torn: w = w * (1 - torn * (np.mod(u * 9 + .3 * np.sign(v) + n * 2, 1) < .06) * sstep(.25, .5, av))
    d = np.where(inside, (w - av) * W / 2, -99.); m = np.clip(d + .5, 0, 1); jit = 1 + rng.uniform(-.1, .1, 3).astype(np.float32) * np.array([1.4, .6, 1], np.float32)
    k = (uc ** 1.3)[..., None]; c = (C(base) * (1 - k) + C(tip or base) * k) * jit * lit * (1 + rng.uniform(-.1, .1)); h = (BIG[sl] - .5) * .5; c = c * np.dstack([1 + 1.2 * h, 1 + .25 * h, 1 - .8 * h]) * (1 + var * 2 * (n - .5))[..., None]
    c = c * (1 + two * np.tanh(v * 5))[..., None] * (.78 + .22 * sstep(0, .5, uc))[..., None]
    if nv:
        ph = np.mod(u * nv - av * slope, 1); dist = np.minimum(ph, 1 - ph) * L / nv / math.sqrt(1 + (slope * L / nv / (W / 2)) ** 2); c = c * (1 + .1 * np.cos(2 * np.pi * (ph - .5)))[..., None]
        z = np.clip(1.3 - dist / (.75 * SS), 0, 1) * vs * np.clip(d / (3 * SS), 0, 1); c = c * (1 - z[..., None]) + C(vein) * lit * z[..., None]
    if rib:
        rd = av * W / 2; rw = rib * SS * (1.2 - .8 * uc); c = c * (1 - .22 * np.exp(-((rd - rw * 2) / rw) ** 2))[..., None]; z = np.clip(1.3 - rd / rw, 0, 1) * min(1, vs + .35); c = c * (1 - z[..., None]) + C(vein) * lit * z[..., None]
    c = c * (1 - .16 * np.clip(1 - np.abs(d - 4 * SS) / (4 * SS), 0, 1))[..., None]; e = np.clip(1 - d / (1.3 * SS), 0, 1) * .3; c = c * (1 - e[..., None]) + C(vein) * lit * e[..., None]
    if sh: col[sl] *= (1 - np.clip((d + 7 * SS) / (8 * SS), 0, 1) * sh * (alp[sl] > 0))[..., None]
    over(sl, np.clip(c, 0, 1), m)
def stroke(P, w0, w1, c, clip=None, lit=1.):
    P = np.array(P, np.float32); n = len(P) - 1; lim = clip or (0, 0, N, N)
    for i in range(n):
        p, q = P[i], P[i + 1]; ww = w0 + (w1 - w0) * (i + .5) / n; x0, x1 = max(lim[0], min(p[0], q[0]) - ww - 1), min(lim[2], max(p[0], q[0]) + ww + 1); y0, y1 = max(lim[1], min(p[1], q[1]) - ww - 1), min(lim[3], max(p[1], q[1]) + ww + 1)
        x0, x1, y0, y1 = (int(v * SS) for v in (x0, x1, y0, y1))
        if x1 <= x0 or y1 <= y0: continue
        Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32); X = (X + .5) / SS; Y = (Y + .5) / SS; d = q - p; t = np.clip(((X - p[0]) * d[0] + (Y - p[1]) * d[1]) / max(1e-6, float(d @ d)), 0, 1)
        rx, ry = X - p[0] - t * d[0], Y - p[1] - t * d[1]; r = np.hypot(rx, ry); over((slice(y0, y1), slice(x0, x1)), C(c) * lit * (1 - .35 * np.clip(r / max(ww / 2, .1), 0, 1) ** 2 - .12 * np.sign(rx))[..., None], np.clip((ww / 2 - r) * SS + .5, 0, 1))
def arc(x, y, ang, L, bend, n=10):
    """courbe douce ; bend = virage total en degrés"""
    P = [(x, y)]; T = [ang]
    for i in range(n): a = math.radians(ang + bend * (i + .5) / n); P.append((P[-1][0] + math.cos(a) * L / n, P[-1][1] - math.sin(a) * L / n)); T.append(ang + bend * (i + 1) / n)
    return P, T
WOOD = (104, 84, 58)

# ---------------------------------------------------------------- rameaux : trois couches, du fond sombre au devant clair
def sprig(slot, fn, seed, twigs=7, reach=205, layers=((.5, 1.0), (.76, .93), (1.04, .8))):
    global rng; rng = np.random.default_rng(seed); s = SLOTS[slot]; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2); cx, cy = (s[0] + s[2]) / 2, s[3] - 6
    for li, (lit, rr) in enumerate(layers):
        for k in range(twigs):
            t = (k + .5) / twigs; ang = 90 + (t - .5) * 176 * rr + rng.uniform(-9, 9); L = reach * rr * (1.34 - .52 * abs(t - .5) * 2) * rng.uniform(.88, 1.1); y0 = cy - 150 * (1 - abs(t - .5) * 1.4) * rng.uniform(.3, 1)
            P, T = arc(cx, y0, ang, L, -(t - .5) * 50 + rng.uniform(-14, 14)); stroke(P, 5 if li < 2 else 4, 1.6, WOOD, cl, lit)
            fn(P, T, lit, cl)
        if li == 0: stroke([(cx, cy + 6), (cx - 3, cy - 80), (cx + 2, cy - 160)], 9, 5, WOOD, cl, .7)
def f_ceiba(P, T, lit, cl):
    for i in range(3, len(P), 2):                                                          # feuilles palmées : 6 ou 7 folioles
        side = 1 if i % 4 == 3 else -1; a = T[i] + side * rng.uniform(25, 60) * (i < len(P) - 2); q = rng.uniform(16, 30); x, y = P[i][0] + math.cos(math.radians(a)) * q, P[i][1] - math.sin(math.radians(a)) * q
        stroke([P[i], (x, y)], 2, 1.6, (120, 132, 66), cl, lit); n = rng.integers(6, 8); L = rng.uniform(50, 66)
        for j in np.argsort(-np.abs(np.arange(n) - (n - 1) / 2)): b = a + (j - (n - 1) / 2) * 38 + rng.uniform(-5, 5); leaf(x, y, b, L * (1 - .1 * abs(j - (n - 1) / 2)), 19, 'obov', (70, 104, 36), (92, 128, 46), (150, 172, 90), 9, lit=lit, clip=cl, rib=1.1)
def f_oval(P, T, lit, cl):
    for i in range(2, len(P)):
        for s in (-1, 1):
            a = T[i] + s * rng.uniform(34, 66); leaf(*P[i], a, rng.uniform(56, 76), rng.uniform(25, 32), 'oval', (62, 94, 34), (86, 116, 40), (146, 164, 84), 9, lit=lit * rng.uniform(.9, 1.1), clip=cl, curve=rng.uniform(-.08, .08))
    leaf(*P[-1], T[-1], 66, 26, 'oval', (92, 124, 42), (116, 146, 54), (160, 176, 92), 9, lit=lit, clip=cl)
def f_pinn(P, T, lit, cl):
    for i in range(2, len(P)):
        s = 1 if i % 2 else -1; Q, U = arc(*P[i], T[i] + s * rng.uniform(38, 62) * (i < len(P) - 1), rng.uniform(80, 112), s * -24, 17); stroke(Q, 1.6, .8, (112, 124, 60), cl, lit)
        for j in range(1, len(Q)):
            for v in (-1, 1): leaf(*Q[j], U[j] + v * 62, 17 * math.sin(math.pi * min(1, j / len(Q) * .8 + .18)) + 3, 6.4, 'oval', (72, 108, 42), (96, 130, 50), (130, 156, 78), 0, rib=.5, lit=lit, clip=cl, sh=.12, two=.05)
def f_pine(P, T, lit, cl):
    for i in range(4, len(P), 2):
        n = 46 if i > len(P) - 3 else 30
        for j in range(n): a = T[i] + rng.normal(0, 40 if i > len(P) - 3 else 56); L = rng.uniform(62, 98); Q, _ = arc(*P[i], a, L, -math.copysign(rng.uniform(8, 38), math.cos(math.radians(a))), 5); k = rng.uniform(.78, 1.2); stroke(Q, 2.5, 1.1, (74 * k, 102 * k, 50 * k), cl, lit)
def f_cacao(P, T, lit, cl):
    for i in (3, 5, 7, 9, 10):
        s = 1 if i % 4 == 1 else -1; young = rng.random() < .16; b, t = ((128, 70, 40), (150, 96, 50)) if young else ((52, 84, 32), (74, 104, 36))
        leaf(*P[i], T[i] + s * rng.uniform(20, 70), rng.uniform(118, 158), rng.uniform(42, 54), 'oval', b, t, (134, 150, 78), 12, slope=.8, lit=lit, clip=cl, curve=rng.uniform(-.12, .12), rib=1.6)

def clump(slot, seed, kind):
    """touffe dense pour les niveaux éloignés : mêmes feuilles, vues de plus loin"""
    global rng; rng = np.random.default_rng(seed); s = SLOTS[slot]; cl = (s[0] + 3, s[1] + 3, s[2] - 3, s[3] - 3); cx, cy = (s[0] + s[2]) / 2, (s[1] + s[3]) / 2; ph = rng.uniform(0, 6, 3)
    R = lambda a: 205 * (1 + .12 * math.sin(3 * a + ph[0]) + .10 * math.sin(5 * a + ph[1]) + .06 * math.sin(9 * a + ph[2])); n = dict(oval=1050, fine=1700, pine=2600)[kind]
    for i in range(n):
        t = i / n; a = rng.uniform(0, 2 * math.pi); q = rng.random() ** .5 * (1.0 if t < .5 else .94); x = cx + math.cos(a) * R(a) * q; y = cy - math.sin(a) * R(a) * q
        up = (cy - y) / 230; hole = NOI[min(M - 1, int(y * SS)), min(M - 1, int(x * SS))]
        if t > .45 and hole < .33 and q < .97: continue                                       # trouées sombres entre les paquets
        lit = (.42 + .62 * t ** .8) * (1 + .18 * up); b = 90 + rng.normal(0, 50) - math.degrees(math.cos(a)) * .5
        if kind == 'oval': leaf(x, y, b, rng.uniform(30, 40), rng.uniform(13, 17), 'oval', (64, 96, 35), (90, 120, 43), (140, 160, 84), 0, lit=lit, clip=cl, rib=.7, sh=.3)
        elif kind == 'fine': leaf(x, y, b, rng.uniform(20, 28), rng.uniform(8, 11), 'oval', (72, 106, 40), (100, 134, 52), (140, 164, 84), 0, lit=lit, clip=cl, rib=.5, sh=.24)
        else: k = rng.uniform(.8, 1.2); Q, _ = arc(x, y, 90 - math.degrees(math.cos(a)) * .9 + rng.normal(0, 36), rng.uniform(34, 54), 0, 2); stroke(Q, 2.6, 1.1, (72 * k, 98 * k, 48 * k), cl, lit)

# ---------------------------------------------------------------- longues feuilles, vers le haut, pied au milieu du bas
def longs():
    global rng; rng = np.random.default_rng(31)
    s = SLOTS['palm']; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2); cx = (s[0] + s[2]) / 2                 # palme pennée
    for pas, lit in ((0, .62), (1, 1.)):
        n = 74
        for i in range(n):
            t = (i + .5 * pas) / n; y = s[3] - 60 - t * 930; L = 184 * min(1, .55 + t * 2.2) * (1 - t ** 3.2) ** .7 + 22
            for v in (-1, 1): leaf(cx, y, 90 + v * -(66 - 44 * t ** 1.6) + rng.uniform(-5, 5), L * rng.uniform(.92, 1.05), 14, 'strap', (66, 98, 40), (104, 126, 52), (150, 166, 92), 0, rib=1., curve=v * rng.uniform(.0, .10), lit=lit * rng.uniform(.86, 1.12), clip=cl, sh=.3)
    stroke([(cx, s[3]), (cx, s[1] + 60)], 11, 3, (146, 146, 82), cl)
    s = SLOTS['heli']; leaf((s[0] + s[2]) / 2, s[3] - 90, 90, 928, 178, 'paddle', (72, 116, 40), (96, 136, 48), (150, 176, 88), 46, slope=.42, vs=.42, rib=4.2, clip=s, torn=.0, two=.09, var=.2); stroke([((s[0] + s[2]) / 2, s[3]), ((s[0] + s[2]) / 2, s[3] - 110)], 11, 8, (126, 146, 66), s)
    s = SLOTS['fern']; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2); cx = (s[0] + s[2]) / 2; n = 34                    # fronde bipennée
    for i in range(n):
        t = i / n; y = s[3] - 90 - t * 900; L = 118 * min(1, .5 + t * 2.6) * (1 - t ** 1.9) ** .85 + 7
        for v in (-1, 1):
            Q, U = arc(cx, y, 90 - v * (74 - 34 * t), L, v * 16, max(4, int(L / 7))); stroke(Q, 1.8, .8, (110, 124, 58), cl)
            for j in range(1, len(Q)): z = j / len(Q); [leaf(*Q[j], U[j] + w * 66, 15 * (1 - z ** 2) * min(1, L / 70) + 3, 7.5, 'oval', (66, 104, 36), (98, 136, 50), (140, 164, 80), 0, rib=.5, clip=cl, sh=.2, lit=rng.uniform(.84, 1.1)) for w in (-1, 1)]
    stroke([(cx, s[3]), (cx, s[1] + 40)], 6, 1.6, (112, 104, 56), cl)
    s = SLOTS['vine']; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2); cx = (s[0] + s[2]) / 2                                # liane fleurie, pend depuis le haut
    P = [(cx + 16 * math.sin(i * .55), s[1] + 4 + i * 34) for i in range(30)]; stroke(P, 6, 2.4, (96, 84, 52), cl)
    for lit in (.6, 1.):
        for i in range(1, 29):
            for v in (-1, 1):
                if rng.random() < .9: a = -90 + v * rng.uniform(28, 86); leaf(P[i][0], P[i][1] + rng.uniform(-12, 12), a, rng.uniform(48, 72) * (1 - .4 * i / 29), rng.uniform(34, 46) * (1 - .4 * i / 29), 'heart', (60, 100, 38), (88, 124, 46), (144, 166, 86), 6, lit=lit * rng.uniform(.88, 1.1), clip=cl)
    for i in range(3, 27, 4):
        x, y = P[i][0] + rng.uniform(-42, 42), P[i][1]
        for j in range(5): leaf(x, y, j * 72 + 10, 17, 17, 'drop', (120, 84, 170), (142, 104, 196), (206, 190, 226), 0, clip=cl, rib=1.4, sh=.15)
        for j in range(5): leaf(x, y, j * 72 + 10, 6, 5, 'oval', (236, 226, 196), None, (240, 236, 220), 0, clip=cl, sh=0)
    s = SLOTS['maize']; leaf((s[0] + s[2]) / 2, s[3], 90, 1020, 86, 'strap', (84, 122, 44), (126, 146, 58), (186, 196, 116), 0, rib=3.4, clip=s, two=.08, var=.16)
    x0, x1, y0, y1 = [v * SS for v in (s[0], s[2], s[1], s[3])]; X = (np.arange(x0, x1) - (x0 + x1) / 2) / SS; col[y0:y1, x0:x1] *= (1 + .09 * np.sin(X * 1.35))[None, :, None]                  # nervures parallèles
    s = SLOTS['xantho']; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2); cx = (s[0] + s[2]) / 2                             # oreille d'éléphant, lobes arrière
    for v in (-1, 1): leaf(cx + v * 30, s[3] - 190, -90 + v * 24, 176, 150, 'oval', (62, 104, 42), (74, 116, 46), (152, 178, 100), 5, clip=cl, rib=2, sh=0)
    leaf(cx, s[3] - 160, 90, 246, 300, 'heart', (62, 106, 42), (86, 128, 50), (156, 180, 100), 7, slope=.55, vs=.6, rib=3.4, clip=cl, sh=0, two=.07)

def tufts():
    global rng; rng = np.random.default_rng(57)
    for slot, seed in (('grass', False), ('seed', True)):
        s = SLOTS[slot]; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2); n = 150
        for i in range(n):
            t = i / n; x = (s[0] + s[2]) / 2 + np.clip(rng.normal(0, 70), -170, 170); L = rng.uniform(210, 450) * (1 - .2 * t); a = 90 - (x - (s[0] + s[2]) / 2) * .14 + rng.normal(0, 7); P, T = arc(x, s[3], a, L, -math.copysign(rng.uniform(6, 62), x - (s[0] + s[2]) / 2 + rng.normal(0, 40)), 9)
            dry = rng.random() < (.3 if seed else .13); c = (158, 140, 76) if dry else (84 + 26 * rng.random(), 116 + 16 * rng.random(), 44); stroke(P, rng.uniform(6, 9.5), 1., c, cl, .55 + .55 * t)
            if seed and i % 6 == 0:
                P, T = arc(x, s[3], a, L * 1.12 + 30, rng.uniform(-22, 22), 14); stroke(P, 2.6, 1.3, (160, 144, 84), cl)
                for k in range(8, 15):
                    for v in (-1, 1): leaf(*P[k], T[k] + v * 26, 24, 6.4, 'oval', (166, 136, 84), (196, 168, 112), (214, 190, 140), 0, rib=.4, clip=cl, sh=.1)
    s = SLOTS['marigold']; cx, cy = (s[0] + s[2]) / 2, (s[1] + s[3]) / 2                               # rose d'Inde (Tagetes erecta), mexicaine
    for r, n, k in ((92, 20, .62), (76, 18, .78), (58, 15, .92), (40, 11, 1.02), (22, 7, 1.1)):
        for j in range(n): a = j / n * 360 + r + rng.uniform(-6, 6); leaf(cx, cy, a, r * rng.uniform(.94, 1.06), r * .44, 'drop', (190, 84, 14), (236, 140, 26), (246, 176, 60), 5, slope=.1, vs=.25, lit=k, clip=s, rib=.6, sh=.4)
    s = SLOTS['plumeria']; cx, cy = (s[0] + s[2]) / 2, (s[1] + s[3]) / 2                                  # frangipanier
    for j in range(5): leaf(cx, cy, j * 72 + 90, 96, 74, 'drop', (232, 184, 70), (240, 232, 214), (246, 240, 226), 0, curve=.12, clip=s, rib=0, sh=.45, var=.1)
    s = SLOTS['bract']; cx = (s[0] + s[2]) / 2; stroke([(cx, s[3]), (cx, s[1] + 40)], 12, 6, (150, 40, 24), s)       # inflorescence d'héliconia
    for i in range(9):
        t = i / 9; v = 1 if i % 2 else -1; leaf(cx, s[3] - 70 - t * 290, 90 - v * (62 - 26 * t), 108 * (1 - .45 * t), 44 * (1 - .3 * t), 'lance', (186, 34, 22), (232, 138, 30), (246, 190, 80), 0, curve=v * -.18, clip=s, rib=1.6, sh=.5, var=.16)
    s = SLOTS['moss']; cl = (s[0] + 2, s[1] + 2, s[2] - 2, s[3] - 2)                                                         # barbe grise (Tillandsia usneoides)
    for i in range(240): t = i / 240; x = (s[0] + s[2]) / 2 + rng.normal(0, 26); P, _ = arc(x, s[1] + rng.uniform(2, 70), -90 + rng.uniform(-16, 16), rng.uniform(90, 330), rng.uniform(-40, 40), 9); k = rng.uniform(.85, 1.15); stroke(P, 3, 1.2, (118 * k, 128 * k, 102 * k), cl, .55 + .5 * t)
    for slot, c in (('green', (96, 122, 54)), ('brown', (112, 92, 68))):
        s = [v * SS for v in SLOTS[slot]]; sl = (slice(s[1], s[3]), slice(s[0], s[2])); X = np.linspace(-1, 1, s[2] - s[0], dtype=np.float32); col[sl] = C(c) * (.86 + .5 * (NOI[sl] - .5) + .1 * np.sin(X * 22)[None])[..., None]; alp[sl] = 1

def bleed(c, a):
    """étend la couleur sous la transparence : aucune frange sombre dans les réductions"""
    lv = [(c * a[..., None], a)]
    while lv[-1][1].shape[0] > 1: p, q = lv[-1]; h = p.shape[0] // 2; lv.append((p.reshape(h, 2, h, 2, 3).mean((1, 3)), q.reshape(h, 2, h, 2).mean((1, 3))))
    f = lv[-1][0] / max(1e-6, float(lv[-1][1].max()))
    for p, q in lv[-2::-1]: f = f.repeat(2, 0).repeat(2, 1); w = np.clip(q * 4, 0, 1)[..., None]; f = f * (1 - w) + p / np.maximum(q, 1e-5)[..., None] * w
    return f

# ---------------------------------------------------------------- écorces : hauteur -> couleur et normales
def bark():
    H, W = 1024, 512; Y = np.arange(H)[:, None] / H; X = np.arange(W)[None] / W; outc, outn = [], []; tau = 2 * math.pi
    def add(h, c, k):
        gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; n = np.dstack([-gx, gy, np.ones_like(h)]); outn.append(n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5); outc.append(np.clip(c, .05, .85))
    fb = lambda a, b, s, o=4: sum(vnoise(H, W, a * 2 ** i, b * 2 ** i, s + i * 17) * .5 ** i for i in range(o)) / (2 - .5 ** (o - 1))
    n1, n2, n3, n4 = fb(5, 3, 1, 3), fb(17, 9, 2, 3), fb(61, 31, 3, 3), vnoise(H, W, 400, 220, 4)
    # ceiba : gris-vert lisse, anneaux horizontaux, lenticelles, lichens
    ring = np.sin(tau * (Y * 7 + 1.1 * n1 + .35 * n2)) ** 14 * sstep(.35, .6, n2); len_ = sstep(.74, .8, vnoise(H, W, 110, 26, 9)); h = .35 * n1 + .2 * n2 + .12 * n3 - .06 * ring + .16 * len_; li = sstep(.5, .66, fb(7, 4, 12, 6)); gr = sstep(.42, .72, fb(4, 3, 14, 5))
    c = C((142, 134, 116)) * (.72 + .5 * h)[..., None]; c = c * (1 - .5 * li[..., None]) + C((176, 180, 158)) * .5 * li[..., None]; c = c * (1 - .42 * gr[..., None]) + C((100, 116, 72)) * (.8 + .4 * n3)[..., None] * .42 * gr[..., None]; add(h, c * (1 - .12 * ring)[..., None], 9)
    # commune : fissures verticales qui se rejoignent
    wx = X * 17 + 2.2 * n1 + 1.1 * n2; f = np.abs(np.mod(wx + .35 * np.sin(tau * (Y * 5 + n1)), 1) - .5) * 2; f = np.minimum(f, .25 + np.abs(np.mod(Y * 16 + n2 * 3 + np.floor(X * 14) * .37, 1) - .5) * 3); cr = .35 + .65 * sstep(.0, .75, f + .5 * (n3 - .5)); cr = cr * (.8 + .2 * n4); h = .75 * cr + .2 * n3 + .1 * n4
    c = (C((60, 48, 38)) * (1 - cr[..., None]) + C((132, 112, 88)) * cr[..., None]) * (.76 + .3 * n2 + .22 * n4)[..., None]; gr = sstep(.5, .75, fb(5, 4, 41, 5))[..., None] * .4; add(h, c * (1 - gr) + C((104, 112, 72)) * gr, 6)
    # pin : plaques rousses à écailles (cellules)
    pts = np.random.default_rng(3).random((90, 2)); d1 = np.full((H, W), 9., np.float32); d2 = d1.copy(); idx = np.zeros((H, W), int); wy = Y + .012 * (n3 - .5); wxx = X + .03 * (n3 - .5)
    for i, (px, py) in enumerate(pts): dx = np.abs(wxx - px); dx = np.minimum(dx, 1 - dx) * 5; dy = np.abs(wy - py); dy = np.minimum(dy, 1 - dy) * 5.4; d = np.hypot(dx, dy); m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); idx = np.where(m, i, idx); d1 = np.where(m, d, d1)
    e = sstep(.02, .16, d2 - d1); tone = np.random.default_rng(5).random(90)[idx]; h = e * (.6 + .25 * tone) + .18 * np.sin(tau * (d1 * 7 + n2)) * e * .4 + .15 * n4; c = (C((50, 34, 28)) * (1 - e[..., None]) + (C((112, 80, 60)) * (1 - tone[..., None]) + C((142, 110, 88)) * tone[..., None]) * e[..., None]) * (.78 + .26 * n3 + .2 * n4)[..., None]; add(h, c, 6)
    # palmier : cicatrices annulaires
    r = np.mod(Y * 15 + .12 * np.sin(tau * X) + .5 * n2, 1); led = sstep(0, .12, r) * (1 - .5 * r); fib = np.sin(tau * (X * 40 + n1 * 2)) * .5 + .5; h = led * .8 + .1 * fib + .15 * n3; c = C((134, 122, 102)) * (.45 + .6 * led + .12 * fib + .2 * (n3 - .5))[..., None]; add(h, c, 6)
    png(f'{TMP}/bark_col.png', np.concatenate(outc, 1)); png(f'{TMP}/bark_nrm.png', np.concatenate(outn, 1))

if __name__ == '__main__':
    bark(); sprig('ceiba', f_ceiba, 1); sprig('oval', f_oval, 2); sprig('pinnate', f_pinn, 3, 8); sprig('pine', f_pine, 4, 6, 170); sprig('cacao', f_cacao, 5, 5, 190)
    clump('clumpA', 6, 'oval'); clump('clumpB', 7, 'fine'); clump('pineC', 8, 'pine'); longs(); tufts()
    h = N; c = (col * alp[..., None]).reshape(h, SS, h, SS, 3).mean((1, 3)); a = alp.reshape(h, SS, h, SS).mean((1, 3)); c = c / np.maximum(a, 1e-4)[..., None]; c = bleed(c, a)
    png(f'{TMP}/atlas_col.png', np.dstack([c, a])); print('planches écrites', TMP)
