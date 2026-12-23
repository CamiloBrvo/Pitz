"""Personnages en haute définition : anatomie, expressions, chaînes d'os souples, yeux, dents, sourcils, équipement modelé."""
from chr_lib import *
import gzip, chr_tex as T, chr_gear as GR, chr_hair as HR
from chr_tex import mix, fbm, vnoise, band
from chr_gear import uv, uvr, Body, hull_r
from chr_hair import Hair
g_ = lambda d, r: np.exp(-(d / r) ** 2)
pos = lambda x: np.clip(x, 0, 1)
MORPHS = dict(
    blink={'eye-left-closure': 1, 'eye-right-closure': 1},
    smile={'mouth-corner-puller': .95, 'eye-left-slit': .45, 'eye-right-slit': .45, 'mouth-elevation': .15, 'nose-left-dilatation': .3, 'nose-right-dilatation': .3},
    shout={'mouth-open': .85, 'mouth-part-later': .30, 'eyebrows-left-down': .5, 'eyebrows-right-down': .5, 'nose-left-elevation': .6, 'nose-right-elevation': .6, 'neck-platysma': .7, 'eye-left-slit': .35, 'eye-right-slit': .35},
    strain={'mouth-retraction': .55, 'mouth-compression': .35, 'eyebrows-left-down': 1, 'eyebrows-right-down': 1, 'eye-left-slit': 1, 'eye-right-slit': 1, 'nose-left-elevation': 1, 'nose-right-elevation': 1, 'neck-platysma': 1},
    sad={'eyebrows-left-inner-up': 1, 'eyebrows-right-inner-up': 1, 'mouth-depression': .85, 'eye-left-slit': .5, 'eye-right-slit': .5, 'mouth-pursing': .15})
def morphs(h, names=MORPHS):
    """écarts de chaque expression pour tous les sommets, aides comprises (cils)."""
    d = os.path.join(os.path.dirname(os.path.dirname(target_files()['eye-left-closure'])), 'asian'); k = .1 * h.k; out = {}
    for m, parts in names.items():
        D = np.zeros_like(h.V)
        for t, w in parts.items():
            with gzip.open(f'{d}/{t}.target.gz', 'rt') as f:
                for l in f:
                    if l[0] == '#' or not l.strip(): continue
                    i, x, y, z = l.split(); D[int(i)] += np.array([float(x), -float(z), float(y)]) * k * w
        out[m] = D
    return out
def follow(h, D, P):
    """écart d'une expression en des points posés sur la peau."""
    out = np.zeros_like(P)
    for i, p in enumerate(P):
        c, n, t, _ = h.bvh.find_nearest(Vector(p)); a = h.tri[t]; w = 1 / (np.linalg.norm(h.V[a] - np.array(c), axis=1) + 1e-5); out[i] = (D[a] * (w / w.sum())[:, None]).sum(0)
    return out
def keys(o, D):
    """clés de forme {nom: écarts (n, 3)}."""
    V = verts(o); o.shape_key_add(name='Basis', from_mix=False)
    for m, d in D.items(): k = o.shape_key_add(name=m, from_mix=False); k.value = 0.; k.data.foreach_set('co', (V + d).astype(np.float32).ravel())

def chain(h, name, pts, parent):
    """chaîne d'os souples : n + 1 points de haut en bas."""
    select(h.arm); bpy.ops.object.mode_set(mode='EDIT'); E_ = h.arm.data.edit_bones; p = E_[parent]
    for i in range(len(pts) - 1): b = E_.new(f'{name}_{i + 1}'); b.head = Vector(pts[i]); b.tail = Vector(pts[i + 1]); b.parent = p; b.use_connect = False; b.use_deform = True; p = b
    bpy.ops.object.mode_set(mode='OBJECT')
def along(h, name, n, t, root):
    """poids le long d'une chaîne : t 0 attache, 1 pointe ; root = os d'attache."""
    out = []
    for x in np.atleast_1d(t):
        y = np.clip(x, 0, 1) * n - .5; i = int(np.floor(y)); f = y - i; nm = lambda j: root if j < 0 else f'{name}_{min(j, n - 1) + 1}'; f = f * f * (3 - 2 * f); w = h.bone((nm(i), 1 - f)); w[h.bn.index(nm(i + 1))] += f; out.append(w)
    return np.array(out)

# ---------- anatomie ----------
def anatomy(h, k=1., fem=0.):
    """relief musculaire des membres, du cou et des articulations, en déplacement de sommets."""
    V = h.V[:NB]; N = h.N; d = np.zeros(NB); J = h.J; ny = np.array([0, -1., 0])
    def ax(a, b, e):
        a, b = J[a], J[b]; v = b - a; L = np.linalg.norm(v); v = v / L; q = V - a; u = q @ v / L; r = q - (q @ v)[:, None] * v; f = ny - v * (ny @ v); f /= np.linalg.norm(f); o = e - v * (e @ v); o = o - f * (o @ f); o /= np.linalg.norm(o); R = np.maximum(np.linalg.norm(r, axis=1), 1e-5); return u, (r @ f) / R, (r @ o) / R, r @ f, r @ o
    for q, sg in (('l', 1), ('r', -1)):
        u, f, o, _, _ = ax(f'upperarm_{q}', f'lowerarm_{q}', np.array([sg * .7, 0, .7])); w = np.clip(h.w(f'upperarm_{q}') + .5 * h.w(f'clavicle_{q}'), 0, 1)
        d += w * (.0065 * g_(u - .20, .17) * pos(o * .8 + .25) - .0045 * g_(u - .43, .055) * pos(o) - .0022 * g_(u - .18, .14) * g_(f - .72, .16) * (o > 0) + .0068 * g_(u - .60, .17) * pos(f) - .0030 * g_(u - .90, .05) * pos(f) + .0066 * g_(u - .44, .17) * pos(-f) - .0036 * g_(u - .80, .09) * g_(f + 1, .35) - .0034 * g_(f - .05, .22) * g_(u - .62, .18))
        u, f, o, _, _ = ax(f'lowerarm_{q}', f'hand_{q}', np.array([sg * .7, 0, .7])); w = h.w(f'lowerarm_{q}')
        d += w * (.0058 * g_(u - .18, .15) * pos(o * .75 + f * .45) + .0046 * g_(u - .24, .17) * pos(-o) - .0026 * g_(o - .15, .16) * g_(u - .3, .2) * (f < 0) - .0020 * g_(u - .82, .12) + .0024 * gs2(V, J[f'hand_{q}'] + [sg * .004, .014, .012], .010))
        u, f, o, fy, sx = ax(f'thigh_{q}', f'calf_{q}', np.array([sg * 1., 0, 0])); w = h.w(f'thigh_{q}'); bk = pos(-f)
        d += w * (.0060 * g_(u - .52, .22) * bk - .0040 * g_(sx - .004, .009) * bk * sstep(.35, .6, u) + .0050 * g_(o - .85, .3) * g_(u - .45, .28) - .0036 * g_(f - .15, .18) * g_(u - .62, .25) * (o > 0) - .0035 * g_(f - .25, .18) * g_(u - .55, .25) * (o < 0) + .0045 * g_(u - .55, .22) * g_(sx, .022) * pos(f) - .0034 * g_(u - .90, .05) * pos(f))
        u, f, o, fy, sx = ax(f'calf_{q}', f'foot_{q}', np.array([sg * 1., 0, 0])); w = h.w(f'calf_{q}'); bk = pos(-f)
        d += w * (.0085 * g_(u - .27, .15) * bk * (1 - .5 * g_(sx, .008)) + .0035 * g_(u - .33, .12) * g_(o + .8, .35) - .0050 * g_(u - .54, .05) * bk - .0042 * g_(sx, .006) * g_(u - .36, .16) * bk - .0040 * g_(np.abs(o) - .8, .3) * g_(u - .84, .12) * (f < .3) + .0034 * g_(o - .62, .3) * g_(u - .3, .2) * pos(f + .3) - .0022 * g_(o + .3, .16) * g_(u - .45, .3) * pos(f))
        kn = J[f'calf_{q}']; fr = pos(-N[:, 1]); K = V - kn; d += h.side('thigh', 'calf') * fr * (.0060 * g_(np.hypot(K[:, 0], K[:, 2] - .008), .021) - .0036 * g_(np.hypot(K[:, 0], K[:, 2] - .008) - .036, .010) + .0030 * g_(np.hypot(K[:, 0], K[:, 2] + .055), .013))
        an = J[f'foot_{q}']
        for s2 in (-1, 1): d += .0040 * gs2(V, an + [s2 * .030, .002, .006 * s2 * sg], .012)
        # muscle du cou et creux de la clavicule
        a = J['head'] + np.array([sg * .052, .022, .018]); b = np.array([sg * .012, J['clavicle_l'][1] - .055, J['clavicle_l'][2] - .012]); dd, t = seg(V, a, b); nk = h.w('neck_01') + h.w('spine_03') + .4 * h.w('head'); d += nk * (.0048 * g_(dd, .009) * sstep(-.02, .12, t) * sstep(1.02, .85, t))
        a = np.array([sg * .02, J['clavicle_l'][1] - .055, J['clavicle_l'][2] - .008]); b = J[f'upperarm_{q}'] + [sg * -.010, -.010, .040]; dd, t = seg(V, a, b); up = pos(N[:, 2] * .7 - N[:, 1] * .7 + .2); d += up * .0046 * g_(dd, .0085) * (t > 0) * (t < 1); m = (a + b) / 2 + [sg * -.012, .022, .014]; d -= .0045 * gs2(V, m, .022) * up
    X, Y, Z = V.T; A = np.abs(X); tor = h.w('spine_02', 'spine_03'); zs = J['clavicle_l'][2]; sd = pos(np.abs(N[:, 0]) - N[:, 1] * .3)
    d += tor * sd * .0026 * np.sin((Z - .55 * Y) * 2 * np.pi / .032) * g_(Z - zs + .19, .055) * sstep(.09, .13, A)                                   # dentelés et côtes
    d -= .004 * gs2(V, np.array([0, J['clavicle_l'][1] - .062, zs - .004]), .011) + 0; d += (1 - fem) * .0030 * gs2(V, np.array([0, V[(h.w('neck_01') > .6) & (A < .02)][:, 1].min(), J['neck_01'][2] + .035]), .010)
    adj = smooth_op(h); 
    for _ in range(2): d = adj(d)
    V2 = h.V.copy(); V2[:NB] += N * (d * k)[:, None]; set_verts(h.o, V2); h.pull()
