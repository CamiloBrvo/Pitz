"""court.glb : terrain A-III. Dimensions lues dans court.json. Repère Blender (x est, y nord)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
reset(); np.random.seed(3)
AX, AZ = COURT['alley']['halfWidth'], COURT['alley']['halfLength']; EX, ED = COURT['endZone']['halfWidth'], COURT['endZone']['depth']
LIP, DEP, TOP = COURT['bench']['lipHeight'], COURT['bench']['slopeDepth'], COURT['bench']['topHeight']; WALL = TOP + COURT['upperWall']['height']
SX = AX + DEP; BZ = AZ + ED; PX = SX + 2 * (COURT['building']['width'] / 2 + 1)      # bord extérieur de la plateforme = collision
G = 32.; GX = 26.; GS = 24.                                                         # emprise du fichier
M = std_materials()
M['floor'] = material('MAT_court_floor', 'floor_col', 'floor_nrm', 'floor_orm', vcol=False); M['bank'] = material('MAT_court_bank', 'bank_col', 'bank_nrm', 'bank_orm', vcol=False)
import mathutils
def nz(p, s=1.): return mathutils.noise.fractal(Vector(p) * s, 1., 2., 4)
b = MB(); r3 = MB()                                                                 # corps ; reliefs rapportés (sans atlas d'occlusion)
fuv = lambda x, y: ((x + 7) / 14, (y + 20) / 40)
def fl(x0, x1, y0, y1):
    """sol à peine ondulé (3 mm), jamais au-dessus du plan de collision de plus d'un millimètre."""
    nx, ny = max(2, round((x1 - x0) / .7)), max(2, round((y1 - y0) / .7)); P = [[(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, min(.001, .003 * nz((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 0), .8)) if 0 < i < nx and 0 < j < ny else 0) for j in range(ny + 1)] for i in range(nx + 1)]
    b.grid(P, 'floor', 'ffffff', uv=lambda i, j: fuv(P[i][j][0], P[i][j][1]))
fl(-AX, AX, -AZ, AZ); fl(-EX, EX, AZ, BZ); fl(-EX, EX, -BZ, -AZ)
# parvis autour (stuc usé, plus terreux loin du jeu)
def ground(p, c): t = .5 + .5 * nz(p, .22); u = .5 + .5 * nz(p, .9); return cmix(cmix('dcc395', 'c4a271', t), 'eddcb6', u * .4)
def gr(x0, x1, y0, y1, s=1.6): b.quad((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0), 'stucco', 'cream', max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s)), ground)
for s in (-1, 1):
    a, c = sorted((s * EX, s * GX)); gr(a, c, -BZ, -AZ); a, c = sorted((s * PX, s * GX)); gr(a, c, -AZ, AZ)
gr(-GX, GX, -GS, -BZ)
def wall_col(p, c):
    n = .5 + .5 * nz(p, .6); f = .5 + .5 * nz(p, 2.5); return c * (.84 + .24 * n) * np.array([1, 1 - .03 * f, 1 - .07 * f])
