"""props.glb : objets et végétation à instancier. Chaque nœud racine PRP_<nom>_LOD0 / _LOD1, origine au sol, façade vers -Y Blender (= +Z glTF, sud)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
reset(); rng = np.random.default_rng(12)
M = dict(earth=material('MAT_prop_earth', 'earth_col', 'earth_nrm', None, rough=.95, nscale=.7), thatch=material('MAT_prop_thatch', 'thatch_col', 'thatch_nrm', None, rough=.93),
         wood=material('MAT_prop_wood', 'wood_col', None, None, rough=.88), leaf=material('MAT_prop_leaves', 'leaves_col', None, None, rough=.75, alpha=True), trim=material('MAT_prop_trim', 'trimS_col', None, None, rough=.85, double=True))
O = []
def new(): global b; b = MB(); return b
def done(name, ao=.7, d=1.2, weather=0):
    o = b.build('PRP_' + name, M); 
    if ao: bake_ao_vertex(o, d, 32, ao)
    O.append(o); print(o.name, tris(o))
def lathe(prof, n=12, col='ochre', mat='earth', cols=None, x=0, y=0, z=0, smooth=True, cap=True):
    """prof = [(r, z)...] de bas en haut."""
    for i, ((r0, z0), (r1, z1)) in enumerate(zip(prof[:-1], prof[1:])):
        c = cols[i] if cols else col
        for k in range(n):
            a, e = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n; q = [(x + r0 * math.cos(a), y + r0 * math.sin(a), z + z0), (x + r0 * math.cos(e), y + r0 * math.sin(e), z + z0), (x + r1 * math.cos(e), y + r1 * math.sin(e), z + z1), (x + r1 * math.cos(a), y + r1 * math.sin(a), z + z1)]
            b.face(q, mat, c, [(k / n * 2, z0), ((k + 1) / n * 2, z0), ((k + 1) / n * 2, z1), (k / n * 2, z1)], smooth=smooth)
    if cap: r, zz = prof[-1]; b.face([(x + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), z + zz) for k in range(n)], mat, cols[-1] if cols else col)
def pole(p, q, r=.05, r1=None, n=5, col='ffffff', mat='wood', cap=True):
    p, q = Vector(p), Vector(q); r1 = r if r1 is None else r1; d = (q - p).normalized(); u = d.orthogonal().normalized(); v = d.cross(u); L = (q - p).length; C = [(u * math.cos(2 * math.pi * k / n) + v * math.sin(2 * math.pi * k / n)) for k in range(n)]
    for k in range(n): j = (k + 1) % n; b.face([p + C[k] * r, p + C[j] * r, q + C[j] * r1, q + C[k] * r1], mat, col, [(0, k / n * .4), (0, (k + 1) / n * .4), (L / 1.4, (k + 1) / n * .4), (L / 1.4, k / n * .4)], smooth=True)
    if cap: b.face([q + c * r1 for c in C], mat, col)
def limb(pts, r0, r1, n=6, col='ffffff', mat='wood'):
    for i in range(len(pts) - 1): pole(pts[i], pts[i + 1], r0 + (r1 - r0) * i / (len(pts) - 1), r0 + (r1 - r0) * (i + 1) / (len(pts) - 1), n, col, mat, cap=False)

# ---------- maisons ----------
def ring(w, d, apse, k=0., n=6):
    """plan rectangulaire ou à bouts arrondis, élargi de k ; antihoraire depuis l'avant gauche."""
    a, e = w / 2 + k, d / 2 + k
    if not apse: return [(-a, -e), (a, -e), (a, e), (-a, e)]
    c = w / 2 - d / 2; P = []
    for i in range(n + 1): t = -math.pi / 2 + math.pi * i / n; P.append((c + e * math.cos(t), e * math.sin(t)))
    for i in range(n + 1): t = math.pi / 2 + math.pi * i / n; P.append((-c + e * math.cos(t), e * math.sin(t)))
    return P