def gs2(V, c, r): return np.exp(-((V - c) ** 2).sum(1) / r ** 2)
def seg(V, a, b): v = b - a; t = (V - a) @ v / (v @ v); u = np.clip(t, 0, 1); return np.linalg.norm(V - a - u[:, None] * v, axis=1), t
def smooth_op(h):
    E_ = np.unique(np.sort(np.concatenate([h.tri[:, [0, 1]], h.tri[:, [1, 2]], h.tri[:, [2, 0]]]), 1), axis=0); c = np.zeros(NB); np.add.at(c, E_.ravel(), 1); c = np.maximum(c, 1)
    def f(x):
        o = np.zeros_like(x); np.add.at(o, E_[:, 0], x[E_[:, 1]]); np.add.at(o, E_[:, 1], x[E_[:, 0]]); return .5 * x + .5 * (o.T / c).T
    return f
def curvature(h):
    """courbure signée à deux échelles : > 0 arête, < 0 creux, normalisée à l'écart type."""
    f = smooth_op(h); V = h.V[:NB]; out = []; Q = V.copy(); n = 0
    for it in (3, 22):
        while n < it: Q = f(Q); n += 1
        c = ((V - Q) * h.N).sum(1); lo, hi = np.percentile(c[np.abs(h.N).sum(1) > 0], (6, 94)); out.append(np.clip(c / max(hi, -lo), -1.6, 1.6)); 
    return out

# ---------- yeux, dents, sourcils ----------
def eye_map(N=512, iris='2c170d', age=0.):
    """haut : oeil (centre .5, .66, rayon .32) ; bas : dents, gencive, langue."""
    C = np.full((N, N, 3), .02, np.float32); v, u = np.meshgrid((np.arange(N) + .5) / N, (np.arange(N) + .5) / N, indexing='ij'); X, Y = (u - .5) / .32, (v - .66) / .32; d = np.hypot(X, Y); a = np.arctan2(Y, X); S = lambda P, f, s: vnoise(np.stack(P, -1).reshape(-1, 3), f, s).reshape(N, N)
    n = fbm(np.stack([X, Y, X * 0], -1).reshape(-1, 3), 5, 3, 3).reshape(N, N); ve = S([a * 9 + n * 2, d * 2.2, a * 0], 1., 9); col = mix(np.broadcast_to(lin('ddd2c0'), (N, N, 3)), lin('c07a66'), sstep(.62, 1.02, d) * .55); col = mix(col, lin('a03c30'), sstep(.74, .80, ve) * sstep(.55, .95, d) * .5); col = mix(col, lin('b89c74'), pos((n - .42) * .9 + age * .25 * sstep(.5, .9, d)))
    ir = .47; f = S([a * 16, d * 3, a * 0], 1., 4); f2 = S([a * 40, d * 2, a * 0], 1., 6); e = d / ir
    ic = lin(iris) * (.55 + f * .9 + f2 * .45)[..., None]; ic = mix(ic, lin('6a3a18'), np.exp(-((e - .56) / .16) ** 2) * (.15 + .4 * f)); ic = ic * (1 - .86 * sstep(.76, 1.0, e))[..., None]; ic = ic * (1.55 - 1.0 * np.clip(Y / ir * .8 + .3, 0, 1))[..., None]                       # lumière ramassée en bas de l'iris
    col = mix(col, ic, sstep(ir + .030, ir - .022, d)); col = mix(col, lin('030202'), sstep(.205, .185, d)); col = col * (1 - .62 * sstep(.10, .85, Y))[..., None] * (1 - .35 * sstep(.62, 1., d))[..., None]; m = d < 1.45; C[m] = col[m]
    # dents : 12 colonnes, gencive en haut de la bande
    b = v < .16; k = u * 12; q = np.abs(k % 1 - .5) * 2; tv = v / .16; tooth = lin('a8987a') * (1.05 - .35 * sstep(.72, 1., q) - .28 * tv)[..., None]; gum = lin('7c3029'); edge = .72 + .10 * q ** 2; t = mix(tooth, np.broadcast_to(gum, tooth.shape), sstep(edge - .02, edge + .02, tv)); t = t * (1 - .75 * sstep(.90, 1., q) * (tv < edge))[..., None]; C[b] = t[b]
    b = (v >= .17) & (v < .27); C[b] = (lin('8a3a34') * (.8 + .4 * S([u * 60, v * 60, u * 0], 1., 8))[..., None])[b]; return C
def teeth(h, g, mouth):
    """deux arcades et la langue ; renvoie les tranches (début, fin, part de mâchoire)."""
    mx, mz, my = mouth; W = h.bone(('head', 1)); out = []; c = np.array([0, my + .045, mz])
    for up in (1, 0):
        a = np.linspace(-1.15, 1.15, 25); R = np.stack([np.sin(a) * mx * .80, -np.cos(a) * .0275], 1) * (1 if up else .95); z = (.0068, .0040, -.0022) if up else (-.0082, -.0060, -.0004); P = [np.stack([R[:, 0] * k, c[1] + R[:, 1] * k, np.full(25, mz + q)], 1) for q, k in zip(z, (.97, 1., .985))]; u = (a + 1.15) / 2.3; U = [np.stack([u, np.full(25, t)], 1) for t in ((.158, .10, .004))]
        n0 = g.n; g.grid(P, U, 'eye', W, out=np.stack([np.stack([np.sin(a), -np.cos(a), a * 0], 1)] * 3)); out.append((n0, g.n, 0. if up else 1.))
    P = []; U = []
    for i, y in enumerate(np.linspace(-.022, .012, 6)): x = np.linspace(-1, 1, 7); P.append(np.stack([x * mx * .55 * (1 - .25 * (i == 0)), np.full(7, c[1] + y), mz - .0085 + .004 * (1 - x ** 2) - .004 * (i == 0)], 1)); U.append(np.stack([x * .5 + .5, np.full(7, .18 + i * .015)], 1))
    n0 = g.n; g.grid(P, U, 'eye', W, out=[np.array([0, 0, 1.])] * 6); out.append((n0, g.n, .85)); return out