SL = math.hypot(DEP, TOP - LIP); sdir = Vector((DEP, 0, TOP - LIP)).normalized(); snor = Vector((-(TOP - LIP), 0, DEP)).normalized()
BW = 1.3                                                                            # largeur de la bande inscrite
for side in (0, 180):
    T_ = b.at(yaw=side); b.push(T_); r3.push(T_)                                     # côté est, puis rotation pour l'ouest
    P = lambda t, y, h=0.: tuple(Vector((AX, y, LIP)) + sdir * (t * SL) + snor * h)
    # muret bas : plinthe, gorge, boudin d'ocre, arête crème ébréchée (relief de 2 cm au plus autour du plan de collision)
    b.sweep((AX, AZ, 0), (AX, -AZ, 0), [('5e1a15', .30, [(.016, 0), (.018, .05), (.017, .128, .5), (.008, .140)]), ('2a211c', .05, [(-.014, .142), (-.016, .158)]), ('a2321f', .10, [(-.014, .160), (-.012, .215), (-.014, .270)]),
        ('d08f33', .10, [(-.012, .272), (.006, .280), (.013, .300, .4), (.013, .318, .4), (.006, .338), (-.010, .346)]), ('2a211c', .05, [(-.014, .348), (-.014, .362)]), ('8a2519', .16, [(-.012, .364), (-.004, .400), (.006, .424)]),
        ('efe0be', .22, [(.008, .426, .3), (.014, .446, .8), (.012, .474, 1.), (.0, .494, 1.), (-.018, .503, .6), (-.05, .518 + .012)])], seg=.14, chip=.013)
    # pente : nappe ondulée au centimètre, peinture unique (atlas : est en haut, ouest en bas, u vers le nord réel)
    v0 = .5 if side == 0 else 0.; sg = 1 if side == 0 else -1; nu, nv = 200, 40; t0, t1 = .006, .95
    def bankP(i, j, y0, y1, n): y = y1 + (y0 - y1) * i / n; t = t0 + (t1 - t0) * j / nv; e = min(1, 6 * min(i / n, 1 - i / n, j / nv, 1 - j / nv)); w = (T_ @ Vector((AX, y, 0))); return P(t, y, e * (.007 * nz((t * 6, w.y, side), .55) + .003 * nz((t * 6, w.y, side), 1.9)))
    for y0, y1 in ((BW / 2 - .03, AZ), (-AZ, -BW / 2 + .03)):
        n = round((y1 - y0) / .15); G_ = [[bankP(i, j, y0, y1, n) for j in range(nv + 1)] for i in range(n + 1)]
        b.grid(G_, 'bank', 'ffffff', uv=lambda i, j: ((sg * (y1 + (y0 - y1) * i / n) + 14) / 28, v0 + .5 * (t0 + (t1 - t0) * j / nv)))
    # moulure haute de la pente, interrompue par la bande
    for a, c in ((AZ, BW / 2 - .03), (-BW / 2 + .03, -AZ)):
        A_, B_ = P(.936, a), P(.936, c); h = SL * .064
        b.sweep(A_, B_, [('2a211c', .05, [(-.004, 0), (.002, .012)]), ('efe0be', .16, [(.004, .014, .3), (.016, .030, .9), (.019, .055, 1.), (.016, .085, .8), (.006, .10)]), ('d08f33', .08, [(.002, .102), (.008, .13), (.008, .20), (.002, .225)]), ('5e1a15', .08, [(-.002, .227), (.0, h)])], up=sdir, seg=.12, chip=.010)
    # bande surélevée en travers de la banquette : blocs usés, volontairement illisibles (relief total 2 cm)
    y1, y0 = BW / 2, -BW / 2; b.quad(P(0, y1, -.012), P(0, y0, -.012), P(.998, y0, -.012), P(.998, y1, -.012), 'stucco', '8a2519', 4, 20, wall_col)
    for q in range(2): r3.strip3(P(.012, (-.575, .005)[q]), P(.996, (-.575, .005)[q]), .57, 6 + q, .0135, up=(0, 1, 0), off=q * 3, base=.0035, tris=480)
    for a, up in ((y1, -1), (y0, 1)):
        p, q = (P(0, a), P(.998, a)); b.sweep(*((p, q) if up > 0 else (q, p)), [('d08f33', .14, [(.0, .0, .2), (.012, .006, .5), (.018, .022, 1.), (.018, .046, 1.), (.010, .062, .5), (.002, .068)])], up=(0, up, 0), seg=.08, chip=.008)
    # mur haut : tore, frise de volutes sculptées sur fond creusé, corniche
    X = SX; H = WALL - TOP
    b.sweep((X, AZ, TOP), (X, -AZ, TOP), [('5e1a15', .18, [(.014, -.09), (.018, .03), (.018, .085, .5), (.008, .105)]), ('efe0be', .16, [(.0, .107), (.012, .118, .7), (.014, .135, .9), (.004, .152, .4)]), ('8a2519', .08, [(-.018, .154), (-.034, .158), (-.034, .686), (-.018, .690)]),
        ('efe0be', .14, [(-.006, .692, .3), (.010, .704, .8), (.012, .722, .8), (.0, .738)]), ('2a211c', .04, [(-.008, .74), (-.008, .752)]), ('d08f33', .10, [(-.004, .754), (.010, .768, .4), (.012, .786, .4), (.0, .80)]), ('efe0be', .20, [(.004, .802), (.014, .83, .7), (.018, .865, 1.), (.010, .890, 1.), (-.012, .902, .5), (-.05, .904)])], seg=.11, chip=.014)
    r3.strip3((X, AZ, TOP + .156), (X, -AZ, TOP + .156), .53, 1, .029, base=-.018, tris=460)
    # dessus de plateforme
    def plat(p, c): t = .5 + .5 * nz(p, .5); return cmix('e0caa0', 'c4a57a', t * .8)
    b.quad((X + .05, -AZ, WALL), (PX, -AZ, WALL), (PX, AZ, WALL), (X + .05, AZ, WALL), 'stucco', 'cream', 9, 28, plat)
    # joues nord et sud de la banquette
    for sy in (1, -1):
        y = sy * AZ; o = sy < 0; n = 24; zz = lambda t: LIP + (TOP - LIP) * t; xx = lambda t: AX + DEP * t
        G_ = [[(xx(i / n), y, .30 + (zz(i / n) - .24 - .30) * max(0, (zz(i / n) - .24 - .30)) / max(1e-6, abs(zz(i / n) - .24 - .30)) * j / 6) for j in range(7)] for i in range(n + 1)]
        b.grid(G_, 'stucco', '93291b', fn=wall_col, wear=lambda i, j: .28 * (j == 0) + .10, flip=not o)
        p, q = (AX, y, LIP), (X, y, TOP); p, q = (p, q) if o else (q, p); b.sweep(p, q, [('d08f33', .10, [(-.0, -.24 * 1.14), (.012, -.225), (.012, -.17), (.0, -.158)]), ('efe0be', .20, [(.0, -.156, .3), (.014, -.13, .8), (.018, -.05, 1.), (.010, -.012, 1.), (-.01, .0, .6)])], up=(-(TOP - LIP) / SL * 1, 0, DEP / SL), seg=.09, chip=.014)
        p, q = (AX, y, 0), (X, y, 0); p, q = (p, q) if o else (q, p); b.sweep(p, q, [('5e1a15', .30, [(.016, 0), (.018, .22, .4), (.010, .245)]), ('efe0be', .15, [(.006, .247), (.012, .262, .8), (.010, .285, .8), (-.002, .302)])], seg=.12)
    b.pop(); r3.pop()