def roof(w, d, zb, rh, ov, lod, apse, tiers=3):
    """toit de palme : rangs superposés en jupe, épaisseur d'égout, faîtage lié."""
    N = 5; hl = max(.3, (w - d) / 2 * (1.0 if apse else 1.15)); tiers = tiers if lod == 0 else 1
    def at(t, k=0.):                                                                  # t=0 égout, 1 faîte
        z = zb + rh * t; R = []
        for x, y in ring(w, d, apse, ov + k, N if lod == 0 else 2): fx = max(-hl, min(hl, x)); R.append((fx + (x - fx) * (1 - t) if abs(x) > hl else x * (1 - t) + max(-hl, min(hl, x)) * t, y * (1 - t), z))
        return R
    for i in range(tiers):
        t0, t1 = i / tiers, (i + 1) / tiers; A = at(t0 - (.03 if i else 0), .10 * (i > 0)); C = at(t1); n = len(A); L = 0
        if lod == 0:                                                                  # frange irrégulière
            A = [(x * (1 + rng.uniform(-.008, .012)), y * (1 + rng.uniform(-.01, .015)), z + rng.uniform(-.05, .02)) for x, y, z in A]
        for k in range(n):
            j = (k + 1) % n; seg = math.dist(A[k][:2], A[j][:2]); s1 = math.dist(C[k], C[j]); sl = math.dist(A[k], C[k]); v0 = t0 * 1.3; m = max(1, round(seg / 1.2)) if lod == 0 else 1
            uv = [(L / 1.6, v0), ((L + seg) / 1.6, v0), ((L + seg / 2 + s1 / 2) / 1.6, v0 + sl / 1.6), ((L + seg / 2 - s1 / 2) / 1.6, v0 + sl / 1.6)]
            b.quad(A[k], A[j], C[j], C[k], 'thatch', 'f4ecd8' if i % 2 else 'e6dcc4', m, 1, uv=uv); 
            if i == 0 and lod == 0: q = [(A[k][0] * .93, A[k][1] * .90, A[k][2] + .03), (A[j][0] * .93, A[j][1] * .90, A[j][2] + .03)]; b.face([q[1], A[j], A[k], q[0]], 'thatch', '9a8a68', [(0, 0), (0, .1), (seg / 1.6, .1), (seg / 1.6, 0)])
            L += seg
    if lod == 0:
        A = at(.0); b.face([(x * .93, y * .9, z + .03) for x, y, z in A][::-1], 'thatch', '6a5a40')
        z = zb + rh; b.box(-hl - .25, hl + .25, -.2, .2, z - .16, z + .10, 'd8c090', 'thatch', ch=.06); nn = max(2, int(hl * 1.6))
        for i in range(nn + 1): x = -hl + 2 * hl * i / nn; pole((x, -.42, z - .30), (x + .05, .12, z + .32), .03, n=4); pole((x, .42, z - .30), (x - .05, -.12, z + .32), .03, n=4)
