"""Arbres de la vallée de Copán, trois niveaux de détail chacun. usage : python3 veg_trees.py [noms]
Espèces présentes au Honduras occidental ; leur choix et leurs emplacements dans le jeu sont ROUGE.
  ceiba (Ceiba pentandra, arbre sacré), amate (Ficus), guanacaste (Enterolobium cyclocarpum), caoba (Swietenia), corozo (Attalea cohune),
  coyol (Acrocomia aculeata), pino (Pinus oocarpa), cacao (Theobroma cacao), flor (Plumeria rubra), mata et carbon (arbustes)."""
from veg_lib import *
import zlib

def puffs(L, k, rng, size=.5, low=-.25):
    """découpe chaque masse de feuillage en coussins saillants : les creux entre eux font les ombres de la couronne"""
    out = []; cen = np.mean([l[0] for l in L], 0)
    for c, r in L:
        D = fib(k * 2) @ np.linalg.qr(rng.normal(size=(3, 3)))[0]; D = D[(D[:, 2] > low)]; o = unit(c - cen + UP * .5); D = D[np.argsort(-(D @ o) - .5 * rng.random(len(D)))][:k]
        for d in D: q = size * rng.uniform(.7, 1.3); out.append((c + d * r * (1.16 - q * .72), r * q * V(1, 1, .95)))
        out.append((c, r * .6))
    return out
def crown(L, card_slot, sizes, counts, far_slot, seed, tint=(1, 1, 1), up=.25, spread=1., low=-.35, hang=0., puff=5):
    """trois listes de cartes sur la même enveloppe. Les rameaux sont couchés sur la couronne, face au-dehors : on voit les feuilles, pas la tranche des cartes."""
    out = []; Q = puffs(L, puff, np.random.default_rng(seed + 9)) if puff else L; crown.last = Q; big = np.array([l[0] for l in L]); cen = big.mean(0); ext = np.abs(big - cen).max(0) + 1
    for lod in range(3):
        rng = np.random.default_rng(seed + lod); buf = Buf(); S = sizes[lod]; c = np.array([l[0] for l in Q]); r = np.array([l[1] for l in Q])
        for p, nn, i in shell(Q, counts[lod], rng, low=low, inner=.30 if lod == 0 else .12):
            loc = unit((p - c[i]) / r[i] ** 2); nn = unit(loc * .8 + unit((p - cen) / ext) * .35 + UP * .12); v = rng.uniform(.84, 1.14); h = rng.uniform(-.07, .07); tc = np.array(tint) * v * np.array([1 + h, 1, 1 - h]); W = np.clip(.35 + .5 * np.linalg.norm((p - c[i]) / r[i]), 0, 1)
            if puff: q = unit((p - c[i]) / r[i]); tc = tc * (.40 + .72 * sstep(-.75, .75, q[2] * .8 + (q @ unit(p - cen)) * .35))      # dessus de coussin clair, dessous profond
            nf = lambda P, p=p, nn=nn: unit(nn + (P - p) / S * .45); s = S * rng.uniform(.8, 1.22); f = unit(nn + rng.normal(size=3) * [.34, .26, .22][lod]); g = UP * (up - hang * 2) + unit(p - cen) * .5 + rng.normal(size=3) * .55; d = unit(g - f * (g @ f)); d = unit(d + f * (.34 if lod == 0 else .1)); sd = np.cross(d, f)
            card(buf, card_slot if lod < 2 or far_slot is None else far_slot, p - d * s * .52, d, sd, s, s, nf, tc * [1, 1.03, 1.06][lod], [2, 1, 1][lod], [2, 1, 1][lod], bend=rng.uniform(.10, .24) if lod == 0 else 0, cup=-.08 if lod == 0 else 0, wind=(W * .55, W), flip=rng.random() < .5)
        out.append(buf)
    return out
def limb(bufs, P, R, kind, rng, wind=(0, .2), sides=(9, 5, 3), rep=1, seg=(4, 2, 1), tint=(1, 1, 1), far=True):
    for l, b in enumerate(bufs):
        if l == 2 and not far: continue
        X, W = smooth(P, R, seg[l]); tube(b, X, W, kind, sides[l], rep if l < 2 and sides[l] >= rep * 3 else 1, wind, tint)
