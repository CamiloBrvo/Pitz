"""city.glb : Grande Place, escalier hiéroglyphique, acropole en 755. Implantation mesurée sur la carte mayaruins (≈1,7 px/m), nord réel du plan.
Tout est en repère Blender (y = -z du jeu). Exclus : stèle N, autel Q, Temple 11 et 16 finaux, autel T, Rosalila."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_figures import *
reset(); M = std_materials(); M['thatch'] = material('MAT_thatch', 'thatch_col', 'thatch_nrm', None, rough=.93)
F = make(['r0', 'r1', 'r2', 'seat', 'drum', 'rope', 'zoo', 'witz'])
Zs = {k: MB() for k in ('BLD_GreatPlaza', 'BLD_Structure26', 'BLD_AcropolisNorth', 'BLD_AcropolisSouth', 'BLD_WestRange')}
b = None
def fig(k, x, y, z, yaw, s=1., mir=False): r = F[k]; b.add_mesh(r[0], r[1], 'stucco', r[2], b.at(x, y, z, yaw, s))
def ground(x0, x1, y0, y1, s=5.5, z=0., c='dfc797'): b.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), 'stucco', c, max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s)), uv=[(x / 5.3, y / 5.3) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
def tier(x0, x1, y0, y1, z0, z1, body='red', mold='cream', seg=5., tap=.10, row=None, mh=None, sides='wens', talud=0.):
    """gradin : corps en retrait, moulure en tablier au sommet."""
    h = z1 - z0; mh = mh or min(.75, h * .32); o = .16
    b.box(x0 + o, x1 - o, y0 + o, y1 - o, z0, z1 - mh, body, ch=0, taper=tap + talud, seg=seg, top=False, sides=sides)
    k = talud
    for sd in sides:                                                                  # sous-face de la moulure
        e = o + tap + talud
        A = {'s': [(x0 + k, y0 + k), (x1 - k, y0 + k), (x1 - e, y0 + e), (x0 + e, y0 + e)], 'n': [(x1 - k, y1 - k), (x0 + k, y1 - k), (x0 + e, y1 - e), (x1 - e, y1 - e)], 'e': [(x1 - k, y0 + k), (x1 - k, y1 - k), (x1 - e, y1 - e), (x1 - e, y0 + e)], 'w': [(x0 + k, y1 - k), (x0 + k, y0 + k), (x0 + e, y0 + e), (x0 + e, y1 - e)]}[sd]
        b.face([(x, y, z1 - mh) for x, y in A][::-1], 'stucco', 'dred')
    b.box(x0 + k, x1 - k, y0 + k, y1 - k, z1 - mh, z1, mold, ch=.06, seg=seg, sides=sides, tcol='e2cb9c')
    if row is not None:
        q = z1 - mh * .5 - .16; e = .012; X0, X1, Y0, Y1 = x0 + k - e, x1 - k + e, y0 + k - e, y1 - k + e
        for sd in sides: a, c = {'s': ((X0, Y0), (X1, Y0)), 'e': ((X1, Y0), (X1, Y1)), 'n': ((X1, Y1), (X0, Y1)), 'w': ((X0, Y1), (X0, Y0))}[sd]; b.strip((*a, q), (*c, q), .34, row, seg=12)
def pyramid(x0, x1, y0, y1, z0, z1, n, ins, **k):
    """ins = (ouest, est, sud, nord) retrait total."""
    if not hasattr(ins, '__len__'): ins = (ins,) * 4
    for i in range(n):
        t = i / max(1, n - 1) if n > 1 else 0; body = k.get('bodies', ('red',)); d = [q * t for q in ins]; h = (z1 - z0) / n
        tier(x0 + d[0], x1 - d[1], y0 + d[2], y1 - d[3], z0 + i * h, z0 + (i + 1) * h, body[i % len(body)], k.get('mold', 'cream'), k.get('seg', 5.), row=k.get('row') if i % k.get('every', 1) == 0 else None)
def stair(x, y, z, yaw, w, n, rise, tread, bal=.9, row=None, rcol='red', seg=6, col='e4cd9f', bcol='cream', side=False):
    """escalier avec rampes ; (x,y) = milieu du pied ; yaw 0 monte vers le nord."""
    b.push(b.at(x, y, z, yaw)); b.stairs(w, n, rise, tread, col=col, rcol=rcol, row=row, side=side, nose=.03, seg=seg, scol='red'); L, H_ = n * tread, n * rise
    for s in (-1, 1) if bal else ():
        a, c = sorted((s * w / 2, s * (w / 2 + bal))); u = .35
        b.face([(a, -.3, 0), (c, -.3, 0), (c, -.3, u), (a, -.3, u)], 'stucco', bcol); k = max(1, round(L / 6))
        b.quad((a, -.3, u), (c, -.3, u), (c, L, H_ + .12), (a, L, H_ + .12), 'stucco', bcol, 1, k)
        for xx, sg in ((a, -1), (c, 1)):
            for i in range(k):
                y0, y1 = -.3 + (L + .3) * i / k, -.3 + (L + .3) * (i + 1) / k; zz = lambda y: u + (H_ + .12 - u) * (y + .3) / (L + .3); q = [(xx, y0, max(0, zz(y0) - 1.6)), (xx, y1, max(0, zz(y1) - 1.6)), (xx, y1, zz(y1)), (xx, y0, zz(y0))]; b.face(q if sg > 0 else q[::-1], 'stucco', 'red')
    b.pop()
def temple(x, y, z, yaw, w, d, h, doors=3, dw=2.2, body='red', frieze='cream', rows=(5, 0, 3), comb=0., plinth=.5, back=True):
    """temple générique : façade -Y locale, baies sombres profondes, corniches peintes."""
    b.push(b.at(x, y, z, yaw)); b.box(-w / 2 - .5, w / 2 + .5, -d / 2 - .5, d / 2 + .5, 0, plinth, 'dred', tcol='cream', ch=.05, seg=5); z0 = plinth; zm = z0 + (h - plinth) * .52; zt = h - .55; y0, y1 = -d / 2, d / 2; X0, X1 = -w / 2, w / 2
    gap = (w - doors * dw) / (doors + 1); zl = zm - .45; T = 1.6
    for i in range(doors + 1): a = X0 + i * (gap + dw); b.box(a, a + gap, y0, y0 + T, z0, zm, body, ch=0, sides='sew', top=False, seg=3); b.strip((a, y0 - .012, z0 + .05), (a + gap, y0 - .012, z0 + .05), .5, rows[0], seg=6)
    for i in range(doors):
        a = X0 + gap + i * (gap + dw); b.box(a - .2, a + dw + .2, y0 - .04, y0 + .5, zl, zl + .25, 'ffffff', 'wood', ch=0, bottom=True); b.face([(a, y0, zl + .25), (a + dw, y0, zl + .25), (a + dw, y0, zm), (a, y0, zm)], 'stucco', body)
        for xx in (a, a + dw): b.box(xx - .16, xx + .16, y0 - .05, y0 + .05, z0, zl, 'cream', ch=0, top=False, sides='sew')
    yb = y0 + min(3.4, d * .6); b.face([(X0, yb, z0), (X1, yb, z0), (X1, yb, zm), (X0, yb, zm)], 'stucco', '3a1c15'); b.face([(X0, y0, z0 + .01), (X1, y0, z0 + .01), (X1, yb, z0 + .01), (X0, yb, z0 + .01)], 'stucco', '8a6a4a'); b.face([(X0, y0 + .02, zm), (X0, yb, zm), (X1, yb, zm), (X1, y0 + .02, zm)], 'stucco', '3a1c15')
    b.box(X0, X1, y0 + .001, y1, z0, zm, body, ch=0, sides='wen', top=False, seg=3.5)
    o = .22
    def band(za, zb, e, row=None, col='cream', top=True):
        b.box(X0 - e, X1 + e, y0 - e, y1 + e, za, zb, col, ch=.03, bottom=True, seg=6, top=top)
        if row is not None:
            e2 = e + .012; P = [(X0 - e2, y0 - e2), (X1 + e2, y0 - e2), (X1 + e2, y1 + e2), (X0 - e2, y1 + e2)]
            for i in range(4): b.strip((*P[i], za + .03), (*P[(i + 1) % 4], za + .03), zb - za - .08, row, seg=8)
    band(zm, zm + .42, o, rows[1]); b.box(X0, X1, y0, y1, zm + .42, zt, frieze, ch=0, top=False, seg=3.5); band(zt, h, o + .1, rows[2])
    if comb: b.box(-w * .38, w * .38, -.45, .45, h, h + comb, 'red', ch=.05, taper=.1, seg=3); [b.strip((-w * .36, s * .47 if s > 0 else -.47, h + comb * .3), (w * .36, s * .47 if s > 0 else -.47, h + comb * .3), comb * .4, 1, seg=6) if s < 0 else b.strip((w * .36, .47, h + comb * .3), (-w * .36, .47, h + comb * .3), comb * .4, 1, seg=6) for s in (-1, 1)]
    b.pop(); return dict(zm=zm + .42, zt=zt)
def hall(x, y, z, yaw, w, d, h=2.8, rh=3.2, doors=4):
    """longue salle à murs stuqués et toit de palme."""
    b.push(b.at(x, y, z, yaw)); b.box(-w / 2 - .6, w / 2 + .6, -d / 2 - .8, d / 2 + .6, 0, .4, 'red', tcol='cream', ch=.04, seg=5); dw = 1.7; gap = (w - doors * dw) / (doors + 1)
    for i in range(doors + 1): a = -w / 2 + i * (gap + dw); b.box(a, a + gap, -d / 2, -d / 2 + .4, .4, .4 + h, 'cream', ch=0, sides='sew', top=False, seg=3); b.strip((a, -d / 2 - .012, .42), (a + gap, -d / 2 - .012, .42), .5, 5, seg=8)
    b.face([(-w / 2, -d / 2 + 1.5, .4), (w / 2, -d / 2 + 1.5, .4), (w / 2, -d / 2 + 1.5, .4 + h), (-w / 2, -d / 2 + 1.5, .4 + h)], 'stucco', '2e1a12')
    b.box(-w / 2, w / 2, -d / 2, d / 2, .4, .4 + h, 'cream', ch=0, sides='wen', top=False, seg=3.5)
    e = .9; zz = .4 + h - .35; ze = zz + rh; A = [(-w / 2 - e, -d / 2 - e, zz), (w / 2 + e, -d / 2 - e, zz), (w / 2 + e, d / 2 + e, zz), (-w / 2 - e, d / 2 + e, zz)]; r = d * .42; R0, R1 = (-w / 2 + r, 0, ze), (w / 2 - r, 0, ze); SLp = math.hypot(d / 2 + e, rh); n = max(2, round(w / 3))
    for p, q, r1, r0 in ((A[0], A[1], R1, R0), (A[2], A[3], R0, R1)): b.quad(p, q, r1, r0, 'thatch', 'ffffff', n, 2, uv=[(0, 0), (w / 2.4, 0), (w / 2.4 - .5, SLp / 2.4), (.5, SLp / 2.4)])
    for p, q, r0 in ((A[1], A[2], R1), (A[3], A[0], R0)): b.face([p, q, r0], 'thatch', 'ffffff', [(0, 0), (d / 2.4, 0), (d / 4.8, SLp / 2.4)])
    b.face(A[::-1], 'thatch', '5a4a38', [(0, 0), (w / 3, 0), (w / 3, 1), (0, 1)][::-1]); b.box(R0[0] - .3, R1[0] + .3, -.25, .25, ze - .12, ze + .2, 'c9b48a', 'thatch', ch=.05); b.pop()
def relief_col(x0, x1, y, z0, z1, out, off=0.):                                      # colonne de blocs usés (dos et flancs de stèle)
    pass
def stela(name, x, y, yaw, k, s=1., altar=None, zb=0., H=3.55):
    b.push(b.at(x, y, zb, yaw)); b.box(-1.5, 1.5, -1.5, 1.5, 0, .16, 'cream', tcol='dfc797', ch=.03); b.box(-.85, .85, -.75, .75, .16, .34, 'red', ch=.03); b.push(b.at(0, 0, .30, 0, s)); r = F[k]; b.add_mesh(r[0], r[1], 'stucco', r[2])
    w, y1 = .50, .405; hc = .5; n = 6                                                 # dos et flancs : rangs de blocs abstraits
    for i in range(n):
        z = .28 + i * hc; b.strip((w - .04, y1, z), (-w + .04, y1, z), hc - .02, 6 + i % 2, off=(i * 3 % 8) / 8)
        for sx in (-1, 1): a, c = ((sx * (w + .006), .02, z), (sx * (w + .006), .38, z)); a, c = (a, c) if sx > 0 else (c, a); b.strip(a, c, hc - .02, 7 - i % 2, off=(i * 5 % 8) / 8, col='e8d8c0')
    b.pop()
    if altar: b.pop(); a = math.radians(yaw); fig(altar, x + math.sin(a) * 3.6, y - math.cos(a) * 3.6, zb, yaw)
    else: b.pop()

# ================= GRANDE PLACE =================
b = Zs['BLD_GreatPlaza']; CX, CY0, CY1 = 26., -24., 30.6
ground(-92, 95, CY1, 206); 
stela('A', -49, 117, 90, 'r0', 1.0, 'drum'); stela('4', -49, 136, 90, 'r1', .95, 'rope'); stela('B', -49, 152, 90, 'r2', 1.0, 'zoo'); stela('C', -37, 161, 90, 'r1', 1.02, 'zoo')
stela('D', -30, 191, 0, 'r2', 1.0, 'zoo'); stela('F', -5, 146, -90, 'r0', .98, 'drum'); stela('H', -5, 126, -90, 'r1', .95, 'drum')
stela('2', 0, 28.0, 0, 'r2', .82, None, 2.4)                                         # stèle ancienne au sommet des gradins nord du terrain (photo WHE 1430)
# petite pyramide radiale (structure 4)
x, y = -38, 98; pyramid(x - 11, x + 11, y - 11, y + 11, 0, 7.2, 5, 6.2, bodies=('red',), row=0, every=2, seg=5)
for a, (dx, dy) in {0: (0, -1), 90: (1, 0), 180: (0, 1), -90: (-1, 0)}.items(): stair(x + dx * 14.0, y + dy * 14.0, 0, a, 4.2, 20, .36, .46, bal=.6)
b.box(x - 4.4, x + 4.4, y - 4.4, y + 4.4, 7.2, 7.6, 'dred', tcol='cream', ch=.05, seg=3)
# gradins nord, ouest, est et terrasses
stair(-30, 196, 0, 0, 122, 9, .5, .9, bal=0, seg=9); ground(-95, 34, 204.1, 226, 9, 4.5)
stair(-83, 150, 0, 90, 108, 9, .5, .9, bal=0, seg=9, side=True); ground(-116, -91.1, 92, 226, 9, 4.5)
stair(27, 152, 0, -90, 104, 9, .5, .9, bal=0, seg=9, side=True); ground(35.1, 86, 96, 206, 9, 4.5)
def facade(p, q, z0, z1, c='red'): b.quad((*p, z0), (*q, z0), (*q, z1), (*p, z1), 'stucco', c, max(1, round(math.dist(p, q) / 7)), 1)
facade((34, 226), (-116, 226), -1, 4.5); facade((-116, 226), (-116, 92), -1, 4.5); facade((-116, 92), (-91.1, 92), 0, 4.5); facade((-91.1, 92), (-91.1, 96), 0, 4.5); facade((35.1, 96), (86, 96), 0, 4.5); facade((86, 96), (86, 206), -1, 4.5); facade((86, 206), (34, 206), -1, 4.5); facade((34, 206), (34, 226), -1, 4.5)
facade((35.1, 100), (35.1, 96), 0, 4.5)
for yy in (204.1,): pass
hall(62, 176, 4.5, -90, 46, 9, doors=7); pyramid(48, 76, 102, 130, 4.5, 12, 3, 6, bodies=('red', 'c98f5a'), row=None); stair(45.1, 116, 4.5, -90, 6, 20, .375, .42); temple(62, 116, 12, -90, 14, 9, 6.2, 3)
pyramid(-112, -96, 150, 172, 4.5, 8, 2, 2.5); stair(-94.1, 161, 4.5, 90, 5, 10, .35, .36); temple(-104, 161, 8, 90, 13, 8, 5.6, 3); hall(-104, 118, 4.5, 90, 24, 8, doors=4); hall(-44, 215, 4.5, 0, 30, 8, doors=5); hall(2, 215, 4.5, 0, 22, 8, doors=3)
# ================= RANGÉE OUEST =================
b = Zs['BLD_WestRange']; ground(-92, -CX, -66, CY1); ground(CX, 95, -16, CY1)
tier(-112, -92, -58, 84, 0, 2.4, 'red', 'cream', 9, sides='esn'); stair(-89.5, 14, 0, 90, 90, 6, .4, .42, bal=.8, seg=9)
temple(-103, 52, 2.4, 90, 40, 9, 6.2, 7, 2.0); temple(-103, 0, 2.4, 90, 30, 9, 5.8, 5, 2.0); hall(-103, -38, 2.4, 90, 26, 9, doors=5)
tier(86, 95, -14, 92, 0, 1.8, 'red', 'cream', 9, sides='wsn'); hall(90.5, 60, 1.8, -90, 24, 6.5, doors=4, h=2.5, rh=2.6)
# ================= STRUCTURE 26 ET ESCALIER HIÉROGLYPHIQUE =================
b = Zs['BLD_Structure26']; ground(-CX, CX, -66, CY0); ground(CX, 95, -66, -16)
SY, SB, NR, RI, TR = -38., 23.5, 64, .34, .30; HT = NR * RI                            # axe z=+38, pied x=23.5, 64 contremarches
pyramid(27.5, 80, -62, -17.5, 0, HT, 9, (15.2, 15.2, 13.2, 13.2), bodies=('red', 'red', '8c2f22'), row=1, every=3, seg=6)
b.push(b.at(SB, SY, 0, -90)); b.stairs(8., NR, RI, TR, col='ecd9b2', row=[6, 7], side=False, nose=.025, seg=8.1)
Lh = NR * TR
for s in (-1, 1):                                                                     # rampes sculptées
    a, c = sorted((s * 4.0, s * 5.25)); dv = Vector((0, Lh, HT)).normalized(); nv = Vector((0, -HT, Lh)).normalized(); L_ = math.hypot(Lh, HT); o0 = Vector((0, -.35, .5))
    P = lambda x, t, h=0.: tuple(Vector((x, -.35, .5)) + (Vector((0, Lh, HT + .1)) - Vector((0, -.35, .5))) * t + nv * h)
    b.face([(a, -.35, 0), (c, -.35, 0), P(c, 0), P(a, 0)], 'stucco', 'red'); b.quad(P(a, 0), P(c, 0), P(c, 1), P(a, 1), 'stucco', 'cream', 1, 8)
    b.strip(P(c - .12, 0, .015), P(c - .12, 1, .015), c - a - .24, 1, up=(-1, 0, 0), seg=4)
    for xx, sg in ((a, -1), (c, 1)):
        for i in range(8): t0, t1 = i / 8, (i + 1) / 8; q0, q1 = P(xx, t0), P(xx, t1); q = [(xx, q0[1], max(0, q0[2] - 2.2)), (xx, q1[1], max(0, q1[2] - 2.2)), q1, q0]; b.face(q if sg > 0 else q[::-1], 'stucco', 'red')
    for t in np.linspace(.06, .94, 9): p = P((a + c) / 2, t, .0); b.push(b.at(p[0], p[1], p[2])); b.box(-.42, .42, -.38, .5, -.3, .30, 'bg' if round(t * 8) % 2 else 'ochre', ch=.06, taper=.06); b.pop()
for i in (9, 21, 33, 45, 57):                                                         # souverains assis dans l'axe
    y_, z_ = i * TR, i * RI; b.box(-1.0, 1.0, y_ - .95, y_ + .4, z_ - 1.05, z_ + .02, 'red', ch=.05, seg=2); b.strip((-1.0, y_ - .962, z_ - .7), (1.0, y_ - .962, z_ - .7), .5, 0); fig('seat', 0, y_ - .35, z_ + .02, 0, 1.05)
b.box(-1.9, 1.9, -2.6, -.9, 0, .95, 'cream', ch=.08, seg=2); b.strip((-1.8, -2.612, .2), (1.8, -2.612, .2), .6, 1); b.pop()   # autel du pied
temple(57, SY, HT, -90, 17, 10, 7.2, 3, 2.4, comb=0.)                                 # HYP : temple sommital simple
# échafaudages de bois en cours de retrait (hypothèse)
S_ = Zs['HYP_Scaffold'] = MB(); keep = b; b = S_
def pole(p, q, r=.055, n=5):
    p, q = Vector(p), Vector(q); d = (q - p).normalized(); u = d.orthogonal().normalized(); v = d.cross(u); L = (q - p).length; C = [(u * math.cos(2 * math.pi * k / n) + v * math.sin(2 * math.pi * k / n)) * r for k in range(n)]
    for k in range(n): j = (k + 1) % n; b.face([p + C[k], p + C[j], q + C[j], q + C[k]], 'wood', 'ffffff', [(0, k / n * .3), (0, (k + 1) / n * .3), (L / 1.5, (k + 1) / n * .3), (L / 1.5, k / n * .3)], smooth=True)
    b.face([q + c for c in C], 'wood', 'e8d0a8')
def scaffold(x0, x1, y0, y1, zf, levels, dx=2.0, h=1.9):
    nx = max(1, round((x1 - x0) / dx)); X_ = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    for i, x in enumerate(X_):
        top = zf(X_[min(i + 1, nx)]) + h * levels(x)
        for y in (y0, y1): pole((x, y, zf(x) - .3 if True else 0), (x + .04, y, top + .7))
        for l in range(1, int(levels(x)) + 1): pole((x, y0 - .3, zf(x) + l * h - .06), (x, y1 + .3, zf(x) + l * h - .06), .045)
    for i in range(nx):
        a, c = X_[i], X_[i + 1]
        for l in range(1, int(min(levels(a), levels(c))) + 1):
            za = zc = zf(c) + l * h
            for y in (y0, y1): pole((a - .2, y, za), (c + .2, y, zc), .045)
            for k in range(4): yy = y0 + (y1 - y0) * (k + .5) / 4; b.push(Matrix()); w = (y1 - y0) / 9; b.face([(a, yy - w, za + .06), (c, yy - w, zc + .06), (c, yy + w, zc + .06), (a, yy + w, za + .06)], 'wood', 'ffffff', [(0, 0), (1.4, 0), (1.4, .15), (0, .15)]); b.face([(a, yy + w, za + .02), (c, yy + w, zc + .02), (c, yy - w, zc + .02), (a, yy - w, za + .02)], 'wood', 'b0a090', [(0, 0), (1.4, 0), (1.4, .15), (0, .15)]); b.pop()
        if i % 2 == 0: pole((a, y0, zf(a)), (c, y0, zf(c) + h), .04)
sl = lambda x: max(0., (x - SB) / Lh * HT) * .98
scaffold(SB + 9, SB + 19, SY + 5.6, SY + 7.2, sl, lambda x: 2)
scaffold(SB + 1, SB + 5, SY - 7.0, SY - 5.5, sl, lambda x: 1)
# stèle M : bloc de tuf en cours de taille, étaiement et éclats
b = Zs['HYP_StelaM'] = MB(); mx, my = 17.5, SY; r = F['r2']; V, Fc, C = r[0].copy(), r[1], r[2].copy(); t = 1 - sstep(1.75, 2.25, V[:, 2])
C = lin('tuff') * (.8 + .35 * C.mean(1, keepdims=True)); bx = V.copy(); bx[:, 0] = np.clip(V[:, 0] * 3, -.60, .60); bx[:, 1] = np.where(V[:, 1] < -.1, -.55, np.clip(V[:, 1] * 2, -.5, .45)); V = V * (1 - t[:, None]) + bx * t[:, None] * np.array([.9, .9, 1])
b.push(b.at(mx, my, .05, -90)); b.add_mesh(V, Fc, 'stucco', C); b.box(-.60, .60, -.56, .46, -.1, 1.72, 'tuff', ch=.07, taper=.03, seg=.6); b.box(-.52, .52, -.47, .42, 1.70, 2.02, 'tuff', ch=.10, taper=.05, seg=.5); b.pop(); rng = np.random.default_rng(5)
for i in range(34): a, d_ = rng.uniform(0, 6.28), rng.uniform(.9, 2.6); s = rng.uniform(.05, .17); b.push(b.at(mx + math.cos(a) * d_, my + math.sin(a) * d_, 0, rng.uniform(0, 360))); b.box(-s, s, -s * .7, s * .7, -.01, s * .7, 'tuff', ch=0, taper=s * .3); b.pop()
scaffold(mx - 1.5, mx - .75, my - 1.6, my + 1.6, lambda x: 0, lambda x: 1, h=1.75)
for s in (-1, 1): pole((mx + 1.9, my + s * 1.3, 0), (mx + .3, my + s * .5, 2.6), .06)
pole((mx - 1.12, my - 2.6, 0), (mx - 1.12, my - 1.6, 1.9), .045); pole((mx - .75, my - 2.6, 0), (mx - .75, my - 1.6, 1.9), .045); [pole((mx - 1.15, my - 2.6 + k * .2, .38 * k), (mx - .72, my - 2.6 + k * .2, .38 * k), .03) for k in range(1, 5)]
# ================= ACROPOLE =================
b = Zs['BLD_AcropolisNorth']
B2 = ('c5966a', 'a03423'); A0 = -62.
# socle nord : longue façade en gradins, x -78..104
pyramid(-80, 104, -112, A0, 0, 13.5, 5, (8, 8, 0, 9), bodies=B2, row=None, seg=8)
stair(-34, A0 + 4.1, 0, 180, 46, 34, .397, .38, bal=1.6, seg=8)                        # grand escalier nord du Temple 11
pyramid(-60, -10, -108, -77.5, 13.5, 20.5, 3, 4.5, bodies=('red',), row=0, every=2, seg=7); stair(-34, -74.7, 13.5, 180, 16, 18, .389, .40, bal=1.1)
temple(-35, -93, 20.5, 180, 30, 13, 7.6, 5, 2.4, frieze='cream', rows=(5, 1, 3))       # HYP : Temple 11 antérieur, un seul niveau
fig('witz', -35, -86.2, 24.9, 180, .95)
# Temple 22 (façade sud, vers la cour Est) et maison du conseil 22A
pyramid(48, 84, -94, -72, 13.5, 17.5, 2, 2, bodies=('red',), row=0, every=2, seg=6); stair(66, -96.7, 13.5, 0, 13, 10, .4, .46)
t = temple(66, -82, 17.5, 0, 25, 14, 9.0, 1, 3.4, frieze='red', body='c5966a', rows=(5, 1, 3))
for sx in (-1, 1):
    for sy, yy in ((-1, -89), (1, -75)):
        yaw = {(-1, -1): -45, (1, -1): 45, (1, 1): 135, (-1, 1): -135}[(sx, sy)]
        for lv in range(3): fig('witz', 66 + sx * 12.4, yy - sy * -.05, 18.1 + lv * 1.5 + (0.45 if lv > 1 else 0) , yaw, 1.05)
b.push(b.at(66, -89.02, 17.5)); 
for i in range(9): b.box(-1.9 + i * .42, -1.9 + i * .42 + .3, -.35, 0, 3.55 - .5 * abs(i - 4) / 6, 4.35, 'white', ch=.03, bottom=True)
for s in (-1, 1): b.box(s * 2.35 - .45, s * 2.35 + .45, -.5, 0, .5, 4.4, 'bg', ch=.08, seg=2); b.strip((s * 2.35 - .4, -.512, .7), (s * 2.35 + .4, -.512, .7), .8, 4); b.strip((s * 2.35 - .4, -.512, 1.9), (s * 2.35 + .4, -.512, 1.9), .8, 4); b.strip((s * 2.35 - .4, -.512, 3.1), (s * 2.35 + .4, -.512, 3.1), .8, 4)
b.pop(); fig('witz', 66, -89, 22.2, 0, 1.25)
tier(30, 47, -92, -72, 13.5, 15.5, 'red', 'cream', 6); stair(38.5, -94.6, 13.5, 0, 9, 5, .4, .46)
t = temple(38.5, -82, 15.5, 0, 14.5, 11, 7.4, 3, 1.9, frieze='cream', rows=(5, 0, 5)); zf = 15.5 + t['zm']
def mat(x, y, z, yaw, w, h, n=5):                                                     # panneau de natte tressée en relief
    b.push(b.at(x, y, z, yaw)); b.box(-w / 2 - .08, w / 2 + .08, -.05, .03, -.08, h + .08, 'dred', ch=0); st = w / n
    for i in range(n):
        for j in range(2):
            for s in (0, 1): cx, cz = -w / 2 + (i + .5) * st + (s - .5) * st * .5, h * (j + .5) / 2 + (s - .5) * h * .12; b.push(b.at(cx, -.05, cz) @ Matrix.Rotation(math.radians(45 if (i + j + s) % 2 else -45), 4, 'Y')); b.box(-st * .52, st * .52, -.13, 0, -.13, .13, 'cream' if s else 'ochre', ch=.02, bottom=True); b.pop()
    b.pop()
hz = t['zt'] - t['zm'] - .35
for x_ in (-4.9, 0, 4.9): mat(38.5 + x_, -87.52, zf + .17, 0, 3.3, hz)
for x_ in (-3.5, 3.5): mat(38.5 + x_, -76.48, zf + .17, 180, 3.3, hz)
for sx, ya in ((-1, -90), (1, 90)): mat(38.5 + sx * 7.27, -82, zf + .17, ya, 3.3, hz)
temple(92, -84, 13.5, 0, 12, 10, 5.6, 1, body='c5966a')
# masse sud, cours Est et Ouest
b = Zs['BLD_AcropolisSouth']
def block(x0, x1, y0, y1, z1, sides, n=4, ins=3.): pyramid(x0, x1, y0, y1, 0, z1, n, tuple(ins * (c in sides) for c in 'wesn'), bodies=B2, seg=9)
block(-80, -52, -212, -111.6, 11, 'ws', 4, 6); block(-52, 18, -212, -178, 11, 's', 4, 6); block(18, 104, -240, -111.6, 13.5, 'es', 5, 8)
ground(-52, 18, -178, -112, 9, 3.0, 'dcc08e')                                         # cour Ouest, encaissée
for p, q, z in (((-52, -178), (-52, -112), 11), ((18, -112), (18, -178), 13.5), ((-52, -112), (18, -112), 13.5), ((18, -178), (-52, -178), 11)):
    b.quad((*p, 3), (*q, 3), (*q, z), (*p, z), 'stucco', 'red', 9, 2)
stair(-17, -121, 3, 0, 30, 24, .4375, .38); stair(8.8, -147, 3, -90, 26, 24, .4375, .38); stair(-17, -169, 3, 180, 18, 20, .4, .42)
# cour Est : murets et gradins autour d'un sol à 13,5 m
stair(80, -120, 13.5, -90, 34, 6, .42, .5, bal=.8); tier(83, 100, -138, -102, 13.5, 16, 'red', 'cream', 7, row=0); hall(92, -120, 16, -90, 26, 7.5, doors=4)
stair(58, -136, 13.5, 180, 34, 6, .42, .5, bal=.8); tier(38, 80, -156, -139, 13.5, 16, 'red', 'cream', 7, row=0); temple(59, -148, 16, 180, 22, 8, 5.8, 3)
# Temple 16 antérieur (hypothèse) : pyramide au centre, façade ouest
pyramid(22, 66, -196, -157, 13.5, 29, 7, (13, 13, 11, 11), bodies=('red', 'red', '8c2f22'), row=0, every=3, seg=7)
stair(18.3, -176.5, 13.5, -90, 9, 41, .378, .40, bal=1.3); temple(44, -176.5, 29, -90, 15, 11, 7.4, 3, comb=2.6)
temple(-66, -150, 11, 90, 34, 9, 6, 5); hall(-66, -190, 11, 90, 22, 8); hall(-18, -196, 11, 0, 36, 8, doors=6); hall(82, -190, 13.5, 0, 24, 8, doors=4); hall(82, -216, 13.5, 0, 20, 8, doors=3); temple(40, -222, 13.5, 0, 18, 9, 5.6, 3)

obs = []
for k, m in Zs.items():
    if not m.F: continue
    o = m.build(k, M, weather=.9); obs.append(o); print(k, tris(o))
for o in obs: bake_ao_vertex(o, 4., 40, .8)
print('total', sum(map(tris, obs))); export('city', obs, pos=16, cbits=8)