def house(name, w, d, h, rh, lod, apse=False, wall='daub', band='red', poles=False):
    new(); k = .45; st = 'c8bfa6'
    P = ring(w, d, apse, k, 5 if lod == 0 else 2); n = len(P)                          # soubassement de pierre enduite
    for i in range(n): a, c = P[i], P[(i + 1) % n]; b.quad((*a, 0), (*c, 0), (*c, .30), (*a, .30), 'earth', st, max(1, round(math.dist(a, c) / 1.5)) if lod == 0 else 1, 1)
    b.face([(*p, .30) for p in P], 'earth', 'd8c8a0')
    if lod == 0: b.box(-.8, .8, -d / 2 - k - .5, -d / 2 - k + .02, 0, .16, st, 'earth', ch=.03)
    W = ring(w, d, apse, 0, 5 if lod == 0 else 2); n = len(W); dw = .95; hd = 1.75; z0 = .30; hh = h
    def panel(a, c):
        L = math.dist(a, c)
        if poles:                                                                     # cuisine : murs de perches
            m = max(1, int(L / .17)) if lod == 0 else 0
            for i in range(m): t = (i + .5) / m; x, y = a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t; pole((x, y, z0), (x + rng.uniform(-.02, .02), y, z0 + hh), .05, n=4, col=['ffffff', 'd8c8b0', 'c0a890'][i % 3], cap=False)
            q = .06 if lod == 0 else 0; b.quad((a[0], a[1] + q, z0), (c[0], c[1] + q, z0), (c[0], c[1] + q, z0 + hh), (a[0], a[1] + q, z0 + hh), 'wood' if lod else 'earth', 'b09a80' if lod else '3a2a1e', 1, 1); return
        m = max(1, round(L / .9)) if lod == 0 else 1; f = (lambda p, c_: cmix(cmix(wall, 'e8c893', .5 + .5 * math.sin(p.x * 5 + p.z * 3 + p.y * 4)), 'a87848', max(0, .5 - p.z) * .8)) if lod == 0 else None
        b.quad((*a, z0), (*c, z0), (*c, z0 + .55), (*a, z0 + .55), 'earth', band, m, 1); b.quad((*a, z0 + .55), (*c, z0 + .55), (*c, z0 + hh), (*a, z0 + hh), 'earth', wall, m, 2 if lod == 0 else 1, f)
    for i in range(n):
        a, c = W[i], W[(i + 1) % n]
        if a[1] == c[1] and a[1] < 0 and abs(a[1] + d / 2) < 1e-6:                      # façade avec porte
            panel(a, (-dw / 2, a[1])); panel((dw / 2, a[1]), c); y = a[1]
            if not poles or lod: b.quad((-dw / 2, y, z0 + hd), (dw / 2, y, z0 + hd), (dw / 2, y, z0 + hh), (-dw / 2, y, z0 + hh), 'earth', wall)
            b.face([(-dw / 2, y + .5, z0), (dw / 2, y + .5, z0), (dw / 2, y + .5, z0 + hd), (-dw / 2, y + .5, z0 + hd)], 'earth', '1e1510')
            if lod == 0:
                for s in (-1, 1): pole((s * dw / 2, y - .02, z0), (s * dw / 2, y - .02, z0 + hd + .1), .06); q = [(s * dw / 2, y, z0), (s * dw / 2, y + .5, z0), (s * dw / 2, y + .5, z0 + hd), (s * dw / 2, y, z0 + hd)]; b.face(q if s < 0 else q[::-1], 'earth', '7a5a3a')
                pole((-dw / 2 - .15, y - .03, z0 + hd + .06), (dw / 2 + .15, y - .03, z0 + hd + .06), .06)
                b.face([(-dw / 2 + .06, y + .08, z0 + hd * .55), (dw / 2 - .06, y + .08, z0 + hd * .55), (dw / 2 - .06, y + .02, z0 + hd), (-dw / 2 + .06, y + .02, z0 + hd)], 'trim', 'ffffff', [(0, .26), (.4, .26), (.4, .37), (0, .37)])
        else: panel(a, c)
    if lod == 0:
        for x, y in ([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)] if not apse else [(s * (w / 2 - d / 2), q * d / 2) for s in (-1, 1) for q in (-1, 1)]): pole((x * 1.01, y * 1.02, z0 - .05), (x * 1.01, y * 1.02, z0 + hh + .1), .085, n=6)
    roof(w, d, z0 + hh - .28, rh, .62, lod, apse); done(f'{name}_LOD{lod}', .75, 1.6)
for l in (0, 1):
    house('house_a', 7.0, 4.2, 2.1, 2.7, l, wall='d9b98a', band='a3472f'); house('house_b', 7.6, 4.0, 2.0, 2.6, l, apse=True, wall='e6d6b4', band='c98f4a'); house('house_c', 4.4, 3.4, 1.9, 2.2, l, poles=True)
for l in (0, 1):                                                                      # grenier sur pilotis
    new(); 
    for x in (-.8, .8):
        for y in (-.8, .8): pole((x, y, 0), (x, y, 1.0), .08, n=6 if l == 0 else 3)
    b.box(-1.1, 1.1, -1.1, 1.1, .95, 1.08, 'e0c8a0', 'wood', ch=0, bottom=True)
    if l == 0:
        for s in range(4):
            b.push(b.at(yaw=90 * s))
            for i in range(9): x = -.94 + i * .235; pole((x, -.95, 1.05), (x, -.98, 2.35), .055, n=4, col=['ffffff', 'd0b898'][i % 2], cap=False)
            for z in (1.35, 2.0): pole((-1.05, -1.03, z), (1.05, -1.03, z), .035, n=4)
            b.face([(-.9, -.9, 1.05), (.9, -.9, 1.05), (.9, -.9, 2.35), (-.9, -.9, 2.35)], 'earth', 'c9a13f'); b.pop()
    else: b.box(-.98, .98, -.98, .98, 1.05, 2.35, 'b89a70', 'wood', ch=0, top=False)
    roof(2.0, 2.0, 2.2, 1.6, .5, l, False, 2); done(f'granary_LOD{l}', .75, 1.2)