def reach(bufs, base, dirs, L, r0, kind, rng, twigs=5, sag=0., sides=(8, 5, 3)):
    """maîtresses branches : du tronc au centre de chaque ellipsoïde, puis rameaux vers l'enveloppe"""
    for (c, r, *_), b in zip(L, base):
        b, rb = b; c = np.array(c, float); D = np.linalg.norm(c - b); m1 = b + (c - b) * .34 + UP * D * (.02 - sag) + rng.normal(size=3) * D * .04; m2 = b + (c - b) * .68 + UP * D * (.05 - sag * .5) + rng.normal(size=3) * D * .05; rr = rb * min(1, .45 + D * .05)
        limb(bufs, [b, m1, m2, c], [rr, rr * .74, rr * .5, rr * .22], kind, rng, (0, .22), sides)
        for k in range(twigs):
            d = unit(rng.normal(size=3) + V(0, 0, .5)); s = m2 + (c - m2) * rng.uniform(-.3, .9); e = c + d * np.array(r) * rng.uniform(.62, .86); limb(bufs[:2], [s, (s + e) / 2 + UP * .15 + rng.normal(size=3) * .15, e], [rr * .3, rr * .18, .02], kind, rng, (.15, .5), (5, 3, 3), seg=(3, 1, 1))
def lobes(items): return [(np.array(c, float), np.array(r if hasattr(r, '__len__') else (r, r, r * .7), float)) for c, r in items]
def finish(name, wood, leaves, L, dens=.16, lo=.2):
    res = []
    for w, l in zip(wood, leaves):
        b = Buf()
        for s in (w, l):
            for k, d in s.done().items(): b.add(k, d['P'], d['F'], d['UV'], d['N'], d['C'], d['W'])
        res.append(occlude(b.done(), getattr(crown, 'last', None) or L, dens * .62, lo=lo + .08))
    crown.last = None; save(name, res)
def rosette(buf, o, ax, R, n, rng, tint, name='maize', w=.10, wind=.3, up=.5):
    """broméliacée épiphyte : rubans arqués, cœur rouge"""
    ax = unit(ax); s = unit(np.cross(ax, V(.3, 1, .2))); q = np.cross(ax, s)
    for i in range(n): t = i / n; a = i * 2.4; o_ = s * math.cos(a) + q * math.sin(a); d = unit(ax * (up + .9 * t) + o_ * (1.05 - .6 * t)); l = R * (1 - .45 * t); c = np.array(tint) * (.75 + .4 * t) if t < .72 else V(1.9, .42, .34); card(buf, name, o, d, np.cross(d, o_), l, w * R * 2.2, unit(ax + o_ * .6), c, 1, 3, bend=.26, wind=(0, wind), cup=-.12)

