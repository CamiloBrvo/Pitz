"""backdrop.glb : pièces d'arrière-plan vues par la caméra de jeu au-dessus du public. Tout est supposé (ROUGE, docs/HISTOIRE.md).
Chaque nœud BKD_<nom> a son origine au sol et sa façade vers -Y Blender (= +Z du jeu, sud). La pose est faite par render/backdrop.ts.
Aucune image n'est lue : les matières sont celles de surfaces.glb, rattachées par leur nom."""
import sys, os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from env_lib import *
reset(); rng = np.random.default_rng(31); b = None
def part(f, a, z): s = open(os.path.join(HERE, f)).read(); return s[s.index(a):s.index(z)]
exec(part('env_city.py', 'def tier(', 'def relief_col('))                             # gradins, escaliers, temples, longues salles
exec(part('env_props.py', 'def pole(', 'def house('))                                  # perches et toits de palme
M = {k: material(n, rough=.9, double=d) for k, n, d in (('stucco', 'MAT_stucco', False), ('trim', 'MAT_trim', False), ('wood', 'MAT_wood', False), ('thatch', 'MAT_thatch', False), ('earth', 'MAT_prop_earth', False), ('cloth', 'MAT_cloth', True))}
O = []
def new(): global b; b = MB()
def done(name, ao=.7, d=2.5):
    o = b.build('BKD_' + name, M, weather=.5)
    if ao: bake_ao_vertex(o, d, 24, ao)
    O.append(o); print(o.name, tris(o))
def hut(x, y, z, yaw, w=7., d=4.4, h=2.4, rh=3.3, wall='e6d6b4', band='b5563a', base=.6):
    """maison de torchis chaulé, vue de loin : murs, porte sombre, toit de palme épais."""
    b.push(b.at(x, y, z, yaw)); b.box(-w / 2 - .5, w / 2 + .5, -d / 2 - .5, d / 2 + .5, -.6, base, 'c8bfa6', tcol='dfc797', ch=0); y0 = -d / 2
    for a, c in ((-w / 2, -.6), (.6, w / 2)): b.quad((a, y0, base), (c, y0, base), (c, y0, base + .6), (a, y0, base + .6), 'stucco', band); b.quad((a, y0, base + .6), (c, y0, base + .6), (c, y0, base + h), (a, y0, base + h), 'stucco', wall)
    b.quad((-.6, y0, base + 1.85), (.6, y0, base + 1.85), (.6, y0, base + h), (-.6, y0, base + h), 'stucco', wall); b.face([(-.6, y0 + .3, base), (.6, y0 + .3, base), (.6, y0 + .3, base + 1.9), (-.6, y0 + .3, base + 1.9)], 'stucco', '2a1a12')
    b.box(-w / 2, w / 2, y0, d / 2, base, base + h, wall, ch=0, sides='wen', top=False); roof(w, d, base + h - .3, rh, .75, 1, False); b.pop()
def terrace(x0, x1, y0, y1, z0, z1, body='cream', mold='white', row=None): tier(x0, x1, y0, y1, z0, z1, body, mold, 9., tap=.5, mh=.55, row=row, sides='wes')