# escaliers : au sud de chaque plateforme (z=+14 vers le sud) et à l'extérieur (x=±18)
n = 11; tr = .34
def panel(q, col='93291b', nu=6, nv=4, fn=None): b.quad(*q, 'stucco', col, nu, nv, fn or wall_col)
for s in (-1, 1):
    xm = s * (SX + PX) / 2; w = PX - SX - 1.6
    b.push(b.at(xm, -AZ - n * tr, 0, 0)); b.stairs2(w, n, WALL / n, tr, side=False, chip=.012); b.pop()
    for q in (-1, 1):                                                                # rampes latérales pleines, dessus mouluré
        x0 = xm + q * (w / 2 + .4); b.push(b.at(x0, -AZ - n * tr - .25, 0)); L = n * tr + .25; ww = .4; sl_ = Vector((0, L, WALL + .02 - .45)); u_ = Vector((0, -sl_.z, sl_.y)).normalized()
        panel([(-ww, 0, 0), (ww, 0, 0), (ww, 0, .45), (-ww, 0, .45)], 'efe0be', 3, 2)
        b.quad((-ww + .05, 0, .455), (ww - .05, 0, .455), (ww - .05, L, WALL + .025), (-ww + .05, L, WALL + .025), 'stucco', 'efe0be', 3, 12, wall_col)
        for p, r_ in (((ww, 0, .45), (ww, L, WALL + .02)), ((-ww, L, WALL + .02), (-ww, 0, .45))): b.sweep(p, r_, [('efe0be', .22, [(.0, -.16, .3), (.016, -.14, .8), (.018, -.03, 1.), (.0, .0, 1.), (-.05, .008, .4)])], up=u_, seg=.12, chip=.014)
        for sx in (-1, 1):
            N_ = 10; G_ = [[(sx * ww, L * i / N_, (.45 + (WALL - .43) * i / N_ - .15) * j / 5) for j in range(6)] for i in range(N_ + 1)]; b.grid(G_, 'stucco', '93291b', fn=wall_col, wear=lambda i, j: .25 * (j == 0) + .08, flip=sx < 0)
        b.pop()
    # côté extérieur : gradins sur toute la longueur, massifs aux angles
    no = 9; to = .42; ro = WALL / no
    b.push(b.at(s * (PX + no * to), 0, 0, 90 if s > 0 else -90)); b.stairs2(2 * AZ - 6, no, ro, to, side=False, seg=.7); b.pop()
    for q in (-1, 1):
        y0, y1 = sorted((q * (AZ - 3), q * AZ))
        for k, (e, z) in enumerate(((no * to, WALL / 3), (no * to * 2 / 3, WALL * 2 / 3), (no * to / 3, WALL))):
            x0, x1 = sorted((s * (PX - .02), s * (PX + e))); b.box(x0, x1, y0, y1, z - WALL / 3, z, 'red', tcol='e4cd9f', seg=1.2)
            f = {1: ((x1, y0, z - .34), (x1, y1, z - .34)), -1: ((x0, y1, z - .34), (x0, y0, z - .34))}[s]; o = .012 * s; b.strip((f[0][0] + o, f[0][1], f[0][2]), (f[1][0] + o, f[1][1], f[1][2]), .28, 0)
    y = -AZ; q = [(s * SX, y, 0), (s * PX, y, 0), (s * PX, y, WALL), (s * SX, y, WALL)]; panel(q if s > 0 else [q[1], q[0], q[3], q[2]], nu=9, nv=5)

