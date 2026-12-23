"""village_court.glb : terrain de village, mêmes plans de collision qu'à Copán, en matériaux simples (ROUGE : aucun terrain de ce rang n'est décrit dans nos sources).
Murets de moellons sous enduit de terre, pentes damées puis passées au lait de chaux, rives de bois, filets d'hématite. Repère Blender (x est, y nord)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
from mathutils import noise as N_
reset(); np.random.seed(11); rng = np.random.default_rng(11)
AX, AZ = COURT['alley']['halfWidth'], COURT['alley']['halfLength']; EX, ED = COURT['endZone']['halfWidth'], COURT['endZone']['depth']; BZ = AZ + ED
LIP, DEP, TOP = COURT['bench']['lipHeight'], COURT['bench']['slopeDepth'], COURT['bench']['topHeight']; WALL = TOP + COURT['upperWall']['height']; SX = AX + DEP; PX = SX + 4.2
M = std_materials(); M['daub'] = material('MAT_daub', 'stucco_col', 'stucco_nrm', 'stucco_orm', nscale=.8)
b = MB(); r3 = MB()
nz = lambda p, s=1., o=4: .5 + .5 * N_.fractal(Vector(p) * s, 1., 2., o)
EARTH, DARK, LIME, STRAW, RED = 'a8794c', '7d5433', 'e2d2ae', 'c39a63', '8f3322'
def pole(p, q, r, r1=None, n=8, col='c9a577', mb=None):
    p, q = Vector(p), Vector(q); r1 = r1 or r; d = (q - p).normalized(); u = d.orthogonal().normalized(); v = d.cross(u); L = (q - p).length; k = max(1, round(L / 1.1)); mb = mb or b
    P = [[tuple(p + d * L * j / k + (u * math.cos(2 * math.pi * i / n) + v * math.sin(2 * math.pi * i / n)) * (r + (r1 - r) * j / k) * (1 + .10 * N_.noise((p + d * L * j / k) * 1.7 + Vector((i, 0, 0)))) + Vector((0, 0, .008 * N_.noise((p + d * L * j / k) * .9)))) for j in range(k + 1)] for i in range(n + 1)]
    mb.grid(P, 'wood', col, uv=lambda i, j: (L * j / k / 1.4, i / n * .5))
    for j, s in ((0, -1), (k, 1)): c = [P[i][j] for i in range(n)]; mb.face(c if s > 0 else c[::-1], 'wood', 'd8bd92')
# ---- sol : terre damée, piste claire polie au milieu, bords plus sombres
def soil(p, c):
    a = nz(p, .35); f = nz(p, 1.7); lane = math.exp(-(p.x / 2.6) ** 2) if abs(p.y) < BZ else 0; ed = max(0, 1 - max(0, AX - abs(p.x)) / .35) if abs(p.y) < AZ else 0
    return cmix(cmix(cmix(EARTH, 'c49a68', a), 'd8b98a', lane * (.25 + .45 * f)), DARK, .5 * ed + .22 * max(0, f - .62) * 2)
def wearf(P, k=.10): return lambda i, j: float(np.clip(k + .5 * max(0, nz(P[i][j], .8) - .56) * 2, 0, .8))
def floor(x0, x1, y0, y1, st=.45):
    nx, ny = max(2, round((x1 - x0) / st)), max(2, round((y1 - y0) / st)); P = [[(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, min(.001, .012 * (nz((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 0), .7) - .62)) if 0 < i < nx and 0 < j < ny else 0) for j in range(ny + 1)] for i in range(nx + 1)]
    b.grid(P, 'daub', EARTH, fn=soil, wear=wearf(P))
floor(-AX - .16, AX + .16, -AZ, AZ); floor(-EX - .5, EX + .5, AZ, BZ + .5); floor(-EX - .5, EX + .5, -BZ - .5, -AZ)
for y, h in ((0, AX), (BZ, EX), (-BZ, EX)):                                          # lignes de chaux versée, larges et irrégulières
    n = round(2 * h / .16); b.grid([[(-h + 2 * h * i / n, y + s * (.055 + .022 * N_.noise(Vector((i * .55, y, s))) + .012 * N_.noise(Vector((i * 1.9, y, s * 3)))), .0045) for s in (-1, 1)] for i in range(n + 1)], 'daub', 'efe6cc', wear=lambda i, j: float(np.clip(.22 + .5 * N_.noise(Vector((i * .4, y, 2))), .05, .7)))
SL = math.hypot(DEP, TOP - LIP); sd = Vector((DEP, 0, TOP - LIP)).normalized(); sn = Vector((-(TOP - LIP), 0, DEP)).normalized()
for side in (0, 180):
    T_ = b.at(yaw=side); b.push(T_); r3.push(T_); W_ = lambda p: T_ @ Vector(p)
    # muret bas : moellons sous enduit de terre éclaté, chape arrondie passée à la chaux
    def low(p, c): return cmix(cmix(c, STRAW, .5 * nz(p, .9)), DARK, .55 * math.exp(-max(0, p.z) / .10))
    b.plastered((AX + .010, AZ, 0), (AX + .010, -AZ, 0), LIP - .055, 'c0935f', seed=31 + side, chips=26, thick=.012, tile=.5, fine=.055, fn=low, course=.15, wide=.27, low=.8, mat='daub', plain=5)
    b.sweep((AX, AZ, LIP), (AX, -AZ, LIP), [(LIME, .22, [(.0, -.062, .4), (.014, -.048, .9), (.016, -.022, 1.), (.004, -.002, 1.), (-.03, .008, .6), (-.10, .055)])], seg=.13, chip=.014, mat='daub')
    # pente : lait de chaux usé jusqu'à la terre aux couloirs de balle, coulures, reprises plus sombres
    P = lambda t, y, h=0.: tuple(Vector((AX, y, LIP)) + sd * (t * SL) + sn * h)
    reps = [(rng.uniform(-12, 12), rng.uniform(.15, .85), rng.uniform(.4, 1.3), rng.uniform(.07, .16)) for _ in range(9)]; run = [(rng.uniform(-13, 13), rng.uniform(.10, .26), rng.uniform(.4, 1)) for _ in range(16)]
    def lime(y, t):
        q = Vector((y, t * SL, side)); g = nz(q, .5) * .6 + nz(q, 1.6) * .4; ball = max(s * math.exp(-((y - a - .25 * math.sin(t * 5 + a)) / w) ** 2) * math.exp(-((t - .28) / .33) ** 2) for a, w, s in run); foot = math.exp(-t / .07); return float(np.clip(.98 - 1.5 * max(0, g - .44) - .75 * ball - .7 * foot, 0, 1))
    n, m = round(2 * AZ / .15), 42; e_ = lambda i, j: min(1, 6 * min(i / n, 1 - i / n, j / m, 1 - j / m)); YT = lambda i, j: (AZ - 2 * AZ * i / n, .012 + .982 * j / m)
    G_ = [[P(YT(i, j)[1], YT(i, j)[0], e_(i, j) * (.016 * (nz((YT(i, j)[0], YT(i, j)[1] * 6, side), .5) - .5) + .006 * (nz((YT(i, j)[0], YT(i, j)[1] * 6, side), 2.2) - .5))) for j in range(m + 1)] for i in range(n + 1)]
    i0 = len(b.C); b.grid(G_, 'daub', EARTH, wear=lambda i, j: float(np.clip(.60 - .56 * lime(*YT(i, j)), .03, .62)))
    k = i0
    for i in range(n):
        for j in range(m):
            for a, c in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                y, t = YT(a, c); l = lime(y, t); col = cmix(cmix(STRAW, EARTH, nz((y, t * 6, side), .8)), LIME, .25 + .75 * l)
                for ry, rt, rw, rh in reps:
                    d = max(abs(y - ry) / rw, abs(t - rt) / rh) + .35 * (nz((y, t * 6, 5), 1.4) - .5)
                    if d < 1: col = cmix(col, 'b98a58', .55 * min(1, (1 - d) * 5))
                b.C[k] = cmix(col, DARK, .30 * math.exp(-(1 - t) / .03) + .18 * max(0, nz((y * 3.2, t, side), 1.1) - .6) * (t > .5) * 2); k += 1
    # filets d'hématite tracés à la main : cadre du jeu et axe
    def line(p0, p1, w, col='9c3a28'):
        L = math.dist(p0, p1) * 1.; k_ = max(2, round(max(abs(p1[0] - p0[0]), abs(p1[1] - p0[1]) * SL) / .15)); hor = abs(p1[0] - p0[0]) > .01
        def at(i, s): y = p0[0] + (p1[0] - p0[0]) * i / k_; t = p0[1] + (p1[1] - p0[1]) * i / k_; o = s * w * (.5 + .22 * N_.noise(Vector((i * .5, y, s)))) + .012 * N_.noise(Vector((i * .17, t, 1))); y, t = (y, t + o / SL) if hor else (y - o, t); i_, j_ = (AZ - y) / (2 * AZ) * n, (t - .012) / .982 * m; return P(t, y, .006 + min(1, max(0, 6 * min(i_ / n, 1 - i_ / n, j_ / m, 1 - j_ / m))) * (.016 * (nz((y, t * 6, side), .5) - .5) + .006 * (nz((y, t * 6, side), 2.2) - .5)))
        r3.grid([[at(i, s) for s in (-1, 1)] for i in range(k_ + 1)], 'daub', col, wear=lambda i, j: float(np.clip(.32 + .6 * N_.noise(Vector((i * .23, p0[0], p0[1] * 9))), .08, .75)))
    line((AZ - .35, .075), (-AZ + .35, .075), .075); line((AZ - .35, .93), (-AZ + .35, .93), .06); line((.42, .075), (.42, .93), .05); line((-.42, .075), (-.42, .93), .05)
    for y in (AZ - .35, -AZ + .35): line((y, .075), (y, .93), .06)
    # mur haut : moellons et enduit, bande rouge, rive de rondins
    def up(p, c): return cmix(cmix(c, STRAW, .55 * nz(p, .8)), DARK, .35 * max(0, nz((p.x * 3, p.y * 3, p.z * .6), 1.) - .55) * 2)
    H = WALL - TOP; b.plastered((SX + .010, AZ, TOP - .02), (SX + .010, -AZ, TOP - .02), H - .10, 'd3b382', seed=57 + side, chips=24, thick=.012, tile=.55, fine=.055, fn=up, course=.17, wide=.32, low=.35, mat='daub', plain=5)
    n2 = 150; r3.grid([[(SX - .0060, AZ - 2 * AZ * i / n2, TOP + (.13, .31)[s] + .014 * N_.noise(Vector((i * .35, s * 4, side)))) for s in (0, 1)] for i in range(n2 + 1)], 'daub', RED, wear=lambda i, j: float(np.clip(.24 + .6 * N_.noise(Vector((i * .31, j, 7))), .06, .75)))
    y = AZ
    while y > -AZ + .2: L = min(rng.uniform(2.6, 4.2), y + AZ); L = L if y - L > -AZ + 1 else y + AZ; pole((SX + .072, y + (.012 if y < AZ else -.006), WALL - .074), (SX + .072, y - L + .006, WALL - .074), .083, .076, 10, ['c9a577', 'b8946a', 'd6b88c'][int(rng.integers(3))]); y -= L
    y = AZ - .8
    while y > -AZ: pole((SX + .35, y, WALL - .10), (SX - .012, y, WALL - .165), .035, .032, 7, 'b08d62'); y -= rng.uniform(1.7, 2.3)
    # dessus piétiné et revers de terre
    def top(p, c): return cmix(cmix(EARTH, 'c9a372', nz(p, .5)), '8a7a48', .55 * max(0, (abs(p.x) - SX - 2.6) / 1.6) * nz(p, 1.3))
    nx = 9; ny = 56; G2 = [[(SX + .12 + (PX - SX - .12) * i / nx, -AZ + 2 * AZ * j / ny, WALL - .012 + .010 * nz((i * .5, j * .5, side), 1.)) for j in range(ny + 1)] for i in range(nx + 1)]; b.grid(G2, 'daub', EARTH, fn=top, wear=wearf(G2, .15))
    BX = SX + 11.; G3 = [[(PX + (BX - PX) * i / 10, -AZ + 2 * AZ * j / 40, WALL - .01 - (WALL + .35) * (i / 10) ** 1.12 + (.10 * (nz((i * .6, j * .5, side + 2), .8) - .5) if 0 < i < 10 else 0)) for j in range(41)] for i in range(11)]; b.grid(G3, 'daub', EARTH, fn=lambda p, c: cmix(cmix('9a7446', '7d7440', nz(p, .5)), '6c7638', .6 * max(0, nz(p, 1.6) - .45) * 2), wear=.2)
    # joues : enduit, chaînage de grosses pierres d'angle, revers
    for sy in (1, -1):
        y = sy * AZ; pts = [(AX, LIP), (SX, TOP), (SX + .02, WALL - .02), (PX, WALL - .01)] + [(PX + (BX - PX) * i / 6, WALL - .01 - (WALL + .35) * (i / 6) ** 1.12) for i in range(1, 7)]; X_, Z_ = zip(*pts); n_ = 48; Gx = [AX + (BX - AX) * i / n_ for i in range(n_ + 1)]; Gx = sorted(Gx + [SX, SX + .02])
        G4 = [[(x, y, max(0, float(np.interp(x, X_, Z_))) * j / 10) for j in range(11)] for x in Gx]; b.grid(G4, 'daub', 'b98c59', fn=low, wear=lambda i, j: .10 + .45 * (j == 0) + .35 * max(0, nz((G4[i][j][0], G4[i][j][2], sy), .9) - .5), flip=sy > 0)
        a, c = (P(0, y), P(1, y)); a, c = (a, c) if sy < 0 else (c, a); b.sweep(a, c, [(LIME, .25, [(.0, -.10, .4), (.013, -.08, 1.), (.015, -.02, 1.), (.0, .0, 1.), (-.05, .010)])], up=sn, seg=.13, chip=.014, mat='daub')
        z = 0
        for k in range(3):                                                            # pierres d'angle au pied, à 2 cm au plus du plan
            h = LIP / 3 - .02; w = (.42, .30, .38)[k]; ys = sorted((y + sy * .018, y - sy * (.30, .42, .26)[k])); b.box(AX - .012, AX + w, *ys, z + .006, z + h, ['b5a88a', 'a4977a', 'bfb194'][k], ch=.022, taper=.004); z += h + .008
    b.pop(); r3.pop()
court = b.build('BLD_VillageCourt', M, weather=.6); rel = r3.build('BLD_VillageRelief', M)
bake_ao_vertex(court, 2.2, 48, .72)
print('village', tris(court), 'relief', tris(rel)); export('village_court', [court, rel])
