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
def mix(a, b, t): return a + (b - a) * (t[..., None] if np.ndim(a) > np.ndim(t) or np.ndim(b) > np.ndim(t) else t)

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

def stucco(N=1024):
    big = noise(N, N, 2.6, 1); mid = noise(N, N, 2., 2, lo=6); fine = noise(N, N, .9, 3, lo=60)
    trowel = noise(N, N, 2.4, 4, lo=3, ax=1, ay=3.2)
    ridg = 1 - np.abs(noise(N, N, 2.6, 5, lo=2) - .5) * 2
    crack = sm(.9975, .9995, ridg) * sm(.52, .62, noise(N, N, 2.5, 6))
    pits = sm(.80, .88, noise(N, N, .6, 7, lo=30, hi=140))
    worn = sm(.60, .74, .6 * big + .4 * mid)
    H = trowel * 9 + mid * 3 + fine * .45 - crack * 1.6 - pits * 1.2 - worn * .8
    v = .90 + (trowel - .5) * .14 + (big - .5) * .12 + (fine - .5) * .10 - pits * .08 - crack * .22
    col = np.clip(v, 0, 1)[..., None] * np.array([1., .975, .93])
    col = mix(col, np.array([1., .97, .90]), worn * .35)
    save_set('stucco', col, H, .5, np.clip(.78 + (mid - .5) * .25 + worn * .1 + (fine - .5) * .1, 0, 1))

