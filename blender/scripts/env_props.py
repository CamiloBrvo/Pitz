"""props.glb : maisons, dais royal et objets de cour. Chaque nœud racine PRP_<nom>_LOD0 / _LOD1, origine au sol, façade vers -Y Blender (= +Z glTF, sud)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
reset(); rng = np.random.default_rng(12)
M = dict(earth=material('MAT_prop_earth', 'earth_col', 'earth_nrm', None, rough=.95, nscale=.7), thatch=material('MAT_prop_thatch', 'thatch_col', 'thatch_nrm', None, rough=.93),
         wood=material('MAT_prop_wood', 'wood_col', None, None, rough=.88), trim=material('MAT_prop_trim', 'trim_col', None, None, rough=.85, double=True), trim3=material('MAT_trim3', 'trim_col', 'trim_nrm', None, nscale=.5),
         cloth=material('MAT_cloth', 'cloth_col', 'cloth_nrm', None, rough=.9, double=True), stucco=material('MAT_stucco', 'stucco_col', 'stucco_nrm', None))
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
ring_ = lambda r, k, n, z, x=0, y=0: (x + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), z)
def pot(prof, bands, n=24, x=0, y=0, z=0, cap=None):
    """vase ou panier tourné : bands = [(indice de début, indice de fin, bande de la planche de tissus, v bas, v haut, tours, teinte)] ; ombrage lisse."""
    for a, c, row, v0, v1, rep, tint in bands:
        H = [0.]
        for k in range(a, c): H.append(H[-1] + math.dist(prof[k], prof[k + 1]))
        b.grid([[ring_(prof[k][0], i, n, z + prof[k][1], x, y) for k in range(a, c + 1)] for i in range(n + 1)], 'cloth', tint, uv=lambda i, j: (rep * i / n, (row + v0 + (v1 - v0) * H[j] / H[-1]) / 8))
    if cap: r, zz, cc = cap; b.face([ring_(r, k, n, z + zz, x, y) for k in range(n)], 'earth', cc)
def turned(prof, n, cols, x=0, y=0, z=0, mat='earth'):
    """profil tourné lisse, une couleur par tronçon (arête franche entre deux couleurs)."""
    k0 = 0
    for k in range(1, len(prof)):
        if k == len(prof) - 1 or cols[k] != cols[k - 1]:
            b.grid([[ring_(prof[q][0], i, n, z + prof[q][1], x, y) for q in range(k0, k + 1)] for i in range(n + 1)], mat, cols[k - 1], tile=.8); k0 = k
def heap(x, y, z, r, n, size, cols, seed):
    """tas de fèves ou d'épis en grains facettés."""
    q = np.random.default_rng(seed)
    for k in range(n): a, d = q.uniform(0, 6.3), r * math.sqrt(q.random()); zz = z + (1 - (d / r) ** 2) * r * .45; t = Vector((q.normal(), q.normal(), q.normal() * .4)).normalized() * size; c = Vector((x + d * math.cos(a), y + d * math.sin(a), zz)); pole(c - t, c, size * .3, size * .55, 5, cols[k % len(cols)], 'earth', cap=False); pole(c, c + t, size * .55, size * .2, 5, cols[k % len(cols)], 'earth')
for l in (0, 1):                                                                      # encensoir en sablier à cônes appliqués
    new(); n = 28 if l == 0 else 8; cl, cr_, dk = 'b5653f', 'e2cfa6', '8c3f2a'
    turned([(.20, 0), (.235, .012), (.235, .045), (.205, .07), (.165, .16), (.132, .24), (.130, .28), (.150, .30), (.150, .335), (.165, .35), (.235, .43), (.285, .54), (.300, .575), (.325, .585), (.325, .62), (.300, .63), (.262, .60), (.20, .55), (.02, .54)], n, [dk, dk, dk, cl, cl, cl, cr_, cr_, cr_, cl, cl, cl, cr_, cr_, cr_, cr_, '3a2620', '241a16'])
    if l == 0:
        for z, r, m in ((.115, .185, 10), (.43, .232, 12), (.51, .270, 12)):
            for k in range(m): a = 2 * math.pi * (k + (z > .5) * .5) / m; c, s = math.cos(a), math.sin(a); pole((c * r, s * r, z), (c * (r + .058), s * (r + .058), z + .028), .027, .004, 8, cr_, 'earth', cap=False)
        heap(0, 0, .545, .19, 26, .035, ['3a2a24', '2a1e1a', 'c2561f', 'e8d8b0', '4a3026'], 4)
    done(f'incense_burner_LOD{l}', .6, .4)