# ---------- objets de cour ----------
for l in (0, 1):                                                                      # encensoir en sablier à cônes appliqués
    new(); n = 14 if l == 0 else 6; cl = 'b5653f'
    lathe([(.21, 0), (.23, .05), (.17, .16), (.13, .27), (.15, .34), (.25, .46), (.29, .58), (.31, .60), (.27, .61), (.22, .54)], n, cols=['8c3f2a', cl, cl, 'e2cfa6', cl, cl, 'e2cfa6', 'e2cfa6', '4a2e22'], cap=False); b.face([(.23 * math.cos(2 * math.pi * k / n), .23 * math.sin(2 * math.pi * k / n), .55) for k in range(n)], 'earth', '241a16')
    if l == 0:
        for z, r in ((.12, .19), (.44, .235), (.52, .27)):
            for k in range(9): a = 2 * math.pi * (k + (z > .5) * .5) / 9; c, s = math.cos(a), math.sin(a); pole((c * r, s * r, z), (c * (r + .06), s * (r + .06), z + .03), .028, .004, 5, 'e2cfa6', 'earth', cap=False)
        for k in range(9): a, r = rng.uniform(0, 6.3), rng.uniform(0, .15); s = .035; b.push(b.at(r * math.cos(a), r * math.sin(a), .55, rng.uniform(0, 90))); b.box(-s, s, -s, s, 0, .05, ['3a2a24', 'e8d8b0', 'c2561f'][k % 3], 'earth', ch=0, taper=.012); b.pop()
    done(f'incense_burner_LOD{l}', .6, .4)
for l in (0, 1):                                                                      # torche d'ocote : perche, éclats de pin liés
    new(); pole((0, 0, 0), (0, 0, 1.75), .045, .035, 6 if l == 0 else 3, 'd8c0a0')
    if l == 0:
        for k in range(8): a = 2 * math.pi * k / 8; c, s = math.cos(a), math.sin(a); pole((c * .03, s * .03, 1.55), (c * .085, s * .085, 2.08 + rng.uniform(-.06, .05)), .028, .02, 4, ['c89058', 'a87040', '3a2a20'][k % 3])
        for z in (1.62, 1.80): lathe([(.075, 0), (.085, .025), (.075, .05)], 8, 'cbb083', z=z, cap=False)
        for k in range(5): a = 2 * math.pi * k / 5; b.push(b.at(math.cos(a) * .1, math.sin(a) * .1, 0, k * 50)); b.box(-.07, .07, -.06, .06, 0, .10, 'c8bfa6', 'earth', ch=.02); b.pop()
    else: pole((0, 0, 1.55), (0, 0, 2.08), .06, .09, 4, 'a87850')
    done(f'torch_LOD{l}', .5, .4)
