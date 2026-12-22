"""Plantes basses, cultures et épiphytes, trois niveaux chacune. usage : python3 veg_plants.py [noms]
  helecho (fougère), heliconia, milpa (maïs), maguey (Agave), malanga (Xanthosoma), bromelia, zacate (herbe), espiga (graminée en épis),
  cempasuchil (Tagetes erecta), liana (liane à volubilis). Pas de bananier, d'agrume ni de cocotier : absents d'Amérique en 755."""
from veg_lib import *
NUP = lambda k, c=V(0, 0, 0): (lambda P: unit(unit((P - c) * V(1, 1, .3)) * k + UP))
def three(name, fn, soil=1.):
    out = []
    for l in range(3):
        b = Buf(); fn(b, l); o = b.done()
        for q in o.values(): z = q['P'][:, 2]; r = np.hypot(q['P'][:, 0], q['P'][:, 1]); a = .42 + .58 * sstep(0, soil, np.maximum(z, r * .55)); q['C'] = q['C'] * np.stack([a ** 1.1, a, a ** .9], -1)
        out.append(o)
    save(name, out)

def helecho(b, l):
    rng = np.random.default_rng(1); n = (13, 9, 5)[l]
    for i in range(n): a = i * 2.4 + rng.uniform(-.2, .2); e = math.radians(rng.uniform(38, 74)); o = polar(a); L = rng.uniform(.95, 1.35); t = np.array([rng.uniform(.85, 1.15)] * 3) * V(1.06, 1.1, .95); card(b, 'fern', o * .03, unit(o * math.cos(e) + UP * math.sin(e)), np.cross(UP, o), L, L * (.36 if l < 2 else .46), NUP(.4), t, (2, 1, 1)[l], (7, 4, 2)[l], cup=-.12 if l == 0 else 0, droop=rng.uniform(.4, .75), wind=(.03, .8))
def heliconia(b, l):
    rng = np.random.default_rng(2); n = (13, 9, 5)[l]
    for i in range(n):
        a = i * 2.4; o = polar(a); q = o * rng.uniform(.05, .34); h = rng.uniform(.7, 1.5); e = math.radians(rng.uniform(56, 80)); p = q + UP * h + o * .12; L = rng.uniform(1.05, 1.5); d = unit(o * math.cos(e) + UP * math.sin(e))
        if l < 2: stem(b, [q - UP * .05, q + UP * h * .5 + o * .03, p + d * .12], [.030, .022, .014], 'green', (6, 3)[l], (1.05, 1.1, .9), (0, .3))
        card(b, 'heli', p - d * .05, d, np.cross(UP, o), L, L * .28 * (1 if l < 2 else 1.3), NUP(.45), np.array([1, 1, 1]) * rng.uniform(.88, 1.14), (4, 2, 1)[l], (8, 4, 2)[l], cup=.16 if l < 2 else 0, droop=rng.uniform(.18, .5), wind=(.3, .95))
    for i in range((5, 3, 2)[l]):
        a = i * 1.9 + .8; o = polar(a); q = o * .16; h = 1.35 + .16 * i
        if l < 2: stem(b, [q, q + UP * h * .5, q + o * .2 + UP * h], [.018, .015, .012], 'green', 4, (1, 1, .9), (0, .35))
        for k in range((2, 1, 1)[l]): card(b, 'bract', q + o * .2 + UP * (h - .06), unit(UP + o * .5), polar(a + 1.57 + k * 1.57), .56, .29, NUP(.3), (1.1, 1.05, 1), 1, 2, bend=.2, wind=(.35, .5))
def milpa(b, l):
    """maïs haut des hautes terres, tige simple, épi barbu, panicule ; un haricot grimpe à la tige"""
    rng = np.random.default_rng(3); H = 2.35; st = [(0, 0, -.05), (.02, 0, 1.1), (.05, .02, H)]
    stem(b, st, [.030, .024, .011], 'green', (7, 4, 3)[l], (1.15, 1.2, .95), (0, .45), 2 if l == 0 else 0); n = (12, 9, 5)[l]
    for i in range(n):
        t = .1 + .8 * i / n; a = i * math.pi + rng.uniform(-.5, .5); o = polar(a); e = math.radians(48 + 22 * t); L = (.72 + .5 * math.sin(math.pi * t)) * rng.uniform(.9, 1.1); dry = t < .22; card(b, 'maize', V(.02, 0, H * t), unit(o * math.cos(e) + UP * math.sin(e)), np.cross(UP, o), L, .10 * (1, 1.1, 1.6)[l], NUP(.5, V(0, 0, H * t)), V(1.7, 1.25, .9) if dry else np.array([1.04, 1.04, .95]) * rng.uniform(.9, 1.12), (2, 1, 1)[l], (8, 5, 3)[l], cup=.3 if l == 0 else 0, droop=rng.uniform(.62, .95), wind=(.15 + .3 * t, .9))
    for i in range((9, 5, 2)[l]): a = i * 2.4; d = unit(polar(a, .5 if i else 0) + UP); card(b, 'maize', V(.05, .02, H - .04), d, polar(a + 1.57), .36, .022 * (1, 1.5, 3)[l], UP, (2.0, 1.45, 1.2), 1, 2, bend=.25, wind=(.5, .8))
    if l < 2:
        for a, z in ((.4, 1.05), (3.6, 1.28)): p = V(.02, 0, z) + polar(a, .05); d = unit(polar(a, .42) + UP); ellipsoid(b, p + d * .11, (.034, .135), d, 'green', (1.25, 1.25, 1), (8, 5) if l == 0 else (5, 3), 0, .35); card(b, 'moss', p + d * .33, -d, polar(a + 1.57), .13, .06, UP, (1.5, .75, .4), 1, 1, wind=(.4, .4), v=(0, .5))