for l in (0, 1):                                                                      # torche d'ocote : perche, éclats de pin liés
    new(); pole((0, 0, 0), (0, 0, 1.75), .045, .035, 10 if l == 0 else 3, 'd8c0a0')
    if l == 0:
        for k in range(14): a = 2 * math.pi * k / 14; c, s = math.cos(a), math.sin(a); r = .085 - .025 * (k % 2); pole((c * .03, s * .03, 1.52), (c * r, s * r, 2.08 + rng.uniform(-.08, .06)), .024, .016, 5, ['c89058', 'a87040', '3a2a20', 'b98050'][k % 4])
        for z in (1.60, 1.635, 1.80, 1.83): turned([(.070, 0), (.084, .008), (.086, .018), (.074, .03)], 14, ['cbb083'] * 3, z=z)
        for k in range(7): a = 2 * math.pi * k / 7; b.push(b.at(math.cos(a) * .12, math.sin(a) * .12, 0, k * 50)); q = rng.uniform(.8, 1.2); b.box(-.07 * q, .07 * q, -.06, .06, 0, .10 * q, 'c8bfa6', 'stucco', ch=.025); b.pop()
    else: pole((0, 0, 1.55), (0, 0, 2.08), .06, .09, 4, 'a87850')
    done(f'torch_LOD{l}', .5, .4)
for l in (0, 1):                                                                      # grand tambour vertical (pax) : fût taillé, peau de jaguar, laçage, trépied
    new(); n = 28 if l == 0 else 8
    b.grid([[ring_(r, i, n, z) for r, z in ((.200, .30), (.196, .46), (.205, .60), (.222, .74))] for i in range(n + 1)], 'wood', 'c89058', uv=lambda i, j: (j * .15, i / n * 1.1))
    turned([(.222, .74), (.240, .75), (.240, .775), (.226, .785)], n, ['a3472f'] * 3); turned([(.246, 1.0), (.262, 1.01), (.262, 1.035), (.25, 1.045)], n, ['a3472f'] * 3)
    pot([(.226, .785), (.234, .86), (.246, 1.0)], [(0, 2, 6, .08, .92, 1.0, 'ffffff')], n)
    pot([(.252, 1.045), (.262, 1.09), (.268, 1.17), (.262, 1.19)], [(0, 3, 5, .15, .85, .7, 'ffffff')], n, cap=(.262, 1.19, 'e8d8b4'))
    if l == 0:
        for k in range(14):                                                           # lacets en zigzag
            for q in (0, 1): a, e = 2 * math.pi * (k + q) / 14, 2 * math.pi * (k + .5) / 14; pole((.268 * math.cos(a), .268 * math.sin(a), 1.10), (.258 * math.cos(e), .258 * math.sin(e), 1.02), .006, n=4, col='e8d8b4', cap=False)
    for k in range(3):
        a = 2 * math.pi * k / 3 + .5; c, s = math.cos(a), math.sin(a); limb([(c * .42, s * .42, 0), (c * .33, s * .33, .25), (c * .19, s * .19, .62)], .045, .035, 8 if l == 0 else 3); a2 = a + 2.094; pole((c * .345, s * .345, .19), (math.cos(a2) * .345, math.sin(a2) * .345, .19), .025, n=6 if l == 0 else 3)
    done(f'drum_LOD{l}', .6, .5)