def lashes(h, g):
    """cils supérieurs : cartes courtes plantées sur le bord de la paupière (bande d'aide de MPFB)."""
    for k in 'lr':
        c = h.eye[k][0]; W = h.bone(('head', 1)); P = np.concatenate([h.V[np.nonzero(h.G.get(f'helper-{k}-eyelashes-{q}', np.zeros(1)) > 0)[0]] for q in (1, 2)]); P = P[P[:, 2] > c[2] - .001]
        if len(P) < 6: continue
        d = np.linalg.norm(P - c, axis=1); x = P[:, 0]; X = np.linspace(x.min(), x.max(), 15); root = []
        for t in X: j = np.argsort(np.abs(x - t))[:5]; root.append(P[j[np.argmin(d[j])]])
        R = np.array(root); 
        for _ in range(2): R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
        a = np.linspace(-1, 1, 15); sg = 1 if k == 'l' else -1; L = .0062 * (.55 + .45 * np.clip(1.15 - np.abs(a - .25 * sg), 0, 1)); dr = np.stack([a * .45, -np.ones(15), .10 + a * 0], 1); dr /= np.linalg.norm(dr, axis=1, keepdims=True); up = np.array([0, 0, 1.]); u = .806 + (np.arange(15) / 14) * .186; Q = [R, R + dr * L[:, None] * .55, R + dr * L[:, None] + up * L[:, None] * .38]; g.grid(Q, [np.stack([u, np.full(15, v)], 1) for v in (.99, .80, .58)], 'hair', W, out=[np.array([0, -.5, 1.])] * 3)
def brows(h, g, eye, n=24, thick=1., fem=False, seed=1):
    """sourcils en petites cartes de poils couchés, colonne 4 de la planche de cheveux."""
    r = np.random.default_rng(seed); ex, ey, ez, er = eye; W = h.bone(('head', 1)); bv = h.bvh
    for sg in (-1, 1):
        for row in (0, 1):
            for i in range(n - 7 * row):
                u = (i + r.random() * .5) / n; x = ex * .44 + u * ex * 1.28; z = ez + er * 1.36 + .0062 * np.sin(min(u, 1) * 2.4) - .0045 * u ** 2 - .0022 * (1 - u) ** 2 + (row - .5) * .0036 * (1 - .7 * u) + r.normal(0, .0004)
                q = bv.ray_cast(Vector((sg * x, ey - .06, z)), Vector((0, 1, 0)))
                if q[0] is None: continue
                p = np.array(q[0]); nn = np.array(q[1]); lean = .55 + .75 * u + r.normal(0, .10); dr = np.array([sg * np.sin(lean), .25 * u, np.cos(lean) * (1 - .9 * u * row)]); dr -= nn * (dr @ nn); dr /= np.linalg.norm(dr); L = (.0058 + r.random() * .0022) * thick * (1 - .25 * u); s = np.cross(dr, nn); w = .0017 * thick * (.85 if fem else 1)
                P = [[p + nn * .0002 - s * w, p + nn * .0002 + s * w], [p + dr * L * .5 + nn * .0007 - s * w * .9, p + dr * L * .5 + nn * .0007 + s * w * .9], [p + dr * L + nn * .0004 - s * w * .55, p + dr * L + nn * .0004 + s * w * .55]]; a = .815 + r.random() * .11; U = [[(a, .99), (a + .05, .99)], [(a, .80), (a + .05, .80)], [(a, .62), (a + .05, .62)]]; g.grid(P, U, 'hair', W, out=[nn] * 3)

# ---------- équipement modelé ----------
GR.R.update(plume=((1724, 4, 320, 272), (.32, .27)), jade=((1724, 384, 150, 112), (.05, .04)), shell=((1886, 384, 156, 112), (.05, .04)), coral=((1412, 294, 200, 72), (.06, .03)), bone=((1624, 294, 200, 72), (.06, .03)), dark=((1836, 294, 206, 72), (.06, .03)))
PLUME = dict(green=0, red=1, blue=2, pale=3)
def extra_maps(st, C, Nm, Ro, Th):
    """matières ajoutées : plumes, jade, coquille, spondyle, os, bois noir ; Th = translucidité."""
    G = GR.G; sd = st.get('seed', 0)
    def go(k, fn):
        (x, y, w, h), (Lw, Lh) = GR.R[k]; X, Y = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h); c, H, r, t = fn(X, Y, h, w); C[y:y + h, x:x + w] = c; Nm[y:y + h, x:x + w] = T.normal_from(H, w / Lw, h / Lh); Ro[y:y + h, x:x + w] = r; Th[y:y + h, x:x + w] = t
    def plume(X, Y, h, w):
        k = np.minimum((X * 4).astype(int), 3); x = (X * 4) % 1 * 2 - 1; barb = np.sin((Y * 46 - np.abs(x) * 7) * 2 * np.pi); n = band(h, w, 4, 30, sd + 5); pal = np.array([[lin('07301f'), lin('156b3c'), lin('1f6a74')], [lin('5a120c'), lin('a82c18'), lin('c8842c')], [lin('0c3350'), lin('22709a'), lin('5aa8a0')], [lin('b9a37c'), lin('efe6cf'), lin('4a3423')]], np.float32)[k]; t = np.clip(Y + n * .06, 0, 1); c = mix(pal[..., 0, :], pal[..., 1, :], sstep(.02, .5, t)); c = mix(c, pal[..., 2, :], sstep(.80, .97, t) * np.where(k == 0, .35, .8)); c = c * (.74 + .30 * barb + .22 * n)[..., None]; rach = np.exp(-(x / .07) ** 2) * (Y < .93); c = mix(c, lin('d8c39a') * .6, rach * .75); return c, .0006 * barb * (np.abs(x) > .08) + .0012 * rach, np.full((h, w), .42, np.float32), np.full((h, w), .95, np.float32)
    def stone(a, b, vein, r_):
        def f(X, Y, h, w): n = band(h, w, 2, 12, sd + 8); m = band(h, w, 8, 50, sd + 9); c = mix(lin(a) * np.ones((h, w, 1)), lin(b), np.clip(.45 + n * .3 + m * .14, 0, 1)); c = mix(c, lin(vein), np.clip(np.exp(-(np.abs(band(h, w, 2, 9, sd + 10)) / .10) ** 2) * .55, 0, 1)); return c, .00003 * m, np.full((h, w), r_, np.float32), np.full((h, w), .12, np.float32)
        return f
    def shell(X, Y, h, w): s = np.sin(Y * 34 + band(h, w, 2, 8, sd + 3) * .6); n = band(h, w, 6, 50, sd + 4); c = mix(lin('e6d6b8') * np.ones((h, w, 1)), lin('b07a54'), np.clip(s * .28 + n * .12 + .16, 0, .75)); return c, .0001 * s, np.full((h, w), .30, np.float32), np.full((h, w), .3, np.float32)
    go('plume', plume); go('jade', stone('175a40', '58b087', '0d3626', .16)); go('coral', stone('a02e1c', 'd9694a', '6d1710', .30)); go('bone', stone('b99f78', 'e9dcc0', '7a5c3c', .45)); go('dark', stone('1c120d', '3d271a', '0b0706', .38)); go('shell', shell)
def matte(st, Th):
    """étoffes fines qui laissent passer la lumière."""
    for k, t in (('front', .75), ('back', .75), ('headb', .3), ('hide', .12), ('armL', .3), ('armR', .3), ('ankle', .3), ('brief', .3), ('tie', .3)): (x, y, w, h), _ = GR.R[k]; Th[y:y + h, x:x + w] = t
    (x, y, w, h), _ = GR.R['belt']; Th[y + int(h * .612):y + int(h * .856), x:x + w] = .3
def fold_uv(o):
    """ramène les envers sur la planche, après la cuisson de l'occlusion."""
    d = o.data.uv_layers[0].data; u = np.empty(len(d) * 2, np.float32); d.foreach_get('uv', u); u = u.reshape(-1, 2); u[u[:, 0] > 1.0, 0] -= 1; d.foreach_set('uv', u.ravel())