# ---------- quartiers étagés sur les pentes : murs de soutènement clairs, cours, maisons, un petit sanctuaire ----------
new(); terrace(-16, 24, -25, -11, -17, -5.2, 'c5966a'); hut(-9, -19, -5.2, 6); hut(1, -18.5, -5.2, -4, 6.2, 4.2); hut(17, -19, -5.2, -10, wall='d9b98a'); terrace(-21, 19, -14, 2, -13, 0); terrace(-17, 21, -3, 13, -4, 5, 'c5966a'); terrace(-11, 13, 8, 26, -3, 10)
stair(-2, -19.6, -6.2, 0, 5, 16, .39, .36, bal=.6); stair(3, -7.4, 0, 0, 4, 13, .385, .34, bal=.5); stair(1, 3.6, 5, 0, 4, 13, .385, .34, bal=.5)
temple(1, 15, 10, 0, 13, 7, 5.8, 3, 1.7, body='c5966a', frieze='cream', rows=(5, 1, 3)); hall(-11, 4, 5, 0, 11, 5.5, 2.7, 3.2, 3); hut(14, 4, 5, -12); hut(-14, -8, 0, 8); hut(11, -8, 0, -6, 8.4, 4.6); hut(-15, 17, 6.5, 14, base=1.6); hut(19, 15, 6.2, -20, base=1.4); done('quarter_a')
new(); terrace(-20, 12, -23, -9, -16, -4.8); hut(-13, -17, -4.8, 10); hut(-3, -17.5, -4.8, 0, 7.8, 4.4); hut(6.5, -17, -4.8, -8, 6., 4.2, wall='d9b98a'); terrace(-16, 16, -12, 3, -12, 0, 'c5966a'); terrace(-13, 15, 0, 14, -3, 4.6); terrace(-6, 12, 10, 22, -3, 8.4, 'cream')
stair(4, -16.8, -5.4, 0, 4.4, 14, .39, .34, bal=.6); stair(-4, -4.6, 0, 0, 4, 12, .383, .36, bal=.5)
hall(3, 15.5, 8.4, 0, 14, 6, 2.8, 3.6, 4); hut(-8, 7, 4.6, 6, 8, 4.6); hut(9.5, 5, 4.6, -8, wall='d9b98a'); hut(-10, -6, 0, 10); hut(9, -7, 0, -10, 6.4, 4.2); hut(-14, 15, 5.6, 22, base=1.5); done('quarter_b')
new(); terrace(-14, 26, -22, -8, -16, -4.8, 'c5966a'); hut(-8, -16, -4.8, 8); hut(3, -16.5, -4.8, 2, 6.4, 4.2, wall='d9b98a'); hut(13, -16, -4.8, -6, 8.2, 4.6); hut(21.5, -15, -4.8, -16, 6., 4.); terrace(-24, 22, -11, 2, -12, 0); terrace(-20, 16, -1, 12, -3, 4.2, 'c5966a'); stair(0, -15.4, -5.2, 0, 6, 13, .40, .34, bal=.7); stair(-6, -5.0, 0, 0, 4, 11, .382, .36, bal=.5)
hall(8, 5.5, 4.2, 0, 13, 5.6, 2.8, 3.4, 3); temple(-8, 6, 4.2, 0, 11, 6.4, 5.2, 3, 1.5, body='cream', frieze='cream', rows=(5, 0, 5)); hut(-18, -5, 0, 14); hut(-9, -6, 0, 4, 7.6); hut(10, -6, 0, -8); hut(19, -5, 0, -16, wall='d9b98a'); hut(-22, 10, 4.4, 24, base=1.5); hut(20, 10, 4.2, -22, base=1.6); done('quarter_c')

# ---------- abri de fête : estrade basse, poteaux peints, haut toit de palme, étoffes tendues ----------
RED = 'c8452f'
def hang(p, q, drop, tint, sag=.0, rows=(1, 0, 2), nu=10, free=.7):
    """étoffe pendue entre deux points, bordée de deux bandes tissées."""
    P_, Q_ = Vector(p), Vector(q); L = (Q_ - P_).length; f = lambda u, t: P_.lerp(Q_, u) + Vector((.03 * math.sin(u * L * 7), .05 * math.sin(u * L * 5 + 1) * t, -sag * math.sin(math.pi * u) - drop * t))
    b.cloth(f, [(0, .16, rows[0], .97, .04, 'ffffff', 1), (.16, .80, rows[1], .86, .32, tint, 3), (.80, .93, rows[2], .97, .04, 'ffffff', 1), (.93, 1., 7, .97, .04, 'ffffff', 1)], nu=nu, soft=lambda u, t: free * t, reps=max(1, round(L / 2.2)))
