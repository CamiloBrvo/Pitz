"""Textures procédurales de Pitz (numpy seul, aucune photo). Sortie : dossier temporaire donné par ENV_TMP."""
import numpy as np, os, zlib, struct
TMP = os.environ.get('ENV_TMP', '/tmp/pitz_env')

def save_png(path, a):
    a = np.clip(a, 0, 1)
    b = (a * 255 + .5).astype(np.uint8)
    if b.ndim == 2: b = b[..., None]
    h, w, c = b.shape
    raw = np.concatenate([np.zeros((h, 1), np.uint8), b.reshape(h, w * c)], 1).tobytes()
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, {1: 0, 3: 2, 4: 6}[c], 0, 0, 0))
                + ch(b'IDAT', zlib.compress(raw, 4)) + ch(b'IEND', b''))

def hexc(s): return np.array([int(s[i:i + 2], 16) / 255 for i in (0, 2, 4)])
def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * (t[..., None] if np.ndim(t) and (np.ndim(a) in (1, np.ndim(t) + 1) or np.ndim(b) in (1, np.ndim(t) + 1)) else t)

def noise(h, w, beta=2., seed=0, lo=0, hi=1e9, ax=1., ay=1.):
    """Bruit fractal périodique, normalisé 0..1 (moyenne 0.5)."""
    r = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * h * ay; fx = np.fft.rfftfreq(w)[None] * w * ax
    f = np.sqrt(fx * fx + fy * fy); f[0, 0] = 1
    amp = f ** (-beta / 2) * (f >= lo) * (f <= hi); amp[0, 0] = 0
    n = np.fft.irfft2(np.fft.rfft2(r.standard_normal((h, w))) * amp, (h, w))
    return np.clip(.5 + n / (n.std() * 6), 0, 1)

def blur(a, s):
    h, w = a.shape[:2]
    g = np.exp(-2 * (np.pi * s) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2))
    if a.ndim == 3: return np.stack([blur(a[..., i], s) for i in range(a.shape[2])], -1)
    return np.fft.irfft2(np.fft.rfft2(a) * g, (h, w))

