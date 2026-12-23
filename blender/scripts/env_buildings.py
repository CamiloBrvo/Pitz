"""buildings.glb : temples est et ouest du terrain A-III. Repère local : façade y=0 regardant -Y, longueur en X, sol z=0."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_sculpt import *
reset(); B_ = COURT['building']; L, W, H = B_['length'] / 2, B_['width'], B_['height']
SX = COURT['alley']['halfWidth'] + COURT['bench']['slopeDepth']; ZP = COURT['bench']['topHeight'] + COURT['upperWall']['height']; XF = SX + 1.5
M = std_materials(); b = MB(); r3 = MB(); G = .9                                       # corps ; parement et reliefs (occlusion de sommet, sans ombre portée)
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
# fond du passage muré, derrière la tenture du dais : le jour ne filtre plus autour d'elle (HYPOTHÈSE)
b.box(-P0 - .02, P0 + .02, W - .50, W - .28, .005, zt + .02, '7a2318', seg=.8, ch=0)
# deux ailes. La façade du terrain (y=0) est la seule vue de près : parement, moulures et frises en vrai relief ; le revers reste simple.
from mathutils import noise as N_
def aged(p, c):
    n = .5 + .5 * N_.fractal(p * .55, 1., 2., 4); f = .5 + .5 * N_.fractal(p * 2.3, 1., 2., 3); return c * (.80 + .30 * n) * np.array([1, 1 - .03 * f, 1 - .07 * f])
RD, DK, CR, OC, BK, TL = '93291b', '5e1a15', 'efe0be', 'd08f33', '2a211c', '2f8178'
def fold(k, amp, ph=0.): return lambda u: amp * (math.sin(u * k * 2 * math.pi + ph) + .35 * math.sin(u * k * 4.3 * math.pi + ph * 2))
for sx in (-1, 1):
    X = lambda a, c: (min(sx * a, sx * c), max(sx * a, sx * c))
    for y, o in ((0, -1), (W, 1)):
        near = o < 0; E_ = lambda x0, x1, z, dy=0.: ((x0, y + o * dy, z), (x1, y + o * dy, z)) if near else ((x1, y + o * dy, z), (x0, y + o * dy, z))
        for a, c in ((P0, D0), (D1, L)):
            x0, x1 = X(a, c)
            if near:
                b.wavy(*E_(x0, x1, .30), ZC - .30, RD, fn=aged)
                b.sweep(*E_(x0, x1, 0), [(DK, .26, [(.075, 0), (.080, .06), (.076, .17, .5), (.060, .195)]), (CR, .22, [(.052, .197), (.062, .215, .7), (.060, .245, 1.), (.030, .275, .6), (.0, .300)])], seg=.16, chip=.014)
                b.sweep(*E_(x0, x1, .56), [(BK, .06, [(.0, 0), (.007, .008)]), (CR, .10, [(.010, .012), (.012, .055)]), (OC, .10, [(.013, .058), (.013, .135)]), (CR, .10, [(.012, .138), (.010, .180)]), (BK, .06, [(.007, .184), (.0, .192)])], seg=.5, chip=.004)
                r3.strip3(*E_(x0, x1, ZD + .03, .004), .33, 4, .030, tris=150)
            else:
                wall(x0, x1, Z0, ZC, y, o, 'red'); yy = y + o * .07; wall(x0, x1, 0, Z0 - .04, yy, o, 'dred'); p = [(x1, yy, Z0 - .04), (x0, yy, Z0 - .04), (x0, y, Z0), (x1, y, Z0)]; q(*p, col='white', nu=4); b.strip((x1, y + o * .006, Z0 + .02), (x0, y + o * .006, Z0 + .02), .46, 5, seg=2)
            for xe, si in ((a, 1), (c, -1)):                                              # jambages et chaînes d'angle en saillie
                if abs(xe - P0) < .01: continue
                w_ = .30 if abs(xe - L) < .01 else .20; e0, e1 = sorted((sx * xe, sx * (xe + si * w_)))
                if near:
                    n_ = 8; zz = [.30 + (ZD + .02 - .30) * k / n_ for k in range(n_ + 1)]
                    for k in range(n_): t = (k % 2) * .06; f0, f1 = sorted((sx * xe, sx * (xe + si * (w_ + t)))); b.box(f0, f1, y - .020 + .004 * (k % 3 == 1), y + .02, zz[k] + .001, zz[k + 1] - .001, CR if abs(xe - L) > .01 else 'd9b98a', ch=.007, sides='wes')
                else: wall(e0, e1, Z0, ZD + .02, y + o * .010, o, 'cream')
        # baie : linteau de trois poutres de sapotillier, sous-face visible, seuil usé
        x0, x1 = X(D0, D1); yi = y - o * TH
        for k in range(3):
            t0, t1 = k / 3, (k + 1) / 3; ya, yb = sorted((y + o * (.055 - .012 * k) - o * TH * t0 * 1.02, y + o * .055 - o * TH * t1 * 1.02 + o * .012)); b.box(x0 - .30 + .05 * (k % 2), x1 + .30 - .04 * k, ya, yb, ZD - .004 * k, ZD + .25 + .006 * k, 'd8b48c' if k else 'f0d2aa', 'wood', ch=.018, bottom=True, tile=1.4)
        wall(x0 - .30, x1 + .30, ZD + .25, ZC, y, o, RD); ya, yb = sorted((y, yi)); side(ya, yb, 0, ZD, sx * D0, sx, 'cream'); side(ya, yb, 0, ZD, sx * D1, -sx, 'cream')
        b.box(x0, x1, *sorted((y + o * .07, yi)), 0, .10, 'floor', seg=.6, ch=.03)
        if near:
            pole_y = y + .30; zt_ = ZD - .10; b.box(x0, x1, pole_y - .022, pole_y + .022, zt_ - .022, zt_ + .022, 'c89a68', 'wood', ch=.006, bottom=True, tile=1.4)
            for sd in (-1, 1):                                                            # tentures nouées de part et d'autre de la baie
                xe = x0 if sd < 0 else x1; fd = fold(4, .035, sx + sd); H_ = zt_ - .32
                def drape(u, t, xe=xe, sd=sd, fd=fd): w_ = .92 - .50 * math.exp(-((t - .60) / .17) ** 2) + .10 * max(0, t - .7); return (xe - sd * (.03 + u * w_), pole_y + fd(u) * (.5 + .7 * t) * (w_ / .92 + .35) - .02, zt_ - .015 - H_ * t)
                P_ = drape if sd < 0 else (lambda u, t: drape(1 - u, t)); rd = 'c8452f'
                b.cloth(P_, [(0, .10, 1, .95, .08, 'ffffff', 1), (.10, .32, 0, .86, .32, rd, 4), (.32, .55, 0, .32, .86, rd, 4), (.55, .78, 0, .86, .32, rd, 4), (.78, .90, 2, .97, .04, 'ffffff', 2), (.90, 1., 7, .97, .04, 'ffffff', 2)], nu=16, soft=lambda u, t: .65 * t * t, reps=.40)
                b.box(*sorted((xe - sd * .02, xe - sd * .50)), pole_y - .075, pole_y + .075, zt_ - H_ * .62, zt_ - H_ * .57, 'd8a040', 'cloth', ch=.012, bottom=True, tile=8.) if False else None
        # corniche médiane
        x0, x1 = X(P0, L + (.12 if near else .12))
        if near:
            b.sweep(*E_(x0, x1, ZC - .10), [(DK, .10, [(.0, 0), (.020, .010), (.055, .045), (.085, .085)]), (BK, .05, [(.070, .088), (.072, .100)]), (DK, .06, [(.088, .102), (.088, .340)]), (OC, .12, [(.105, .343), (.124, .352, .5), (.124, .378, .5), (.108, .388)]), (CR, .18, [(.112, .392), (.142, .410, .7), (.150, .440, 1.), (.138, .470, .9), (.06, .485), (.0, .490)])], seg=.17, chip=.014)
            r3.strip3(*E_(x0, x1, ZC + .005, .088), .232, 0, .030, tris=80)
        else:
            yy = y + o * .12; q((x1, y, ZC - .06), (x0, y, ZC - .06), (x0, yy, ZC), (x1, yy, ZC), col='dred', nu=6); b.strip((x1, yy, ZC), (x0, yy, ZC), .26, 0, seg=2.5); q((x1, yy, ZC + .26), (x0, yy, ZC + .26), (x0, y, ZU), (x1, y, ZU), col='white', nu=8)
        side(*sorted((y, y + o * .12)), ZC - .06, ZC + .37, sx * P0, -sx, 'ochre')
        x0, x1 = X(P0, L); r3.plastered(*E_(x0, x1, ZU + .10), ZT - ZU - .10, CR, seed=int(5 + sx + 10 * (o > 0)), chips=13 if near else 5, fine=.038 if near else .09, fn=aged)
        if near:                                                                          # filets peints qui bordent la frise
            for zf, hf, cf in ((ZU + .16, .035, RD), (ZU + .215, .016, OC), (ZT - .16, .035, RD), (ZT - .185, .016, OC)): r3.wavy(*[(p_[0], p_[1] - .0165, p_[2]) for p_ in E_(x0, x1, zf)], hf, cf, amp=0, step=1.2, wear=.22)
        wall(x0, x1, ZU - .02, ZU + .11, y, o, 'dred')
    # pignon
    x = sx * L; side(0, W, Z0, ZC, x, sx, 'red'); side(-.07, W + .07, 0, Z0, x + sx * .07, sx, 'dred'); r3.plastered(*(((x, 0, ZU), (x, W, ZU)) if sx > 0 else ((x, W, ZU), (x, 0, ZU))), ZT - ZU, CR, seed=int(20 + sx), chips=5, fn=aged)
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
e_ = .26                                                                              # corniche haute : trois côtés vus du terrain en relief, revers plat
def top(a, c):
    b.sweep(a, c, [(DK, .10, [(.0, -.06), (.03, -.045), (.075, -.02), (.10, 0)]), (DK, .06, [(.092, .003), (.092, .335)]), (OC, .12, [(.11, .338), (.135, .350, .5), (.135, .375, .5), (.12, .386)]), (RD, .12, [(.13, .390), (.19, .44), (.205, .52)]), (CR, .20, [(.215, .523), (.245, .540, .7), (.255, .575, 1.), (.240, .605, 1.), (.17, .615, .6), (.0, .605)])], seg=.18, chip=.018)
    r3.strip3(Vector(a) + (Vector(c) - Vector(a)).normalized().cross(Vector((0, 0, 1))) * .092, Vector(c) + (Vector(c) - Vector(a)).normalized().cross(Vector((0, 0, 1))) * .092, .33, 3, .030, tris=110)
H = ZT + .605; top((-L - .2, 0, ZT), (L + .2, 0, ZT)); top((L, -.2, ZT), (L, W + .2, ZT)); top((-L, W + .2, ZT), (-L, -.2, ZT))
for z0, z1, e0, e1, cc, rw in ((ZT - .05, ZT, 0, .10, 'dred', None), (ZT, ZT + .34, .10, .10, None, 3), (ZT + .34, ZT + .52, .12, .20, 'red', None), (ZT + .52, H, .24, .22, 'white', None)):
    A = [(L + e0, W + e0, z0), (-L - e0, W + e0, z0), (-L - e1, W + e1, z1), (L + e1, W + e1, z1)]
    if rw is None: b.quad(*A, 'stucco', cc, 20, 1)
    else: b.strip(A[0], A[1], z1 - z0, rw, seg=2.5)
r = [(-L - .17, -.17, H - .004), (L + .17, -.17, H - .004), (L + .17, W + .19, H - .004), (-L - .17, W + .19, H - .004)]; b.quad(*r, 'stucco', 'e0cba0', 24, 7)
main = b.build('BLD_TempleEast', M, weather=.8); rel = r3.build('BLD_TempleReliefEast', M, weather=.8)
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
bake_ao_texture([main], 2048, 2.2, 64, 'buildings_ao'); bake_ao_vertex(rel, 1.2, 48, .72)
root = {}
for tag, s in (('East', 1), ('West', -1)):
    MAT = Matrix.Translation((s * XF, 0, ZP)) @ Matrix.Rotation(math.radians(-90 * s), 4, 'Z')
    if s > 0:
        for o in list(obs): o.matrix_local = MAT @ o.matrix_local
        main.matrix_local = rel.matrix_local = MAT
    else:
        old = list(obs); obs.clear(); BASE = MAT; decor('W')
        w = bpy.data.objects.new('BLD_TempleWest', main.data); sc.collection.objects.link(w); w.matrix_local = MAT; w2 = bpy.data.objects.new('BLD_TempleReliefWest', rel.data); sc.collection.objects.link(w2); w2.matrix_local = MAT; obs += old + [main, w, rel, w2]
bpy.context.view_layer.update(); print('tris temple', tris(main), 'relief', tris(rel))
export('buildings', obs, instance=True)