def ramada(name, w, d, h, rh, tint):
    new(); b.box(-w / 2 - .8, w / 2 + .8, -d / 2 - .8, d / 2 + .8, 0, 1.0, 'cream', tcol='dfc797', ch=.05, seg=5); b.strip((-w / 2 - .8, -d / 2 - .815, .3), (w / 2 + .8, -d / 2 - .815, .3), .5, 5, seg=8); n = max(2, round(w / 3.4))
    for i in range(n + 1):
        x = -w / 2 + w * i / n
        for y in (-d / 2, d / 2): pole((x, y, .9), (x, y, 1.0 + h), .13, .11, 7, 'c98a5a'); pole((x, y, 1.9), (x, y, 2.25), .145, n=7, col='efe0be', mat='stucco', cap=False)
    for y in (-d / 2, d / 2): pole((-w / 2 - .5, y, h + .85), (w / 2 + .5, y, h + .85), .1, n=5)
    roof(w, d, h + .85, rh, 1.0, 0, False, 3)
    for i in range(n): a = -w / 2 + w * i / n; hang((a + .15, -d / 2 - .1, h + .75), (a + w / n - .15, -d / 2 - .1, h + .75), 1.15, tint if i % 2 == 0 else 'efe0be', .12, nu=8)
    hang((-w / 2 + .2, d / 2 - .3, h + .7), (w / 2 - .2, d / 2 - .3, h + .7), h - .5, 'd9b98a', .05, nu=12, free=.25); done(name, .65, 2.)
ramada('ramada_a', 13.5, 6.2, 3.7, 4.3, '3c8f8a'); ramada('ramada_b', 9.6, 5.4, 3.2, 3.7, 'd99a3a')

# ---------- mâts : hampe droite, flamme longue en étoffe, plumet ----------
def plume(z, r=.42, n=11, h=.62):
    for k in range(n): a = 2 * math.pi * k / n; p_ = Vector((0, 0, z)); q = r * (1 + .18 * (k % 2)); limb([p_, p_ + Vector((math.cos(a) * q * .4, math.sin(a) * q * .4, h * .66)), p_ + Vector((math.cos(a) * q, math.sin(a) * q, h))], .035, .010, 4, ['2f9a6c', '2f8178', '2f6fa3', '3c8f5a'][k % 4], 'earth')
def mast(name, H, w, L, tint, rows):
    new(); b.box(-.55, .55, -.55, .55, 0, .5, 'cream', ch=.06, taper=.08); pole((0, 0, .3), (0, 0, H), .105, .055, 8, 'd8b48c')
    for k, z in enumerate(np.arange(1.6, H - L - .3, 1.7)): pole((0, 0, z), (0, 0, z + .32), .115, .108, 8, ['b5432e', 'efe0be'][k % 2], 'stucco', cap=False)
    pole((-w / 2 - .12, -.06, H - .35), (w / 2 + .12, -.06, H - .35), .04, n=5, col='c89a68'); f = lambda u, t: Vector(((-.5 + u) * w * (1 - .12 * t), -.12 + .05 * math.sin(u * 7 + t * 9), H - .35 - L * t))
    b.cloth(f, [(0, .08, rows[0], .97, .04, 'ffffff', 1), (.08, .34, 0, .86, .32, tint, 3), (.34, .46, rows[1], .97, .04, 'ffffff', 2), (.46, .74, 0, .86, .32, tint, 4), (.74, .86, rows[0], .97, .04, 'ffffff', 2), (.86, .96, 0, .86, .32, tint, 2), (.96, 1., 7, .97, .04, 'ffffff', 1)], nu=5, soft=lambda u, t: .25 + 1.5 * t, reps=w / 2.2)
    plume(H - .1); done(name, .35, 1.)
