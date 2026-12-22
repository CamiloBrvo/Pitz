"""Outils de la végétation : troncs balayés, cartes de feuilles bombées, occlusion par épaisseur de feuillage, écriture GLB.
Repère de travail : X est, Y nord, Z haut ; converti en Y haut à l'écriture. Couleur de sommet = teinte x occlusion ; alpha = souplesse au vent."""
import numpy as np, math, os, sys, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
from veg_tex import SLOTS, N as TEX, TMP
UP = np.array([0, 0, 1.]); V = lambda *a: np.array(a, float); tau = 2 * math.pi
def unit(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def polar(a, r=1., z=0.): return V(math.cos(a) * r, math.sin(a) * r, z)
CEIBA, WOOD, PINE, PALM = range(4)

class Buf:
    """soupe indexée, un tampon par matière : bark ou leaf"""
    def __init__(s): s.d = {}
    def add(s, mat, P, F, UV, NN, C, W):
        b = s.d.setdefault(mat, dict(P=[], F=[], UV=[], N=[], C=[], W=[], n=0)); m = len(P); C = np.broadcast_to(np.asarray(C, float), (m, 3)); W = np.broadcast_to(np.asarray(W, float), (m,))
        b['P'].append(np.asarray(P, float)); b['F'].append(np.asarray(F, int).reshape(-1, 3) + b['n']); b['UV'].append(np.asarray(UV, float)); b['N'].append(unit(np.asarray(NN, float))); b['C'].append(C); b['W'].append(W); b['n'] += m
    def done(s): return {k: {q: np.concatenate(b[q]) for q in ('P', 'F', 'UV', 'N', 'C', 'W')} for k, b in s.d.items()}
def tris(o): return sum(len(b['F']) for b in o.values())
def join(items):
    """réunit des (modèle, matrice 3x3, décalage) : bosquets"""
    out = Buf()
    for o, R, t in items:
        for k, b in o.items(): out.add(k, b['P'] @ R.T + t, b['F'], b['UV'], b['N'] @ R.T, b['C'], b['W'])
    return out.done()

def smooth(P, R, n):
    """Catmull-Rom : n points par tronçon"""
    P = np.array(P, float); R = np.array(R, float); E = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); X, W = [], []
    for i in range(1, len(E) - 2):
        t = np.arange(n)[:, None] / n; a, b, c, d = E[i - 1:i + 3]; X.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)); W.append(R[i - 1] + (R[i] - R[i - 1]) * t[:, 0])
    return np.vstack(X + [P[-1:]]), np.concatenate(W + [R[-1:]])