def maguey(b, l):
    rng = np.random.default_rng(4); n = (34, 20, 11)[l]; R = .95
    for i in range(n):                                                                    # feuilles charnues à section en gouttière, pointe sombre
        t = i / n; a = i * 2.39996; e = math.radians(12 + 70 * t); o = polar(a); d = unit(o * math.cos(e) + UP * math.sin(e)); s = np.cross(UP, o); f = np.cross(s, d) * -1; f = f if f @ (UP + o * .1) > 0 else -f; L = R * (1 - .42 * t); W = .115 * (1 - .25 * t); m = (7, 4, 2)[l]; X, N_, U, C_ = [], [], [], []
        for j in range(m + 1):
            k = j / m; w = W * (.62 + 1.1 * k - 1.72 * k ** 3.2) * (1 if k < .999 else 0) + .002; c = o * .05 + d * L * k + UP * L * .16 * k * k * (1 - t) ; th = .032 * (1 - k)
            for x, h, nn in ((-1, .35, -s * .6 + f), (0, -.12, f), (1, .35, s * .6 + f), (0, -.75, -f)): X.append(c + s * w * x + f * (h * w * .6 - (th if h < -.5 else 0))); N_.append(nn); U.append((x * .5 + .5, k)); q = 1 - .55 * sstep(.93, 1, k); C_.append(np.array([.98, 1.16, 1.5]) * q * (1.12 if abs(x) else .94) * (.8 if h < -.5 else 1))
        F = []
        for j in range(m):
            for x, y in ((0, 1), (1, 2), (2, 3), (3, 0)): q = j * 4; F += [(q + x, q + y, q + y + 4), (q + x, q + y + 4, q + x + 4)]
        b.add('leaf', X, F, flat('green', np.array(U)), N_, C_, .02)
def malanga(b, l):
    rng = np.random.default_rng(5); n = (10, 7, 4)[l]
    for i in range(n):
        a = i * 2.4 + rng.uniform(-.3, .3); o = polar(a); h = rng.uniform(.5, 1.05); p = o * rng.uniform(.25, .55) + UP * h; S = rng.uniform(.5, .74); d = unit(o * .8 - UP * rng.uniform(.25, .7))
        if l < 2: stem(b, [(0, 0, -.05), p * V(.4, .4, .6), p], [.020, .015, .010], 'green', 4, (1.1, 1.1, .95), (0, .5), 3 if l == 0 else 0)
        card(b, 'xantho', p - d * S * .42, d, np.cross(d, UP), S * 1.12, S, NUP(.35), np.array([1.05, 1.06, 1]) * rng.uniform(.85, 1.15), (2, 1, 1)[l], (4, 2, 1)[l], bend=-.12, cup=.09 if l == 0 else 0, wind=(.4, .75))
def bromelia(b, l):
    n = (26, 15, 8)[l]
    for i in range(n): t = i / n; a = i * 2.4; o = polar(a); d = unit(UP * (.45 + 1.2 * t) + o * (1.05 - .55 * t)); L = .62 * (1 - .42 * t); red = t > .68; card(b, 'maize', o * .02, d, np.cross(UP, o), L, .075 * (1, 1.2, 1.8)[l], NUP(.5), (2.3, .42, .36) if red else np.array([.95, 1.1, 1.0]) * (.8 + .3 * t), (2, 1, 1)[l], (5, 3, 2)[l], bend=.22, cup=-.2 if l == 0 else 0, droop=.2 * (1 - t), wind=(0, .25))