def normal_map(H, strength):
    """H en pixels de relief ; convention OpenGL (Y vers le haut)."""
    dx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * .5 * strength
    dy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * .5 * strength
    n = np.stack([-dx, dy, np.ones_like(H)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * .5 + .5

def segd(X, Y, pts):
    d = np.full(X.shape, 1e9)
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        vx, vy = bx - ax, by - ay
        t = np.clip(((X - ax) * vx + (Y - ay) * vy) / (vx * vx + vy * vy + 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(X - ax - t * vx, Y - ay - t * vy))
    return d
def spiral(cx, cy, r0, r1, turns, a0=0, s=1, n=40):
    t = np.linspace(0, 1, n); r = r0 + (r1 - r0) * t; a = a0 + s * turns * 2 * np.pi * t
    return list(zip(cx + r * np.cos(a), cy + r * np.sin(a)))

RED = hexc('a8321f'); DRED = hexc('6f1d14'); CREAM = hexc('ecdcb8'); OCH = hexc('d9962f'); BLK = hexc('2a211c')
BG = hexc('2f8f86'); DBG = hexc('1d5f60'); PINK = hexc('c9705a'); GRN = hexc('4f8a4a')

def save_set(name, col, H, strength, rough):
    save_png(f'{TMP}/{name}_col.png', col); save_png(f'{TMP}/{name}_nrm.png', normal_map(H, strength))
    # métal = 0 (B), rugosité (G)
    save_png(f'{TMP}/{name}_orm.png', np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1)[::2, ::2])

def rank(a):
    """histogramme uniforme : un seuil t laisse passer la part t de la surface."""
    o = np.empty(a.size, np.float32); o[np.argsort(a, axis=None)] = np.linspace(0, 1, a.size, dtype=np.float32); return o.reshape(a.shape)
def cells(h, w, ny, nx, seed, wx=0, wy=0, jit=.9):
    """Worley périodique -> (F1, F2, identifiant), distances en cases."""
    r = np.random.default_rng(seed); px, py = r.random((ny, nx)) * jit + (1 - jit) / 2, r.random((ny, nx)) * jit + (1 - jit) / 2; ids = r.random((ny, nx)).astype(np.float32)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); X = x / w * nx + wx; Y = y / h * ny + wy; ix = np.floor(X).astype(int); iy = np.floor(Y).astype(int)
    f1 = np.full((h, w), 9., np.float32); f2 = f1.copy(); idn = np.zeros((h, w), np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx, cy = (ix + dx) % nx, (iy + dy) % ny; d = np.hypot(ix + dx + px[cy, cx] - X, iy + dy + py[cy, cx] - Y).astype(np.float32)
            n = d < f1; f2 = np.where(n, f1, np.minimum(f2, d)); idn = np.where(n, ids[cy, cx], idn); f1 = np.where(n, d, f1)
    return f1, f2, idn
def strokes(h, w, n, L, W, seed, ang=0., spread=.4):
    """touches de brosse périodiques, chacune avec sa valeur et ses poils ; -> champ centré sur 0."""
    r = np.random.default_rng(seed); out = np.zeros((h, w), np.float32)
    for i in range(n):
        l, q = L * r.uniform(.5, 1.4), W * r.uniform(.6, 1.4); a = ang + r.normal(0, spread); R = int(l + q) + 2; yy, xx = np.mgrid[-R:R, -R:R].astype(np.float32); u = xx * np.cos(a) + yy * np.sin(a); v = -xx * np.sin(a) + yy * np.cos(a) + .12 * u * u / l * r.uniform(-1, 1)
        m = (1 - sm(.75, 1., np.abs(u) / l)) * (1 - sm(.7, 1., np.abs(v) / q)); hair = .75 + .25 * np.sin(v * r.uniform(1.2, 2.2) + r.uniform(0, 6)) * np.sin(v * .7 + 1); m = m * hair * r.uniform(.45, .9); val = r.normal(0, 1)
        iy = (r.integers(h) + np.arange(-R, R)) % h; ix = (r.integers(w) + np.arange(-R, R)) % w; g = np.ix_(iy, ix); out[g] = out[g] * (1 - m) + val * m
    return out
def crackle(h, w, ny, nx, seed, width, wob=.35):
    """réseau de fissures : 1 au fond."""
    a = (noise(h, w, 2.4, seed + 1, lo=3) - .5) * wob * 6; b = (noise(h, w, 2.4, seed + 2, lo=3) - .5) * wob * 6; f1, f2, _ = cells(h, w, ny, nx, seed, a, b); return 1 - sm(0, width, f2 - f1)

def stucco(N=2048):
    """Enduit peint, tuile de 2,5 m. ORM : R = ordre d'usure de la peinture (0 part en premier), G = rugosité, B = coulures et grain."""
    big = noise(N, N, 2.6, 1); mid = noise(N, N, 2., 2, lo=6); fine = noise(N, N, .9, 3, lo=90); grit = noise(N, N, .3, 9, lo=220)
    tr = blur(strokes(N, N, 900, 210, 60, 4, .3, .9), 5); br = strokes(N, N, 5200, 95, 15, 5, .15, .5)
    ck = crackle(N, N, 9, 9, 40, .035) * sm(.46, .60, noise(N, N, 2.5, 6)); ck2 = crackle(N, N, 34, 34, 43, .06, .2) * sm(.56, .68, noise(N, N, 2.3, 8))
    pits = sm(.80, .88, noise(N, N, .6, 7, lo=50, hi=190))
    # éclats : écailles anguleuses de plusieurs tailles, attirées par les fissures
    wa, wb = (noise(N, N, 2., 50, lo=8) - .5) * 1.6, (noise(N, N, 2., 51, lo=8) - .5) * 1.6; f1, f2, i1 = cells(N, N, 26, 26, 52, wa, wb); g1, g2, i2 = cells(N, N, 90, 90, 53, wa * 2, wb * 2)
    H = rank(.95 * big + .75 * mid + .16 * i1 + .09 * i2 + .22 * fine + .05 * np.minimum(f1, 1) - .16 * ck - .10 * ck2 - .10 * pits)
    H = np.clip(H + (blur(H, 1.2) - H) * .5, 0, 1)
    h = tr * 1.5 + mid * 5 + fine * .9 + grit * .7 - ck * 2.6 - ck2 * 1.2 - pits * 1.8 + br * .22
    v = .90 + br * .030 + tr * .014 + (big - .5) * .10 + (fine - .5) * .16 + (grit - .5) * .10 - pits * .10 - ck * .34 - ck2 * .16
    col = np.clip(v, 0, 1)[..., None] * np.array([1., .985, .95]); col = col * (1 + (mid - .5)[..., None] * np.array([.10, 0, -.14]))
    st = noise(N, N, 1.5, 60, lo=2, ax=1, ay=11) * .6 + noise(N, N, 1.2, 61, lo=14, ax=1, ay=9) * .4
    ro = np.clip(.74 + (mid - .5) * .28 + (fine - .5) * .2 + pits * .1 + ck * .15 - br * .015, 0, 1)
    save_png(f'{TMP}/stucco_col.png', col); save_png(f'{TMP}/stucco_nrm.png', normal_map(h, .9)); save_png(f'{TMP}/stucco_orm.png', np.stack([H, ro, sm(.3, .7, st)], -1))

def stone(N=1024):
    """Parement de tuf sous l'enduit : assises de 31 cm, blocs taillés, mortier. Tuile de 2,5 m."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32); r = np.random.default_rng(70); wob = (noise(N, N, 2.2, 71, lo=3) - .5) * 16; wob2 = (noise(N, N, 2.2, 72, lo=3) - .5) * 16
    X, Y = np.mod(x + wob, N), np.mod(y + wob2, N); C = 8; ch = N / C; row = np.minimum(np.floor(Y / ch).astype(int), C - 1); v = Y - row * ch; D = np.zeros((N, N), np.float32); I = np.zeros((N, N), np.float32); J = I.copy()
    for k in range(C):
        n = r.integers(4, 7); e = np.sort((np.arange(n) + r.uniform(-.28, .28, n)) / n * N) % N; e.sort(); m = row == k; q = np.searchsorted(e, X[m]) % n; a = e[(q - 1) % n]; b = e[q]; w_ = np.mod(b - a, N); u = np.mod(X[m] - a, N); D[m] = np.minimum(np.minimum(u, w_ - u), np.minimum(v[m], ch - v[m])); t = r.random(n); I[m] = t[q]; J[m] = r.random(n)[q]
    big = noise(N, N, 2., 73, lo=3); mid = noise(N, N, 1.7, 74, lo=14); fine = noise(N, N, .7, 75, lo=80); peck = sm(.70, .85, noise(N, N, .5, 76, lo=50, hi=120)); edge = sm(3, 13, D + (mid - .5) * 14)
    c = mix(hexc('8f9278'), hexc('b3ab8c'), I); c = mix(c, hexc('a88f74'), (J > .72) * .55); c = c * (.92 + (mid - .5) * .4 + (fine - .5) * .25 - peck * .12)[..., None]; c = mix(np.broadcast_to(hexc('cdbb96'), c.shape) * (.8 + fine[..., None] * .3), c, edge); c = c * (1 - .35 * (1 - sm(0, 9, np.abs(D - 7))))[..., None]
    h = edge * 9 + (I - .5) * 4 * edge + mid * 6 + fine * 1.5 - peck * 2.2
    save_png(f'{TMP}/stone_col.png', c); save_png(f'{TMP}/stone_nrm.png', normal_map(h, .55))

def taper(X, Y, pts, r0, r1):
    """distance signée à un trait d'épaisseur variable (r0 -> r1), négative dedans."""
    d = np.full(X.shape, 1e9, np.float32); n = len(pts) - 1
    for i, ((ax, ay), (bx, by)) in enumerate(zip(pts[:-1], pts[1:])):
        vx, vy = bx - ax, by - ay; t = np.clip(((X - ax) * vx + (Y - ay) * vy) / (vx * vx + vy * vy + 1e-9), 0, 1); d = np.minimum(d, np.hypot(X - ax - t * vx, Y - ay - t * vy) - (r0 + (r1 - r0) * (i + t) / n))
    return d
def trim():
    """Planche d'ornements : 8 bandes de 256 px (v du bas vers le haut = bande 0..7), 8 cellules carrées par bande.
    Le champ de hauteur (trim_h.npy, en px) sert aussi à construire le vrai relief des pièces proches."""
    W, R = 2048, 256
    rows = []
    y, x = np.mgrid[0:R, 0:W].astype(np.float32); y = R - 1 - y + .5; x = x + .5
    cx = np.mod(x, R); aa = lambda d, e=1.4: 1 - sm(-e, e, d)
    base = lambda c: np.broadcast_to(np.asarray(c, np.float32), (R, W, 3)).copy(); Z = lambda: np.zeros((R, W), np.float32)
    puff = lambda d, r, hh, p=.5: hh * np.clip(1 - (1 - np.clip(-d / r, 0, 1)) ** 2, 0, 1) ** p          # bombé depuis le bord
    class L:
        def __init__(s, c): s.c = base(c); s.h = Z()
        def put(s, d, col, r, hh, line=5., z=0., lc=BLK):
            """pièce sculptée : contour peint noir, chant, bombé."""
            s.c = mix(s.c, lc, aa(d - line)); m = aa(d); s.c = mix(s.c, col, m); s.h = np.where(d < 0, np.maximum(s.h, z + puff(d, r, hh)), s.h); return s
        def groove(s, d, w, dp, col=None, a=.8): g = 1 - sm(w * .4, w, np.abs(d)); s.h = s.h - dp * g; s.c = mix(s.c, col, g * a) if col is not None else s.c; return s
        def frame(s, lo=12, c=CREAM, hh=13): d = np.minimum(y, R - y) - lo; s.c = mix(s.c, BLK, aa(d - 4)); s.c = mix(s.c, c, aa(d)); s.h = np.maximum(s.h, puff(d, lo * .7, hh)); return s
    # 0 perles de jade : anneau d'enduit, disque poli percé, petits points d'ocre
    l = L(DRED); r = np.hypot(cx - 128, y - 128); l.put(r - 98, CREAM, 14, 13); l.put(r - 78, BG, 60, 26, 7); l.c = mix(l.c, DBG, sm(30, 78, r) * aa(r - 77) * .45); l.c = mix(l.c, hexc('7cc4b4'), aa(np.hypot(cx - 104, y - 158) - 15, 12) * .6)
    l.groove(r - 26, 6, 7, BLK); l.c = mix(l.c, DBG * .8, aa(r - 16)); l.h -= 22 * aa(r - 14, 4)
    s = np.mod(x + 128, R) - 128
    for q in (62, 128, 194): l.put(np.hypot(s, y - q) - 17, OCH if q == 128 else CREAM, 17, 13, 4)
    rows.append(l.frame(13))
    # 1 volutes doubles, tige centrale, grain
    l = L(RED); l.c = mix(l.c, DRED, sm(.45, .6, noise(R, W, 2.2, 45, lo=6)) * .5); u = np.abs(cx - 128); f = np.mod(np.floor(x / R), 2) > .5; Y = np.where(f, 256 - y, y)
    e = np.hypot(128 - u, Y - 100) - 20; l.put(e, BG, 20, 17, 5)
    p = [(4, 16), (8, 44), (16, 72)] + [(70 + a * 1.0, 118 + b) for a, b in spiral(0, 0, 54, 9, 1.55, np.pi * 1.08, -1, 44)]; d = taper(u, Y, p, 23, 8); l.put(d, CREAM, 17, 25, 6); l.groove(d + 9, 4.2, 6, OCH, .95)
    p = [(0, 150), (14, 176)] + [(62 + a, 206 + b) for a, b in spiral(0, 0, 34, 6, 1.1, np.pi * 1.25, -1, 24)]; d = taper(u, Y, p, 15, 6); l.put(d, OCH, 11, 20, 5)
    l.put(np.hypot(u / .8, (Y - 196) / 1.5) - 24, GRN, 20, 22, 5); l.put(taper(u, Y, [(0, 8), (0, 60)], 19, 11), RED * .9, 12, 27, 5, 3)
    rows.append(l.frame(11, OCH))
    # 2 natte tressée
    l = L(BLK); P = 128.
    for s, col in ((1, OCH), (-1, CREAM)):
        q = np.mod((x + s * y), P) - P / 2; v = (x - s * y) / P; over = np.mod(np.floor(v + .25 * (1 + s)) + np.floor((x + s * y) / P), 2) < 1
        m = np.abs(q) < 48; hh = 12 + 9 * np.cos(np.clip(q / 48, -1, 1) * np.pi / 2) + 9 * np.cos(np.pi * (np.mod(v, 1) - .5)) * np.where(over, 1, -1); hh = np.where(m, hh, -1); t = hh > l.h
        st = .5 + .5 * np.cos(q * 2 * np.pi / 13); cc = base(col) * (.72 + .30 * st + .10 * (noise(R, W, 1., 300 + s, lo=20) - .5))[..., None]; cc = mix(cc, col * .42, aa(44 - np.abs(q), 3)); l.c = np.where(t[..., None], cc, l.c); l.h = np.where(t, hh + st * 1.8, l.h)
    rows.append(l)
    # 3 frange de plumes : trois rangs à hampe et barbes
    l = L(DRED); fw = 64.
    for lay, (y0, off, a, b) in enumerate(((6, 32, hexc('174f63'), BG), (62, 0, BG, GRN), (128, 32, hexc('2b8f6a'), hexc('86b04a')))):
        q = np.mod(x + off, fw) - fw / 2; k = np.floor((x + off) / fw); jit = np.mod(np.sin(k % 32 * 12.9 + lay * 4) * 43758.5, 1); tip = y0 + 26 + 14 * jit; d = np.where(y > tip, np.abs(q) - 29, np.hypot(q, (y - tip) * .8) - 29)
        cc = mix(base(a), b, sm(tip - 20, tip + 150, y)) * (.82 + .3 * jit)[..., None]; barb = .5 + .5 * np.sin((y - np.abs(q) * 1.1) * .62); cc = cc * (.86 + .2 * barb)[..., None]; cc = mix(cc, CREAM, aa(np.abs(q) - 2.6) * .85); cc = mix(cc, hexc('c9dfb0'), aa(d + 22, 6) * (1 - sm(tip - 14, tip + 14, y)) * .35)
        l.c = mix(l.c, BLK, aa(d - 4) * .85); m = d < 0; l.c = mix(l.c, cc, aa(d)); l.h = np.where(m, 4 + lay * 8 + 9 * np.cos(np.clip(q / 29, -1, 1) * 1.45) + barb * 1.2 + 3 * aa(np.abs(q) - 3), l.h)
    t = 222 - y; l.c = mix(l.c, BLK, aa(t - 5)); l.c = mix(l.c, CREAM, aa(t)); l.h = np.where(t < 0, 30 + puff(t, 10, 8), l.h); l.c = mix(l.c, RED, aa(np.abs(y - 240) - 7)); rows.append(l)
    # 4 bande céleste : bandes croisées et ovales emboîtés en alternance
    l = L(CREAM); alt = np.mod(np.floor(x / R), 2) < 1; far = np.where(alt, 0, 999); far2 = np.where(alt, 999, 0); bx = np.maximum(np.abs(cx - 128), np.abs(y - 128) * 1.08); l.h += 20 * sm(98, 108, bx); l.c = mix(l.c, BLK, aa(np.abs(bx - 103) - 3)); l.c = mix(l.c, np.where(alt[..., None], BG, RED), aa(bx - 100))
    e = np.maximum(np.minimum(np.abs(cx - y), np.abs(cx + y - 256)) / 1.414 - 19, bx - 97) + far; l.put(e, CREAM, 13, 17, 5); l.groove(e + 9, 4, 4, OCH); r = np.hypot(cx - 128, y - 128); l.put(r - 31 + far, OCH, 22, 25, 6); l.groove(r - 13 + far, 4, 6, DRED)
    r = np.hypot((cx - 128) / .80, y - 128); l.put(r - 86 + far2, CREAM, 18, 17, 5); l.put(r - 56 + far2, OCH, 14, 22, 6); l.c = mix(l.c, BLK, aa(r - 34 + far2)); l.h -= 14 * aa(r - 34 + far2, 4); l.put(r - 24 + far2, DRED, 20, 24, 3); rows.append(l)
    # 5 filets peints, à peine en relief
    l = L(CREAM); wob = (noise(R, W, 2.4, 40, lo=3) - .5) * 7; yy = y + wob
    for a, b, k, hh in ((0, 88, DRED, 9), (88, 98, BLK, 3), (116, 150, OCH, 8), (168, 176, BLK, 3), (176, 256, RED, 9)): d = np.maximum((a - yy) if a else -9, (yy - b) if b < 256 else -9); l.c = mix(l.c, k, aa(d)); l.h = np.where(d < 0, 4 + puff(d, 12, hh), l.h)
    rows.append(l)
    # 6, 7 blocs sculptés très usés : masses arrondies et sillons, volontairement illisibles (aucun signe ni chiffre)
    rng = np.random.default_rng(755)
    for rr in range(2):
        l = L(CREAM * .93); C = l.c; H = l.h
        for k in range(8):
            sl = np.s_[:, k * R:(k + 1) * R]; X = x[sl] - k * R - 128; Yb = y[sl] - 128; n1 = (noise(R, R, 2.6, 900 + rr * 8 + k, lo=2) - .5); n2 = noise(R, R, 3.2, 930 + rr * 8 + k, lo=4) - .5
            q = np.hypot(np.maximum(np.abs(X) - 78, 0), np.maximum(np.abs(Yb) - 76, 0)) - 36 + n2 * 14; h = 24 * np.clip(1 - (1 - np.clip(-q / 22, 0, 1)) ** 2, 0, 1); c = np.broadcast_to(CREAM * .97, X.shape + (3,)).copy(); groove = np.zeros_like(X); cell = np.full_like(X, 1e9); own = np.zeros_like(X)
            m = rng.integers(3, 6); fx, fy = rng.choice([-1, 1], 2); lay = [[(-8, 14, 58, 50), (58, 40, 26, 40), (4, -66, 74, 22)], [(0, 34, 72, 38), (-42, -42, 34, 34), (44, -42, 34, 34)], [(-52, 0, 26, 78), (26, 34, 52, 36), (26, -42, 52, 32)], [(-36, 38, 40, 38), (44, 38, 36, 38), (-36, -42, 40, 34), (44, -42, 36, 34)], [(4, 8, 70, 48), (-40, 74, 34, 18), (42, 74, 34, 18), (4, -72, 72, 18)]][(k * 3 + rr) % 5]
            for i, (px, py, a, b) in enumerate(lay): U = X * fx - px + n1 * 46; V = Yb * fy - py + n2 * 30; d = (np.hypot(np.maximum(np.abs(U) - a * .5, 0) / a * 2, np.maximum(np.abs(V) - b * .5, 0) / b * 2) - 1) * min(a, b) * .5; own = np.where(d < cell, i, own); cell = np.minimum(cell, d)
            h = h * (.45 + .55 * sm(5, -9, cell)); inner = (1 - sm(3, 8, np.abs(cell + 15 + n1 * 20))) * (own % 2 == 0); ha = (.5 + .5 * np.cos((X * fx * .6 + Yb * .8) * .30 + own)) * (own % 2 == 1) * sm(-6, -16, cell); wear = sm(-.02, .16, n1 + .06); h = h - (inner * 8 + ha * 5) * (1 - .8 * wear)
            cr = 1 - sm(.0, .03, np.abs(n1 - .11)); h -= cr * 5 * wear; h = blur(h, 1.8) + n2 * 9 * sm(0, -20, q); pit = sm(4, -4, cell); c = mix(c, hexc('a9785c'), (1 - pit) * .7); c = mix(c, hexc('8c2a1c'), (1 - sm(-10, 4, -q)) * .9); c = mix(c, hexc('b9a98a'), wear * .45 * pit); c = mix(c, hexc('b0553c'), sm(.0, .12, n2) * .28); C[sl] = c; H[sl] = h
        rows.append(l)
    col = np.concatenate([r.c for r in rows[::-1]], 0); H = np.concatenate([r.h for r in rows[::-1]], 0).astype(np.float32); H = blur(H, .8); np.save(f'{TMP}/trim_h.npy', H.astype(np.float16))
    n1 = noise(W, W, 2.2, 50); n2 = noise(W, W, 1.2, 51, lo=40); n3 = noise(W, W, .6, 53, lo=120); br = strokes(W, W, 5000, 60, 9, 55, 0, .6)
    cav = np.clip((blur(H, 7) - H) / 9, -1, 1); cv2 = np.clip((blur(H, 2) - H) / 3, -1, 1)
    col = col * (.95 + (n1 - .5) * .26 + (n2 - .5) * .20 + br * .035)[..., None]
    k = np.clip(np.clip(cav, 0, 1) * .75 + np.clip(cv2, 0, 1) * .5, 0, 1)[..., None]; col = col * (1 - k * np.array([.70, .58, .52]))                  # creux sombres et froids
    col = mix(col, np.clip(col * 1.25 + .05, 0, 1), np.clip(-cav * .8 - .06, 0, 1) * .75)                                                           # arêtes claires
    gr = strokes(W, W, 1600, 7, 5, 57, 0, 2); worn = sm(.56, .70, .5 * noise(W, W, 1.8, 52, lo=8) + .5 * n1 + .10 * np.clip(-cav, 0, 1)); col = mix(col, CREAM * (.88 + gr * .03)[..., None], worn * .30)
    save_png(f'{TMP}/trimS_col.png', (col[::2, ::2] + col[1::2, ::2] + col[::2, 1::2] + col[1::2, 1::2]) / 4)
    save_set('trim', col, H + n2 * 2 + n3 * 1.2 + br * .25, .6, np.clip(.70 + worn * .15 + (n2 - .5) * .2 + k[..., 0] * .15, 0, 1))

def patch(S, X, Y, px, py, a, b, th, wa, wb):
    """distance normalisée à une reprise d'enduit au contour irrégulier (1 = bord)."""
    u = (X[S] - px) * np.cos(th) + (Y[S] - py) * np.sin(th); v = -(X[S] - px) * np.sin(th) + (Y[S] - py) * np.cos(th); return (np.abs(u / a) ** 2.6 + np.abs(v / b) ** 2.6) ** (1 / 2.6) + (wa[S] - .5) * 1.0 + (wb[S] - .5) * .5
def box_of(X0, Y0, mx, my, h, w, px, py, r):
    x0, x1 = int((px - r - X0) / mx), int((px + r - X0) / mx) + 1; y0, y1 = int((py - r - Y0) / my), int((py + r - Y0) / my) + 1; return np.s_[max(0, y0):max(0, min(h, y1)), max(0, x0):max(0, min(w, x1))]
def bank():
    """Peinture unique des deux talus : 28 x 6,27 m chacun, est en haut, ouest en bas. u = nord -14..14, v = pente (0 au pied).
    col = couche peinte et salissures ; orm : R = usure (part de peinture partie), G = rugosité, B = saleté."""
    W, R = 4096, 1024; SL = float(np.hypot(5.5, 3.0)); mx, my = 28 / W, SL / R; C, NN, O = [], [], []
    for side in range(2):
        sd = 200 + side * 40; rng = np.random.default_rng(sd); y, x = np.mgrid[0:R, 0:W].astype(np.float32); X = (x + .5) * mx - 14; T = (R - y - .5) * my; asp = 28 / SL
        nz = lambda b, k, lo=0, ax=1., ay=1.: noise(R, W, b, sd + k, lo=lo, ax=ax / asp, ay=ay)
        big, mid, fine, ff = nz(2.5, 1), nz(1.9, 2, 5), nz(1.2, 3, 30), nz(.5, 4, 120); edge = np.minimum(np.minimum(T, SL * .945 - T), np.minimum(14 - np.abs(X), np.abs(X) - .72)) + (mid - .5) * .16
        c = mix(np.broadcast_to(hexc('a2321f'), (R, W, 3)), hexc('8a2519'), sm(.3, .72, big)); c = mix(c, hexc('b4452c'), sm(.52, .72, mid) * .6); c = mix(c, hexc('7a1e18'), sm(3, 5.8, T) * .30)
        wear = .035 + .16 * sm(.5, .8, big) + .10 * sm(.52, .75, mid); H = big * 26 + mid * 7; ro = np.full((R, W), .66, np.float32) + (mid - .5) * .3; dirt = np.zeros((R, W), np.float32)
        # journées d'enduit : grands pans aux bords visibles, ton légèrement différent
        e = np.sort(rng.uniform(-13, 13, 7)); k = np.searchsorted(e, X + (mid - .5) * 1.2 + (T > 3.1 + (mid - .5) * .8) * 1.3); tone = rng.normal(0, .075, 9); c = c * (1 + tone[k])[..., None]; j = np.min([np.abs(X + (mid - .5) * 1.2 + (T > 3.1 + (mid - .5) * .8) * 1.3 - q) for q in e], 0); s = 1 - sm(.0, .05, j); H += tone[k] * 14 - s * 2.5; wear += s * .22
        # dalles de tuf sous l'enduit : joints qui se dessinent, fissures
        rows_ = np.floor(T / .78); off = np.mod(rows_ * .47, 1); jx = np.abs(np.mod(X / 1.3 + off + (mid - .5) * .10, 1) - .5) * 1.3; jx = .65 - jx; jt = np.abs(np.mod(T / .78 + (mid - .5) * .10, 1) - .5) * .78; jt = .39 - jt; jj = np.minimum(np.abs(jx), np.abs(jt)); vis = sm(.42, .62, nz(2.4, 5, 3)); g = (1 - sm(.0, .055, jj)); H -= g * 5 * (.35 + vis); wear += g * vis * .30; c = c * (1 - .16 * g * vis)[..., None]
        ck = (1 - sm(0, .022, jj + (fine - .5) * .05)) * sm(.5, .64, nz(2.2, 6, 4)); f1, f2, _ = cells(R, W, 9, 38, sd + 7, (mid - .5) * 2.4 + (fine - .5) * .5, (big - .5) * 2.4 + (fine - .5) * .5); ck = np.maximum(ck, (1 - sm(0, .028, f2 - f1)) * sm(.56, .68, nz(2.4, 8, 3))); H -= ck * 7; c = c * (1 - .55 * ck)[..., None]; wear += blur(ck, 6) * .55
        # reprises : plaques lissées, certaines repeintes d'un rouge vif, d'autres laissées crème
        for i in range(15):
            px, py = rng.uniform(-13, 13), rng.uniform(.5, 5.5); a, b = rng.uniform(.18, .8), rng.uniform(.15, .55); S = box_of(-14, 0, mx, my, R, W, px, SL - py, 1.7); d = patch(S, X, T, px, py, a, b, rng.uniform(-.4, .4), big, fine); m = 1 - sm(.93, 1., d); rim = 1 - sm(0, .06, np.abs(d - .98)); k = i % 5
            pc = [hexc('b53a24'), hexc('9c2c1e'), hexc('cfa98a'), hexc('ab3825'), hexc('8d3524')][k]; tone_ = strokes(m.shape[0], m.shape[1], 60, 60, 12, sd + 50 + i, .2, .3) if m.size else 0; c[S] = mix(c[S], pc * (1 + tone_ * .05)[..., None], m * (.80 if k != 2 else .74)); c[S] = c[S] * (1 - .30 * rim)[..., None]; H[S] += m * 5 + rim * 2.5; wear[S] = mix(wear[S], .03 + .15 * (k == 2), m * .8)
        # glissades et balles roulées : traînées pâles dans le sens de la pente
        for i in range(120):
            px = np.clip(rng.normal(rng.choice([-9, -4.5, 4.5, 9]), 2.6), -13.6, 13.6); py = rng.uniform(.6, 5.2); L = rng.uniform(.4, 2.4); w = rng.uniform(.015, .075); S = box_of(-14, 0, mx, my, R, W, px, SL - py + L / 2, L * .8 + .2); dx = rng.normal(0, .22); d = segd(X[S], T[S], [(px, py), (px + dx * L * .5, py - L * .5), (px + dx * L * 1.3, py - L)]); m = (1 - sm(w * .55, w * .9, d)) * sm(.44, .54, fine[S] * .6 + ff[S] * .4) * rng.uniform(.3, .9); c[S] = mix(c[S], hexc('c98468'), m * .42); wear[S] += m * .16; ro[S] -= m * .14
        # impacts de balle : empreinte de caoutchouc au bord franc, éclaboussée de grains, meurtrissure pâle autour, coulure de poussière
        for i in range(210):
            px, py = rng.uniform(-13.8, 13.8), np.clip(rng.gamma(2.6, .85), .15, 5.8); rad = rng.uniform(.055, .105); S = box_of(-14, 0, mx, my, R, W, px, SL - py, .5); if_ = rng.uniform(.25, 1.) ** 1.5; L = rng.exponential(.06); a = rng.normal(-np.pi / 2, .7); d = segd(X[S], T[S], [(px, py), (px + np.cos(a) * L, py + np.sin(a) * L)]) + (fine[S] - .5) * .07 + (ff[S] - .5) * .035
            m = ((1 - sm(rad * .70, rad * .84, d)) * (.35 + .65 * sm(.40, .52, ff[S])) + (1 - sm(rad * .8, rad * 1.5, d)) * .8 * sm(.60, .66, ff[S])).clip(0, 1); c[S] = mix(c[S], hexc('2c211d'), m * .66 * if_); ring = (1 - sm(0, rad * .30, np.abs(d - rad * 1.12))) * if_ * (.4 + .6 * sm(.42, .55, ff[S])); c[S] = mix(c[S], hexc('c27a5e'), ring * .28); wear[S] += ring * .20 + (1 - sm(0, rad * .5, d)) * .25 * (if_ > .7); H[S] -= (1 - sm(0, rad, d)) * 1.5 * if_
        # coulures depuis la moulure haute
        for i in range(170):
            px = rng.uniform(-14, 14); L = rng.gamma(2., .55); w = rng.uniform(.008, .045); S = box_of(-14, 0, mx, my, R, W, px, SL * .055 + L / 2, L * .5 + .1); S = (S[0], box_of(-14, 0, mx, my, R, W, px, 0, .25)[1]); t = np.clip((SL * .945 - T[S]) / L, 0, 1); d = np.abs(X[S] - px - .03 * np.sin(T[S] * 5 + px)); m = (1 - sm(w * .4, w * (1 + .6 * t), d)) * (1 - t) ** .7 * (T[S] < SL * .945); dark = rng.random() < .62; c[S] = mix(c[S], hexc('3b1f1a' if dark else 'd3a78c'), m * (.42 if dark else .30)); dirt[S] = np.maximum(dirt[S], m * .4 * dark); wear[S] += m * .08
        # filets peints : cadre sombre, trait noir, trait ocre, posés à la main
        bw = (nz(2.2, 9, 4) - .5) * .05; q = edge * 0 + np.minimum(np.minimum(T, SL * .945 - T), np.minimum(14 - np.abs(X), np.abs(X) - .72)) + bw; m = 1 - sm(.295, .305, q); c = mix(c, hexc('5e1a15') * (.9 + (mid - .5) * .6)[..., None], m * .93)
        for a, b, k in ((.305, .325, '241b18'), (.345, .395, 'd49a3a'), (.415, .428, '241b18')): m = (1 - sm(b - .006, b + .006, q)) * sm(a - .006, a + .006, q); c = mix(c, hexc(k), m * (.90 - .3 * sm(.5, .7, fine)))
        # pied et bords : poussière battue, éclaboussures, usure
        lo = np.exp(-np.clip(T + (mid - .5) * .9, 0, 9) / .34); sp = sm(.60, .72, fine) * np.exp(-T / .8); dirt = np.maximum(dirt, np.clip(lo * .85 + sp * .5, 0, 1)); c = mix(c, hexc('b08a5e'), np.clip(lo * .62 + sp * .35, 0, .8)); wear += np.exp(-np.clip(T, 0, 9) / .16) * .38 + np.exp(-np.clip(edge, 0, 9) / .07) * .20 + np.exp(-np.clip(SL * .945 - T, 0, 9) / .10) * .22 + np.exp(-np.clip(14 - np.abs(X), 0, 9) / .10) * .35
        c = c * (.95 + (fine - .5) * .26 + (ff - .5) * .12)[..., None]; C.append(np.clip(c, 0, 1)); NN.append(normal_map(H, .42)); O.append(np.stack([np.clip(wear, 0, .95), np.clip(ro + dirt * .2, .3, 1), np.clip(dirt, 0, 1)], -1))
    save_png(f'{TMP}/bank_col.png', np.concatenate(C, 0)); save_png(f'{TMP}/bank_nrm.png', np.concatenate(NN, 0)); save_png(f'{TMP}/bank_orm.png', np.concatenate(O, 0)[::2, ::2])

def floor():
    """Sol de jeu : 14 x 40 m, 2048 x 4096, axe v vers le nord. orm : R = usure, G = rugosité, B = saleté."""
    H_, W = 4096, 2048; mx, my = 14 / W, 40 / H_; y, x = np.mgrid[0:H_, 0:W].astype(np.float32); X = (x + .5) * mx - 7; N = 20 - (y + .5) * my; rng = np.random.default_rng(9); nz = lambda b, s, lo=0, ax=1., ay=1.: noise(H_, W, b, s, lo=lo, ax=40 / 14. * ax * .5, ay=ay * .5)
    big, mid, fine, ff = nz(2.5, 11), nz(1.9, 12, 6), nz(1.2, 13, 40), nz(.5, 14, 160); al = np.abs(N) < 14; edge = np.where(al, 3.5 - np.abs(X), np.minimum(7 - np.abs(X), 20 - np.abs(N))); edge = np.where(~al & (np.abs(X) > 3.5), np.minimum(edge, np.abs(N) - 14), edge)
    c = mix(np.broadcast_to(hexc('dcc69b'), (H_, W, 3)), hexc('c4a478'), sm(.38, .74, big) * .85); c = mix(c, hexc('ecdcb8'), sm(.52, .7, mid) * .55); c = mix(c, hexc('b99b78'), sm(.60, .78, nz(2.2, 15, 3)) * .5); Hh = big * 22 + mid * 6; wear = .05 + .22 * sm(.52, .78, mid) + .12 * sm(.5, .8, big); dirt = np.zeros((H_, W), np.float32); ro = .72 + (mid - .5) * .34
    # tables d'enduit coulées : joints irréguliers, tons voisins
    jy = N + (big - .5) * 1.0 + (mid - .5) * .25; k = np.floor((jy + 40) / 3.35).astype(int); side = (X + (mid - .5) * .5 > np.where(k % 2, .9, -.8)).astype(int); tone = rng.normal(0, .05, (40, 2)); c = c * (1 + tone[k % 40, side])[..., None]; d1 = np.abs(np.mod(jy + 40, 3.35) - 1.675); d1 = 1.675 - d1; d2 = np.abs(X + (mid - .5) * .5 - np.where(k % 2, .9, -.8)); j = np.minimum(d1, d2); g = 1 - sm(0, .035, j); vis = .3 + .7 * sm(.42, .6, nz(2.2, 16, 4)); c = mix(c, hexc('8d6c48'), g * vis * .55); Hh -= g * 5 * vis; wear += (1 - sm(0, .12, j)) * vis * .25
    ck = np.zeros((H_, W), np.float32)
    for q, (ny, nx, s) in enumerate(((22, 8, .020), (64, 22, .03))): f1, f2, _ = cells(H_, W, ny, nx, 20 + q, (mid - .5) * 2.2 + (fine - .5) * .5, (big - .5) * 2.4 + (fine - .5) * .5); ck = np.maximum(ck, (1 - sm(0, s, f2 - f1)) * sm(.50 + q * .06, .66, nz(2.3, 25 + q, 3)) * (1 - q * .4))
    c = c * (1 - ck[..., None] * np.array([.50, .52, .55])); Hh -= ck * 6; wear += blur(ck, 5) * .4
    # reprises d'enduit
    for i in range(34):
        px, py = rng.uniform(-3.3, 3.3) * (1 if i < 26 else 1.9), rng.uniform(-19, 19); a, b = rng.uniform(.15, .75, 2); S = box_of(-7, -20, mx, my, H_, W, px, -py, 1.7); d = patch(S, X, N, px, py, a, b, rng.uniform(0, 3), big, fine)
        if not d.size: continue
        m = 1 - sm(.94, 1., d); rim = 1 - sm(0, .05, np.abs(d - .985)); st = strokes(*m.shape, 50, 55, 14, 400 + i, rng.uniform(0, 3), .3); c[S] = mix(c[S], hexc(['efe2c4', 'd3b486', 'e2cda2', 'c9b08a'][i % 4]) * (1 + st * .035)[..., None], m * .72); c[S] = mix(c[S], hexc('7d5e3e'), rim * .42); Hh[S] += m * 3.5 + rim * 2 + st * m * .8; wear[S] = mix(wear[S], .04, m * .7)
    # poli des pas : couloir central, aire de service, passages ; poussière contre les bords
    pol = np.exp(-(X / 1.9) ** 2) * (1 - sm(11, 18, np.abs(N))) * (.55 + .9 * (big - .2)) + .6 * np.exp(-((X / 1.3) ** 2 + ((np.abs(N) - 9.5) / 2.) ** 2)); pol = np.clip(pol * (.6 + .8 * sm(.35, .65, mid)), 0, 1); c = mix(c, hexc('f0e3c4') * (1 - .10 * sm(.4, .6, fine))[..., None], pol * .46); ro -= pol * .40; Hh = Hh * (1 - pol * .35); wear *= 1 - .5 * pol
    lo = np.exp(-np.clip(edge + (mid - .5) * .8, 0, 9) / .30); dirt = np.clip(lo + .5 * sm(.62, .78, nz(2., 30, 5)) * (1 - pol), 0, 1); c = mix(c, hexc('a37f55'), np.clip(lo * .68 + dirt * .22, 0, .85)); drift = sm(.55, .75, nz(1.7, 31, 8, 1, .6)) * (1 - pol); c = mix(c, hexc('bb966a'), drift * .42)
    c = mix(c, hexc('a5503a'), np.exp(-np.clip(np.where(al, edge, 9) + (fine - .5) * .3, 0, 9) / .13) * .42 * sm(.4, .62, mid))                       # rouge lavé des bordures
    # empreintes de pieds nus poussiéreux, à peine lisibles
    for i in range(420):
        px, py = np.clip(rng.normal(0, 2.3), -3.3, 3.3), rng.uniform(-19, 19); a = rng.uniform(0, 6.28); S = box_of(-7, -20, mx, my, H_, W, px, -py, .2); u = (X[S] - px) * np.cos(a) + (N[S] - py) * np.sin(a); v = -(X[S] - px) * np.sin(a) + (N[S] - py) * np.cos(a); d = np.minimum(np.hypot((u - .055) / .062, v / .045), np.hypot((u + .075) / .042, v / .033)); d = np.minimum(d, np.hypot((u) / .08, (v - .018) / .018)); m = (1 - sm(.7, 1.1, d + (fine[S] - .5))) * rng.uniform(.08, .34); c[S] = mix(c[S], hexc('8e6b48' if i % 3 else 'f3e8d0'), m)
    # balles : gommes rondes, dérapages, points d'impact
    for i in range(330):
        px = np.clip(rng.normal(0, 1.8), -3.4, 3.4); py = rng.uniform(-17, 17); L = rng.exponential(.10 if i % 6 else .5); th = rng.normal(np.pi / 2, .45); rad = rng.uniform(.045, .095); S = box_of(-7, -20, mx, my, H_, W, px, -py, L + .35); d = segd(X[S], N[S], [(px, py), (px + np.cos(th) * L, py + np.sin(th) * L)]) + (fine[S] - .5) * .05; f = rng.uniform(.12, .62) * (1 if i % 6 else .5); m = (1 - sm(rad * .4, rad, d)) * (.4 + .6 * sm(.36, .6, ff[S])); c[S] = mix(c[S], hexc('3a2d25'), m * f); ro[S] += m * .1; Hh[S] -= m * 1.2; wear[S] += (1 - sm(0, .03, np.abs(d - rad))) * .12
    sc = nz(1.5, 33, 14, .45, 3.2); c = mix(c, hexc('a98a62'), sm(.62, .76, sc) * .30); c = mix(c, hexc('f2e7cd'), sm(.62, .76, nz(1.5, 34, 14, .5, 3.5)) * .30 * pol)
    c = c * (.95 + (fine - .5) * .28 + (ff - .5) * .16)[..., None]
    # traits peints à la main : médiane, axe pointillé discret, rives (hypothèses)
    wob = nz(2., 35, 6) - .5; w = (.35 + .65 * sm(.34, .56, fine)) * (1 - .45 * pol); ln_ = lambda d, a: 1 - sm(a - .006, a + .008, d)
    m = ln_(np.abs(N + wob * .05) , .085) * al; c = mix(c, hexc('8c2a1c'), m * w * .86); m = (ln_(np.abs(np.abs(N + wob * .05) - .125), .012)) * al; c = mix(c, hexc('2b211c'), m * w * .7)
    q = np.where(~al, np.abs(np.abs(X) - 6.8), 9) + wob * .03; c = mix(c, hexc('8c2a1c'), ln_(q, .055) * w * .8); q = np.where(al, np.abs(edge - .16), 9) + wob * .03; c = mix(c, hexc('8c2a1c'), ln_(q, .028) * w * .55)
    save_png(f'{TMP}/floor_col.png', np.clip(c, 0, 1)); save_png(f'{TMP}/floor_nrm.png', normal_map(Hh, .4)); save_png(f'{TMP}/floor_orm.png', np.stack([np.clip(wear, 0, .9), np.clip(ro, .22, 1), dirt], -1)[::2, ::2])

def marker(N=1024):
    """Dalle de sol sculptée de 1,12 m, au ras du stuc : quadrilobe très usé, sans figure ni signe (forme JAUNE, présence et place ROUGES)."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32); u, v = (x + .5) / N * 2 - 1, 1 - (y + .5) / N * 2; n1, n2, n3 = noise(N, N, 2.4, 600, lo=2) - .5, noise(N, N, 1.4, 601, lo=20) - .5, noise(N, N, .6, 602, lo=90) - .5; r = np.hypot(u, v) + n1 * .02
    au, av = np.abs(u), np.abs(v); lob = np.minimum(np.minimum(np.hypot(au - .36, av) - .34, np.hypot(au, av - .36) - .34), np.maximum(au, av) - .40) + n1 * .03; rim = r - .93; H = np.zeros((N, N), np.float32); e = lambda d, w: 1 - sm(w * .4, w, np.abs(d))
    H += 14 * sm(.02, -.02, rim); H -= 13 * e(rim + .06, .026) + 17 * e(lob, .034) + 9 * e(lob + .10, .020); H -= 6 * sm(.0, .03, lob) * (rim < -.08); a = np.arctan2(v, u); H += 5 * (.5 + .5 * np.cos(a * 24)) * (lob > .05) * (rim < -.09); H -= 6 * e(r - .20, .016); H += 5 * sm(.17, .10, r)
    wear = sm(-.02, .14, n1 + .5 * np.exp(-(r / .8) ** 2) * .22); H = blur(H, 2.5) * (1 - .45 * wear); f1, f2, _ = cells(N, N, 4, 4, 603, n1 * 2, n2 * 1.5); ck = (1 - sm(0, .02, f2 - f1)) * (n1 > .02); H += n2 * 3 + n3 * .8 - ck * 6; cav = np.clip((blur(H, 9) - H) / 6, -1, 1)
    c = mix(np.broadcast_to(hexc('d2bd92'), (N, N, 3)), hexc('b9a67e'), sm(-.12, .14, n1)); c = mix(c, hexc('9c3a28'), np.clip(cav * 1.4, 0, 1) * .85 * (rim < 0)); c = c * (1 - .30 * np.clip(cav, 0, 1) + n2 * .35 + n3 * .2)[..., None]; c = mix(c, hexc('ddcaa2'), wear * .35 + .2 * np.clip(-cav, 0, 1)); c = mix(c, hexc('dcc69b') * (1 + n2 * .4)[..., None], sm(-.012, .012, rim)); c = c * (1 - .5 * e(rim, .014) - .5 * ck)[..., None]
    save_set('marker', c, H, .5, np.clip(.72 + n2 * .4 - wear * .22, .3, 1))

def wood(N=1024):
    """Bois équarri à l'herminette, fil selon u (tuile de 1,4 m)."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32); wb = (noise(N, N, 2.2, 20, lo=1, ax=5., ay=.6) - .5); r = y / N * 26 + wb * 9; dy = np.zeros((N, N), np.float32); kn = dy.copy(); rng = np.random.default_rng(24)
    for i in range(7):
        kx, ky, R = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(12, 30); X = np.mod(x - kx + N / 2, N) - N / 2; Y = np.mod(y - ky + N / 2, N) - N / 2; q = np.hypot(X / 1.6, Y) / R; dy += np.sign(Y) * np.exp(-q ** 2 / 5) * R / N * 24; kn = np.maximum(kn, 1 - sm(.7, 1.1, q))
    fr = np.mod(r - dy, 1); late = sm(.3, .92, fr) * (1 - sm(.94, 1., fr)); fib = noise(N, N, .9, 21, lo=40, ax=22, ay=1); f2 = noise(N, N, 1.4, 22, lo=8, ax=14, ay=1); bl = noise(N, N, 2.2, 23, lo=2)
    ck = np.zeros((N, N), np.float32)
    for i in range(34): kx, ky, L = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(80, 380); X = np.mod(x - kx, N); Y = np.mod(y - ky + N / 2, N) - N / 2 + 3 * np.sin(X * .03 + i); w = 2.6 * np.sin(np.pi * np.clip(X / L, 0, 1)); ck = np.maximum(ck, np.clip(w - np.abs(Y), 0, 1) * (X < L))
    ax_, ay_, _ = cells(N, N, 11, 7, 25, 0, 0); cut = sm(.0, .5, ax_)
    t = np.clip(.56 - late * .34 + (fib - .5) * .9 + (f2 - .5) * .7 + (bl - .5) * .5, 0, 1); c = np.where((t < .5)[..., None], mix(hexc('4a3222'), hexc('86613f'), t * 2), mix(hexc('86613f'), hexc('b99467'), t * 2 - 1)); c = mix(c, hexc('3d281c'), kn * .75); c = mix(c, hexc('9b9184'), sm(.52, .75, bl) * .28); c = c * (1 - .10 * cut - .7 * ck)[..., None]
    save_set('wood', c, -late * 2.4 + fib * 7 + f2 * 5 - cut * 6 - ck * 7 + kn * 2, .7, np.clip(.78 + (bl - .5) * .3 + late * .08, 0, 1))

def cloth():
    """Planche de tissus et de vannerie, 8 bandes de 256 px (v de bas en haut) : 0 coton écru, 1 coton rouge à losanges, 2 bleu-vert à redents, 3 natte de jonc,
    4 panier, 5 jaguar, 6 céramique peinte, 7 frange nouée. Motifs géométriques seulement."""
    W, R = 2048, 256; y, x = np.mgrid[0:R, 0:W].astype(np.float32); y = R - 1 - y + .5; x = x + .5; aa = lambda d, e=1.4: 1 - sm(-e, e, d); base = lambda c: np.broadcast_to(np.asarray(c, np.float32), (R, W, 3)).copy(); rows = []; N_ = lambda b, s, lo=0, ax=1., ay=1.: noise(R, W, b, s, lo=lo, ax=ax * .125, ay=ay)
    wx, wy = np.sin(x * np.pi / 2.5), np.sin(y * np.pi / 2.5); wv = np.maximum(wx * (np.mod(np.floor(x / 2.5) + np.floor(y / 2.5), 2) * 2 - 1), 0) * .5 + .5 * np.abs(wy); slub = N_(1.2, 500, 10, .2, 3) - .5; slub2 = N_(1.2, 501, 10, 6, .3) - .5
    def fab(c): return c * (.86 + .16 * wv + slub * .35 + slub2 * .35)[..., None], wv * 3 + slub * 6 + slub2 * 6
    WH, RD, BL, IN = hexc('e4d8bd'), hexc('9c2a1f'), hexc('2c7f7d'), hexc('1f2f3a')
    c = base(WH)
    for a, b, k in ((10, 26, RD), (32, 37, IN), (44, 52, OCH), (222, 228, IN), (232, 246, RD)): c = mix(c, k, aa(np.maximum(a - y, y - b)))
    d = np.abs(np.mod(x, 32) - 16) + np.abs(y - 66) - 8; c = mix(c, BL, aa(d)); rows.append(fab(c))
    c = base(RD); u = np.mod(x, 128) - 64; st = lambda v, q: np.floor(np.abs(v) / q) * q; d = st(u, 8) + st(y - 128, 8); c = mix(c, IN, aa(d - 62)); c = mix(c, OCH, aa(d - 52)); c = mix(c, RD * .8, aa(d - 38)); c = mix(c, WH, aa(d - 22)); c = mix(c, BL, aa(d - 10)); u2 = np.mod(x + 64, 128) - 64
    for yy in (22, 234): c = mix(c, WH, aa(np.abs(y - yy) - 9)); c = mix(c, IN, aa(np.abs(np.mod(x, 32) - 16) + np.abs(y - yy) - 7))
    c = mix(c, WH, aa(st(u2, 8) + st(y - 128, 8) - 14)); rows.append(fab(c))
    c = base(BL); u = np.mod(x, 128); s8 = np.floor(u / 16); h = 60 + s8 * 16; m = aa(y - h); c = mix(c, WH, m * (u < 96)); c = mix(c, RD, aa(y - h + 18) * (u < 96)); c = mix(c, IN, aa(np.maximum(196 - y, y - 204))); c = mix(c, OCH, aa(np.maximum(208 - y, y - 236))); c = mix(c, IN, aa(np.maximum(240 - y, y - 246))); c = mix(c, IN, aa(y - 12)); rows.append(fab(c))
    P = 18.; i, j = np.floor(x / P), np.floor(y / P); ov = np.mod(i + 2 * j, 4) < 2; a, b = np.mod(x, P) / P - .5, np.mod(y, P) / P - .5; hh = np.where(ov, np.cos(a * 2.6) * 6 + np.cos(b * 1.4) * 2, np.cos(b * 2.6) * 6 + np.cos(a * 1.4) * 2); tn = np.mod(np.sin(np.where(ov, i * 7.3, j * 5.1 + 3)) * 4375.5, 1); rib = np.where(ov, np.cos(a * 32), np.cos(b * 32)); c = base(hexc('b8995c')) * (.70 + .30 * tn + .05 * rib + (hh - 6) * .035)[..., None]; c = mix(c, hexc('8a4a32'), (np.mod(j, 7) == 3) * ~ov * .75); rows.append((c, hh * 1.6 + rib))
    P, Q = 30., 14.; i = np.floor(x / P); j = np.floor(y / Q); a = np.mod(x, P) / P - .5; b = np.mod(y, Q) / Q - .5; ph = np.where(np.mod(i + j, 2) < 1, 1., -1.); hh = 7 * np.cos(b * 2.8) * (1 + .5 * ph * np.cos(a * np.pi)); tn = np.mod(np.sin(i * 3.3 + j * 17.7) * 4375.5, 1); c = base(hexc('9a7341')) * (.55 + .28 * tn + hh * .045)[..., None]; c = mix(c, hexc('5a2c20'), ((np.mod(j, 9) > 5) & (np.mod(i + j, 4) < 2)) * .7); rows.append((c, hh * 1.7))
    c = base(hexc('c98f45')); c = mix(c, hexc('e2c08a'), N_(2.2, 520, 2) * .8); f1, f2, idn = cells(R, W, 5, 40, 521, (N_(3, 522, 2) - .5) * 1.5, (N_(3, 523, 2) - .5) * 1.5); ring = np.abs(f1 - .30) - .09 - (N_(2.6, 524, 6) - .5) * .35; c = mix(c, hexc('8a5426'), aa((f1 - .24) * 60, 3) * .8); c = mix(c, hexc('241812'), aa(ring * 60, 3) * .95); hair = N_(.8, 525, 60, 1, 4); c = c * (.8 + hair * .4)[..., None]; rows.append((c, hair * 6))
    c = base(hexc('d08a48')); c = c * (.9 + (N_(2, 530, 3) - .5) * .5)[..., None]
    for a, b, k in ((0, 26, hexc('8e2f1d')), (26, 32, BLK), (60, 66, BLK), (66, 74, hexc('e8d2a2')), (176, 184, hexc('e8d2a2')), (184, 190, BLK), (222, 228, BLK), (228, 256, hexc('8e2f1d'))): c = mix(c, k, aa(np.maximum(a - y, y - b)))
    u = np.mod(x, 64) - 32; z = np.abs(u) * 1.1 + 100; c = mix(c, BLK, aa(np.maximum(np.abs(y - z) - 12, np.abs(y - 125) - 46))); c = mix(c, hexc('9d2f1c'), aa(np.maximum(np.abs(y - z) - 7, np.abs(y - 125) - 42))); c = mix(c, hexc('f0dcae'), aa(np.hypot(u, y - 146) - 10)); c = mix(c, BLK, aa(np.hypot(u, y - 146) - 4))
    for yy in (46, 206): c = mix(c, BLK, aa(np.hypot(np.mod(x, 32) - 16, y - yy) - 6))
    n_ = N_(1.8, 531, 8); c = mix(c, c * .6, sm(.6, .75, n_) * .5); rows.append((c, n_ * 5))
    q = np.mod(x, 20) - 10; tw = np.sin((y + q * 1.4) * .42); top = y > 214; c = base(hexc('c9b48a')) * (.55 + .30 * np.sqrt(np.clip(1 - (q / 10) ** 2, 0, 1)) + .12 * tw)[..., None]; c = mix(c, hexc('8c2a1c') * (.8 + .2 * tw)[..., None], ((np.mod(np.floor(x / 20), 6) < 2) | top) * .9); hh = 9 * np.sqrt(np.clip(1 - (q / 10) ** 2, 0, 1)) + tw * 2; rows.append((c, np.where(top, 10 + wv * 3, hh)))
    col = np.concatenate([r[0] for r in rows[::-1]], 0); H = np.concatenate([r[1] for r in rows[::-1]], 0).astype(np.float32); n1, n2 = noise(W, W, 2.2, 540, lo=2), noise(W, W, 1.2, 541, lo=30); cav = np.clip((blur(H, 3) - H) / 6, 0, 1)
    col = col * (.95 + (n1 - .5) * .35 + (n2 - .5) * .16 - cav * .35)[..., None]; col = mix(col, hexc('8d7450'), sm(.62, .8, n1) * .22); save_set('cloth', col, H, .55, np.clip(.86 + (n1 - .5) * .2, 0, 1))

def thatch(N=1024):
    """Chaume de palme : brins vers le bas, rangs superposés (tuile = 4 rangs)."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32); rng = np.random.default_rng(30)
    jag = (noise(N, N, .5, 31, ax=1, ay=40, lo=8) - .5) * 60; v = np.mod(y + jag, N / 4) / (N / 4)
    st = noise(N, N, 1.0, 32, lo=12, ax=1, ay=14); st2 = noise(N, N, .6, 33, lo=60, ax=1, ay=8)
    c = mix(np.broadcast_to(hexc('8a6f45'), (N, N, 3)), hexc('d3b67c'), sm(.3, .7, st)); c = mix(c, hexc('5f4a2e'), sm(.58, .75, st2) * .6)
    c = mix(c, hexc('9c8d6a'), sm(.55, .75, noise(N, N, 2.4, 34)) * .4)
    c = c * (.42 + .62 * sm(0, .35, v))[..., None]
    save_set('thatch', c, st * 14 + st2 * 6 + v * 22, .6, np.full((N, N), .93))

def earth(N=1024):
    b = noise(N, N, 2.3, 70); m = noise(N, N, 1.7, 71, lo=10); f = noise(N, N, .7, 72, lo=80); peb = sm(.76, .82, noise(N, N, .4, 73, lo=40, hi=110))
    v = .86 + (b - .5) * .25 + (m - .5) * .25 + (f - .5) * .22
    c = v[..., None] * np.array([1., .97, .92]); c = mix(c, np.array([.95, .93, .88]), peb * .5)
    foot = sm(.62, .7, noise(N, N, 1.5, 74, lo=14, hi=60)); c = mix(c, c * .85, foot)
    save_set('earth', c, b * 14 + m * 7 + f * 1.6 + peb * 2.5 - foot * 2, .8, np.full((N, N), .95))

def leaves(N=1024):
    """Atlas de feuillage RGBA 2x2 : [0,0] rameau feuillu, [1,0] palme, [0,1] herbe, [1,1] aiguilles de pin / feuille de maïs. Origine en bas à gauche."""
    M = N // 2; A = np.zeros((N, N, 4), np.float32); y, x = np.mgrid[0:M, 0:M].astype(np.float32); y = M - 1 - y; rng = np.random.default_rng(80)
    def leaf(C, px, py, th, L, w, col, bend=0):
        u = (x - px) * np.cos(th) + (y - py) * np.sin(th); v = -(x - px) * np.sin(th) + (y - py) * np.cos(th) - bend * u * u / L
        t = np.clip(u / L, 0, 1); half = w * np.sin(np.pi * t ** .8) ** .8; m = (np.abs(v) < half) & (u > 0) & (u < L)
        sh = .78 + .35 * np.clip(v / (half + 1e-3), -1, 1) * .5 + .25 * t - .25 * (np.abs(v) < 1.2)
        C[m, :3] = (col * sh[..., None])[m]; C[m, 3] = 1
    def stem(C, p, w, col):
        m = segd(x, y, p) < w; C[m, :3] = col; C[m, 3] = 1
    g = [hexc(k) for k in ('5f8a3a', '4d7a33', '7a9c45', '3f6b31', '8fa850')]
    C = np.zeros((M, M, 4), np.float32); C[..., :3] = g[1]
    for i in range(9):
        a = np.pi / 2 + rng.uniform(-1.15, 1.15); L = rng.uniform(150, 260) ; p1 = (256 + np.cos(a) * L, 40 + np.sin(a) * L * 1.35); stem(C, [(256, 6), p1], 2.5, hexc('5a4530'))
        for j in range(13):
            t = rng.uniform(.25, 1.0); leaf(C, 256 + np.cos(a) * L * t, 6 + (p1[1] - 6) * t, a + rng.uniform(-1.5, 1.5), rng.uniform(55, 100), rng.uniform(11, 19), g[rng.integers(5)] * rng.uniform(.75, 1.1))
    A[M:, :M] = C
    C = np.zeros((M, M, 4), np.float32); C[..., :3] = g[1]                                   # palme : nervure de gauche à droite
    for i in range(46):
        t = i / 45; px = 8 + 480 * t; L = 235 * np.sin(np.pi * (.12 + .86 * t)) ** .7 + 20
        for s in (1, -1): leaf(C, px, 256, s * (1.05 - .55 * t) , min(L, 236), 8.5, g[[0, 2, 1][i % 3]] * rng.uniform(.8, 1.1), -s * .12)
    stem(C, [(0, 256), (496, 256)], 4, hexc('a8a35a')); A[M:, M:] = C
    C = np.zeros((M, M, 4), np.float32); C[..., :3] = g[2]
    for i in range(60): leaf(C, rng.uniform(150, 362), 0, np.pi / 2 + np.clip(rng.normal(0, .3), -.55, .55), rng.uniform(220, 500), rng.uniform(4, 8), [g[0], g[2], g[4], hexc('b5a75e')][rng.integers(4)] * rng.uniform(.75, 1.1), rng.normal(0, .12))
    A[:M, :M] = C
    C = np.zeros((M, M, 4), np.float32); C[..., :3] = g[3]                                   # aiguilles (bouquets)
    for i in range(9):
        a = np.pi / 2 + (i - 4) * .27; L = 300 if i % 2 else 380; stem(C, [(256, 10), (256 + np.cos(a) * L * .85, 10 + np.sin(a) * L)], 3, hexc('5b4632'))
        for j in range(70):
            t = rng.uniform(.3, 1); leaf(C, 256 + np.cos(a) * L * t * .85, 10 + np.sin(a) * L * t, a + rng.normal(0, .75), rng.uniform(50, 95), 2.8, [hexc('4a6b3a'), hexc('5f8046'), hexc('3a5a34')][rng.integers(3)] * rng.uniform(.8, 1.15))
    A[:M, M:] = C
    A[..., :3] = np.clip(A[..., :3] * np.array([1.22, 1.16, 1.12]), 0, 1); save_png(f'{TMP}/leaves_col.png', A)

if __name__ == '__main__':
    import sys
    os.makedirs(TMP, exist_ok=True)
    for f in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['stucco', 'stone', 'bank', 'trim', 'floor', 'marker', 'wood', 'cloth', 'thatch', 'earth', 'leaves']): globals()[f](); print('tex', f)