def ceiba():
    rng = np.random.default_rng(3); fins = np.array([.2, 1.05, 1.95, 2.9, 3.7, 4.5, 5.45]) + rng.uniform(-.12, .12, 7); amp = rng.uniform(.8, 1.35, 7); wood = [Buf(), Buf(), Buf()]
    def shape(z, t):
        d = (t - fins + math.pi) % tau - math.pi; h = 5.6 * amp; k = np.clip(1 - z / h, 0, 1) ** 1.8; w = .085 + .14 * np.clip(z / h, 0, 1); return 1 + (k * 2.35 * amp * np.exp(-(np.abs(d) / w) ** 1.5)).max() + .12 * math.exp(-max(z, 0) / 1.0) + .035 * math.sin(3 * t + z * .5)
    zs = [-.4, 0, .4, .9, 1.5, 2.2, 3, 3.9, 5, 6.4, 8.2, 10.4, 12.8, 15, 17, 18.6]
    X = np.array([[.18 * math.sin(z * .22), .16 * math.sin(z * .17 + 1), z] for z in zs]); R = np.array([1.02 - .023 * z if z < 14 else .70 - .06 * (z - 14) for z in zs])
    tube(wood[0], X, R, CEIBA, 112, 4, shape=shape, tile=2.1); tube(wood[1], X[[0, 2, 3, 5, 7, 9, 12, 15]], R[[0, 2, 3, 5, 7, 9, 12, 15]], CEIBA, 42, 1, shape=shape, tile=3); tube(wood[2], X[[0, 4, 8, 15]], R[[0, 4, 8, 15]], CEIBA, 9, 1, shape=shape, tile=4)
    it = []; base = []
    for i in range(9): a = i * tau / 9 + rng.uniform(-.16, .16); q = rng.uniform(8.2, 11.2); z = 20.5 + rng.uniform(-1.2, 1.2); it.append((polar(a, q, z), (4.4, 4.4, 2.3))); base.append((V(*X[12][:2], 13.4 + (i % 3) * 1.9), .52))
    for i in range(5): a = i * tau / 5 + .4; it.append((polar(a, 4.6, 24.2 + rng.uniform(-.6, .8)), (4.0, 4.0, 2.4))); base.append((V(*X[14][:2], 17.2), .42))
    it.append((V(0, 0, 26), (3.6, 3.6, 2.2))); base.append((X[-1], .4)); L = lobes(it); reach(wood, base, None, L, 0, CEIBA, rng, 6)
    lv = crown(L, 'ceiba', (2.5, 3.6, 6.0), (1750, 760, 130), 'clumpA', 11, (1.04, 1.04, .98), up=.35)
    for i, (c, r) in enumerate(L[:9]):                                                    # lianes et broméliacées sur les branches charpentières
        b = base[i][0]
        for t in (.42, .6, .74):
            p = b + (c - b) * t + UP * .1
            if rng.random() < .75: rosette(lv[0], p + UP * .25, UP + rng.normal(size=3) * .3, rng.uniform(.55, .85), 13, rng, (.9, 1.05, .9))
        for k in range(3):
            p = b + (c - b) * rng.uniform(.4, .95) - UP * .2; Lk = rng.uniform(3.2, 6.8); a = rng.uniform(0, tau)
            for l in (0, 1):
                if l == 1 and k: continue
                for z in range(2): card(lv[l], 'vine', p, V(0, 0, -1), polar(a + z * 1.57), Lk, Lk * .19, lambda P, a=a: unit(P * V(1, 1, 0) + UP * 2), (1, 1, 1), 1, 4, wind=(.1, .85), v=(1, 0))
    finish('ceiba', wood, lv, L, .13)

def amate():
    rng = np.random.default_rng(8); wood = [Buf(), Buf(), Buf()]
    def shape(z, t): k = math.exp(-max(z, 0) / .9); return 1 + k * (.55 + .5 * abs(math.sin(2.5 * t + .6)) ** .7) + .13 * math.sin(5 * t + z * .9) * math.exp(-max(z, 0) / 4) + .07 * math.sin(3 * t - z * .6)
    P = [(0, 0, -.4), (.1, 0, .4), (.2, .1, 1.4), (.1, .2, 2.7), (-.1, .2, 3.9), (-.1, .1, 5)]; R = [.62, .60, .55, .50, .48, .40]
    for l, (n, s) in enumerate(((3, 42), (1, 14), (1, 6))): X, W = smooth(P, R, n); tube(wood[l], X, W, WOOD, s, 3 if l == 0 else 1, shape=shape, tile=1.3)
    for i in range(7): a = i * .9 + .3; q = 1.0 + .5 * rng.random(); limb(wood[:2], [polar(a, .45, 3.6 + rng.random()), polar(a + .2, .75, 2.2), polar(a + .3, q * .9, .9), polar(a + .3, q, -.2)], [.05, .06, .08, .13], WOOD, rng, sides=(6, 4, 3))      # racines aériennes
    it = [(polar(i * tau / 7 + rng.uniform(-.2, .2), 5.2 + rng.uniform(-.6, .7), 7.0 + rng.uniform(-.7, .7)), (3.3, 3.3, 2.5)) for i in range(7)] + [(polar(i * tau / 4 + .5, 2.9, 10.2 + rng.uniform(-.5, .5)), (3.1, 3.1, 2.4)) for i in range(4)] + [((0, 0, 11.9), (2.7, 2.7, 1.9))]; L = lobes(it)
    reach(wood, [(V(0, .1, 3.6 + rng.random() * 1.3), .34) for _ in L], None, L, 0, WOOD, rng, 5); finish('amate', wood, crown(L, 'oval', (1.75, 2.5, 4.6), (1350, 620, 110), 'clumpA', 21, (.95, .98, .92)), L, .19)