def trim():
    """Planche d'ornements : 8 bandes de 256 px (v du bas vers le haut = bande 0..7), 8 cellules carrées par bande."""
    W, R = 2048, 256
    rows = []; hs = []
    y, x = np.mgrid[0:R, 0:W].astype(np.float32); y = R - 1 - y + .5; x = x + .5
    cx = np.mod(x, R); aa = lambda d, e=1.6: 1 - sm(-e, e, d)
    def frame(col, h, lo=10, c=BLK):
        m = aa(np.minimum(y, R - y) - lo); return mix(col, c, m), h * (1 - m) + m * 6
    base = lambda c: np.broadcast_to(c, (R, W, 3)).astype(np.float32).copy()
    # 0 perles de jade
    r = np.hypot(cx - 128, y - 128); c = base(DRED); h = np.zeros((R, W), np.float32)
    c = mix(c, CREAM, aa(r - 92)); c = mix(c, BLK, aa(r - 78)); c = mix(c, BG, aa(r - 72)); c = mix(c, DBG, aa(r - 26)); c = mix(c, CREAM, aa(r - 13))
    h += 18 * np.sqrt(np.clip(1 - (r / 94) ** 2, 0, 1)) - 8 * aa(r - 24, 5)
    s = np.hypot(np.mod(x + 128, R) - 128, y - 128); c = mix(c, OCH, aa(s - 20)); h += 8 * np.sqrt(np.clip(1 - (s / 22) ** 2, 0, 1))
    rows.append(frame(c, h)); 
    # 1 volutes végétales
    c = base(RED); h = np.zeros((R, W), np.float32)
    X2 = np.mod(x, 2 * R)
    for k in (-512, 0, 512):
        for ox, f in ((0, 1), (256, -1)):
            yy = 128 + (y - 128) * f
            p = spiral(ox + 118 + k, 128, 8, 78, 1.5, -np.pi / 2 - 3 * np.pi, 1) + [(ox + 118 + k + 150 * t, 50 + 62 * t ** 2.2) for t in np.linspace(.1, 1, 9)]
            d = segd(X2, yy, p)
            c = mix(c, BLK, aa(d - 21)); c = mix(c, CREAM, aa(d - 15)); c = mix(c, OCH, aa(d - 4)); h = np.maximum(h, 16 * np.sqrt(np.clip(1 - (d / 21) ** 2, 0, 1)))
            d2 = np.hypot(X2 - (ox + 232 + k), (yy - 190)) ; c = mix(c, BLK, aa(d2 - 26)); c = mix(c, BG, aa(d2 - 20)); h = np.maximum(h, 14 * np.sqrt(np.clip(1 - (d2 / 26) ** 2, 0, 1)))
    rows.append(frame(c, h))
    # 2 natte tressée
    c = base(BLK); h = np.zeros((R, W), np.float32)
    P = 128.
    for s, col in ((1, OCH), (-1, CREAM)):
        u = np.mod((x + s * y), P) - P / 2; v = (x - s * y) / P
        over = np.mod(np.floor(v + .25 * (1 + s)) + np.floor((x + s * y) / P), 2) < 1
        m = aa(np.abs(u) - 46) ; hh = 10 + 8 * np.cos(np.clip(u / 46, -1, 1) * np.pi / 2) + 9 * np.cos(np.pi * (np.mod(v, 1) - .5)) * np.where(over, 1, -1)
        hh = np.where(m > .5, hh, -1); t = hh > h
        lines = aa(np.abs(np.abs(u) - 18) - 2.2)
        cc = mix(base(col), col * .55, lines); edge = aa(46 - np.abs(u) - 6); cc = mix(cc, col * .6, edge)
        c = np.where(t[..., None], cc, c); h = np.maximum(h, hh)
    rows.append(frame(c, h))
    # 3 frange de plumes
    c = base(DRED); h = np.zeros((R, W), np.float32); fw = 64.
    for lay, (y0, off, a, b) in enumerate(((18, 32, DBG, BG), (74, 0, BG, GRN))):
        u = np.mod(x + off, fw) - fw / 2; tip = y0 + 30
        d = np.where(y > tip, np.abs(u) - 28, np.hypot(u, y - tip) - 28)
        m = aa(d); cc = mix(base(a), b, sm(tip, 256, y)); cc = mix(cc, CREAM, aa(np.where(y > tip, -99, 0) + 0 * y + np.where(y > tip, 200, d + 12))) if False else cc
        cc = mix(cc, CREAM, m * (1 - sm(tip - 14, tip + 6, y))); cc = mix(cc, BLK, aa(np.abs(u) - 2.2) * .7); cc = mix(cc, BLK, aa(np.abs(d + 3) - 2.5) * .8)
        c = mix(c, cc, m); h = np.where(m > .5, 8 + lay * 8 + 6 * np.cos(np.clip(u / 28, -1, 1) * 1.5), h)
    t = aa(214 - y); c = mix(c, CREAM, t); c = mix(c, RED, aa(222 - y)); h = np.where(y > 214, 26, h)
    rows.append(frame(c, h))
    # 4 bande céleste : bandes croisées et ovales emboîtés en alternance
    c = base(CREAM); h = np.zeros((R, W), np.float32); alt = np.mod(np.floor(x / R), 2) < 1; bx = np.maximum(np.abs(cx - 128), np.abs(y - 128) * 1.08)
    c = mix(c, np.where(alt[..., None], BG, RED), aa(bx - 104)); h += 6 * aa(bx - 112, 5)
    e = np.minimum(np.abs(cx - y), np.abs(cx + y - 256)) / 1.414; X_ = aa(e - 17) * aa(bx - 98) * alt; c = mix(c, BLK, aa(e - 23) * aa(bx - 100) * alt); c = mix(c, CREAM, X_); h += 9 * X_
    r = np.hypot(cx - 128, y - 128); q = aa(r - 30) * alt; c = mix(c, BLK, q); c = mix(c, OCH, aa(r - 23) * alt); h += 8 * q
    r = np.hypot((cx - 128) / .78, y - 128); n_ = ~alt
    for rad, k in ((84, BLK), (77, CREAM), (56, BLK), (50, OCH), (24, DRED)): c = mix(c, k, aa(r - rad) * n_)
    h += (12 * aa(r - 80, 6) - 7 * aa(r - 53, 5) + 8 * aa(r - 24, 6)) * n_
    c = mix(c, BLK, aa(np.abs(bx - 107) - 3))
    rows.append(frame(c, h))
    # 5 filets peints
    c = base(CREAM); wob = (noise(R, W, 2.4, 40, lo=3) - .5) * 9; yy = y + wob
    for a, b, k in ((0, 88, DRED), (88, 98, BLK), (116, 150, OCH), (168, 176, BLK), (176, 256, RED)):
        c = mix(c, k, aa(np.maximum(a - yy, yy - b) if a else yy - b))
    rows.append((c, noise(R, W, 2.2, 41) * 5))
    # 6, 7 blocs en relief usé, abstraits (ni signes ni chiffres)
    rng = np.random.default_rng(755)
    for rr in range(2):
        c = base(CREAM * .93); h = np.zeros((R, W), np.float32)
        for k in range(8):
            X = x[:, k * R:(k + 1) * R] - k * R - 128; Y = y[:, k * R:(k + 1) * R] - 128
            jx, jy = rng.uniform(-3, 3, 2); X = X - jx; Y = Y - jy
            q = np.hypot(np.maximum(np.abs(X) - 60, 0), np.maximum(np.abs(Y) - 58, 0)) - 44
            hh = 22 * np.sqrt(np.clip(-q / 40, 0, 1))
            groove = np.zeros_like(X); fx, fy = rng.choice([-1, 1], 2); U = X * fx; V = Y * fy; t0 = rng.uniform(0, 6)
            ca, cb = rng.uniform(-34, -20), rng.uniform(-14, 14)
            nz = noise(R, R, 3., 900 + rr * 8 + k, lo=2, hi=7) + (noise(R, R, 2., 950 + rr * 8 + k, lo=5, hi=14) - .5) * .35
            groove = 1 - sm(.0, .055, np.abs(nz - .5))                     # contours érodés, sans dessin lisible
            sp = segd(U, V, spiral(ca, cb, 5, 44, 1.3, t0, 1)); near = 1 - sm(40, 58, np.hypot(U - ca, V - cb))
            groove = np.maximum(groove * (1 - near), (1 - sm(4, 11, sp)) * near)
            inside = sm(6, 18, -q); hh = hh - 10 * groove * inside
            h[:, k * R:(k + 1) * R] = hh
            cc = mix(np.broadcast_to(CREAM, X.shape + (3,)), PINK * .8, (1 - sm(-4, 10, -q)) * .95); cc = mix(cc, PINK * .5, blur(groove, 1.5) * inside * .55)
            c[:, k * R:(k + 1) * R] = cc
        w = noise(R, W, 2.2, 60 + rr, lo=4); h = blur(h, 1.6) * (1 - .7 * sm(.45, .68, w)) + w * 6
        rows.append((c, h))
    col = np.concatenate([r[0] for r in rows[::-1]], 0); H = np.concatenate([r[1] for r in rows[::-1]], 0)
    H = blur(H, 1.)
    n1 = noise(W, W, 2.2, 50); n2 = noise(W, W, 1.2, 51, lo=40); worn = sm(.6, .76, .5 * n1 + .5 * noise(W, W, 1.8, 52, lo=8))
    cav = np.clip((blur(H, 5) - H) / 10, -1, 1)
    col = col * (.93 + (n1 - .5) * .22 + (n2 - .5) * .14)[..., None] * (1 - .30 * np.clip(cav, 0, 1))[..., None]
    col = mix(col, CREAM * .92, worn * .40 + .15 * np.clip(-cav, 0, 1))
    save_png(f'{TMP}/trimS_col.png', (col[::2, ::2] + col[1::2, ::2] + col[::2, 1::2] + col[1::2, 1::2]) / 4)
    save_set('trim', col, H + n2 * 1.2, .55, np.clip(.72 + worn * .15 + (n2 - .5) * .15, 0, 1))