mast('mast_a', 12.5, 1.15, 5.6, '3c8f8a', (2, 1)); mast('mast_b', 10.6, 1.05, 4.6, RED, (1, 2)); mast('mast_c', 11.6, 1.1, 5.0, 'e8d6ae', (1, 2))
# ---------- vélum haut : quatre perches, toile claire à bordures, lambrequin ----------
def velum(name, w, d, h, tint):
    new(); PS = [Vector((-w / 2, -d / 2, h)), Vector((w / 2, -d / 2, h)), Vector((w / 2, d / 2, h + .9)), Vector((-w / 2, d / 2, h + .9))]
    for p in PS: pole((p.x * 1.03, p.y * 1.03, 0), (p.x, p.y, p.z + .5), .085, .06, 7, 'c98a5a')
    top = lambda u, t: (PS[3] * (1 - u) + PS[2] * u) * (1 - t) + (PS[0] * (1 - u) + PS[1] * u) * t - Vector((0, 0, .62 * math.sin(math.pi * u) * math.sin(math.pi * t)))
    b.cloth(top, [(0, .14, 2, .97, .04, 'ffffff', 1), (.14, .40, 0, .86, .32, tint, 2), (.40, .60, 1, .97, .04, 'ffffff', 2), (.60, .86, 0, .32, .86, tint, 2), (.86, 1., 2, .04, .97, 'ffffff', 1)], nu=8, soft=lambda u, t: .9 * math.sin(math.pi * u) * math.sin(math.pi * t), reps=round(w / 2.2))
    hang(PS[0], PS[1], .75, tint, 0., nu=10); hang(PS[0], PS[3], .6, tint, 0., nu=6); hang(PS[1], PS[2], .6, tint, 0., nu=6); done(name, .45, 1.5)
velum('velum_a', 6.6, 4.4, 5.6, 'efe0be'); velum('velum_b', 5.4, 4.0, 4.9, '3c8f8a')

# ---------- village : clôture de perches, séchoir à maïs, séchoir à étoffes ----------
new()
for i in range(13): x = -2 + i * .333; pole((x, rng.uniform(-.03, .03), -.1), (x + rng.uniform(-.05, .05), rng.uniform(-.03, .03), rng.uniform(1.0, 1.35)), .045, .035, 4, ['ffffff', 'd8c8b0', 'c0a890'][i % 3])
for z in (.42, .92): pole((-2.1, .06, z), (2.1, .06, z + .03), .032, n=4)
done('fence', .4, .6)
new()                                                                                  # séchoir à maïs : portique, toit étroit, épis pendus
for x in (-1.9, 0, 1.9):
    for y in (-.5, .5): pole((x, y * 1.4, 0), (x, y * .5, 2.9), .07, .055, 5)
for z in (1.25, 1.85, 2.45):
    for s in (-1, 1): pole((-2.1, s * (.72 - .16 * z), z), (2.1, s * (.72 - .16 * z), z), .035, n=4)
for r_, z in enumerate((1.25, 1.85, 2.45)):
    for i in range(22): x = -1.95 + i * .186; y = -(.76 - .16 * z); pole((x, y, z - .04), (x + rng.uniform(-.03, .03), y - .02, z - .40), .062, .025, 4, ['e6b733', 'efe0be', 'd99a3a', 'b8402a', 'e6c860'][(i * 7 + r_) % 5], 'earth')
roof(4.4, 1.5, 2.75, 1.0, .35, 1, False); done('rack_maize', .5, .8)
new()                                                                                  # séchoir à étoffes
for x in (-2.6, 0, 2.6): pole((x, 0, 0), (x + .05, .05, 2.6), .06, .045, 5)
pole((-2.8, 0, 2.5), (2.8, .03, 2.52), .035, n=4); hang((-2.45, 0, 2.5), (-1.1, 0, 2.5), 1.75, 'efe0be', nu=5); hang((-.85, 0, 2.5), (.95, 0, 2.5), 1.5, '3c8f8a', nu=6); hang((1.15, 0, 2.5), (2.45, 0, 2.5), 1.85, 'd99a3a', nu=5); done('rack_cloth', .35, .8)
print('total', sum(map(tris, O))); export('backdrop', O, pos=14, cbits=8)