for l in (0, 1):                                                                      # dais de tissu du roi, 3,4 x 2,6 m
    new(); w, d, h = 1.7, 1.3, 2.7; ps = [(-w, -d, h), (w, -d, h), (w, d, h - .35), (-w, d, h - .35)]
    for x, y, z in ps:
        pole((x, y, 0), (x, y, z + .28), .05, .042, 7 if l == 0 else 4, 'e0b890')
        if l == 0: lathe([(.05, 0), (.10, .05), (.05, .12), (.0, .2)], 8, 'bg', x=x, y=y, z=z + .22, cap=False); lathe([(.06, 0), (.065, .10)], 7, 'red', x=x, y=y, z=1.2, cap=False)
    N = 8 if l == 0 else 2; f = lambda u, v: Vector(ps[0]) * (1 - u) * (1 - v) + Vector(ps[1]) * u * (1 - v) + Vector(ps[2]) * u * v + Vector(ps[3]) * (1 - u) * v - Vector((0, 0, .30 * math.sin(math.pi * u) * math.sin(math.pi * v)))
    for i in range(N):
        for j in range(N): q = [(i / N, j / N), ((i + 1) / N, j / N), ((i + 1) / N, (j + 1) / N), (i / N, (j + 1) / N)]; b.face([f(*t) for t in q], 'trim', ['fff4e8', 'fff4e8'][0], [(t[0] * 1.2, 5.70 / 8 + t[1] * .28 / 8) for t in q] if .2 < (j + .5) / N < .8 and .15 < (i + .5) / N < .85 else [(t[0], (5.05 + .25 * t[1]) / 8) for t in q], smooth=True)
    E = [((0, 0), (1, 0)), ((1, 0), (1, 1)), ((1, 1), (0, 1)), ((0, 1), (0, 0))]
    for a, c in E:                                                                    # lambrequin : plumes
        for i in range(N): t0, t1 = i / N, (i + 1) / N; g = lambda t: f(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t); p, q = g(t0), g(t1); dz = Vector((0, 0, .34)); b.face([p - dz, q - dz, q, p], 'trim', 'ffffff', [(t0, 3.02 / 8), (t1, 3.02 / 8), (t1, 3.98 / 8), (t0, 3.98 / 8)])
    n = 10 if l == 0 else 1                                                           # tenture arrière
    for i in range(n): t0, t1 = i / n, (i + 1) / n; g = lambda t: (w - 2 * w * t, d + .06 * math.sin(t * 19), 0); p, q = g(1 - t0), g(1 - t1); b.face([(p[0], p[1], .25), (q[0], q[1], .25), (q[0], d, h - .36), (p[0], d, h - .36)], 'trim', 'ffffff', [(t0 * .9, 5.72 / 8), (t1 * .9, 5.72 / 8), (t1 * .9, 5.97 / 8), (t0 * .9, 5.97 / 8)], smooth=True); b.face([(p[0], p[1] - .012, .25), (q[0], q[1] - .012, .25), (q[0], q[1] - .012, .75), (p[0], p[1] - .012, .75)], 'trim', 'ffffff', [(t0 * .8, 1.02 / 8), (t1 * .8, 1.02 / 8), (t1 * .8, 1.98 / 8), (t0 * .8, 1.98 / 8)])
    done(f'canopy_LOD{l}', .5, 1.)
for l in (0, 1):                                                                      # banc à natte
    new(); c = .03 if l == 0 else 0; b.box(-.95, .95, -.38, .38, .34, .46, 'e2cfa6', 'earth', ch=c, bottom=True)
    for s in (-1, 1): b.box(s * .65 - .14, s * .65 + .14, -.30, .30, 0, .34, 'a3472f', 'earth', ch=c, top=False)
    uv = lambda u0, u1: [(u0, 2.03 / 8), (u1, 2.03 / 8), (u1, 2.97 / 8), (u0, 2.97 / 8)]
    b.face([(-.72, -.40, .466), (.72, -.40, .466), (.72, .40, .466), (-.72, .40, .466)], 'trim', 'ffffff', uv(0, .24)); b.face([(-.72, -.40, .14), (.72, -.40, .14), (.72, -.395, .466), (-.72, -.395, .466)], 'trim', 'ffffff', [(0, 2.03 / 8), (.5, 2.03 / 8), (.5, 2.97 / 8), (0, 2.97 / 8)])
    if l == 0: lathe([(.24, 0), (.28, .05), (.27, .10), (.18, .14)], 12, 'c98a3a', z=.468); [b.face([(x + .035 * math.cos(k * 1.26), y + .035 * math.sin(k * 1.26), .612) for k in range(5)], 'earth', '3a2618') for x, y in ((0, 0), (.09, .06), (-.08, .07), (.05, -.10), (-.09, -.05))]
    done(f'mat_bench_LOD{l}', .6, .5)
for l in (0, 1):                                                                      # grand tambour vertical sur support de bois
    new(); n = 16 if l == 0 else 7
    lathe([(.20, .34), (.19, .5), (.22, .8), (.245, 1.05), (.25, 1.16)], n, cols=['b8763f'] * 4, mat='wood', cap=False); lathe([(.262, 1.08), (.265, 1.17), (.24, 1.19)], n, 'e8d8b4', cap=True)
    for i in range(n):
        a, e = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n; b.face([(.228 * math.cos(a), .228 * math.sin(a), .72), (.228 * math.cos(e), .228 * math.sin(e), .72), (.247 * math.cos(e), .247 * math.sin(e), .98), (.247 * math.cos(a), .247 * math.sin(a), .98)], 'trim', 'ffffff', [(i / n * .75, 1.03 / 8), ((i + 1) / n * .75, 1.03 / 8), ((i + 1) / n * .75, 1.97 / 8), (i / n * .75, 1.97 / 8)], smooth=True)
    for k in range(3):
        a = 2 * math.pi * k / 3 + .5; c, s = math.cos(a), math.sin(a); pole((c * .40, s * .40, 0), (c * .17, s * .17, .62), .04, n=5 if l == 0 else 3); a2 = a + 2.094; pole((c * .33, s * .33, .17), (math.cos(a2) * .33, math.sin(a2) * .33, .17), .025, n=4)
    if l == 0: lathe([(.265, 1.03), (.272, 1.05), (.265, 1.07)], n, 'a3472f', cap=False)
    done(f'drum_LOD{l}', .6, .5)