def zacate(b, l):
    """touffe de vraies lames au premier niveau, cartes croisées ensuite"""
    rng = np.random.default_rng(7)
    if l == 0:
        for i in range(64):
            a = rng.uniform(0, tau); q = polar(rng.uniform(0, tau), rng.uniform(0, .26)); o = polar(a); e = math.radians(rng.uniform(58, 86)); L = rng.uniform(.24, .56); dry = rng.random() < .14; card(b, 'maize', q - UP * .02, unit(o * math.cos(e) + UP * math.sin(e)), np.cross(UP, o), L, rng.uniform(.010, .017), NUP(.25), (1.75, 1.3, .9) if dry else np.array([1.05, 1.02, .8]) * rng.uniform(.75, 1.15), 1, 3, droop=rng.uniform(.25, .8), wind=(0, .9))
    else:
        for i in range((4, 2)[l - 1]): a = i * math.pi / (4, 2)[l - 1] + .3; card(b, 'grass', polar(a + 1.57, .05 * (i - 1.5)) - UP * .03, UP, polar(a), .56, .66, NUP(.2), (1.12, 1.08, .92), 1, 2 if l == 1 else 1, wind=(0, .8))
def pasto(b, l):
    """carré d'herbe rase de 1,7 m : couvre le sol des cours et des lisières"""
    rng = np.random.default_rng(17)
    for i in range((30, 12, 5)[l]): q = V(rng.uniform(-.85, .85), rng.uniform(-.85, .85), -.03); a = rng.uniform(0, math.pi); card(b, 'grass', q, unit(UP + rng.normal(size=3) * .12), polar(a), rng.uniform(.26, .5), rng.uniform(.42, .66) * (1, 1.25, 1.8)[l], NUP(.1), np.array([1.14, 1.08, .86]) * rng.uniform(.8, 1.16), 1, 1, wind=(0, .45))
def espiga(b, l):
    rng = np.random.default_rng(8)
    for i in range((7, 4, 2)[l]): a = i * 2.0 + .3; card(b, 'seed' if i % 2 == 0 else 'grass', polar(a + 1.57, rng.uniform(-.16, .16)) - UP * .03, unit(UP + polar(a + 1.57, rng.uniform(-.2, .2))), polar(a), rng.uniform(.95, 1.25), .82, NUP(.25), np.array([1.12, 1.06, .95]) * rng.uniform(.9, 1.1), 1 if l else 2, (3, 2, 1)[l], bend=rng.uniform(-.12, .12), wind=(0, .95))
def cempasuchil(b, l):
    rng = np.random.default_rng(9); n = (13, 9, 6)[l]
    for i in range((9, 5, 3)[l]): a = i * 2.4; e = rng.uniform(.9, 1.4); d = unit(polar(a, math.cos(e)) + UP * math.sin(e)); card(b, 'pinnate', polar(a, .05) - UP * .04, d, np.cross(d, polar(a + .3) + UP * .1), rng.uniform(.42, .58), .44, NUP(.45), (1.0, 1.08, .95), 1, (2, 2, 1)[l], bend=.1, wind=(0, .6))
    for i in range(n):
        a = i * 2.4; p = polar(a, .27 * math.sqrt(i / n)) + UP * rng.uniform(.42, .62); f = unit(UP * 1.3 + polar(a, .7 * i / n)); s = unit(np.cross(f, V(.3, 1, 0))); q = np.cross(f, s); z = rng.uniform(.095, .13) * (1, 1.1, 1.5)[l]; t = [(1, 1, 1), (1.12, 1.3, 1.1), (.95, .8, .8)][i % 3]
        if l == 0: stem(b, [p * V(.7, .7, .3), p - f * .02], [.005, .006], 'green', 3, (1, 1, .9), (.2, .55))
        for k in range((3, 1, 1)[l]): z_ = z * (1 - .22 * k); c = p + f * .016 * k; card(b, 'marigold', c - q * z_ / 2, q, s, z_, z_, unit(f + UP), np.array(t) * (.86 + .1 * k), 2 if l == 0 else 1, 2 if l == 0 else 1, cup=.22 if l == 0 else 0, wind=(.55, .55))
def liana(b, l):
    rng = np.random.default_rng(10)
    for i in range((6, 4, 2)[l]): L = rng.uniform(3.2, 5.6); p = V(rng.uniform(-1, 1), rng.uniform(-.25, .25), 0); [card(b, 'vine', p, V(0, 0, -1), polar(rng.uniform(-.4, .4) + k * 1.57), L, L * .19 * (1, 1, 1.4)[l], lambda P: unit(V(0, -1, .8) + P * V(.2, 1, 0)), np.array([1, 1, 1]) * rng.uniform(.85, 1.15), 1, (6, 4, 2)[l], bend=rng.uniform(-.04, .04), wind=(0, 1), v=(1, 0)) for k in range(2 if l < 2 else 1)]

ALL = dict(helecho=(helecho, .5), heliconia=(heliconia, 1.1), milpa=(milpa, .9), maguey=(maguey, .35), malanga=(malanga, .6), bromelia=(bromelia, .25), zacate=(zacate, .2), pasto=(pasto, .12), espiga=(espiga, .45), cempasuchil=(cempasuchil, .32), liana=(liana, .01))
if __name__ == '__main__':
    for n in [a for a in sys.argv[1:] if a in ALL] or ALL: three(n, *ALL[n])
