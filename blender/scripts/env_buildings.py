"""buildings.glb : temples est et ouest du terrain A-III. Repère local : façade y=0 regardant -Y, longueur en X, sol z=0."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_sculpt import *
reset(); B_ = COURT['building']; L, W, H = B_['length'] / 2, B_['width'], B_['height']
SX = COURT['alley']['halfWidth'] + COURT['bench']['slopeDepth']; ZP = COURT['bench']['topHeight'] + COURT['upperWall']['height']; XF = SX + 1.5
M = std_materials(); b = MB(); G = .9
Z0, ZD, ZC, ZU, ZT = .28, 2.55, 2.95, 3.27, 5.40                                     # plinthe, linteau, corniche médiane, frise, corniche haute
P0, D0, D1 = 1.45, 5.3, 8.3                                                          # passage voûté, baie
TH, RM = .85, 2.15                                                                   # murs, profondeur des salles
SP = W - 2 * TH - 2 * RM                                                             # mur de refend
def q(*p, col='cream', nu=1, nv=1, mat='stucco'): b.quad(*p, mat, col, nu, nv)
def wall(x0, x1, z0, z1, y, out, col, seg=G):
    """panneau vertical face à -Y (out=-1) ou +Y (out=1)."""
    p = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    if out > 0: p = [p[1], p[0], p[3], p[2]]
    q(*p, col=col, nu=max(1, math.ceil((x1 - x0) / seg)), nv=max(1, math.ceil((z1 - z0) / seg)))
def side(y0, y1, z0, z1, x, out, col, seg=G):
    p = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    if out < 0: p = [p[1], p[0], p[3], p[2]]
    q(*p, col=col, nu=max(1, math.ceil((y1 - y0) / seg)), nv=max(1, math.ceil((z1 - z0) / seg)))
# voûte à encorbellement du passage : 8 assises
N = 8; zs = 2.35; zt = 5.0; W_ = [P0 - (P0 - .22) * (i / (N - 1)) ** 1.08 for i in range(N)]; dz = (zt - zs) / N
for sx in (-1, 1):
    side(.0, W, 0, zs, sx * P0, -sx, 'red'); 
    for i in range(N):
        z = zs + i * dz; w = W_[i]; w2 = W_[i - 1] if i else P0
        side(0, W, z, z + dz, sx * w, -sx, 'cream' if i % 2 else 'pink')
        if i:
            p = [(sx * w, 0, z), (sx * w2, 0, z), (sx * w2, W, z), (sx * w, W, z)]; q(*(p[::-1] if sx > 0 else p), col='dred', nv=6)
        for y, o in ((0, -1), (W, 1)):                                               # garniture de façade autour de l'arc
            if w < P0 - .01 or True: wall(min(sx * w, sx * (P0 + .02)), max(sx * w, sx * (P0 + .02)), z, z + dz, y, o, 'red' if z + dz < ZC + .1 else 'cream')
            t = .10; a, c = sorted((sx * w, sx * (w + t))); yy = y + o * .025                # liseré suivant les degrés
            wall(a, c, z, z + dz, yy, o, 'bg'); 
            if i: a, c = sorted((sx * w, sx * (w2 + t))); wall(a, c, z, z + .10, yy + o * .004, o, 'bg')
        for y, o in ((0, -1), (W, 1)): side(min(y, y + o * .03), max(y, y + o * .03), z, z + dz, sx * w, -sx, 'bg')
q((-W_[-1], W, zt), (W_[-1], W, zt), (W_[-1], 0, zt), (-W_[-1], 0, zt), col='dred')
for y, o in ((0, -1), (W, 1)): wall(-P0 - .02, P0 + .02, zt, ZT, y, o, 'cream')
q((-P0, 0, .005), (P0, 0, .005), (P0, W, .005), (-P0, W, .005), col='floor', nu=3, nv=6)
# deux ailes
for sx in (-1, 1):
    X = lambda a, c: (min(sx * a, sx * c), max(sx * a, sx * c))
    for y, o in ((0, -1), (W, 1)):
        for a, c in ((P0, D0), (D1, L)):
            x0, x1 = X(a, c); wall(x0, x1, Z0, ZC, y, o, 'red')
            yy = y + o * .07; wall(x0, x1, 0, Z0 - .04, yy, o, 'dred')                # plinthe
            p = [(x0, yy, Z0 - .04), (x1, yy, Z0 - .04), (x1, y, Z0), (x0, y, Z0)]; p = p if o < 0 else [p[1], p[0], p[3], p[2]]; q(*p, col='white', nu=4)
            s0, s1 = (x0, x1) if o < 0 else (x1, x0); b.strip((s0, y + o * .006, Z0 + .02), (s1, y + o * .006, Z0 + .02), .46, 5, seg=2)
            for xe, si in ((a, 1), (c, -1)):
                if abs(xe - P0) < .01 or abs(xe - L) < .01: continue
                e0, e1 = sorted((sx * xe, sx * (xe + si * .16))); wall(e0, e1, Z0, ZD + .02, y + o * .010, o, 'cream'); e0, e1 = sorted((sx * (xe + si * .16), sx * (xe + si * .21))); wall(e0, e1, Z0, ZD + .02, y + o * .010, o, 'black')
        x0, x1 = X(D0, D1)                                                            # baie : linteau de bois, jambages, seuil
        b.box(x0 - .22, x1 + .22, *sorted((y + o * .03, y - o * TH)), ZD, ZD + .22, 'ffffff', 'wood', ch=.015, bottom=True); wall(x0 - .22, x1 + .22, ZD + .22, ZC, y, o, 'red')
        yi = y - o * TH; ya, yb = sorted((y, yi)); side(ya, yb, 0, ZD, sx * D0, sx, 'cream'); side(ya, yb, 0, ZD, sx * D1, -sx, 'cream')
        b.box(x0, x1, *sorted((y + o * .07, yi)), 0, .10, 'floor', seg=1.5)
        # natte roulée sous le linteau
        r = .11; yc = y - o * .20; zc = ZD - .13; K = 8; 
        for k in range(K):
            t0, t1 = 2 * math.pi * k / K, 2 * math.pi * (k + 1) / K; f = lambda t, x: (x, yc + r * math.cos(t), zc + r * math.sin(t)); v0, v1 = 2 / 8 + .02 + .08 * (k % 2), 2 / 8 + .10 + .02 * (k % 2)
            b.face([f(t0, x0 + .12), f(t1, x0 + .12), f(t1, x1 - .12), f(t0, x1 - .12)], 'trim', 'ffffff', [(0, v0), (0, v1), (1.5, v1), (1.5, v0)], smooth=True)
        for xx, d in ((x0 + .12, -1), (x1 - .12, 1)): pts = [(xx, yc + r * math.cos(2 * math.pi * k / K), zc + r * math.sin(2 * math.pi * k / K)) for k in range(K)]; b.face(pts if d > 0 else pts[::-1], 'stucco', 'ochre')
        # corniche médiane : talon, bande de perles, larmier
        x0, x1 = X(P0, L + .12)
        yy = y + o * .12; p = [(x0, y, ZC - .06), (x1, y, ZC - .06), (x1, yy, ZC), (x0, yy, ZC)]; p = p if o < 0 else [p[1], p[0], p[3], p[2]]; q(*p, col='dred', nu=6)
        s0, s1 = (x0, x1) if o < 0 else (x1, x0); b.strip((s0, yy, ZC), (s1, yy, ZC), .26, 0, seg=2.5); p = [(x0, yy, ZC + .26), (x1, yy, ZC + .26), (x1, y, ZU), (x0, y, ZU)]; p = p if o < 0 else [p[1], p[0], p[3], p[2]]; q(*p, col='white', nu=8)
        side(*sorted((y, yy)), ZC - .03, ZC + .28, sx * P0, -sx, 'ochre')
        x0, x1 = X(P0, L); wall(x0, x1, ZU, ZT, y, o, 'cream')                        # frise
        b.strip((x0 if o < 0 else x1, y + o * .006, ZU + .01), (x1 if o < 0 else x0, y + o * .006, ZU + .01), .15, 5, seg=2.5, flip=True)
    # pignon
    x = sx * L; side(0, W, Z0, ZC, x, sx, 'red'); side(-.07, W + .07, 0, Z0, x + sx * .07, sx, 'dred'); side(0, W, ZU, ZT, x, sx, 'cream')
    q(*([(x + .07, -.07, Z0), (x + .07, W + .07, Z0), (x, W, Z0 + .03), (x, 0, Z0 + .03)] if sx > 0 else [(x - .07, W + .07, Z0), (x - .07, -.07, Z0), (x, 0, Z0 + .03), (x, W, Z0 + .03)]), col='white')
    a, c = ((x + .006, 0, Z0 + .02), (x + .006, W, Z0 + .02)) if sx > 0 else ((x - .006, W, Z0 + .02), (x - .006, 0, Z0 + .02)); b.strip(a, c, .46, 5, seg=2)
    xx = x + sx * .12; a, c = ((xx, -.12, ZC), (xx, W + .12, ZC)) if sx > 0 else ((xx, W + .12, ZC), (xx, -.12, ZC)); b.strip(a, c, .26, 0, seg=2.5)
    lo_ = [(x, 0, ZC - .06), (x, W, ZC - .06), (xx, W + .12, ZC), (xx, -.12, ZC)]; up = [(xx, -.12, ZC + .26), (xx, W + .12, ZC + .26), (x, W, ZU), (x, 0, ZU)]
    for p, c in ((lo_, 'dred'), (up, 'white')): q(*(p if sx > 0 else [p[1], p[0], p[3], p[2]]), col=c, nu=6)
    # salles voûtées
    xi0, xi1 = P0 + .85, L - .85
    for y0, y1 in ((TH, TH + RM), (W - TH - RM, W - TH)):
        x0, x1 = X(xi0, xi1); IC = 'c9a98a'
        q((x0, y0, .10), (x1, y0, .10), (x1, y1, .10), (x0, y1, .10), col='c4a274', nu=5, nv=2)
        front = y0 if y0 < W / 2 else y1; back = y1 if y0 < W / 2 else y0; d = 1 if back > front else -1
        wall(x0, x1, .1, 2.7, back, -d, IC); b.strip(*(((x0, back - d * .01, .12), (x1, back - d * .01, .12)) if d > 0 else ((x1, back - d * .01, .12), (x0, back - d * .01, .12))), .5, 5, col='b8a090', seg=3)
        for a, c in ((xi0, D0), (D1, xi1)): xa, xb = X(a, c); wall(xa, xb, .1, 2.7, front, d, IC)
        xa, xb = X(D0, D1); wall(xa, xb, ZD, 2.7, front, d, IC)
        side(y0, y1, .1, 2.7, sx * xi0, sx, IC); side(y0, y1, .1, 2.7, sx * xi1, -sx, IC)
        K = 5; hw = (y1 - y0) / 2; ym = (y0 + y1) / 2
        for i in range(K):
            w0 = hw * (1 - i / K * .88); w1 = hw * (1 - (i + 1) / K * .88); z = 2.7 + i * .4
            for s in (-1, 1):
                wall(x0, x1, z, z + .4, ym + s * w1, -s, 'b5876a', 3); p = [(x0, ym + s * w0, z), (x1, ym + s * w0, z), (x1, ym + s * w1, z), (x0, ym + s * w1, z)]; q(*(p if s > 0 else p[::-1]), col='8c3f30', nu=3)
            for xx, s in ((sx * xi0, sx), (sx * xi1, -sx)): side(ym - w1, ym + w1, z, z + .4, xx, s, IC, 3)
        q((x1, ym - hw * .12, 4.7), (x0, ym - hw * .12, 4.7), (x0, ym + hw * .12, 4.7), (x1, ym + hw * .12, 4.7), col='8c3f30')
        b.box(*X(xi1 - 1.3, xi1), y0, y1, .1, .55, 'red', tcol='cream', seg=1)          # banquette intérieure
# corniche haute en trois ressauts, toit
def crown(z0, z1, e0, e1, col=None, row=None):
    x0, y0, x1, y1 = -L, 0, L, W; A = [(x0 - e0, y0 - e0, z0), (x1 + e0, y0 - e0, z0), (x1 + e0, y1 + e0, z0), (x0 - e0, y1 + e0, z0)]; Bv = [(x0 - e1, y0 - e1, z1), (x1 + e1, y0 - e1, z1), (x1 + e1, y1 + e1, z1), (x0 - e1, y1 + e1, z1)]
    for i in range(4):
        j = (i + 1) % 4
        if row is not None: b.strip(A[i], A[j], z1 - z0, row, seg=2.5)
        else: b.quad(A[i], A[j], Bv[j], Bv[i], 'stucco', col, 20 if i % 2 == 0 else 6, 1)
crown(ZT - .05, ZT, 0, .10, 'dred'); crown(ZT, ZT + .34, .10, .10, row=3); crown(ZT + .34, ZT + .36, .10, .20, 'dred'); crown(ZT + .36, H - .03, .20, .22, 'red'); crown(H - .03, H, .22, .19, 'white')
r = [(-L - .19, -.19, H), (L + .19, -.19, H), (L + .19, W + .19, H), (-L - .19, W + .19, H)]; b.quad(*r, 'stucco', 'e0cba0', 24, 7)
main = b.build('BLD_TempleEast', M, weather=1.)
# occlusion : les sculptures comptent comme obstacles pendant la cuisson
R = make_all(); [me.validate() for me in R.values()]; sc = bpy.context.scene; obs = []
def put(me, name, loc, yaw, sc_=1.):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.matrix_local = BASE @ Matrix.Translation(loc) @ Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Scale(sc_, 4); obs.append(o); return o
BASE = Matrix()
zm = ZU + .985; sm_ = .93
def decor(tag):
    k = 0
    for y, yaw, o in ((0, 0, -1), (W, 180, 1)):
        for x in (-(P0 + D0) / 2, (P0 + D0) / 2): k += 1; put(R['macaw'], f'BLD_Macaw_{tag}_{k}', (x, y, zm), yaw, sm_)
        for x in (-L, L): k += 1; put(R['corner'], f'BLD_Macaw_{tag}_{k}', (x + math.copysign(.05, x) * -1, y - o * .05, zm), {(-1, -1): -45, (1, -1): 45, (1, 1): 135, (-1, 1): -135}[(int(math.copysign(1, x)), o)], sm_)
        for i, x in enumerate((-10.6, -9.2, -6.8, 6.8, 9.2, 10.6)): put(R['maize'], f'BLD_Maize_{tag}_{y}_{i}', (x, y, ZU + 1.02 + (.0)), yaw, 1.15)
        for i, x in enumerate((-8.0, -.0, 8.0)): put(R['spout'], f'BLD_Spout_{tag}_{y}_{i}', (x, y, ZT - .27), yaw, .9) if abs(x) > 1 else None
    for x, yaw in ((-L, -90), (L, 90)):
        for i, y in enumerate((2.55, W - 2.55)): put(R['maize'], f'BLD_Maize_{tag}_p{x}_{i}', (x, y, ZU + 1.02), yaw, 1.15)
decor('E'); print('décor', len(obs))
bake_ao_texture([main], 2048, 2.2, 64, 'buildings_ao')
root = {}
for tag, s in (('East', 1), ('West', -1)):
    MAT = Matrix.Translation((s * XF, 0, ZP)) @ Matrix.Rotation(math.radians(-90 * s), 4, 'Z')
    if s > 0:
        for o in list(obs): o.matrix_local = MAT @ o.matrix_local
        main.matrix_local = MAT
    else:
        old = list(obs); obs.clear(); BASE = MAT; decor('W')
        w = bpy.data.objects.new('BLD_TempleWest', main.data); sc.collection.objects.link(w); w.matrix_local = MAT; obs += old + [main, w]
bpy.context.view_layer.update(); print('tris temple', tris(main))
export('buildings', obs, instance=True)