RED = 'c8452f'
for l in (0, 1):                                                                      # dais du roi : perches gainées, vélum bordé, lambrequin, tenture de fond, nattes, offrandes (emplacement et détail ROUGE)
    new(); fine = l == 0; w, y0, y1, h0, h1 = 1.72, -1.30, -.10, 2.74, 2.52; PS = [(-w, y0, h0), (w, y0, h0), (w, y1, h1), (-w, y1, h1)]
    for x, y, z in PS:
        n = 14 if fine else 4; turned([(.10, 0), (.115, .015), (.115, .07), (.085, .10), (.06, .13)], n, ['a3472f'] * 4, x=x, y=y) if fine else None
        pole((x, y, .08), (x, y, z + .12), .048, .042, n, 'e0b890')
        if fine:
            for q0, q1, row, t_ in ((.55, .80, 1, 'ffffff'), (1.45, 1.70, 2, 'ffffff')): pot([(.050, q0), (.056, q0 + .02), (.056, q1 - .02), (.049, q1)], [(0, 3, row, .06, .94, .25, t_)], n, x=x, y=y)
            turned([(.045, 0), (.085, .02), (.095, .05), (.07, .075), (.05, .09), (.075, .12), (.07, .17), (.035, .23), (.0, .27)], n, ['d08f33', 'd08f33', 'd08f33', '2f8178', '2f8178', '2f8178', '2f8178', '2f8178'], x=x, y=y, z=z + .08)
            for k in range(7): a = 2 * math.pi * k / 7; p_ = Vector((x, y, z + .28)); limb([p_, p_ + Vector((math.cos(a) * .07, math.sin(a) * .07, .16)), p_ + Vector((math.cos(a) * .20, math.sin(a) * .20, .24))], .012, .004, 4, ['2f9a6c', '2f8178', '2f6fa3'][k % 3], 'earth')
    for a, c in ((0, 1), (1, 2), (2, 3), (3, 0)): pole(PS[a], PS[c], .032, .030, 8 if fine else 3, 'c89a68')
    # vélum : creux au centre, bord en redents, champ rouge, losanges au milieu
    P0_, P1_, P2_, P3_ = map(Vector, PS)
    def top(u, t): q = P0_ * (1 - u) * t + P1_ * u * t + P2_ * u * (1 - t) + P3_ * (1 - u) * (1 - t); g = math.sin(math.pi * u) * math.sin(math.pi * t); return q + Vector((0, 0, .035 - .24 * g + .012 * g * math.sin(u * 40 + t * 9)))
    sft = lambda u, t: .55 * math.sin(math.pi * u) * math.sin(math.pi * t); k_ = 1 if fine else 0
    b.cloth(top, [(0, .18, 2, .97, .04, 'ffffff', 2), (.18, .40, 0, .86, .32, RED, 3), (.40, .62, 1, .97, .04, 'ffffff', 3), (.62, .82, 0, .32, .86, RED, 3), (.82, 1., 2, .04, .97, 'ffffff', 2)], nu=24 if fine else 4, soft=sft, reps=1.4)
    # lambrequin sur trois côtés : plumes en relief sur la lisse, étoffe à redents, frange nouée
    for (a, c), m in zip(((0, 1), (1, 2), (3, 0)), (44, 16, 16)):
        A_, B_ = Vector(PS[a]), Vector(PS[c]); d_ = (B_ - A_).normalized(); o_ = d_.cross(Vector((0, 0, 1))).normalized(); m = m if fine else 3; ln_ = (B_ - A_).length
        if fine: b.strip3(tuple(A_ + o_ * .036 - Vector((0, 0, .10))), tuple(B_ + o_ * .036 - Vector((0, 0, .10))), .17, 3, .016, tris=60)
        val = lambda u, t: A_.lerp(B_, u) + o_ * (.030 + .022 * math.sin(u * ln_ * 17) * t) - Vector((0, 0, .06 + t * (.36 + .05 * abs(math.sin(u * ln_ * 5.6)))))
        b.cloth(val, [(0, .72, 2, .97, .04, 'ffffff', 3 if fine else 1), (.72, 1., 7, .97, .04, 'ffffff', 1)], nu=m, soft=lambda u, t: .75 * t, reps=ln_ / 2.4)
    # tenture de fond devant le passage : bordures, champ bleu-vert, peau de jaguar au centre
    n = 44 if fine else 4; back = lambda u, t: Vector((-w + .06 + u * (2 * w - .12), y1 - .02 + (.035 * math.sin(u * 47) + .02 * math.sin(u * 23 + 1)) * (.3 + .7 * t), h1 - .03 - t * (h1 - .12)))
    b.cloth(back, [(0, .12, 1, .97, .04, 'ffffff', 1), (.12, .32, 0, .86, .32, '3c8f8a', 2), (.32, .52, 0, .32, .86, '3c8f8a', 2), (.52, .72, 0, .86, .32, '3c8f8a', 2), (.72, .84, 2, .97, .04, 'ffffff', 1), (.84, .95, 1, .97, .04, 'ffffff', 1), (.95, 1., 7, .97, .04, 'ffffff', 1)], nu=n, soft=lambda u, t: .45 * t * t, reps=1.35)
    pelt = lambda u, t: back(.5 + (u - .5) * (.30 + .05 * math.sin(t * 11)), .16 + t * .50) + Vector((0, -.05, 0)); b.cloth(pelt, [(0, .33, 5, .95, .05, 'ffffff', 2), (.33, .66, 5, .05, .95, 'ffffff', 2), (.66, 1., 5, .95, .05, 'ffffff', 2)], nu=14 if fine else 2, soft=lambda u, t: .45 * (.16 + .5 * t) ** 2, reps=.42)
    # sol : grande natte bordée, natte fine, coussin de peau sous les pieds
    mat_ = lambda x0, x1, ya, yb, z, segs, rp: b.cloth(lambda u, t: (x0 + (x1 - x0) * u, yb + (ya - yb) * t, z + (.004 * math.sin(u * 31) * math.sin(t * 9) if fine else 0)), segs, nu=10 if fine else 1, reps=rp)
    mat_(-1.55, 1.55, -1.18, -.16, .014, [(0, .25, 3, .95, .05, 'ffffff', 2), (.25, .5, 3, .05, .95, 'ffffff', 2), (.5, .75, 3, .95, .05, 'ffffff', 2), (.75, 1., 3, .05, .95, 'ffffff', 2)], 1.3)
    mat_(-.62, .62, -1.22, -.86, .024, [(0, .5, 5, .95, .05, 'ffffff', 2), (.5, 1., 5, .05, .95, 'ffffff', 2)], .5)
    if fine:                                                                          # offrandes : fèves de cacao, épis de maïs, vases peints
        pot([(.10, 0), (.155, .05), (.17, .12), (.165, .17), (.18, .19)], [(0, 4, 4, .05, .95, .5, 'ffffff')], 22, x=1.22, y=-.50, z=.02, cap=(.16, .165, '3a2418')); heap(1.22, -.50, .19, .15, 70, .017, ['5a2f1c', '6e3a22', '4a2516', '7a4428'], 7)
        pot([(.12, 0), (.18, .05), (.20, .11), (.21, .16)], [(0, 3, 4, .05, .95, .6, 'ffffff')], 22, x=-1.20, y=-.52, z=.02, cap=(.19, .14, '6a5030')); q = np.random.default_rng(9)
        for k in range(13): a = k * 2.4; r_ = .035 * math.sqrt(k) + .01; c = Vector((-1.20 + r_ * math.cos(a), -.52 + r_ * math.sin(a), .18 + .05 * (1 - r_ / .14))); t = Vector((q.normal(), q.normal(), .35)).normalized() * .085; limb([c - t, c, c + t], .024, .010, 7, ['e6b733', 'd99a3a', 'b8402a', 'efe0be'][k % 4], 'earth')
        for x, y, sc in ((1.02, -.86, 1.), (1.30, -.88, .8), (-1.02, -.90, .9)): pot([(.055 * sc, 0), (.075 * sc, .012), (.078 * sc, .10 * sc), (.074 * sc, .20 * sc), (.082 * sc, .215 * sc)], [(0, 4, 6, .02, .98, .5, 'ffffff')], 20, x=x, y=y, z=.02, cap=(.068 * sc, .185 * sc, '3a2018'))
    done(f'canopy_LOD{l}', .55, .7)