# ---------- végétation ----------
def both(P, col, uv, N):
    """face feuillue visible des deux côtés avec la même normale (un matériau double face l'inverserait et noircirait les dos)."""
    for r in (1, -1):
        i0 = len(b.C); b.face(P[::r], 'leaf', col, uv[::r])
        for k, n in enumerate(N[::r]): b.N[i0 + k] = n
def card(c, up, right, w, h, cell, col='ffffff', ctr=None, fold=0.):
    """carte de feuillage ; base au centre du bas, normales sphériques autour de ctr."""
    c, up, right = Vector(c), Vector(up).normalized(), Vector(right).normalized(); P = [c - right * w / 2, c + right * w / 2, c + right * w / 2 + up * h, c - right * w / 2 + up * h]; u0, v0 = cell[0] * .5, cell[1] * .5; e = .004; N = []
    for p in P: n = (p - Vector(ctr if ctr is not None else c - up)); n.z = max(n.z, -.2 * n.length) + .35 * n.length; N.append(n.normalized() if ctr is not None else Vector((0, 0, 1)))
    both(P, col, [(u0 + e, v0 + e), (u0 + .5 - e, v0 + e), (u0 + .5 - e, v0 + .5 - e), (u0 + e, v0 + .5 - e)], N)
def rv(): a = rng.uniform(0, 2 * math.pi); z = rng.uniform(-1, 1); r = math.sqrt(1 - z * z); return Vector((r * math.cos(a), r * math.sin(a), z))
def blob(c, r, n, s, ctr, cell=(0, 0), flat=.7, tint=('ffffff', 'dcecc0', 'c4d8a8')):
    """touffe : cartes réparties sur un ellipsoïde, pointées vers l'extérieur."""
    c = Vector(c)
    for i in range(n):
        d = rv(); d.z = d.z * .75 + .2; d.normalize(); p = c + Vector((d.x * r, d.y * r, d.z * r * flat)) * rng.uniform(.25, .6); up = (d + rv() * .45).normalized(); rt = up.cross(rv()).normalized(); q = s * rng.uniform(.8, 1.2); h = .5 + .5 * np.clip((p.z - c.z) / (r * flat) + .3, -1, 1)
        card(p - up * q * .3, up, rt, q, q, cell, cmix('9aa878', tint[i % len(tint)], .35 + .65 * h), ctr)
BARK, PBARK = '86755f', '8a5f45'
_limb, _pole = limb, pole
def limb(pts, r0, r1, n=6, col='ffffff', mat='earth'): _limb(pts, r0, r1, n, col, mat)
for l in (0, 1):                                                                      # feuillu de vallée, 10 m
    rng = np.random.default_rng(21); new(); n = 7 if l == 0 else 4; limb([(0, 0, -.2), (.1, .05, 1.8), (-.1, .2, 3.6), (.15, .1, 5.4)], .30, .16, n, BARK)
    T = [(2.0, .3, 6.6, 1.9), (-1.8, .9, 6.8, 2.0), (.2, -2.0, 6.5, 1.8), (.1, 1.8, 7.4, 1.9), (.1, 0, 8.6, 2.1), (-1.2, -1.2, 7.8, 1.7), (1.4, 1.3, 8.0, 1.6)]
    for i, (x, y, z, r) in enumerate(T):
        if l == 0 or i < 3: limb([(0, .1, 3.2 + i * .25), (x * .5, y * .5, z - 1.8), (x * .8, y * .8, z - .4)], .12, .04, 5 if l == 0 else 3, BARK)
        blob((x, y, z), r, 24 if l == 0 else 6, 1.75 if l == 0 else 3.1, (0, 0, 6.4), flat=.8)
    done(f'tree_broadleaf_LOD{l}', 0)