def tube(buf, P, R, kind=WOOD, sides=8, rep=1, wind=(0, 0), tint=(1, 1, 1), shape=None, v0=0., tile=None):
    """tronc ou branche ; shape(z, angle) -> facteur de rayon (contreforts)"""
    P, R = np.asarray(P, float), np.asarray(R, float); n = len(P); T = unit(np.vstack([P[1:2] - P[:1], P[2:] - P[:-2], P[-1:] - P[-2:-1]])); ref = V(1, 0, 0) if abs(T[0][0]) < .8 else V(0, 1, 0); A = [unit(np.cross(T[0], ref))]
    for i in range(1, n): A.append(unit(A[-1] - T[i] * (A[-1] @ T[i])))
    A = np.array(A); B = np.cross(T, A); sides = max(3, round(sides / rep) * rep); th = np.concatenate([np.arange(sides // rep + 1) + k * (sides // rep) for k in range(rep)]) / sides * tau; u = np.concatenate([np.linspace(0, 1, sides // rep + 1)] * rep); m = len(th)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); w = tile or tau * max(R[0] * .5 + R.mean() * .5, .02) / rep; r = R[:, None] * np.ones(m)
    if shape: r = r * np.array([[shape(p[2], t) for t in th] for p in P])
    X = P[:, None] + (A[:, None] * np.cos(th)[None, :, None] + B[:, None] * np.sin(th)[None, :, None]) * r[..., None]; du = np.roll(X[:, :-1], -1, 1) - np.roll(X[:, :-1], 1, 1) if rep == 1 else None
    if shape:                                                                      # normales par différences sur le maillage réel
        th2 = np.arange(sides) / sides * tau; rr = R[:, None] * np.array([[shape(p[2], t) for t in th2] for p in P]); Q = P[:, None] + (A[:, None] * np.cos(th2)[None, :, None] + B[:, None] * np.sin(th2)[None, :, None]) * rr[..., None]
        nn = unit(np.cross(np.roll(Q, -1, 1) - np.roll(Q, 1, 1), np.gradient(Q, axis=0))); NN = nn[:, np.round(th / tau * sides).astype(int) % sides]
    else: NN = A[:, None] * np.cos(th)[None, :, None] + B[:, None] * np.sin(th)[None, :, None]
    if shape: f_ = r / R[:, None]; tint = np.repeat((.42 + .58 * np.clip((f_ / f_.max(1, keepdims=True) - .3) / .6, 0, 1)).reshape(-1, 1), 3, 1) * np.asarray(tint)      # creux entre les contreforts
    F = []
    for i in range(n - 1):
        for j in range(m - 1):
            if rep > 1 and (j + 1) % (sides // rep + 1) == 0: continue
            a = i * m + j; F += [(a, a + 1, a + m + 1), (a, a + m + 1, a + m)]
    e = .012; UV = np.stack([np.broadcast_to((kind + e + u * (1 - 2 * e)) / 4, (n, m)), np.broadcast_to((v0 + s / (2 * w))[:, None], (n, m))], -1); W = np.broadcast_to((wind[0] + (wind[1] - wind[0]) * s / s[-1])[:, None], (n, m))
    buf.add('bark', X.reshape(-1, 3), F, UV.reshape(-1, 2), NN.reshape(-1, 3), tint, W.ravel())

def slot(name, e=3):
    x0, y0, x1, y1 = SLOTS[name]; return (x0 + e) / TEX, (y0 + e) / TEX, (x1 - e) / TEX, (y1 - e) / TEX
def card(buf, name, o, d, side, L, W, nrm, tint=(1, 1, 1), nu=1, nv=2, bend=0., cup=0., wind=(0, 1), taper=None, v=(0, 1), flip=False, droop=None):
    """carte partant de o vers d (axe v), largeur W selon side. bend : flèche vers -normale au bout ; cup : bords relevés. nrm(P) -> normales"""
    d = unit(d); side = unit(side - d * (side @ d)); f = np.cross(side, d); u0, v0, u1, v1 = slot(name); a = np.linspace(-1, 1, nu + 1); t = np.linspace(v[0], v[1], nv + 1); T, A = np.meshgrid(t, a, indexing='ij'); k = (T - v[0]) / (v[1] - v[0])
    P = o + d * (k * L)[..., None] + side * (A * W / 2 * (1 if taper is None else taper(k)))[..., None] - f * (bend * L * k ** 2)[..., None] + f * (cup * W * np.abs(A) ** 1.5)[..., None]
    if droop is not None: P = P - UP * (droop * L * k ** 2.2)[..., None]
    if flip: A = -A
    UV = np.stack([u0 + (u1 - u0) * (A * .5 + .5), v1 + (v0 - v1) * T], -1); m = nu + 1; F = []
    for i in range(nv):
        for j in range(nu): q = i * m + j; F += [(q, q + 1, q + m + 1), (q, q + m + 1, q + m)]
    P = P.reshape(-1, 3); buf.add('leaf', P, F, UV.reshape(-1, 2), nrm(P) if callable(nrm) else np.broadcast_to(nrm, P.shape), tint, (wind[0] + (wind[1] - wind[0]) * k).ravel())
def flat(mat_slot, uvp):
    u0, v0, u1, v1 = slot(mat_slot, 6); return np.stack([u0 + (u1 - u0) * np.mod(uvp[:, 0], 1), v0 + (v1 - v0) * np.clip(uvp[:, 1], 0, 1)], -1)
def stem(buf, P, R, name='green', sides=5, tint=(1, 1, 1), wind=(0, .3), n=0):
    """tige opaque, texture unie de la planche"""
    P, R = smooth(P, R, n) if n else (np.array(P, float), np.array(R, float)); t = Buf(); tube(t, P, R, 0, sides, 1, wind, tint); b = t.done()['bark']; b['UV'] = flat(name, np.stack([b['UV'][:, 0] * 4 * .98 + .01, np.clip(b['UV'][:, 1] / max(1e-6, b['UV'][:, 1].max()), 0, 1)], -1)); buf.add('leaf', b['P'], b['F'], b['UV'], b['N'], b['C'], b['W'])
def ellipsoid(buf, c, r, ax=UP, name='brown', tint=(1, 1, 1), n=(8, 6), ribs=0, wind=0.):
    ax = unit(ax); s = unit(np.cross(ax, V(1, 0, 0) if abs(ax[0]) < .8 else V(0, 1, 0))); q = np.cross(ax, s); a = np.linspace(0, tau, n[0] + 1); b = np.linspace(0, math.pi, n[1] + 1); B, A = np.meshgrid(b, a, indexing='ij'); k = 1 + ribs * np.cos(A * 5)
    P = c + (s * (np.cos(A) * np.sin(B) * k)[..., None] + q * (np.sin(A) * np.sin(B) * k)[..., None]) * r[0] - ax * (np.cos(B) * r[1])[..., None]; NN = unit(P - c); F = []
    for i in range(n[1]):
        for j in range(n[0]): z = i * (n[0] + 1) + j; F += [(z, z + 1, z + n[0] + 2), (z, z + n[0] + 2, z + n[0] + 1)]
    buf.add('leaf', P.reshape(-1, 3), F, flat(name, np.stack([(A / tau * .98).ravel(), (B / math.pi).ravel()], -1)), NN.reshape(-1, 3), tint, wind)

# ---------------------------------------------------------------- couronne : ellipsoïdes de feuillage
def fib(n): i = np.arange(n) + .5; z = 1 - 2 * i / n; a = i * 2.399963; r = np.sqrt(1 - z * z); return np.stack([r * np.cos(a), r * np.sin(a), z], -1)
DIRS = fib(40); DW = np.clip(DIRS[:, 2] * .5 + .55, .08, 1); DIRS_W = DW / DW.sum()
def occlude(o, L, dens=.16, ground=True, lo=.2, only=None):
    """occlusion cuite : lumière du ciel atténuée par l'épaisseur de feuillage traversée"""
    c = np.array([l[0] for l in L]); r = np.array([l[1] for l in L]) * .92
    for k, b in o.items():
        P = b['P'] + b['N'] * .12; A = np.zeros(len(P))
        for d, w in zip(DIRS, DIRS_W):
            q = (P[:, None] - c) / r; e = d / r; aa = (e * e).sum(1); bb = (q * e).sum(2); cc = (q * q).sum(2) - 1; D = bb * bb - aa * cc; s = np.sqrt(np.maximum(D, 0)); t0 = np.maximum((-bb - s) / aa, 0); t1 = np.maximum((-bb + s) / aa, 0); depth = np.where(D > 0, t1 - t0, 0).sum(1)
            f = np.exp(-dens * depth); f = f * (sstep(-.6, .1, d[2]) if ground else 1); A += w * f
        A = np.clip(A / (DIRS_W * (sstep(-.6, .1, DIRS[:, 2]) if ground else 1)).sum(), 0, 1); g = sstep(-.3, 1.4, b['P'][:, 2]) * .3 + .7 if ground else 1; A = (lo + (1 - lo) * A) * g
        b['C'] = b['C'] * np.stack([A ** 1.08, A, A ** .88], -1)                               # les creux tirent vers le bleu-vert
    return o
def shell(L, n, rng, keep=lambda p: True, low=-.35, inner=.12):
    """points répartis sur l'enveloppe des ellipsoïdes ; retourne (position, normale douce, ellipsoïde)"""
    c = np.array([l[0] for l in L]); r = np.array([l[1] for l in L]); area = (r[:, 0] * r[:, 1] + r[:, 0] * r[:, 2] + r[:, 1] * r[:, 2]); area /= area.sum(); cen = (c * area[:, None]).sum(0); out = []; tries = 0; ext = np.abs(c - cen).max(0) + r.max(0)
    while len(out) < n and tries < n * 60:
        tries += 1; i = rng.choice(len(L), p=area); d = unit(rng.normal(size=3)); 
        if d[2] < low and rng.random() < .85: continue
        p = c[i] + d * r[i] * (1 - inner * rng.random() ** 1.5)
        if (((p - c) / (r * .80)) ** 2).sum(1).min() < 1 or not keep(p): continue
        nn = unit(unit(d / r[i]) * .75 + unit((p - cen) / ext) * .55 + UP * .22); out.append((p, nn, i))
    return out

# ---------------------------------------------------------------- GLB
def write_glb(path, nodes, mats):
    """nodes : {nom: {matière: tampons}} ; mats : {matière: dict(col, nrm, cut)} chemins PNG"""
    bin_ = bytearray(); J = dict(asset=dict(version='2.0', generator='pitz veg'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(wrapS=10497, wrapT=10497, magFilter=9729, minFilter=9987)])
    def view(b, target=None):
        while len(bin_) % 4: bin_.append(0)
        J['bufferViews'].append({**dict(buffer=0, byteOffset=len(bin_), byteLength=len(b)), **({'target': target} if target else {})}); bin_.extend(b); return len(J['bufferViews']) - 1
    def acc(a, ct, ty, norm=False, mm=False, target=34962): J['accessors'].append({**dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=ty), **({'normalized': True} if norm else {}), **(dict(min=a.min(0).tolist(), max=a.max(0).tolist()) if mm else {})}); return len(J['accessors']) - 1
    def tex(p): J['images'].append(dict(bufferView=view(open(p, 'rb').read()), mimeType='image/png', name=os.path.basename(p)[:-4])); J['textures'].append(dict(sampler=0, source=len(J['images']) - 1)); return len(J['textures']) - 1
    ids = {}
    for k, m in mats.items():
        ids[k] = len(J['materials']); e = dict(name=f'MAT_veg_{k}', pbrMetallicRoughness=dict(baseColorTexture=dict(index=tex(m['col'])), metallicFactor=0, roughnessFactor=1)); 
        if 'nrm' in m: e['normalTexture'] = dict(index=tex(m['nrm']))
        if m.get('cut'): e.update(alphaMode='MASK', alphaCutoff=.5, doubleSided=True)
        J['materials'].append(e)
    y = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], -1).astype(np.float32)
    for name, o in nodes.items():
        prims = []
        for k, b in o.items():
            c = np.clip(np.concatenate([b['C'], b['W'][:, None]], 1), 0, 1); c = (c * 255 + .5).astype(np.uint8); F = b['F']; it = np.uint16 if len(b['P']) < 65535 else np.uint32
            prims.append(dict(material=ids[k], indices=acc(F.ravel().astype(it), 5123 if it == np.uint16 else 5125, 'SCALAR', target=34963), attributes=dict(POSITION=acc(y(b['P']), 5126, 'VEC3', mm=True), NORMAL=acc(y(b['N']), 5126, 'VEC3'), TEXCOORD_0=acc(b['UV'].astype(np.float32), 5126, 'VEC2'), COLOR_0=acc(c, 5121, 'VEC4', True))))
        J['meshes'].append(dict(name=name, primitives=prims)); J['scenes'][0]['nodes'].append(len(J['nodes'])); J['nodes'].append(dict(name=name, mesh=len(J['meshes']) - 1))
    while len(bin_) % 4: bin_.append(0)
    J['buffers'] = [dict(byteLength=len(bin_))]; j = json.dumps(J).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(bin_)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_))
def save(name, lods):
    d = {f'{l}|{k}|{q}': a for l, o in enumerate(lods) for k, b in o.items() for q, a in b.items()}; np.savez_compressed(f'{TMP}/m_{name}.npz', **d); print(f'{name:12s}', ' / '.join(str(tris(o)) for o in lods), 'triangles', flush=True)
def load(name):
    z = np.load(f'{TMP}/m_{name}.npz'); out = {}
    for k in z.files: l, m, q = k.split('|'); out.setdefault(int(l), {}).setdefault(m, {})[q] = z[k]
    return [out[i] for i in sorted(out)]