def guanacaste():
    rng = np.random.default_rng(12); wood = [Buf(), Buf(), Buf()]; P = [(0, 0, -.4), (0, 0, .6), (.2, 0, 2), (.35, .1, 3.8), (.3, .2, 5.4)]; R = [.92, .66, .56, .52, .42]; f = lambda z, t: 1 + .35 * math.exp(-max(z, 0) / .7) * (1 + .5 * math.sin(4 * t)) + .05 * math.sin(3 * t + z)
    for l, (n, s) in enumerate(((3, 30), (1, 12), (1, 6))): X, W = smooth(P, R, n); tube(wood[l], X, W, WOOD, s, 3 if l == 0 else 1, shape=f, tile=1.3)
    it = [(polar(i * tau / 9 + rng.uniform(-.2, .2), 8.4 + rng.uniform(-1.2, 1.4), 10.6 + rng.uniform(-.9, .7)), (3.7, 3.7, 1.7)) for i in range(9)] + [(polar(i * tau / 5 + .3, 4.1, 12.6 + rng.uniform(-.5, .4)), (3.6, 3.6, 1.7)) for i in range(5)] + [((0, 0, 13.4), (3.2, 3.2, 1.5))]; L = lobes(it)
    reach(wood, [(V(.3, .1, 3.8 + rng.random() * 1.5), .36) for _ in L], None, L, 0, WOOD, rng, 5, sag=-.03); finish('guanacaste', wood, crown(L, 'pinnate', (2.0, 2.9, 5.0), (1450, 640, 120), 'clumpB', 31, (1.1, 1.08, .92), up=.4), L, .15)

def caoba():
    rng = np.random.default_rng(15); wood = [Buf(), Buf(), Buf()]; P = [(0, 0, -.4), (0, 0, .7), (.1, .1, 3), (0, .25, 6.5), (-.2, .2, 10), (-.1, 0, 14), (.1, 0, 18.5)]; R = [.78, .50, .44, .40, .34, .24, .09]; f = lambda z, t: 1 + .5 * math.exp(-max(z, 0) / .7) * abs(math.sin(2.5 * t)) + .04 * math.sin(4 * t + z)
    for l, (n, s) in enumerate(((3, 24), (1, 10), (1, 5))): X, W = smooth(P, R, n); tube(wood[l], X, W, WOOD, s, 2 if l == 0 else 1, shape=f, tile=1.3)
    it = []
    for z, q, n, r in ((10.8, 3.6, 5, 2.4), (14.0, 3.9, 6, 2.5), (17.2, 2.8, 4, 2.4)): it += [(polar(i * tau / n + z + rng.uniform(-.3, .3), q * rng.uniform(.8, 1.2), z + rng.uniform(-.8, .8)), (r, r, r * .85)) for i in range(n)]
    it.append(((0, 0, 19.8), (2.2, 2.2, 1.9))); L = lobes(it); reach(wood, [(V(-.1, .1, max(8.4, c[2] - 3.4)), .22) for c, r in L], None, L, 0, WOOD, rng, 5); finish('caoba', wood, crown(L, 'oval', (1.75, 2.5, 4.5), (1500, 680, 120), 'clumpA', 41, (1.12, 1.06, .84)), L, .19)