class Rich(Body):
    def hide(s, *a, **k):
        """peau de cerf avec envers et tranche."""
        put = s.g.grid; s.g.grid = lambda P, U, mat, W, **q: (setattr(s.g, 'grid', put), s.slab(np.asarray(P) + (lambda d: d / np.linalg.norm(d, axis=2, keepdims=True) * .007)((np.asarray(P) - [0, s.cy, 0]) * [1, 1, 0]), U, W, .0045, np.stack([np.asarray(P)[..., 0], np.asarray(P)[..., 1] - s.cy, np.asarray(P)[..., 2] * 0], -1)))[0]
        try: Body.hide(s, *a, **k)
        finally: s.g.grid = put
    def slab(s, P, U, W, th, side):
        """étoffe épaisse : endroit, envers et tranche. side : direction de l'endroit."""
        P = np.asarray(P, float); U = np.asarray(U, float); n, m = P.shape[:2]; W = np.asarray(W).reshape(n, m, -1); du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0); N = np.cross(du, dv); N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9; N *= np.sign((N * side).sum()) or 1; Q = P - N * th; s._put(P, U, W.reshape(n * m, -1), out=[np.asarray(side, float)] * n if np.ndim(side) == 1 else side); s._put(Q, U + [1, 0], W.reshape(n * m, -1), out=[-np.asarray(side, float)] * n if np.ndim(side) == 1 else -side)
        e = [(i, 0) for i in range(n)] + [(n - 1, j) for j in range(1, m)] + [(i, m - 1) for i in range(n - 2, -1, -1)]; a = np.array([P[i] for i in e]); b = np.array([Q[i] for i in e]); mid = (a + b) / 2; c = P.reshape(-1, 3).mean(0); o = mid - c; ln = np.stack([a + (a - b) * .02, mid + o / (np.linalg.norm(o, axis=1, keepdims=True) + 1e-9) * th * .45, b], 1); u = np.array([U[i] for i in e]); w = np.repeat(np.array([W[i] for i in e]), 3, 0); s._put(ln, np.stack([u, u, u], 1), w, out=list(o))
    def _put(s, P, U, W, closed=False, out=None): s.g.grid(P, U, 'gear', W, closed=closed, out=out)
    def twist(s, pts, r, W, k='cord', strands=2, pitch=.03, sides=5, closed=True, scale=6., fat=.60, phase=0.):
        """corde torsadée : vrais torons enroulés."""
        P = np.asarray(pts, float); n = len(P)
        if strands == 2 and closed and np.max(r) < .007:                               # cordelette : tube, la torsade est dans la matière
            P = np.vstack([P, P[:1]]); W = np.asarray(W, np.float32); W = np.vstack([W, W[:1]]) if W.ndim == 2 else W; L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); s.cord_(P, np.max(r) * 1.08, W, k, 5, scale=min(1., .95 / L)); return
        tg = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9; q = np.vstack([P, P[:1]]) if closed else P; L = np.append(0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))); tot = L[-1]; turns = max(1, round(tot / pitch)) if closed else tot / pitch; e1 = np.zeros_like(P); v = np.cross(tg[0], [.31, .52, .79])
        for i in range(n): v = v - tg[i] * (v @ tg[i]); v /= np.linalg.norm(v); e1[i] = v
        if closed:                                                                   # torsion résiduelle répartie
            w = e1[-1] - tg[0] * (e1[-1] @ tg[0]); w /= np.linalg.norm(w); an = np.arctan2(np.cross(w, e1[0]) @ tg[0], w @ e1[0])
        else: an = 0.
        e2 = np.cross(tg, e1); a = np.arange(sides) / sides * 2 * np.pi; W = np.asarray(W, np.float32); W = np.tile(W, (n, 1)) if W.ndim == 1 else W; rr = np.broadcast_to(r, n)
        for j in range(strands):
            ph = L[:n] / tot * (turns * 2 * np.pi) + j * 2 * np.pi / strands + phase + an * L[:n] / tot; c = P + (e1 * np.cos(ph)[:, None] + e2 * np.sin(ph)[:, None]) * (rr * (1 - fat))[:, None]; G_ = []; U = []
            idx = list(range(n)) + ([0] if closed else [])
            for i in idx: G_.append(c[i] + (np.outer(np.cos(a), e1[i]) + np.outer(np.sin(a), e2[i])) * rr[i] * fat); U.append(uv(k, np.full(sides + 1, (L[min(i, n - 1)] * scale) % 1 * .9 + .05), np.arange(sides + 1) / sides))
            s._put(G_, U, np.repeat(W[idx], sides, 0), closed=True)
    def bead(s, c, r, k='jade', W=None, ax=(0, 0, 1), long=1., n=8, m=5):
        """perle : sphère ou tube."""
        ax = np.asarray(ax, float); ax /= np.linalg.norm(ax); e1 = np.cross(ax, [.3, .8, .5]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1); a = np.arange(n) / n * 2 * np.pi; P = []; U = []; rnd = (np.sum(np.asarray(c)) * 731) % 1
        for i in range(m): t = i / (m - 1) * np.pi; rr = r * max(np.sin(t), .12) ** (.55 if long > 1.3 else 1.); P.append(np.asarray(c) - ax * np.cos(t) * r * long + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * rr); U.append(uv(k, (np.arange(n + 1) / n * .45 + rnd * .5), np.full(n + 1, .1 + .8 * i / (m - 1))))
        s._put(P, U, s.h.bone(('pelvis', 1)) if W is None else W, closed=True)
    def feather(s, o, d, up, L, w, col='green', W=None, bend=.25, n=7, jag=0, wfn=None):
        """plume : lame cintrée en deux pans, pointe arrondie. o départ, d direction, up normale."""
        d = np.asarray(d, float); d /= np.linalg.norm(d); up = np.asarray(up, float); up = up - d * (up @ d); up /= np.linalg.norm(up); sd = np.cross(d, up); P = []; U = []; c = PLUME[col]; r = np.random.default_rng(int(abs(np.sum(o)) * 1e5) % 9999); tw = r.normal(0, .12)
        for i in range(n):
            t = i / (n - 1); hw = w * .5 * (np.interp(t, [0, .12, .45, .82, .95, 1], [.16, .55, 1, .92, .55, .06]) + (jag * r.normal(0, .06) if 0 < i < n - 1 else 0)); q = np.asarray(o) + d * L * (t - .12 * bend * t * t) - up * L * bend * t * t; s2 = sd * np.cos(tw * t) + up * np.sin(tw * t); P.append([q - s2 * hw + up * hw * .28, q - s2 * hw * .5 + up * hw * .06, q, q + s2 * hw * .5 + up * hw * .06, q + s2 * hw + up * hw * .28]); U.append(uv('plume', (c + .5 + np.array([-.46, -.23, 0, .23, .46])) / 4, np.full(5, .02 + .96 * t)))
        s.g.sw = lambda V, o=np.asarray(o): np.stack([np.full(len(V), abs(o[0] * 13 + o[2] * 5) % 1), np.clip(np.linalg.norm(V - o, axis=1) / L, 0, 1) ** 1.4], 1)
        W_ = wfn(np.linspace(0, 1, n)) if wfn else (s.h.bone(('pelvis', 1)) if W is None else W); s._put(P, U, np.repeat(W_, 5, 0) if np.ndim(W_) == 2 else W_, out=[up] * n); s.g.sw = None
    def loop(s, v, off, nu, wob=0., seed=0):
        """tour de ceinture à la hauteur v ; off en mètres au-delà de la surface."""
        th = np.arange(nu) / nu * 2 * np.pi; return np.array([s.belt_at(v, t, off + wob * np.sin(t * 7 + seed)) for t in th]), th
    # ----- le yugo -----
    def yoke(s, st, th_=1., slats=44, z1=.215):
        s.belt(z1=z1, nu=88, th_=th_); g = s.g; wf = s.bW
        # la surface de base reste ; dessus : lattes bombées, cordages, laçages, torsade et perles
        for i in range(slats):
            t = (i + .5) / slats * 2 * np.pi; dt = np.pi / slats * .86; r = np.random.default_rng(i + st.get('seed', 0)); lo, hi = .325 + r.random() * .012, .600 - r.random() * .012; P = []; U = []; W = []; vv = (lo, lo + .012, .40, .47, .54, hi - .012, hi); th_o = .0045 + r.random() * .0022; u0 = r.random() * .8; tk = r.normal(0, .012)
            for v in vv:
                e = 0 if v in (lo, hi) else 1; row = []
                for q, k in ((-1, .0), (-.72, .75), (0, 1.), (.72, .75), (1, .0)): row.append(s.belt_at(v, t + dt * q + tk * (v - .46), -.002 + (th_o * k + .001) * e))
                P.append(row); f = (v - lo) / (hi - lo); U.append(uv('wood', np.full(5, .02 + .96 * f * .9), u0 + np.linspace(0, .16, 5))); W += [wf(v)] * 5
            s._put(P, U, np.array(W), out=[np.array([np.sin(t), -np.cos(t), 0])] * len(vv))
        for v, r in ((.392, .0062), (.535, .0062)):
            P, _ = s.loop(v, .0095, 80, .0008, v * 9); s.twist(P, r, wf(v), 'cord', 2, .021, 3)
        P, _ = s.loop(.165, .0035, 66, .001); s.twist(P, .0055, wf(.165), 'rope', 2, .018, 3)
        P, _ = s.loop(.605, .004, 66, .0006); s.twist(P, .0048, wf(.605), 'rope', 2, .016, 3)
        P, _ = s.loop(.935, .004, 60, .0015, 2); s.twist(P, .0155, wf(.935), 'headb', 3, .085, 6, scale=2.2, fat=.58)
        P, _ = s.loop(.992, -.008, 46, .001, 4); s.twist(P, .0125, wf(.99), 'tie', 2, .06, 5, scale=1.6, fat=.6)     # bourrelet intérieur, contre le dos
        # ligatures du boudin de coton et du boudin de cuir
        for i in range(22):
            t = (i + .5) / 22 * 2 * np.pi
            if min(t, 2 * np.pi - t) < .16 or abs(t - np.pi) < .2: continue
            for o in (-.008, .008): s.cord([s.belt_at(v, t + o, .0035 if 0 < j < 4 else -.004) for j, v in enumerate(np.linspace(.625, .845, 5))], .0030, np.array([wf(v) for v in np.linspace(.625, .845, 5)]), 'cord', 4, scale=4)
        for i in range(18):
            t = (i + .3) / 18 * 2 * np.pi; s.cord([s.belt_at(v, t + .10 * (v - .16), .0032 if 0 < j < 4 else -.004) for j, v in enumerate(np.linspace(.03, .30, 5))], .0036, np.array([wf(v) for v in np.linspace(.03, .30, 5)]), 'rope', 4, scale=3)
    def beads(s, v, off, n, r, kinds, t0=0., t1=2 * np.pi, every=1):
        for i in range(n):
            t = t0 + (t1 - t0) * (i + .5) / n; k = kinds[i % len(kinds)]; c = s.belt_at(v, t % (2 * np.pi), off); d = np.array([np.cos(t), np.sin(t), 0]); s.bead(c, r * (1.25 if k == 'coral' else 1), k, s.bW(v), d, 1.0 if k != 'jade' else 1.25, 6, 4)
    def tinklers(s, n=30, L=.030, gap=.55, k='shell', v=.03):
        """coquilles pendues sous la ceinture."""
        for i in range(n):
            t = gap + (2 * np.pi - 2 * gap) * (i + .5) / n
            if abs(t - np.pi) < .32: continue
            o = s.belt_at(v, t, .004); nrm = np.array([np.sin(t), -np.cos(t), 0]); a = np.arange(5) / 5 * 2 * np.pi; tn = np.array([np.cos(t), np.sin(t), 0]); P = []; U = []; j = np.random.default_rng(i); L_ = L * (.85 + .3 * j.random()); W = s.h.near(o[None])[0]; W = .5 * W + .5 * s.h.bone(('pelvis', 1))
            for x, r in ((-.2, .0012), (.10, .0044), (.45, .0066), (.8, .0058), (1., .0030)): P.append(o + [0, 0, -L_ * x - .004] + nrm * .003 * x + (np.outer(np.cos(a), nrm) + np.outer(np.sin(a), tn)) * r); U.append(uv(k, np.arange(6) / 6 * .9 + .05, np.full(6, .05 + .85 * max(x, 0))))
            s._put(P, U, W, closed=True)
    def cloth(s, k, back, L, w, nu=11, nv=18, off=.04, seed=0, ch=None, fringe=.030, k2=None):
        """pan du pagne porté par la chaîne loin_* : plis, ourlets, franges nouées."""
        h = s.h; zt = s.zp + (.0 if back else .025); P = []; U = []; W = []; prev = None; ph = seed * 1.7
        for i in range(nv):
            v = i / (nv - 1); z = zt - L * v; x = np.linspace(-.5, .5, nu) * w * (.84 + .16 * v + .03 * np.sin(v * 5 + ph)); ths = np.arctan2(x, .12); ths = np.pi - ths if back else ths; zc = max(z, s.zp - .30); y = np.abs(np.array([s.rad(zc, [t], .014)[0] * np.cos(t) for t in ths])); f = (.0015 + .0095 * v ** .8); y = y * .4 + y.max() * .6 + off + .006 * v + f * np.sin(x / w * 15 + ph + v * 1.1) + f * .5 * np.sin(x / w * 27 - v * 2.3 + ph)
            if prev is not None: y = np.maximum(y, prev - .007)
            prev = y; P.append(np.stack([x + .004 * v * np.sin(v * 9 + ph), s.cy + (y if back else -y), z - .010 * v * np.cos(x / w * 7 + ph) * .7], 1)); U.append(uv(k, np.linspace(.004, .996, nu), np.full(nu, 1 - v * .992 - .004)))
        P = np.array(P); t = np.linspace(-.06, 1, nv); w1 = along(h, ch, 3, np.clip(t, 0, 1), 'pelvis'); w1[t <= 0] = h.bone(('pelvis', 1)); W = np.repeat(w1, nu, 0); sg = 1 if back else -1; s.slab(P, U, W, .0032, np.array([0., sg, 0])) if fringe else s._put(P, U, W, out=[np.array([0, sg, 0])] * nv)
        if not fringe: return P, w1
        E_ = P[-1]; r = np.random.default_rng(int(seed * 10) + 3); n = int(w / .0062)
        for i in range(n):                                                            # franges
            x = (i + .5) / n * (nu - 1); j = min(int(x), nu - 2); o = E_[j] + (E_[j + 1] - E_[j]) * (x - j); s.g.sw = lambda V, o=o: np.stack([np.full(len(V), o[0] * 7 % 1), np.clip((o[2] - V[:, 2]) / fringe, 0, 1)], 1); L_ = fringe * (.85 + .3 * r.random()); dx = r.normal(0, .0016); q = np.array([o + [0, 0, .002], o + [dx, sg * .0012, -L_ * .5], o + [dx * 2.2, sg * r.normal(0, .002), -L_]]); hw = .0019; s._put(np.stack([q - [hw, 0, 0], q + [hw, 0, 0]], 1), [uv('cord', np.array([.1 + .06 * m, .1 + .06 * m]), np.array([.1, .9])) for m in range(3)], np.repeat(along(h, ch, 3, np.array([1., 1, 1]), 'pelvis'), 2, 0), out=[np.array([0, sg, 0])] * 3)
        s.g.sw = None
        for c in (0, nu - 1): s.cord([p + [0, sg * .001, 0] for p in P[::2, c]], .0024, w1[::2], 'cord', 4, scale=3)
        return P, w1
    def rosette(s, c, n, R, W, kinds=('jade', 'coral', 'shell'), beads=10):
        """disque cousu : bois sombre, couronne de perles, bouton de jade."""
        n = np.asarray(n, float); n /= np.linalg.norm(n); e1 = np.cross(n, [0, 0, 1.]); e1 /= np.linalg.norm(e1); e2 = np.cross(n, e1); a = np.arange(16) / 16 * 2 * np.pi; P = []; U = []
        for z, r in ((-.004, .9), (.003, 1.), (.0055, .95), (.005, .62), (.003, .56), (.003, .02)): P.append(c + n * z + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * R * r); U.append(uv('dark', .5 + np.append(np.cos(a), 1) * .45 * r, .5 + np.append(np.sin(a), 0) * .45 * r))
        s._put(P, U, W, closed=True)
        for i in range(beads): t = i / beads * 2 * np.pi; s.bead(c + n * .0065 + (e1 * np.cos(t) + e2 * np.sin(t)) * R * .78, R * .15, kinds[i % 2], W, n, .8, 6, 4)
        P = []; U = []
        for z, r in ((.002, .55), (.0075, .52), (.0115, .40), (.0125, .16), (.0120, .02)): P.append(c + n * z + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * R * r); U.append(uv('jade', .5 + np.append(np.cos(a), 1) * .45 * r, .5 + np.append(np.sin(a), 0) * .45 * r))
        s._put(P, U, W, closed=True)
    # ----- genouillère, bandes, colliers -----
    def knee_rich(s, k, plumes=None, seed=0):
        h = s.h; J = h.J; a, b = J[f'thigh_{k}'], J[f'foot_{k}']; m = np.linalg.norm(J[f'calf_{k}'] - a) / np.linalg.norm(b - a); ts = m + np.array([-.120, -.115, -.100, -.080, -.060, -.045, -.030, -.012, .004, .020, .036, .052, .068, .084, .104, .118, .123]); n = len(ts)
        def push(th, v):
            f = np.exp(-(np.minimum(th, 2 * np.pi - th) / 1.0) ** 2); i = v * (n - 1); q = .0055 * np.abs(np.sin(np.pi * (v * 5.0))) ** .5 * np.abs(np.cos(th * 5)) ** .3 * (.35 + .65 * f); return (.020 * f * np.sin(np.pi * np.clip(v, .02, .98)) ** .5 + q) * (0 if v in (0., 1.) else 1)
        s.ring((f'thigh_{k}', f'calf_{k}'), a, b, ts, [-.001] + [.0055] * (n - 2) + [-.001], 'knee', 30, push=push)
        for t, r in ((m - .104, .0052), (m - .092, .0042), (m + .094, .0042), (m + .106, .0052)): s.band(f'thigh_{k}' if t < m else f'calf_{k}', (f'thigh_{k}', f'calf_{k}'), a, b, t, .0095, r, 'rope')
        d = (b - a) / np.linalg.norm(b - a); L = np.linalg.norm(b - a); q = lambda t, y: a + d * L * t + np.array([0, y, 0])
        for t, sgn in ((m - .098, 1), (m + .100, 1)):                                 # noeud et bouts derrière
            hit = h.bvh.ray_cast(Vector(q(t, .25)), Vector((0, -1, 0)))[0]
            if hit is None: continue
            p = np.array(hit) + [0, .012, 0]; w = h.near(p[None])[0]; s.cord([p + [.013 * np.cos(x), .003 * np.sin(2 * x), .008 * np.sin(x)] for x in np.linspace(0, 2 * np.pi, 9)], .0036, w, 'rope', 5)
            for e in (-1, 1): s.cord([p, p + [e * .006, .006, -.014], p + [e * .010, .004, -.045 - .008 * e]], [.0034, .0032, .0040], w, 'rope', 5)
        if plumes:
            for i in range(9): an = (i - 4) * .22; t = m + .098; c = q(t, 0); hit = h.bvh.ray_cast(Vector(c + np.array([np.sin(an) * .2, -np.cos(an) * .2, 0])), Vector((-np.sin(an), np.cos(an), 0)))[0]; nrm = np.array([np.sin(an), -np.cos(an), 0]); p = np.array(hit) + nrm * .012; s.feather(p, [np.sin(an) * .15, -.10, -1], nrm, .062 + .012 * (i % 2), .017, plumes, h.near(p[None])[0], .10, 5)
    def band(s, key, bones, a, b, t, off, r, k='cord', nu=34, pitch=.017, strands=2):
        """cordelette torsadée autour d'un membre."""
        h = s.h; a = J_(h, a); b = J_(h, b); d = b - a; L = np.linalg.norm(d); d = d / L; e1 = np.array([0, -1., 0]); e1 -= d * (e1 @ d); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); V = h.V[:NB][h.w(*bones) > .4]; q = V - a; q = q[np.abs(q @ d - t * L) < .010]; c = q.mean(0); c2 = np.array([c @ e1, c @ e2]); th = np.arange(nu) / nu * 2 * np.pi; R_ = hull_r(np.stack([q @ e1 - c2[0], q @ e2 - c2[1]], 1), th) + off; P = a + d * t * L + np.outer(c2[0] + np.cos(th) * R_, e1) + np.outer(c2[1] + np.sin(th) * R_, e2); s.twist(P, r, h.near(P), k, strands, pitch, 3); return P, h.near(P)
    def wrap(s, k, t0, t1, key=None, turns=7, jade=0):
        """bandes de coton enroulées, chaque tour recouvre le précédent."""
        n = turns * 2 + 1; t = np.linspace(t0, t1, n); v = np.linspace(0, 1, n); off = [.0032 + .0036 * ((x * turns) % 1) for x in v]; off[-1] = .0034; bn = (f'lowerarm_{k}', f'hand_{k}'); s.ring(bn, bn[0], bn[1], [t0 - .006, *t, t1 + .006], [-.0015, *off, -.0015], key or f'arm{k.upper()}', 26, push=lambda th, q: .0011 * np.sin(th * 2 + q * 44) if 0 < q < 1 else 0)
        for q in (t0 + .02, t1 - .02): s.band(None, bn, bn[0], bn[1], q, .0085, .0026, 'cord', 28, .012)
        if jade:
            P, W = s.band(None, bn, bn[0], bn[1], t1 + .025, .0045, .0012, 'cord', 28, .012)
            for i in range(0, 28, 2): s.bead(P[i], .0052, ('jade', 'jade', 'coral')[(i // 2) % 3], W[i], P[(i + 1) % 28] - P[i - 1], 1.2, 6, 4)
    def necklace(s, drop=.10, r=.0065, n=44, kinds=('jade',), wide=.072, pend=None, back=.02, simple=0):
        """collier de perles posé sur la peau."""
        h = s.h; J = h.J; c = np.array([0, J['neck_01'][1] + .004, J['clavicle_l'][2]]); a = np.linspace(0, 2 * np.pi, 240, endpoint=False); f = .5 + .5 * np.cos(a); P = np.stack([np.sin(a) * wide, c[1] - np.cos(a) * .085, c[2] + .034 - drop * f ** 1.8 - back * (1 - f)], 1)
        snap = lambda P: np.array([np.array(h.bvh.find_nearest(Vector(p))[0]) for p in P])
        for _ in range(4): P = snap(P); P = sum(w * np.roll(P, k, 0) for k, w in ((-3, .1), (-2, .2), (0, .4), (2, .2), (3, .1)))
        for _ in range(9): P = sum(w * np.roll(P, k, 0) for k, w in ((-4, .25), (0, .5), (4, .25)))
        q = np.vstack([P, P[:1]]); L = np.append(0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))); t = np.arange(n) / n * L[-1]; P = np.stack([np.interp(t, L, q[:, j]) for j in range(3)], 1); N_ = []
        for i, p in enumerate(P): e = h.bvh.find_nearest(Vector(p)); nn = np.array(e[1]); sd = (p - np.array(e[0])) @ nn; P[i] = p + nn * max(0., r * .8 - sd); N_.append(nn)
        W = h.near(P)
        if simple:      # version légère : cordon à facettes, une couleur par perle
            a = np.arange(4) / 4 * 2 * np.pi + .785; R_ = []
            for i in range(n): tg = P[(i + 1) % n] - P[i - 1]; tg /= np.linalg.norm(tg); e1 = N_[i] - tg * (N_[i] @ tg); e1 /= np.linalg.norm(e1); R_.append(P[i] + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), np.cross(tg, e1))) * r * 1.5)
            for i in range(n): j = (i + 1) % n; x = np.linspace(.3, .7, 5); s.g.grid([R_[i], R_[j]], [uv(kinds[i % len(kinds)], x, np.full(5, y)) for y in (.3, .7)], 'gear', np.repeat(np.stack([W[i], W[j]]), 4, 0), closed=True)
            return
        for i in range(n): tg = P[(i + 1) % n] - P[i - 1]; g1 = np.linalg.norm(P[(i + 1) % n] - P[i]); s.bead(P[i], r * (1 + .35 * (.5 + .5 * np.cos(i / n * 2 * np.pi)) ** 3), kinds[i % len(kinds)], W[i], tg, min(1.5, g1 / r / 1.9), *((11, 7) if np.cos(i / n * 2 * np.pi) > .45 else (7, 4)))
        if pend: s.rosette(P[0] + [0, -.006, -.018], N_[0] + np.array([0, -.4, .1]), pend, W[0])
    def flares(s, r=.0175, mat='jade', core='coral', tube=True):
        """ornements d'oreilles : collerette évasée, bouton, tube et pendant."""
        h = s.h; ea = h.V[:NB][h.G['ears'][:NB] > .5]; W = h.bone(('head', 1)); a = np.arange(26) / 26 * 2 * np.pi
        for sg in (1, -1):
            e = ea[ea[:, 0] * sg > 0]; lo = e[e[:, 2] < e[:, 2].min() + .010]; c = lo.mean(0) + [sg * .004, -.002, .001]; ax = np.array([sg * .90, -.42, -.05]); ax /= np.linalg.norm(ax); e1 = np.array([0, 0, 1.]); e1 -= ax * (e1 @ ax); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
            for k, prof in ((mat, ((-.012, .30), (.0, .38), (.0035, .72), (.0060, .98), (.0082, 1.), (.0088, .93), (.0070, .70), (.0048, .45), (.0040, .36))), (core, ((.0035, .40), (.0080, .36), (.0105, .26), (.0112, .12), (.0113, .01)))):
                P = []; U = []
                for x, q in prof: P.append(c + ax * x + (np.outer(np.cos(a), e1) + np.outer(np.sin(a), e2)) * r * q); aa = np.append(a, 0); U.append(uv(k, .5 + np.cos(aa) * .47 * q, .5 + np.sin(aa) * .47 * q))
                s._put(P, U, W, closed=True)
            for i in range(10): t = i / 10 * 2 * np.pi; s.bead(c + ax * .0088 + (e1 * np.cos(t) + e2 * np.sin(t)) * r * .82, .0013, 'shell', W, ax, 1, 5, 3)
            if tube: q = c + ax * .004 - e1 * r * .95; s.bead(q - [0, 0, .010], .0036, core, W, (0, 0, 1), 2.4, 11, 8); s.bead(q - [0, 0, .0215], .0044, mat, W, (0, 0, 1), 1, 11, 8)
