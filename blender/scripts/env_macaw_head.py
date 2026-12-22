"""macaw_head.glb : marqueur de banquette à tenon vertical (d'après mayaruins a1_1132, a1_1278). Origine au centre de la tête.
Regarde +Y Blender = -Z glTF."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
reset()
S = SDF((-.40, -.40, -1.0), (.40, .40, .47), .0062, 'scarlet'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X); U, V = Y, Z
def sbox2(u, v, cu, cv, bu, bv, r):
    a = np.abs(u - cu) - bu + r; b = np.abs(v - cv) - bv + r; return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
def extr(d2, half, r=.05):
    a = d2 + r; b = A - half + r; return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
hw = .305 - .095 * sstep(-.03, .07, U) - .03 * sstep(.1, .32, U) - .03 * sstep(.2, .42, V)                              # plus étroit vers le bec
# crâne et bec supérieur massif, front incliné
cran = extr(sbox2(U, V, -.13, .075, .185, .315, .10), hw, .07); S.d[:] = 9; S.add(cran, 'scarlet')
beak = extr(np.maximum(sbox2(U, V + .10 * (U - .1) ** 2, .13, .09, .185, .31, .13), -(np.hypot(U - .04, V + .27) - .105)), hw * .94, .08); S.add(beak, 'bone', k=.02)
hook = extr(sbox2(U, V, .245, -.12, .06, .14, .055), hw * .62, .05); S.add(hook, 'bone', k=.06)
# mandibule inférieure : lèvre saillante
jaw = extr(sbox2(U, V + .06 * U, .01, -.265, .275, .075, .06), hw * .95, .06); S.add(jaw, 'black', k=.012)
base = extr(sbox2(U, V, -.06, -.36, .19, .08, .04), .215, .04); S.add(base, 'dred', k=.03)
S.add(rbox(X, Y, Z, (0, -.05, -.66), (.17, .15, .32), .03), 'tuff', k=.02)                    # tenon vertical, pris dans la banquette
side = sstep(.10, .14, A) * (A > 0)
def relief(mask, h, col=None, th=.04):
    m = mask * side; S.emboss(m, h)
    if col is not None: S.paint((mask > th) & (A > .10), col)
ln = lambda d, w: 1 - sstep(w * .6, w, d)
# sillon crâne / bec
g = ln(np.abs(U - (.015 + .05 * (V - .1))), .016) * (V > -.12); S.emboss(g, -.016); S.paint((g > .4), 'black')
# plaque blanche de la face (peau nue de l'ara) autour de l'œil
face = np.maximum(ell(X, U, V, (0, -.12, .17), (9, .125, .15)), 0); fm = 1 - sstep(.0, .01, sbox2(U, V, -.125, .165, .115, .135, .09)); relief(fm, .006, 'white')
# bouche ouverte : cavité profonde ovale, bord ourlé
mo = np.hypot((U - .085) / .75, V + .015) ; relief(ln(np.abs(mo - .098), .026), .016, 'orange'); S.cut(np.maximum(np.maximum(mo - .082, -(A - .10)), -.5), 'dred', k=.012); 
tong = ell(X, Y, Z, (0, .075, -.06), (.17, .05, .055)); S.add(tong, 'black', k=.01)
# œil : anneau, creux, pupille
e = np.hypot(U + .13, V - .195); relief(ln(np.abs(e - .078), .022), .020, 'ochre'); relief(ln(e, .056), -.016, 'white', .3); relief(ln(e, .030), .020, 'black')
# volute sous l'œil
sp = line2(U, V, spiral(-.165, -.085, .012, .098, 1.35, 1.9, -1, 40)); relief(ln(np.maximum(np.hypot(U + .165, V + .085) - .11, 0), .012), .004, 'dbg'); relief(ln(sp, .022), .022, 'yellow')
# perles : du front à la commissure
pts = [(-.02 - .012 * math.sin(i * .9), .30 - i * .045) for i in range(9)] + [(-.27, .30 - i * .052) for i in range(8)] + [(-.23 + i * .05, .335) for i in range(4)]
for i, (u, v) in enumerate(pts): r = np.hypot(U - u, V - v); relief(np.sqrt(np.clip(1 - (r / .024) ** 2, 0, 1)), .024, 'bg' if i % 2 else 'cream', .15)
# naseau
n_ = np.hypot(U - .12, V - .27); relief(ln(np.abs(n_ - .034), .014), .012, 'ochre'); relief(ln(n_, .024), -.022, 'black')
# strie de croissance du bec
for q in (.20, .255): relief(ln(np.abs(U - q + .25 * (V - .1) ** 2), .008) * (V > -.05) * (V < .34), -.007)
S.paint((V < -.06 - 1.6 * np.clip(.30 - U, 0, 1)) & (U > .15) & (V > -.30) & (A < .3), '3a302a')                        # pointe sombre du bec
# plumes de la nuque, en hachures
hb = (V < -.185) & (V > -.335) & (U < .10); fe = np.abs(np.mod(U + .2 * V, .052) - .026)
S.emboss(ln(.026 - fe, .012) * hb * side, -.012); idx = np.floor((U + .2 * V) / .052).astype(int) % 3
for k, c in enumerate(('blue', 'yellow', 'scarlet')): S.paint(hb & (idx == k) & (A > .10), c)
# dos : grandes plumes verticales ; dessus : crête et volutes frontales
bk = U < -.27; fx = np.abs(np.mod(X + .04, .08) - .04); S.emboss(ln(.04 - fx, .014) * bk * (V < .3) * (V > -.32), -.014); ix = np.floor((X + .04) / .08).astype(int) % 2
S.paint(bk & (V < .3) & (V > -.32) & (ix == 0), 'blue'); S.paint(bk & (V < .3) & (V > -.32) & (ix == 1), 'scarlet'); S.paint(bk & (V < -.24) & (V > -.33), 'yellow')
tp = V > .33; cr = np.abs(X); S.emboss(ln(cr, .06) * sstep(.34, .37, V) * (U < .2), .018); S.paint(tp & (cr < .055) & (U < .2), 'bg')
for s in (0,): S.emboss(ln(np.abs(np.mod(U + .5, .07) - .035), .010) * tp * (cr < .06) * (U < .2), -.010)
# front du bec, vu de face : arête et liseré
S.emboss(ln(A, .035) * (U > .18) * sstep(-.06, .08, V) * (1 - sstep(.2, .36, V)), .016)
hi = mesh_obj('PRP_MacawHead_hi', *S.mesh())
soften(hi); lo_ = low_from(hi, 9000, 1); lo_.name = lo_.data.name = 'PRP_MacawHead'
print('haut', tris(hi), 'bas', tris(lo_)); bake_high_low(hi, lo_, 2048, 'macaw_head', ext=.012, ao_dist=.35)
v = np.array([v.co for v in lo_.data.vertices]); print('bornes tête', v[v[:, 2] > -.4].min(0), v.max(0))
export('macaw_head', [lo_], pos=0)