def palm(name, H, R0, n, FL, kind, rng, lean, elev, sag, W, skirt, tint):
    wood = [Buf(), Buf(), Buf()]; lv = [Buf(), Buf(), Buf()]; P = [(0, 0, -.3), (lean * .1, 0, H * .3), (lean * .45, .05, H * .65), (lean, 0, H)]; top = V(*P[-1])
    for l, (s, k) in enumerate(((16, 4), (8, 2), (5, 1))): X, Q = smooth(P, [R0 * 1.3, R0, R0 * .92, R0 * .95], k); tube(wood[l], X, Q, PALM, s, 1, (0, .15), shape=lambda z, t: 1 + .25 * math.exp(-max(z, 0) / .35), tile=R0 * 5)
    for l in range(3):
        m = [n, int(n * .8), int(n * .55)][l]
        for i in range(m):
            t = (i + .5) / m; a = i * 2.39996; e = math.radians(elev[0] + (elev[1] - elev[0]) * t ** .8 + rng.uniform(-6, 6)); o = polar(a); d = unit(o * math.cos(e) + UP * math.sin(e)); L = FL * (.72 + .36 * math.sin(math.pi * min(1, .25 + t * .8))) * rng.uniform(.92, 1.08); dead = t > 1 - skirt; side = np.cross(d, o if abs(e) < 1.3 else V(0, 1, 0)) if abs(d @ o) < .98 else np.cross(UP, o); side = unit(np.cross(UP, o)); c = V(1.5, 1.02, .75) if dead else np.array(tint) * rng.uniform(.88, 1.1)
            card(lv[l], 'palm', top + o * R0 * .5 + UP * (.25 - .3 * t), d, side, L, W * L * (1.25 if l == 2 else 1), lambda P, d=d: unit(unit(P - top) * .5 + UP * .75), c, [4, 2, 1][l] if not dead else 2, [9, 5, 3][l], cup=-.10 if l < 2 else 0, droop=sag * (1.25 if dead else 1) * (.4 + t), wind=(.05, 1))
        if l < 2:
            for i in range(9 if l == 0 else 4): a = i * .7; stem(lv[l], [top + polar(a, R0 * .9, -.9), top + polar(a, R0 * 1.25, -.35), top + polar(a, R0 * 1.7, .45)], [R0 * .3, R0 * .26, R0 * .1], 'brown', 4, (1.05, .95, .8), (0, .05))                       # gaines des vieilles palmes
    L = lobes([(top + UP * FL * .05, (FL * .55, FL * .55, FL * .4))]); finish(name, wood, lv, L, .16, .38)
def corozo(): palm('corozo', 5.6, .30, 24, 7.2, PALM, np.random.default_rng(51), .4, (82, 4), .52, .34, .0, (1.05, 1.06, 1.0))
def coyol(): palm('coyol', 8.6, .16, 34, 3.5, PALM, np.random.default_rng(52), .7, (84, -34), .42, .42, .2, (.98, 1.02, 1.0))

def pino():
    rng = np.random.default_rng(61); wood = [Buf(), Buf(), Buf()]; H = 22.; ax = lambda z: V(.25 * math.sin(z * .2), .2 * math.sin(z * .27 + 2) - .2, z); zs = [-.4, .3, 1.2, 3, 6, 9, 12, 15, 18, 20.5, 22]; R = [.46, .37, .33, .31, .28, .25, .21, .16, .10, .05, .02]
    for l, (s, k) in enumerate(((16, slice(None)), (8, slice(0, None, 2)), (4, slice(0, None, 5)))): tube(wood[l], np.array([ax(z) for z in zs])[k], np.array(R)[k], PINE, s, 1, (0, .12), tile=1.1)
    it = []; base = []
    for z in np.arange(8.6, 21, 1.05):
        k = (z - 8.6) / 12.4; n = 4 if k < .8 else 3
        for j in range(n):
            if rng.random() < .16: continue
            a = z * 2.1 + j * tau / n + rng.uniform(-.35, .35); q = (1.5 + 3.3 * math.sin(math.pi * min(1, .22 + .78 * (1 - k)))) * rng.uniform(.6, 1.12); r = .8 + .5 * (1 - k) * rng.uniform(.7, 1.2); it.append((ax(z) + polar(a, q, .5 + .22 * q), (r * 1.25, r * 1.25, r * .72))); base.append((ax(z), .10))
            limb(wood[:2], [ax(z), ax(z) + polar(a, q * .5, .05), it[-1][0]], [.075 * (1.2 - .6 * k), .05, .02], PINE, rng, (0, .35), (5, 3, 3), seg=(3, 1, 1))
    it.append((ax(21.6), (1.0, 1.0, 1.1))); L = lobes(it); lv = crown(L, 'pine', (1.55, 2.3, 3.7), (900, 330, 100), 'pineC', 71, (1.08, 1.04, .98), up=.9, low=-.6, puff=0)
    for i in range(0, len(it) - 1, 3): c = L[i][0]; Lk = rng.uniform(.9, 1.7); card(lv[0], 'moss', c - UP * .2, V(0, 0, -1), polar(i), Lk, Lk * .45, unit(c * V(1, 1, 0) + UP * 3), (1, 1, 1), 1, 2, wind=(.2, .9), v=(1, 0))                                   # barbe grise
    finish('pino', wood, lv, L, .22, .24)