# extrémité nord : gradins fermant le terrain de façade à façade, massif jusqu'à la place
nr = 6; rr = .4; tt = .8; HN = nr * rr; YN = BZ + nr * tt
b.push(b.at(0, BZ, 0)); b.stairs2(2 * EX, nr, rr, tt, col='e2cca0', seg=.2, bev=.05, chip=.022, side=False, worn=.018); b.pop()
for i in (0, 2, 4): r3.strip3((-EX, BZ + i * tt + .004, i * rr + .10), (EX, BZ + i * tt + .004, i * rr + .10), .20, 0, .012, tris=70)
top = lambda p, c: ground(p, c)
YE = 30.6
b.quad((-PX, YN, HN), (PX, YN, HN), (PX, YE, HN), (-PX, YE, HN), 'stucco', 'cream', 24, 4, top)
for s in (-1, 1):                                                                   # retours latéraux : trois degrés vers la zone de fond
    for k in range(3):
        x0 = EX + k * 1.0; z0, z1 = k * .8, (k + 1) * .8; x1 = EX + (k + 1) if k < 2 else PX
        a, c = (s * x0, YN, z0), (s * x0, AZ, z0); a, c = (a, c) if s > 0 else (c, a)
        b.sweep(a, c, [('5e1a15', .25, [(.0, 0), (.010, .10, .3), (.0, .13)]), ('93291b', .10, [(-.004, .132), (-.006, .40), (-.004, .74)]), ('efe0be', .22, [(.0, .742, .5), (.004, .765, 1.), (-.010, .79, 1.), (-.05, .80)])], seg=.14, chip=.018)
        r3.strip3((a[0] - s * .002, a[1], z0 + .30), (c[0] - s * .002, c[1], z0 + .30), .30, [1, 0, 1][k], .014, tris=110)
        t = [(s * (x0 + .05), AZ, z1), (s * x1, AZ, z1), (s * x1, YN, z1), (s * (x0 + .05), YN, z1)]; t = t if s > 0 else [t[1], t[0], t[3], t[2]]; b.quad(*t, 'stucco', 'cream', max(1, int(x1 - x0)), 8, top)
        if k < 2: q = [(s * x0, YN, z1), (s * x1, YN, z1), (s * x1, YN, HN), (s * x0, YN, HN)]; panel(q if s > 0 else [q[1], q[0], q[3], q[2]], nu=2, nv=2)
    # face nord de la plateforme au-dessus du massif
    q = [(s * PX, AZ, HN), (s * SX, AZ, HN), (s * SX, AZ, WALL), (s * PX, AZ, WALL)]; q = q if s > 0 else [q[1], q[0], q[3], q[2]]; panel(q, nu=9, nv=3)
    a, c = (s * PX, AZ + .004, WALL - .56), (s * SX, AZ + .004, WALL - .56); a, c = (a, c) if s > 0 else (c, a); r3.strip3(a, c, .42, 1, .03, tris=240); a, c = (*a[:2], WALL), (*c[:2], WALL); b.sweep(a, c, [('efe0be', .2, [(.0, -.12), (.018, -.10, .8), (.018, -.03, 1.), (.0, .0, 1.), (-.05, .004)])], seg=.12)
    # flanc extérieur
    q = [(s * PX, AZ, 0), (s * PX, YE, 0), (s * PX, YE, HN), (s * PX, AZ, HN)]; q = q if s > 0 else [q[1], q[0], q[3], q[2]]; panel(q, nu=8, nv=2)
    a, c = sorted((s * PX, s * GX)); gr(a, c, AZ, YE); 