def J_(h, a): return h.J[a] if isinstance(a, str) else a

# ---------- cheveux ----------
def hair_maps(N=1024, tone='100b08', grey=0., seed=0, deep=False):
    """bas : nappe peignée opaque, lisière effilochée ; haut : 4 colonnes de mèches poil par poil + 1 de cils."""
    h = N // 2; r = np.random.default_rng(seed + 5); H = np.zeros((N, N), np.float32); al = np.ones((N, N), np.float32); V_ = (np.arange(N) + .5) / N; Tn = np.zeros((N, N), np.float32); x = np.arange(N)
    fine = band(h, N, 90, 420, seed, (1, 44)); mid = band(h, N, 14, 70, seed + 1, (1, 16)); big = band(h, N, 3, 14, seed + 2, (1, 7)); H[:h] = fine * .5 + mid * .7 + big * .35; Tn[:h] = band(h, N, 60, 300, seed + 3, (1, 60)); st = band(h, N, 110, 340, seed + 7, (1, 70)) * .30 + .5; al[:h] = (st < sstep(.0, .085, V_[:h])[:, None] * 1.5 - .12)
    up = np.zeros((h, N), np.float32); hh = np.full((h, N), -1.5, np.float32); tt = np.zeros((h, N), np.float32); t = 1 - (np.arange(h) + .5) / h; w5 = N / 5
    for c in range(5):
        for i in range(74 if c < 4 else 34):
            x0 = (c + .5) * w5 + r.normal(0, .19 if c < 3 else .24) * w5; x0 = np.clip(x0, (c + .07) * w5, (c + .93) * w5); L = r.uniform(.62, 1.) if c < 3 else r.uniform(.90, .98) if c == 3 else r.uniform(.45, .95); cv = r.normal(0, .06) * w5; fq = r.uniform(1, 3); ph = r.uniform(0, 6); xs = x0 + cv * (np.sin(t * fq + ph) - np.sin(ph)) + ((c + .5) * w5 - x0) * .55 * sstep(.35, 1.1, t) * (c < 3); wd = (r.uniform(1.0, 2.6) if c < 4 else 1.5) * N / 1024 * np.clip((L - t) / .16, 0, 1) ** .6 * (1 if c < 4 else np.clip(1.6 - t * 1.4, .3, 1.3)); lv = r.uniform(-.8, 1.4); tn = r.normal()
            if deep and c < 3: wd = wd * np.clip((t - r.uniform(0, .13)) / .05, 0, 1) * (1., .92, .80)[c]                     # racines décalées : pas de bord droit
            for y in range(h):
                if wd[y] <= .25: continue
                a, b = int(xs[y] - wd[y] - 1), int(xs[y] + wd[y] + 2); a = max(a, int(c * w5) + 1); b = min(b, int((c + 1) * w5) - 1)
                if b <= a: continue
                q = 1 - np.abs(x[a:b] - xs[y]) / wd[y]; cov = np.clip(q * wd[y] + .35, 0, 1); z = lv + np.clip(q, 0, 1) * .8; m = (cov > .3) & (z > hh[y, a:b]); up[y, a:b] = np.maximum(up[y, a:b], cov); hh[y, a:b][m] = z[m]; tt[y, a:b][m] = tn
    al[h:] = up; H[h:] = np.where(up > .1, hh, 0); Tn[h:] = tt
    base = lin(tone); C = base * (1 + .46 * np.clip(H, -1.7, 2.6))[..., None]; C = mix(C, lin('3a2216'), np.clip(Tn * .28 - .12, 0, .5)); 
    if grey: C = mix(C, lin('a29b90') * (1 + .12 * H)[..., None], np.clip(Tn * .55 + .35, 0, 1) * grey)
    ao = np.ones((N, N), np.float32)
    if deep:                                                                        # du fond vers la surface : trois colonnes, trois profondeurs
        ao[:h] = .42; C[:h] *= .45
        for c, (kc, ka) in enumerate(((.80, .64), (.94, .86), (1.10, 1.))): a, b = int(c * w5), int((c + 1) * w5); root = (.60 + .40 * sstep(.02, .30, t))[:, None]; C[h:, a:b] *= kc * root[..., None] * np.array([1., 1. - .03 * c, 1. - .07 * c]); ao[h:, a:b] = ka * root
        C[h:, :int(3 * w5)] *= (1 + .09 * np.clip(tt[:, :int(3 * w5)], -1.5, 2))[..., None]
    C = np.clip(C, .0025, 1); al = np.clip(al, 0, 1); nm = T.normal_from(H * .00020, 1900, 220); O = np.stack([np.clip((.82 + H * .16) * ao, .16, 1), np.clip(.52 - H * .05, .36, .7), H * 0], -1); return C, nm, O, al