def cacao():
    rng = np.random.default_rng(81); wood = [Buf(), Buf(), Buf()]; limb(wood, [(0, 0, -.2), (.03, 0, .6), (-.03, .04, 1.3), (0, 0, 1.7)], [.13, .10, .09, .085], WOOD, rng, (0, .05), (10, 6, 3))
    it = [(polar(i * tau / 5 + .3, 1.25 + rng.uniform(-.2, .25), 2.9 + rng.uniform(-.3, .3)), (.95, .95, .8)) for i in range(5)] + [((0, 0, 3.9), (1.0, 1.0, .8))]; L = lobes(it); reach(wood, [(V(0, 0, 1.6), .10)] * 6, None, L, 0, WOOD, rng, 3); lv = crown(L, 'cacao', (1.05, 1.5, 2.4), (230, 90, 34), 'cacao', 91, (1, 1, 1), up=-.1, hang=.4, low=-.7, puff=0)
    for i in range(11):                                                                     # cabosses, attachées au tronc et aux branches
        if i < 6: a = i * 2.1; z = .5 + i * .2; p = polar(a, .17, z)
        else: c = L[i - 6][0]; p = V(0, 0, 1.6) + (c - V(0, 0, 1.6)) * .45 - UP * .14
        t = [(1.9, 1.25, .35), (1.7, .55, .28), (1.35, 1.5, .5)][i % 3]
        for l in (0, 1): ellipsoid(lv[l], p - UP * .1, (.05, .115), V(.15 * math.cos(i), .15 * math.sin(i), -1), 'brown', np.array(t) * .82, (10, 6) if l == 0 else (5, 3), .07)
    finish('cacao', wood, lv, L, .5, .3)

def flor():
    """frangipanier : fleurs blanches et jaunes, liées aux dieux et au chant dans l'art maya (usage au jardin : ROUGE)"""
    rng = np.random.default_rng(84); wood = [Buf(), Buf(), Buf()]; tips = []
    def fork(p, d, r, k):
        L = [1.1, .85, .7, .5][k] * rng.uniform(.85, 1.15); q = p + d * L + UP * .1; limb(wood if k < 2 else wood[:2], [p, (p + q) / 2 + rng.normal(size=3) * .05, q], [r, r * .86, r * .8], CEIBA, rng, (.08 * k, .08 * k + .08), (8, 5, 3), seg=(3, 1, 1))
        if k == 3: tips.append((q, d)); return
        a0 = rng.uniform(0, tau)
        for j in range(3 if k < 2 else 2): s = unit(np.cross(d, V(1, .2, .1))); w = np.cross(d, s); a = a0 + j * tau / (3 if k < 2 else 2); fork(q, unit(d + (s * math.cos(a) + w * math.sin(a)) * .75 + UP * .22), r * .72, k + 1)
    fork(V(0, 0, -.1), unit(V(.05, 0, 1)), .13, 0); lv = [Buf(), Buf(), Buf()]; L = lobes([(q + UP * .1, (.5, .5, .4)) for q, _ in tips])
    for i, (q, d) in enumerate(tips):
        for l in range(3):
            for j in range([3, 2, 1][l]): a = j * 2.1 + i; e = unit(d + polar(a, .55) + UP * .2); s = [.85, 1.05, 1.5][l]; card(lv[l], 'oval', q - e * s * .2, e, np.cross(e, polar(a + 1.57) + UP * .3), s, s, lambda P, q=q: unit(P - q + UP * .5), (1.05, 1.08, .95), 2 if l == 0 else 1, 2 if l == 0 else 1, bend=.15, wind=(.3, .6))
        if i % 5 < 3:
            for j in range(5 if i % 2 else 4): 
                for l in (0, 1):
                    if l and j > 1: continue
                    f = unit(d + polar(j * 1.26 + i, .6) + UP * .3); s = unit(np.cross(f, V(.2, 1, .1))); z = (.17 if l == 0 else .30); o = q + f * .22 + UP * .16; card(lv[l], 'plumeria', o - np.cross(f, s) * z / 2, np.cross(f, s), s, z, z, f, (1, 1, 1), 1, 1, wind=(.5, .5))
    finish('flor', wood, lv, L, .35, .45)