for l in (0, 1):                                                                      # pin, 14 m
    rng = np.random.default_rng(22); new(); limb([(0, 0, -.2), (.1, 0, 4), (.05, .1, 9), (0, 0, 13.4)], .30, .05, 7 if l == 0 else 4, PBARK); K = 11 if l == 0 else 6
    for i in range(K):
        t = i / (K - 1); z = 4.8 + 8.4 * t; R = (3.1 * (1 - t) ** .75 + .5) * rng.uniform(.8, 1.1); m = (6 if l == 0 else 3) - int(t * 2) 
        for k in range(max(3, m)):
            a = i * 2.4 + 2 * math.pi * k / max(3, m) + rng.uniform(-.3, .3); d = Vector((math.cos(a), math.sin(a), .12 + .5 * t)).normalized(); s = R * (.8 if l == 0 else 1.15)
            if l == 0 and t < .8: pole((0, 0, z), Vector((0, 0, z)) + d * R * .7, .05, .02, 3, PBARK, 'earth', cap=False)
            for q in ((0, 1) if l == 0 else (0,)): p = Vector((0, 0, z)) + d * R * (.30 + .30 * q); rt = d.cross(Vector((0, 0, 1))).normalized(); rt = (rt + Vector((0, 0, rng.uniform(-.5, .5)))).normalized(); card(p, d + Vector((0, 0, .22 - .1 * q)), rt, s * 1.0, s * .85, (1, 1), ['ffffff', 'e0ecd0', 'c8dcc0'][(i + k) % 3], (0, 0, z - .8))
    for k in range(3 if l == 0 else 2): a = k * 1.05; card((0, 0, 12.4), (0, 0, 1), (math.cos(a), math.sin(a), 0), 1.6, 1.8, (1, 1), 'ffffff', (0, 0, 12))
    done(f'tree_pine_LOD{l}', 0)
def frond(o, a, L, droop, w, segs, el, col):
    """palme en V, courbée."""
    o = Vector(o); d = Vector((math.cos(a), math.sin(a), 0)); s_ = Vector((-math.sin(a), math.cos(a), 0)); P = []
    for i in range(segs + 1): t = i / segs; P.append(o + d * L * (t * math.cos(el) + .0) + Vector((0, 0, L * (math.sin(el) * t - droop * t * t))))
    for i in range(segs):
        t0, t1 = i / segs, (i + 1) / segs
        for s in (-1, 1):
            k = Vector((0, 0, -.32 * w)); q = [P[i], P[i + 1], P[i + 1] + s_ * s * w + k, P[i] + s_ * s * w + k]; uv = [(.5 + .5 * t0, .25), (.5 + .5 * t1, .25), (.5 + .5 * t1, .25 + s * .245), (.5 + .5 * t0, .25 + s * .245)]; both(q, col, uv, [(Vector((0, 0, 1)) + d * .5 * t0 + s_ * s * .3).normalized()] * 4)
for l in (0, 1):                                                                      # palmier, 8 m
    rng = np.random.default_rng(23); new(); T = [(0, 0, -.2), (.15, .05, 2), (.42, .1, 4.2), (.55, .12, 6.4)]; limb(T, .21, .13, 8 if l == 0 else 4, '94836a'); n = 17 if l == 0 else 8
    for i in range(n): up = i / n; frond((.55, .12, 6.35), i * 2.4 + rng.uniform(-.2, .2), rng.uniform(2.5, 3.1), .95 - .55 * up, .62 if l == 0 else .85, 4 if l == 0 else 2, .25 + 1.0 * up, ['ffffff', 'e4ecc4', 'cfdcae'][i % 3])
    if l == 0: [frond((.55, .12, 6.2), k * 2.1, 1.7, 1.0, .4, 2, -.5, 'c0a070') for k in range(4)]
    done(f'tree_palm_LOD{l}', 0)