def floor():
    """Sol de jeu : 14 x 40 m, 1024 x 2048+, axe v vers le nord."""
    H, W = 2560, 1024; mx, my = 14 / W, 40 / H
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); X = (x + .5) * mx - 7; N = 20 - (y + .5) * my
    rng = np.random.default_rng(9)
    big = noise(H, W, 2.4, 11, ax=40 / 14.); mid = noise(H, W, 1.9, 12, lo=20, ax=40 / 14.); fine = noise(H, W, .8, 13, lo=200, ax=40 / 14.)
    base = hexc('e3cfa6'); c = np.broadcast_to(base, (H, W, 3)).copy()
    c = mix(c, hexc('d2b384'), sm(.4, .75, big) * .75); c = mix(c, hexc('f0e2c2'), sm(.52, .7, mid) * .5)
    pol = np.exp(-(X / 2.3) ** 2) * (1 - sm(12, 19, np.abs(N)))                   # centre poli par le jeu
    c = mix(c, hexc('f1e4c6'), pol * .45)
    edge = np.where(np.abs(N) < 14, 3.5 - np.abs(X), np.minimum(7 - np.abs(X), 20 - np.abs(N)))
    c = mix(c, hexc('b98f5e'), np.exp(-np.clip(edge, 0, 9) / .35) * .55 * (.4 + mid))  # poussière au pied des bords
    # réparations : plaques de stuc plus claires ou plus chaudes
    rep = np.zeros((H, W))
    for i in range(16):
        px, py = rng.uniform(-3.3, 3.3), rng.uniform(-18, 18); a, b = rng.uniform(.25, .8, 2); th = rng.uniform(0, 3)
        u = (X - px) * np.cos(th) + (N - py) * np.sin(th); v = -(X - px) * np.sin(th) + (N - py) * np.cos(th)
        d = np.sqrt((u / a) ** 2 + (v / b) ** 2) + (big - .5) * 1.4 + (mid - .5) * .8
        m = 1 - sm(.93, 1., d); c = mix(c, hexc(rng.choice(['f3e8cf', 'd9bd92', 'e9d2ab'])), m * .6); c = mix(c, hexc('9c7a50'), (1 - sm(0, .035, np.abs(d - .97))) * .35); rep = np.maximum(rep, m)
    # traces de balle : ronds sombres de caoutchouc, parfois étirés
    marks = np.zeros((H, W))
    for i in range(150):
        px = np.clip(rng.normal(0, 1.7), -3.4, 3.4); py = rng.uniform(-15, 15); L = rng.exponential(.05); th = rng.normal(np.pi / 2, .5); rad = rng.uniform(.05, .095)
        dx, dy = np.cos(th) * L, np.sin(th) * L; x0, x1 = int((px + 7 - 1) / mx), int((px + 7 + 1) / mx); y0, y1 = int((20 - py - 1) / my), int((20 - py + 1) / my)
        s = np.s_[max(y0, 0):y1, max(x0, 0):x1]
        marks[s] = np.maximum(marks[s], (1 - sm(rad * .1, rad, segd(X[s], N[s], [(px, py), (px + dx, py + dy)]))) * rng.uniform(.08, .34))
    marks *= .5 + sm(.35, .6, fine); c = mix(c, hexc('4a3a2c'), marks)
    # frottements longs
    scuff = noise(H, W, 1.6, 14, lo=10, ax=40 / 14. * .5, ay=5); c = mix(c, hexc('c5a273'), sm(.6, .75, scuff) * .3 * (.3 + pol))
    # joints de coulage très discrets
    j = np.minimum(np.abs(np.mod(N + 40 + (big - .5) * .8, 4.) - 2), 9); c = mix(c, hexc('b3926a'), (1 - sm(.0, .03, j)) * .4 * sm(.4, .6, mid))
    c *= (.96 + (fine - .5) * .16)[..., None]
    # traits peints : axe médian et contour (hypothèse)
    wob = (noise(H, W, 2., 15, lo=6, ax=40 / 14.) - .5)
    w = sm(.36, .52, noise(H, W, 1.6, 16, lo=12, ax=40 / 14.)) * .85
    line = (1 - sm(.055, .075, np.abs(N) + wob * .04)) * (np.abs(X) < 3.5)
    c = mix(c, hexc('8c2a1c'), line * (.25 + .6 * w))
    for nn in (1,):
        e = np.where(np.abs(N) > 14, np.abs(np.abs(X) - 6.85), 9); c = mix(c, hexc('8c2a1c'), (1 - sm(.05, .07, e + wob * .04)) * (.25 + .6 * w))
    ro = np.clip(.80 - pol * .30 + marks * .1 + (mid - .5) * .22 + rep * .08, .35, 1)
    save_png(f'{TMP}/floor_col.png', c); save_png(f'{TMP}/floor_orm.png', np.stack([np.ones_like(ro), ro, 0 * ro], -1)[::2, ::2])

def wood(N=512):
    g = noise(N, N, 1.8, 20, ax=6., ay=.35); g2 = noise(N, N, 1.2, 21, lo=10, ax=2.5, ay=.2); f = noise(N, N, .8, 22, lo=60)
    r = .5 + .5 * np.sin(g * 60)
    c = mix(np.broadcast_to(hexc('a98058'), (N, N, 3)), hexc('5d4029'), r * .5 + sm(.5, .7, g2) * .4); c = c * (.92 + (f - .5) * .3)[..., None]
    save_set('wood', c, r * 3 + g2 * 8 + f, .7, .82 + (g2 - .5) * .2)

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
    for f in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['stucco', 'trim', 'floor', 'wood', 'thatch', 'earth', 'leaves']): globals()[f](); print('tex', f)
