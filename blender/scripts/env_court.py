"""court.glb : terrain A-III. Dimensions lues dans court.json. Repère Blender (x est, y nord)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
reset(); np.random.seed(3)
AX, AZ = COURT['alley']['halfWidth'], COURT['alley']['halfLength']; EX, ED = COURT['endZone']['halfWidth'], COURT['endZone']['depth']
LIP, DEP, TOP = COURT['bench']['lipHeight'], COURT['bench']['slopeDepth'], COURT['bench']['topHeight']; WALL = TOP + COURT['upperWall']['height']
SX = AX + DEP; BZ = AZ + ED; PX = SX + 2 * (COURT['building']['width'] / 2 + 1)      # bord extérieur de la plateforme = collision
G = 32.; GX = 26.; GS = 24.                                                         # emprise du fichier
M = std_materials()
M['floor'] = material('MAT_court_floor', 'floor_col', 'stucco_nrm', 'floor_orm', nscale=.35, nrep=(5.6, 16), vcol=True)
import mathutils
def nz(p, s=1.): return mathutils.noise.fractal(Vector(p) * s, 1., 2., 4)
b = MB()
fuv = lambda x, y: ((x + 7) / 14, (y + 20) / 40)
def fl(x0, x1, y0, y1): b.quad((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0), 'floor', 'ffffff', uv=[fuv(x0, y0), fuv(x1, y0), fuv(x1, y1), fuv(x0, y1)])
fl(-AX, AX, -AZ, AZ); fl(-EX, EX, AZ, BZ); fl(-EX, EX, -BZ, -AZ)
# parvis autour (stuc usé, plus terreux loin du jeu)
def ground(p, c): t = .5 + .5 * nz(p, .22); u = .5 + .5 * nz(p, .9); return cmix(cmix('e2cb9c', 'cfae7c', t), 'eddcb6', u * .4)
def gr(x0, x1, y0, y1, s=2.): b.quad((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0), 'stucco', 'cream', max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s)), ground)
for s in (-1, 1):
    a, c = sorted((s * EX, s * GX)); gr(a, c, -BZ, -AZ); a, c = sorted((s * PX, s * GX)); gr(a, c, -AZ, AZ)
gr(-GX, GX, -GS, -BZ)

def slope_col(p, c):
    """rouge usé : plus pâle là où la balle et les corps glissent, plus sombre en haut."""
    x = abs(p.x); t = (x - AX) / DEP; n = .5 + .5 * nz(p, .8); f = .5 + .5 * nz(p, 2.0)
    c = cmix('a63420', '8c281b', t * .6); w = max(0, (.62 * n + .38 * f) - .47) * 2.1 * (1.15 - .7 * t); return cmix(c, 'cf8f6e', min(.5, w * .8))
def wall_col(p, c):
    n = .5 + .5 * nz(p, .6); f = .5 + .5 * nz(p, 2.5); c = c * (.90 + .14 * n) * np.array([1, 1 - .03 * f, 1 - .07 * f]); return cmix(c, 'd9a184', max(0, .5 * n + .5 * f - .5) * 1.3)
SL = math.hypot(DEP, TOP - LIP); sdir = Vector((DEP, 0, TOP - LIP)).normalized(); snor = Vector((-(TOP - LIP), 0, DEP)).normalized()
BW = 1.3                                                                            # largeur de la bande inscrite
for side in (0, 180):
    b.push(b.at(yaw=side))                                                          # côté est, puis rotation pour l'ouest
    P = lambda t, y, h=0.: tuple(Vector((AX, y, LIP)) + sdir * (t * SL) + snor * h)
    # lèvre : filets peints, arête blanchie
    b.strip((AX, AZ, 0), (AX, -AZ, 0), LIP - .02, 5, seg=4)
    b.quad((AX, AZ, LIP - .02), (AX, -AZ, LIP - .02), P(.004, -AZ), P(.004, AZ), 'stucco', 'white', 14, 1)
    # pente : deux pans de part et d'autre de la bande, bordures peintes
    for y0, y1 in ((BW / 2 + .1, AZ), (-AZ, -BW / 2 - .1)):
        b.quad(P(.004, y1), P(.004, y0), P(.945, y0), P(.945, y1), 'stucco', 'red', 56, 22, slope_col)
        b.strip(P(.945, y1), P(.945, y0), SL * .055 - .005, 5, up=sdir, seg=4)
    # joints des dalles sous le stuc : filets creux très discrets (plis de 6 mm)
    # bande surélevée en travers de la banquette (relief usé abstrait), +2,2 cm
    h = .022; y1, y0 = BW / 2, -BW / 2; t0, t1 = .0, .998
    b.strip(P(t0, 0, h), P(t1, 0, h), BW / 2 - .08, 6, up=(0, 1, 0), seg=3); b.strip(P(t0, y0 + .08, h), P(t1, y0 + .08, h), BW / 2 - .08, 7, up=(0, 1, 0), seg=3, off=.37)
    for a, c in ((y1 - .08, y1), (y0, y0 + .08)): b.quad(P(t0, c, h), P(t0, a, h), P(t1, a, h), P(t1, c, h), 'stucco', 'ochre', 1, 12)
    for a, s in ((y1, 1), (y0, -1)):
        q = [P(t0, a, h), P(t1, a, h), P(t1, a + s * .1, 0), P(t0, a + s * .1, 0)]; b.face(q if s < 0 else q, 'stucco', 'dred') if s > 0 else b.face(q[::-1], 'stucco', 'dred')
    b.face([P(t0, y1, h), P(t0, y1, -.0), P(t0, y0, 0), P(t0, y0, h)], 'stucco', 'ochre')
    # mur haut : rangs de perles, corps crème, volutes
    X = SX; H = WALL - TOP
    b.quad((X, AZ, TOP), (X, -AZ, TOP), (X, -AZ, TOP + .16), (X, AZ, TOP + .16), 'stucco', 'dred', 28, 1, wall_col)
    b.strip((X, AZ, TOP + .16), (X, -AZ, TOP + .16), .52, 1, seg=3)
    b.quad((X, AZ, TOP + .68), (X, -AZ, TOP + .68), (X, -AZ, WALL - .03), (X, AZ, WALL - .03), 'stucco', 'cream', 28, 1, wall_col)
    b.quad((X, AZ, WALL - .03), (X, -AZ, WALL - .03), (X + .03, -AZ, WALL), (X + .03, AZ, WALL), 'stucco', 'white', 14, 1)
    # dessus de plateforme
    def plat(p, c): t = .5 + .5 * nz(p, .5); return cmix('e6d2a8', 'd2b184', t * .8)
    b.quad((X + .03, -AZ, WALL), (PX, -AZ, WALL), (PX, AZ, WALL), (X + .03, AZ, WALL), 'stucco', 'cream', 9, 28, plat)
    # joues nord et sud de la banquette et de la plateforme
    def cheek(sy):
        y = sy * AZ; f = (lambda q: b.face(q, 'stucco', [cc(p) for p in q])) ; o = sy < 0
        cc = lambda p: wall_col(Vector(p), lin('red'))
        n = 12
        for i in range(n):
            a, c = i / n, (i + 1) / n; xa, xb = AX + DEP * a, AX + DEP * c; za, zb = LIP + (TOP - LIP) * a, LIP + (TOP - LIP) * c
            k = .30
            lo = [(xa, y, k), (xb, y, k), (xb, y, max(k, zb - .22)), (xa, y, max(k, za - .22))]; ba = [(xa, y, max(k, za - .22)), (xb, y, max(k, zb - .22)), (xb, y, zb), (xa, y, za)]
            f(lo if o else lo[::-1]); b.face(ba if o else ba[::-1], 'stucco', 'cream')
        pt = ((AX, y, 0), (X, y, 0)) if o else ((X, y, 0), (AX, y, 0)); b.strip(*pt, .30, 5, seg=3)
    cheek(1); cheek(-1)
    b.pop()

# escaliers : au sud de chaque plateforme (z=+14 vers le sud) et à l'extérieur (x=±18)
def stair_block(M_, w, n, tread, rail=.0):
    b.push(M_); rise = WALL / n; b.stairs(w, n, rise, tread, col='e4cd9f', rcol='red', scol='red', seg=3)
    b.pop()
n = 11; tr = .34
for s in (-1, 1):
    xm = s * (SX + PX) / 2; w = PX - SX - 1.6
    stair_block(b.at(xm, -AZ - n * tr, 0, 0), w, n, tr)
    for q in (-1, 1):                                                                # rampes latérales pleines
        x0 = xm + q * (w / 2 + .4); b.push(b.at(x0, -AZ - n * tr - .25, 0)); L = n * tr + .25; ww = .4
        A = [(-ww, 0, 0), (ww, 0, 0), (ww, 0, .45), (-ww, 0, .45)]; b.face(A, 'stucco', 'cream')
        b.face([(-ww, 0, .45), (ww, 0, .45), (ww, L, WALL + .02), (-ww, L, WALL + .02)], 'stucco', 'cream')
        b.face([(ww, 0, 0), (ww, L, 0), (ww, L, WALL + .02), (ww, 0, .45)], 'stucco', 'red'); b.face([(-ww, L, 0), (-ww, 0, 0), (-ww, 0, .45), (-ww, L, WALL + .02)], 'stucco', 'red'); b.pop()
    # côté extérieur : gradins sur toute la longueur, massifs aux angles
    no = 9; to = .42; ro = WALL / no
    b.push(b.at(s * (PX + no * to), 0, 0, 90 if s > 0 else -90)); b.stairs(2 * AZ - 6, no, ro, to, col='e4cd9f', rcol='red', scol='red', seg=4); b.pop()
    for q in (-1, 1):
        y0, y1 = sorted((q * (AZ - 3), q * AZ))
        for k, (e, z) in enumerate(((no * to, WALL / 3), (no * to * 2 / 3, WALL * 2 / 3), (no * to / 3, WALL))):
            x0, x1 = sorted((s * (PX - .02), s * (PX + e))); b.box(x0, x1, y0, y1, z - WALL / 3, z, 'red', tcol='e4cd9f', seg=2)
            f = {1: ((x1, y0, z - .34), (x1, y1, z - .34)), -1: ((x0, y1, z - .34), (x0, y0, z - .34))}[s]; o = .012 * s; b.strip((f[0][0] + o, f[0][1], f[0][2]), (f[1][0] + o, f[1][1], f[1][2]), .28, 0)
    # retour sud plein entre l'escalier et l'extérieur
    for y, o in ((-AZ, 1),): 
        q = [(s * SX, y, 0), (s * PX, y, 0), (s * PX, y, WALL), (s * SX, y, WALL)]; b.face(q if s > 0 else q[::-1], 'stucco', 'red')

# extrémité nord : gradins fermant le terrain de façade à façade, massif jusqu'à la place
nr = 6; rr = .4; tt = .8; HN = nr * rr; YN = BZ + nr * tt
b.push(b.at(0, BZ, 0)); b.stairs(2 * EX, nr, rr, tt, col='e8d4aa', rcol='red', seg=2, side=False); b.pop()
for i in range(nr):                                                                 # filet peint sous chaque nez de marche
    b.strip((-EX, BZ + i * tt - .004, i * rr + .22), (EX, BZ + i * tt - .004, i * rr + .22), .13, 5 if i % 2 else 0, seg=3) if i in (0, 2, 4) else None
top = lambda p, c: ground(p, c)
YE = 30.6
b.quad((-PX, YN, HN), (PX, YN, HN), (PX, YE, HN), (-PX, YE, HN), 'stucco', 'cream', 24, 4, top)
for s in (-1, 1):                                                                   # retours latéraux : trois degrés vers la zone de fond
    for k in range(3):
        x0 = EX + k * 1.0; z0, z1 = k * .8, (k + 1) * .8; x1 = EX + (k + 1) if k < 2 else PX
        q = [(s * x0, YN, z0), (s * x0, AZ, z0), (s * x0, AZ, z1), (s * x0, YN, z1)]; q = q if s > 0 else q[::-1]
        b.quad(*q, 'stucco', 'red', 6, 1, wall_col)
        t = [(s * x0, AZ, z1), (s * x1, AZ, z1), (s * x1, YN, z1), (s * x0, YN, z1)]; t = t if s > 0 else [t[1], t[0], t[3], t[2]]; b.quad(*t, 'stucco', 'cream', max(1, int(x1 - x0)), 6, top)
        if k < 2:
            q = [(s * x0, YN, z1), (s * x1, YN, z1), (s * x1, YN, HN), (s * x0, YN, HN)]; b.quad(*(q if s > 0 else [q[1], q[0], q[3], q[2]]), 'stucco', 'red', 1, 1)
        a, c = ((s * x0 - s * .008, YN, z0 + .3), (s * x0 - s * .008, AZ, z0 + .3)); a, c = (a, c) if s > 0 else (c, a); b.strip(a, c, .3, [1, 0, 1][k], seg=3)
    # face nord de la plateforme au-dessus du massif
    q = [(s * PX, AZ, HN), (s * SX, AZ, HN), (s * SX, AZ, WALL), (s * PX, AZ, WALL)]; q = q if s > 0 else q[::-1]; b.quad(*q, 'stucco', 'red', 5, 2, wall_col)
    a, c = (s * PX, AZ + .01, WALL - .5), (s * SX, AZ + .01, WALL - .5); a, c = (a, c) if s > 0 else (c, a); b.strip(a, c, .4, 1)
    # flanc extérieur
    q = [(s * PX, AZ, 0), (s * PX, YE, 0), (s * PX, YE, HN), (s * PX, AZ, HN)]; q = q if s > 0 else [q[1], q[0], q[3], q[2]]; b.quad(*q, 'stucco', 'red', 8, 1, wall_col)
    a, c = sorted((s * PX, s * GX)); gr(a, c, AZ, YE); 
# descente vers la Grande Place
b.push(b.at(0, YE + 6 * .5, 0, 180)); b.stairs(2 * PX, 6, .4, .5, col='e4cd9f', rcol='red', scol='red', seg=4); b.pop()
# petites réparations et bords : pastilles de stuc frais sur les pentes (relief 4 mm)
court = b.build('BLD_Court', M)
# trait de fond sud (hypothèse), nord identique au pied des gradins
h = MB(); 
for y, n_ in ((-BZ, 'S'),):
    for w, c, z in ((.12, 'dred', .006), (.045, 'black', .009)):
        h.quad((-EX, y - w, z), (EX, y - w, z), (EX, y + w, z), (-EX, y + w, z), 'stucco', c, 20, 1, lambda p, c: cmix(c, 'e3cfa6', max(0, min(.75, .5 + 1.1 * nz(p, 1.7) ))))
    for s in (-1, 1): h.box(s * (EX + .3) - .22, s * (EX + .3) + .22, y - .22, y + .22, 0, .5, 'red', taper=.05, tcol='cream'); h.strip((s * (EX + .3) - .20, y - .225, .16), (s * (EX + .3) + .20, y - .225, .16), .2, 0)
hyp = h.build('HYP_BackLineSouth', {**M})
bake_ao_texture([court, hyp], 2048, 3.5, 64, 'court_ao')
print('court', tris(court)); export('court', [court, hyp])