# descente vers la Grande Place
b.push(b.at(0, YE + 6 * .5, 0, 180)); b.stairs(2 * PX, 6, .4, .5, col='e4cd9f', rcol='red', scol='red', seg=4); b.pop()
court = b.build('BLD_Court', M); rel = r3.build('BLD_CourtRelief', M)
# hypothèses, séparées pour pouvoir les retirer : trait de fond sud (nord identique au pied des gradins) et dalles sculptées du sol
h = MB()
for y in (-BZ,):
    for w, c, z in ((.11, '8c2a1c', .003), (.035, '2a211c', .005)): h.quad((-EX, y - w, z), (EX, y - w, z), (EX, y + w, z), (-EX, y + w, z), 'stucco', c, 28, 1, wall_col)
    for i in range(29): h.A.update({k: .35 + .25 * nz((k * .37, 1, 2)) for k in range(len(h.C))}); break
    for s in (-1, 1):
        x = s * (EX + .3); h.box(x - .22, x + .22, y - .22, y + .22, 0, .5, '93291b', taper=.05, tcol='efe0be', ch=.04, seg=.15); h.strip3((x - .19, y - .206, .15), (x + .19, y - .206, .15), .2, 0, .014, tris=300)
hyp = h.build('HYP_BackLineSouth', {**M})
k = MB(); M['marker'] = material('MAT_marker', 'marker_col', 'marker_nrm', 'marker_orm', vcol=False)
for y in (-9.5, 0, 9.5):                                                            # disque au ras du stuc, bord irrégulier
    ang = [2 * math.pi * i / 48 for i in range(48)]; ring = [(.5 + .470 * (1 + .006 * math.sin(7 * a + y)) * math.cos(a), .5 + .470 * (1 + .006 * math.sin(7 * a + y)) * math.sin(a)) for a in ang]
    ring.append(ring[0]); k.grid([[((u - .5) * q * 1.12, y + (v - .5) * q * 1.12, .0035) for q in (1, 0)] for u, v in ring], 'marker', 'ffffff', uv=lambda i, j: (.5, .5) if j else ring[i])
mk = k.build('HYP_FloorMarkers', M)
bake_ao_texture([court, hyp], 2048, 3.5, 64, 'court_ao')
print('court', tris(court), 'relief', tris(rel)); export('court', [court, rel, hyp, mk], quality=80)