for l in (0, 1):                                                                      # ceiba sacré, 24 m, contreforts
    rng = np.random.default_rng(24); new(); CB = 'aaa28c'; n = 10 if l == 0 else 6; limb([(0, 0, -.3), (0, 0, 3.0), (.1, 0, 9), (.0, .1, 15.5)], .85, .55, n, CB)
    for k in range(6 if l == 0 else 4):
        a = 2 * math.pi * k / (6 if l == 0 else 4) + .3; d = Vector((math.cos(a), math.sin(a), 0)); s = Vector((-math.sin(a), math.cos(a), 0)) * .13
        for i, (r0, z0, r1, z1) in enumerate(((2.3, -.1, 1.3, 1.0), (1.3, 1.0, .75, 3.4))):
            for q in (1, -1): f = [d * .3 + s * q * 1.4 + Vector((0, 0, z0)), d * r0 + s * q * .5 + Vector((0, 0, z0)), d * r1 + s * q * .5 + Vector((0, 0, z1)), d * .3 + s * q * 1.4 + Vector((0, 0, z1))]; b.face(f if q < 0 else f[::-1], 'earth', CB, [(0, 0), (.5, 0), (.5, .7), (0, .7)])
            b.face([d * r0 - s * .5 + Vector((0, 0, z0)), d * r0 + s * .5 + Vector((0, 0, z0)), d * r1 + s * .5 + Vector((0, 0, z1)), d * r1 - s * .5 + Vector((0, 0, z1))], 'earth', CB)
    for i in range(9):
        a = i * 2.4; R = 6.8 if i < 6 else 3.0; z = 17.5 + (i >= 6) * 2.6 + rng.uniform(-.6, .6); e = (math.cos(a) * R, math.sin(a) * R, z); limb([(0, 0, 13.0 + i * .28), (e[0] * .45, e[1] * .45, z - 1.7), (e[0] * .85, e[1] * .85, z - .5)], .30, .09, 5 if l == 0 else 3, CB)
        blob(e, 3.3, 24 if l == 0 else 6, 2.9 if l == 0 else 5.2, (0, 0, 14.5), flat=.5)
    done(f'tree_ceiba_LOD{l}', 0)
for l in (0, 1): rng = np.random.default_rng(25); new(); blob((0, 0, .55), .8, 22 if l == 0 else 6, .95 if l == 0 else 1.5, (0, 0, -.2), flat=.8); done(f'bush_LOD{l}', 0)
for l in (0, 1):                                                                      # touffe de maïs, 2,3 m
    rng = np.random.default_rng(26); new()
    for s in range(4 if l == 0 else 2):
        x, y = ((-.25, -.2), (.28, -.1), (-.1, .28), (.2, .3))[s]; H = rng.uniform(1.9, 2.4); pole((x, y, 0), (x + .04, y, H), .028, .015, 4 if l == 0 else 3, 'a8b86a', 'earth', cap=False); m = 8 if l == 0 else 4
        for i in range(m):
            t = (i + 1) / (m + 1); a = i * math.pi + rng.uniform(-.5, .5) + s; L = .85 * (1 - .4 * abs(t - .45)); d = Vector((math.cos(a), math.sin(a), 0)); r = Vector((-math.sin(a), math.cos(a), 0)) * .045; o = Vector((x, y, H * t)); P = [o, o + d * L * .4 + Vector((0, 0, .30)), o + d * L * .8 + Vector((0, 0, .22)), o + d * L + Vector((0, 0, -.08))]
            for k in range(3):
                w0, w1 = (.7, 1.1, .8, .05)[k], (.7, 1.1, .8, .05)[k + 1]; both([P[k] - r * w0, P[k] + r * w0, P[k + 1] + r * w1, P[k + 1] - r * w1], cmix('ffffff', 'e8f0b0', t), [(.745, .20 + .02 * k), (.755, .20), (.755, .22), (.745, .22)], [(Vector((0, 0, 1)) + d * .4).normalized()] * 4)
        if l == 0: c = Vector((x + .07, y, H * .5)); pole(c, c + Vector((.10, 0, .24)), .038, .012, 5, 'd8c870', 'earth'); [pole((x + .04, y, H), (x + .04 + math.cos(k * 1.6) * .10, y + math.sin(k * 1.6) * .10, H + .26), .008, .004, 3, 'd8b868', 'earth', cap=False) for k in range(4)]
    done(f'maize_LOD{l}', 0)
for l in (0, 1):
    rng = np.random.default_rng(27); new()
    for i in range(4 if l == 0 else 2): a = i * math.pi / (4 if l == 0 else 2); card((rng.uniform(-.08, .08), rng.uniform(-.08, .08), -.02), (0, 0, 1), (math.cos(a), math.sin(a), 0), .62, .50, (0, 1), ['ffffff', 'e4e4b8'][i % 2])
    done(f'grass_LOD{l}', 0)
print('total', sum(map(tris, O))); export('props', O, cbits=8, quality=80, pos=0)