def shrub(name, seed, slot, n, H, W, size, tint, arch):
    """arbuste à tiges multiples : gerbes inégales qui s'arquent, silhouette ouverte, pieds visibles"""
    rng = np.random.default_rng(seed); wood = [Buf(), Buf(), Buf()]; lv = [Buf(), Buf(), Buf()]; tips = []
    for i in range(n):
        a = i * 2.39996 + rng.uniform(-.3, .3); t = (i + .5) / n; h = H * (1.08 - .62 * t) * rng.uniform(.72, 1.18); q = W * (.18 + .82 * t ** .7) * rng.uniform(.75, 1.15); e = polar(a, q, h); m = polar(a, q * .42, h * .72); limb(wood[:2], [polar(a, .05, -.1), m, e], [.03, .02, .006], WOOD, rng, (0, .5), (5, 3, 3), seg=(3, 1, 1))
        X, _ = smooth([polar(a, .05, 0), m, e], [1, 1, 1], 6); tips.append((e, (.42 * W, .42 * W, .34 * H)))
        for l in range(3):
            for j in range([9, 5, 2][l]):
                k = rng.uniform(.3, 1) if j else 1.; p = X[int(k * (len(X) - 1))]; dd = unit(e - m); b = a + rng.normal() * 1.1; d = unit(dd * (.9 if j == 0 else .35) + polar(b, .85) + UP * rng.uniform(.0, .55) - UP * arch * k); s = size * [1, 1.35, 2.1][l] * rng.uniform(.75, 1.2) * (1.12 - .35 * k); sd = unit(np.cross(d, UP) + rng.normal(size=3) * .35); f = np.cross(sd, d); f = f * np.sign(f[2] + 1e-6); v = rng.uniform(.82, 1.16); c = np.array(tint) * v * (1 + .22 * (k > .85))
                card(lv[l], slot, p - d * s * .12, d, np.cross(d, f), s, s, lambda P, f=f: unit(f * .7 + unit(P - V(0, 0, H * .35)) * .6), c, 2 if l == 0 else 1, 2 if l == 0 else 1, bend=.2 if l == 0 else 0, wind=(.25 * k, .5 + .5 * k), flip=rng.random() < .5)
    finish(name, wood, lv, lobes(tips), 1.1, .3)
def mata(): shrub('mata', 88, 'oval', 15, 1.75, 1.05, .74, (1.0, 1.05, .9), .15)
def carbon():
    """Calliandra ou Mimosa des lisières : folioles fines, port étalé"""
    shrub('carbon', 97, 'pinnate', 13, 1.5, 1.5, .95, (1.12, 1.08, .92), .3)

ALL = dict(ceiba=ceiba, amate=amate, guanacaste=guanacaste, caoba=caoba, corozo=corozo, coyol=coyol, pino=pino, cacao=cacao, flor=flor, mata=mata, carbon=carbon)
if __name__ == '__main__':
    for n in [a for a in sys.argv[1:] if a in ALL] or ALL: ALL[n]()