class Mane(Hair):
    nape = ('neck_01',)
    """chevelure en mèches fines posées sur une calotte peignée."""
    def cap2(s, nu=84, nv=12, back=.030):
        """calotte dont le bord reste sous les racines : la lisière est faite poil par poil."""
        P = np.zeros((nv, nu, 3)); U = np.zeros((nv, nu + 1, 2)); xs = np.linspace(0, 1, nv) ** .9
        for i, x in enumerate(xs):
            for j in range(nu + 1):
                p = j / nu * 2 * np.pi; U[i, j] = (j / nu, .5 - .492 * x)
                if j < nu: t = .06 + (s.tmax(p) - .06 - back) * x; P[i, j] = s.hit(p, t) + s.dir(p, t) * (s.lift(p, x) if x < .999 else .0002)
        s.g.grid(P, U, 'hair', s.hw, closed=True, flip=False)
    def comb(s, n=120, wd=.017, rise=.0035, seg=8, back=1., x0=.02, layers=2):
        for l in range(layers):
            for i in range(n):
                p = (i + s.rg.random() * .9) / n * 2 * np.pi; x1 = (.965 if l == 0 else .55 + .38 * s.rg.random()); xs = np.linspace(x1, x0, seg); dp = (s.rg.random() - .5) * .20; q = []; nr = []; hh = rise * (.35 + s.rg.random() * .9) * (1 + .5 * l); w0 = s.rg.random() * 6
                for x in xs: pp = p + dp * (x - .5) + .012 * np.sin(x * 7 + w0); t = .05 + (s.tmax(pp) - .05) * x; d = s.dir(pp, t); q.append(s.hit(pp, t) + d * (s.lift(pp, x) + .0012 + .0008 * l + hh * np.sin(np.pi * np.clip((x1 - x) / (x1 - x0), 0, 1)) ** .8)); nr.append(d)
                s.ribbon(q, nr, wd * (.7 + s.rg.random() * .6) * np.clip(np.sin(max(s.tmax(p) * .6, .6)), .5, 1), int(s.rg.integers(0, 3)), v0=.515, v1=.995)
    def layers(s, n=(64, 60, 84), wd=(.016, .0115, .0068), seg=(7, 7, 6), rise=.0072):
        """trois étages de mèches : fond sombre, corps, dessus clairsemé. L'oeil voit entre elles."""
        for l in range(3):
            for i in range(n[l]):
                p = (i + s.rg.random()) / n[l] * 2 * np.pi; nape = sstep(1.55, 1.9, s.tmax(p)); x1 = (.97, .96, .92)[l] - (0, .10, .62)[l] * s.rg.random() ** 1.6 - .05 * nape; x0 = .02 if l < 2 else .02 + .30 * s.rg.random() ** 2; xs = np.linspace(x1, x0, seg[l]); dp = s.rg.normal(0, .05); q = []; nr = []; clump = .5 + .5 * np.sin(p * 9 + 2 * np.sin(p * 4)); sink = (0, .0012, .0030)[l]; hh = (.0002, .0014, .0026)[l] + sink + rise * (0, .35, .75)[l] * s.rg.random() * clump * (1 - .7 * nape); w0 = s.rg.random() * 6
                for x in xs: pp = p + dp * (x - .5) + .014 * np.sin(x * 6 + w0); t = .05 + (s.tmax(pp) - .05) * x; d = s.dir(pp, t); q.append(s.hit(pp, t) + d * (s.lift(pp, x) + .0008 - sink + hh * np.sin(np.pi * np.clip((x1 - x) / (x1 - x0), 0, 1)) ** .7)); nr.append(d)
                s.ribbon(q, nr, np.interp(np.linspace(0, 1, seg[l]), [0, .3, .8, 1], [(.8, .45, .12)[l] * (1 - .80 * nape), 1 - .25 * nape, 1, .6]) * wd[l] * s.rg.uniform(.75, 1.3) * np.clip(np.sin(max(s.tmax(p) * .6, .6)), .5, 1), l, v0=.515, v1=.995, roll=(0, .30, .42)[l] * (1 - .75 * nape) * s.rg.normal() * np.sin(np.linspace(.35, 2.9, seg[l])))      # mèches vrillées : chacune prend la lumière à sa façon
    def wisps(s, n=26, L=.035):
        """cheveux fous autour de la lisière et du sommet."""
        for i in range(n):
            p = s.rg.random() * 2 * np.pi; x = .55 + .42 * s.rg.random(); t = .05 + (s.tmax(p) - .05) * x; d = s.dir(p, t); o = s.hit(p, t) + d * .004; v = -(s.dir(p, t + .1) - d); v /= np.linalg.norm(v); v = v + d * (.06 + .16 * s.rg.random()) + s.rg.normal(0, .16, 3); v /= np.linalg.norm(v); l = L * (.6 + .8 * s.rg.random()); q = [o, o + v * l * .4, o + v * l * .75 + [0, 0, -.003], o + v * l + [0, .002, -.010]]; s.g.sw = lambda V, o=o: np.stack([np.full(len(V), .3), np.clip(np.linalg.norm(V - o, axis=1) / l, 0, 1) * .5], 1); s.ribbon(q, [d] * 4, .0034, int(s.rg.integers(0, 3)), v0=.80, v1=.51)
    def edge(s, n=130, L=.20):
        """lisière : poils courts plantés dans la peau, couchés vers l'attache."""
        s.g.sw = None
        for i in range(n):
            p = (i + s.rg.random()) / n * 2 * np.pi; x1 = .995 + s.rg.random() * .022; q = []; nr = []; dp = s.rg.normal(0, .035)
            for j, x in enumerate(np.linspace(x1, x1 - L * (.6 + .6 * s.rg.random()), 4)): pp = p + dp * j / 3; t = .05 + (s.tmax(pp) - .05) * x; d = s.dir(pp, t); q.append(s.hit(pp, t) + d * (.0004 + (s.lift(pp, min(x, 1)) + .0016) * min(1, j / 2))); nr.append(d)
            s.ribbon(q, nr, .011, int(s.rg.integers(0, 3)), v0=.57, v1=.98)
    def tail(s, path, r=.03, cards=70, spread=1.0, flat=.8, core=True, n0=4, ch='hair', wild=.5, start=.0, deep=False):
        """longue queue portée par la chaîne hair_1..4 : coeur sombre, couches de mèches, pointes ouvertes."""
        path = np.asarray(path, float); n = len(path); t = np.linspace(0, 1, n); W = along(s.h, ch, n0, t, 'head'); tg = np.gradient(path, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); e1 = np.array([1., 0, 0]); prof = lambda x: np.interp(x, [0, .10, .35, .70, 1], [.50, .82, 1., .90, .55])
        if core: rad = r * (.60 if deep else .80) * prof(t); rad[-max(2, n // 5):] *= np.linspace(.8, .02, max(2, n // 5)); s.tube(path, rad, flat, 12, W, bump=.07)
        for i in range(cards):
            a = s.rg.random() * 2 * np.pi; lay = s.rg.random(); x0 = 0 if i < cards * .55 else s.rg.random() * .45; x1 = min(1.0, x0 + .55 + s.rg.random() * .5); m = 9; xs = np.linspace(x0, x1, m); q = []; nr = []; ph = s.rg.random(3) * 6; k = .56 + .62 * lay if deep else .80 + .32 * lay
            for x in xs: c = np.array([np.interp(x, t, path[:, j]) for j in range(3)]); g1 = np.array([np.interp(x, t, tg[:, j]) for j in range(3)]); e2 = np.cross(g1, e1); aa = a + .5 * np.sin(x * 3 + ph[0]) * wild; u = e1 * np.cos(aa) + e2 * np.sin(aa) * flat; q.append(c + u * (r * prof(x) * k * (1 + spread * .55 * max(x - .55, 0)) + .0015) + e1 * .006 * np.sin(x * 6 + ph[1]) * x * wild); nr.append(u)
            zz0, zz1 = path[0][2], path[-1][2]; s.g.sw = lambda V, z0=zz0, z1=zz1, f=ph[2] / 6: np.stack([np.full(len(V), f), np.clip((z0 - V[:, 2]) / (z0 - z1 + 1e-6), 0, 1) ** 2 * .7], 1)
            if x1 >= .999: q[-1] = q[-1] + tg[-1] * .02 * s.rg.random()
            s.ribbon(q, nr, r * ((.62, .48, .26)[min(int(lay * 3), 2)] * s.rg.uniform(.8, 1.25) if deep else .62 + .5 * s.rg.random()), min(int(lay * 3), 2) if deep else int(s.rg.integers(0, 3)), W=np.array([along(s.h, ch, n0, x, 'head')[0] for x in xs])); s.g.sw = None
def fall(o, d, L, n=17, stiff=.80, back=.10, down=1.):
    """trajet d'une queue : part dans l'axe d'attache puis retombe."""
    p = [np.array(o, float)]; v = np.array(d, float); v /= np.linalg.norm(v)
    for i in range(1, n): v = v * stiff + np.array([0, back, -down]) * (1 - stiff); v /= np.linalg.norm(v); p.append(p[-1] + v * L / (n - 1))
    return np.array(p)