for l in (0, 1):                                                                      # étendard : hampe, traverse, étoffe pendante, plumet
    new(); fine = l == 0; H_ = 3.5; pole((0, 0, 0), (0, 0, H_), .036, .026, 10 if fine else 3, 'd8b48c'); pole((-.36, -.03, H_ - .22), (.36, -.03, H_ - .22), .018, n=6 if fine else 3, col='c89a68')
    ban = lambda u, t: Vector((-.32 + .64 * u, -.055 + .02 * math.sin(u * 9 + t * 5), H_ - .22 - 1.55 * t)); b.cloth(ban, [(0, .17, 1, .97, .04, 'ffffff', 2), (.17, .40, 0, .86, .32, RED, 3), (.40, .60, 2, .97, .04, 'ffffff', 3), (.60, .80, 0, .86, .32, RED, 3), (.80, .92, 1, .97, .04, 'ffffff', 2), (.92, 1., 7, .97, .04, 'ffffff', 1)], nu=8 if fine else 2, soft=lambda u, t: .95 * t, reps=.27)
    if fine:
        turned([(.03, 0), (.07, .02), (.075, .06), (.05, .09), (.03, .11)], 12, ['d08f33', 'd08f33', '2f8178', '2f8178'], z=H_ - .06)
        for k in range(11): a = 2 * math.pi * k / 11; p_ = Vector((0, 0, H_ + .03)); r_ = .22 + .05 * (k % 2); limb([p_, p_ + Vector((math.cos(a) * r_ * .4, math.sin(a) * r_ * .4, .24)), p_ + Vector((math.cos(a) * r_, math.sin(a) * r_, .36))], .016, .005, 4, ['2f9a6c', '2f8178', '2f6fa3', 'b3261a'][k % 4], 'earth')
        for z in (1.0, 1.9): pot([(.034, z), (.041, z + .015), (.041, z + .16), (.033, z + .175)], [(0, 3, 1, .06, .94, .2, 'ffffff')], 10)
        turned([(.17, 0), (.18, .03), (.15, .16), (.06, .22)], 14, ['c8bfa6'] * 3, mat='stucco')
    done(f'standard_LOD{l}', .4, .5)
print('total', sum(map(tris, O))); export('props', O, cbits=8, quality=80, pos=0)
