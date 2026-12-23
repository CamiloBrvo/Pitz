"""macaw_head.glb : marqueur de banquette à tenon vertical (d'après mayaruins a1_1132, a1_1278). Origine au centre de la tête.
Regarde +Y Blender = -Z glTF. La forme (bloc arrondi, bouche ovale traversante, volute sous l'œil, perles, lèvre saillante, plumes de nuque) suit la pierre ;
les couleurs suivent l'ara rouge vivant et restent une HYPOTHÈSE. La peinture est évaluée texel par texel, donc nette de très près."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
import env_tex as T
reset()
S = SDF((-.40, -.40, -1.0), (.40, .40, .47), .0043, 'scarlet'); X = S.X; A = np.abs(X); U = S.Y[:1]; V = S.Z[:1]     # U et V : une seule tranche, diffusée sur X
def box2(u, v, cu, cv, bu, bv, r):
    a = np.abs(u - cu) - bu + r; b = np.abs(v - cv) - bv + r; return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
def extr(a2, half, x, r=.05):
    a = a2 + r; b = np.abs(x) - half + r; return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
ln = lambda d, w: 1 - sstep(w * .55, w, d)
dome = lambda d, r: np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1))
SP = spiral(-.165, -.085, .010, .094, 1.4, 1.9, -1, 44); BEADS = [(-.026 - .012 * math.sin(i * .9), .285 - i * .047, .0225) for i in range(9)] + [(-.275, .285 - i * .05, .020) for i in range(9)]
def scales(u, v, pw, ph):
    """écailles de plumes en quinconce, pointe vers v bas -> (saillie 0..1, tige, contour, indice de rang, écart au centre)."""
    H, D, I = None, None, None
    for o in (0., 1.):
        a = u / pw + .5 * o; du = a - np.floor(a) - .5; t = v / (2 * ph) + .5 * o - .55 * du * du; f = t - np.floor(t); h = (1 - f) * (np.abs(du) < .485)
        i = np.floor(t) * 2 + o
        if H is None: H, D, I = h, du, i
        else: m = h > H; H, D, I = np.where(m, h, H), np.where(m, du, D), np.where(m, i, I)
    return H, D, I
def feat(x, u, v):
    """champs partagés par la sculpture et la peinture."""
    a = np.abs(x); F = {}
    F['beakline'] = u - (.012 + .055 * (v - .1) - .05 * np.clip(v - .2, 0, 1)); F['face'] = box2(u, v, -.150, .180, .105, .118, .075); F['mouth'] = np.hypot((u - .088) / .74, v + .012); F['eye'] = np.hypot(u + .148, v - .185)
    F['vol'] = line2(u, v, SP); F['nost'] = np.hypot(u - .105, v - .262); F['bead'] = np.min([np.hypot(u - p, v - q) - r for p, q, r in BEADS], 0)
    F['jaw'] = v + .188 - .05 * np.clip(u, -.1, .3); return F
F_ = feat(X[:1], U, V)
bow = U + .50 * np.maximum(V - .06, -.14) ** 2                                      # front du bec bombé, plus reculé en haut
hw = .305 - .10 * sstep(-.03, .07, U) - .03 * sstep(.1, .32, U) - .03 * sstep(.2, .42, V)
S.d[:] = 9; S.add(extr(box2(U, V, -.13, .075, .185, .315, .10), hw, X, .07))
taper = 1 - .62 * sstep(.02, -.235, V) * sstep(.08, .22, U)
prof = np.maximum(box2(bow + 1.5 * X * X, V, .13, .09, .175, .31, .12), -(np.hypot(U - .045, V + .275) - .10))
S.add(extr(prof, hw * .94 * taper, X, .06), k=.02)
S.add(extr(box2(U + 2.2 * X * X, V, .235, -.135, .055, .125, .05), .150 - .105 * sstep(.0, -.25, V), X, .045), k=.045)   # crochet du bec, en pointe sur la lèvre
S.add(extr(box2(U + .9 * X * X, V + .07 * U, .01, -.272, .285, .068, .055), hw * .93, X, .05), k=.010)                  # mandibule : lèvre saillante
S.add(extr(box2(U, V, -.06, -.36, .19, .08, .04), .215, X, .04), k=.03)
S.add(rbox(X, S.Y, S.Z, (0, -.05, -.66), (.17, .15, .32), .03), k=.02)              # tenon vertical, pris dans la banquette
side = sstep(.10, .14, A)
def rel(mask, h): S.emboss(np.asarray(mask) * side, h)
S.emboss(ln(np.abs(F_['beakline']), .015) * (V > -.13), -.017)                      # sillon crâne / bec
rel(1 - sstep(.0, .008, F_['face']), .007); fl_ = np.abs(np.mod(V + .35 * U, .021) - .0105); rel(ln(.0105 - fl_, .004) * (F_['face'] < -.012) * (F_['eye'] > .088), -.0025)
rel(ln(np.abs(F_['mouth'] - .100), .027), .018); rel(ln(np.abs(F_['mouth'] - .100), .005), -.004); S.cut(np.maximum(F_['mouth'] - .082, -(A - .085)), k=.010)
S.add(ell(X, S.Y, S.Z, (0, .078, -.055), (.165, .046, .05)), k=.008)                # langue
e = F_['eye']; rel(ln(np.abs(e - .076), .020), .021); rel(ln(np.abs(e - .076), .004), -.004); rel(ln(e, .058), -.018); rel(dome(e, .044), .026); rel(ln(e, .017), -.007)
rel(ln(np.maximum(np.hypot(U + .165, V + .085) - .112, 0), .010), -.006); rel(ln(F_['vol'], .023), .026); rel(ln(F_['vol'], .005), -.005)
for p, q, r in BEADS: d = np.hypot(U - p, V - q); rel(dome(d, r), r * 1.05)
n_ = F_['nost']; rel(ln(np.abs(n_ - .036), .013), .012); rel(ln(n_, .026), -.026)
for q in (.170, .215, .258): S.emboss(ln(np.abs(bow - q), .006) * (V > -.10) * (V < .30) * side, -.005)        # stries de croissance
S.emboss(ln(np.abs(F_['jaw'] + .062), .007) * (U > -.24), -.006)
kd = X; S.emboss(ln(A, .042) * (U > .16) * sstep(-.16, -.02, V) * (1 - sstep(.20, .29, V)), .017)                # carène du bec
# plumes : front, nuque basse, dos
def feathers(uu, vv, mask, pw, ph, h, wf=1.):
    H_, D_, _ = scales(uu, vv, pw, ph); S.emboss((H_ * h + ln(np.abs(D_), .06) * .0022 * wf) * mask, 1.); S.emboss(ln(np.mod((np.abs(D_) * pw * 1.2 + vv) / .0095, 1) - 0, .30) * mask * (np.abs(D_) > .08), -.0011 * wf)
top = sstep(.272, .280, V + .0 * U); fr = sstep(.10, .18, U)
crown = top * np.maximum(fr, sstep(.36, .40, V)); feathers(X, V - .9 * np.minimum(U, .2) , crown, .058, .036, .006)
nape = side * (V < -.186) * (V > -.338) * (U < .135) * (U > -.29); feathers(U + .25 * V, V, nape, .050, .040, .006)
back = (U < -.262) * (V < .33) * (V > -.335); feathers(X, V, back, .076, .072, .008)
hi = mesh_obj('PRP_MacawHead_hi', *S.mesh()); _q = np.empty(len(hi.data.vertices) * 3, np.float32); hi.data.vertices.foreach_get('co', _q); _q = _q.reshape(-1, 3); _f = feat(_q[:, 0], _q[:, 1], _q[:, 2])
near_ = lambda d, w: 1 - sstep(0, w, np.abs(d)); KEEP = np.maximum.reduce([1 - sstep(.0, .010, _f['bead']), near_(_f['mouth'] - .100, .034), near_(_f['eye'] - .076, .024), near_(_f['nost'] - .036, .020), .6 * (1 - sstep(.03, .05, _f['eye'])), .5 * near_(_f['vol'], .028)]) * sstep(.10, .14, np.abs(_q[:, 0]))   # contours ronds, filmés de très près
lo_ = low_from(hi, 26000, 1, KEEP * .9); lo_.name = lo_.data.name = 'PRP_MacawHead'
_c = [p_.center for p_ in lo_.data.polygons]; print('haut', tris(hi), 'bas', tris(lo_), 'perles', sum(1 for c in _c if feat(np.array([c.x]), np.array([c.y]), np.array([c.z]))['bead'][0] < 0))
# couleur du sommet = position : cuite puis lue par la peinture
n = len(hi.data.vertices); co = np.empty(n * 3, np.float32); hi.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3); C = np.ones((n, 4), np.float32); C[:, :3] = (co - (-.4, -.4, -1.0)) / (.8, .8, 1.5); hi.data.color_attributes['Color'].data.foreach_set('color', C.ravel())
def piece(c, n):
    """grandes faces : flancs, avant, arrière, dessus, lèvre, bouche (cylindre ouvert), dessous et tenon."""
    if c.z < -.44: return 9 + (abs(n.x) > abs(n.y)) * (1 if n.x > 0 else 2) + (3 if abs(n.x) <= abs(n.y) and n.y > 0 else 0)
    if math.hypot((c.y - .088) / .74, c.z + .012) < .086 and abs(c.x) < .23: return (20 if c.x > 0 else 21) + (2 if c.y > .088 else 0)
    if abs(n.x) > .62: return 0 if n.x > 0 else 1
    if n.z > .72: return 4 if c.z > 0 else 5
    if n.z < -.72: return 6 if c.y > 0 else 7
    return 2 if n.y > 0 else 3
y_, z_ = (0, 1, 0), (0, 0, 1); FLAT = {0: (y_, z_), 1: ((0, -1, 0), z_), 2: ((-1, 0, 0), z_), 3: ((1, 0, 0), z_), 4: ((1, 0, 0), y_), 5: ((1, 0, 0), y_), 6: ((-1, 0, 0), y_), 7: ((-1, 0, 0), y_)}
N = 2048; R = bake_maps(hi, lo_, N, 'macaw_head', ext=.012, ao_dist=.16, unwrap=lambda o: unwrap_charts(o, piece, FLAT, {k: .3 for k in range(9, 13)}))
x, u, v = [R['pos'][..., i] * s + o for i, (s, o) in enumerate(((.8, -.4), (.8, -.4), (1.5, -1.0)))]; a = np.abs(x); f = feat(x, u, v); ao = R['ao'][..., 0]
def n3(k, seed, oct=3):
    """bruit doux dans l'espace de l'objet, sans couture d'UV."""
    r = np.random.default_rng(seed); s = 0
    for j in range(oct):
        for q in range(5): d = r.standard_normal(3); d /= np.linalg.norm(d); s = s + np.sin((x * d[0] + u * d[1] + v * d[2]) * k * 2 ** j * r.uniform(.7, 1.4) + r.uniform(0, 6.3) + 1.5 * np.sin((x * d[1] + u * d[2] + v * d[0]) * k * 2 ** j * .8 + r.uniform(0, 6))) * .55 ** j
    return s / 5
w1, w2 = n3(22, 1), n3(90, 2); jig = w2 * .0011; ed = .0016                          # main du peintre : bord souple d'un millimètre et demi
P = np.empty((N, N, 3), np.float32); P[:] = T.hexc('b3261a'); below = lambda d: T.sm(ed, -ed, d + jig)
def lay(col, m): global P; P = T.mix(P, T.hexc(col), np.clip(m, 0, 1))
def outline(d, w, m=1.): lay('221a1a', T.sm(w + ed, w - ed, np.abs(d + jig)) * m)
sd = T.sm(.095, .115, a); front = T.sm(.0, .003, f['beakline'])
lay('8f1a16', .5 * T.sm(.2, .9, w1) + .25 * T.sm(0, 1, w2))
# bec : corne crème, ombrée vers la base, pointe noire au bord franc et courbe
bk = front * T.sm(-.20, -.19, v) * below(v - .276 + .10 * np.abs(x) - .03 * np.cos(x * 26)); lay('eadcb4', bk); lay('cfae74', bk * T.sm(.09, .0, f['beakline']) * .8); lay('f6edd2', bk * T.sm(.05, .0, a) * T.sm(.15, .2, u) * .6)
for q in (.170, .215, .258): lay('a9834f', bk * sd * T.sm(.005, .001, np.abs(u + .5 * np.maximum(v - .06, -.14) ** 2 - q)) * .7)
tip = v + .055 - .55 * a - .9 * np.clip(.27 - u, 0, 1) * 0 + 1.2 * np.clip(.20 - u, 0, 1); tb = below(tip) * T.sm(.140, .143, u + jig) * T.sm(-.30, -.29, v) * (a < .2); lay('241f22', tb); lay('4b444a', tb * T.sm(-.05, .0, tip) * .35); lay('c4862c', T.sm(.0045 + ed, .0045 - ed, np.abs(tip - .012 + jig)) * T.sm(.13, .16, u) * (v > -.2) * front)
# mandibule noire, filet d'ocre, dessous rouge sombre
jw = below(f['jaw']) * (u > -.32); lay('27212a', jw * T.sm(-.002, .002, u - .075 + .3 * (v + .26) + jig)); lay('c4862c', T.sm(.004 + ed, .004 - ed, np.abs(f['jaw'] + .062 + jig)) * T.sm(.05, .09, u)); 
# visage nu, lignes de plumes rouges comme sur l'oiseau
fc = below(f['face']) * sd; lay('f1e8d0', fc); fl_ = np.abs(np.mod(v + .35 * u, .021) - .0105); lay('b3261a', fc * T.sm(.0032, .0014, .0105 - fl_ + jig) * (f['face'] < -.013) * (f['eye'] > .090)); outline(f['face'], .0045, sd)
# plumes de nuque, de front et du dos : rang par rang, tige et bord sombres
def plumes(uu, vv, mask, pw, ph, cols):
    H_, D_, I_ = scales(uu, vv, pw, ph); k = np.mod(I_, len(cols)).astype(int)
    for i, c in enumerate(cols): lay(c, mask * (k == i))
    lay('fff0c8', mask * T.sm(.80, .98, H_) * .30); lay('1c1618', mask * T.sm(.30, .02, H_) * .55); lay('1c1618', mask * T.sm(.055, .025, np.abs(D_)) * (H_ < .93) * .8); lay('1c1618', mask * T.sm(.45, .485, np.abs(D_)) * .8)
plumes(u + .25 * v, v, sd * (v < -.188) * (v > -.338) * (u < .115) * (u > -.29), .050, .040, ('2f6fa3', 'd9a22e', 'b3261a', 'd9a22e'))
plumes(x, v, 1. * (u < -.262) * (v < .33) * (v > -.335), .076, .072, ('b3261a', 'b3261a', 'd9a22e', '2f6fa3', '2f8f86'))
cw = T.sm(.268, .276, v + .10 * a * (u > .1) - .03 * np.cos(x * 26) * (u > .1)) * np.maximum(T.sm(.08, .10, u), T.sm(.35, .37, v)); plumes(x, v - .9 * np.minimum(u, .2), cw, .058, .036, ('b3261a', '9d1f17')); outline(v - .276 + .10 * a - .03 * np.cos(x * 26), .0045, front * (u > .1))
# volute, œil, bouche, naseau, perles : aplats cernés
disc = np.hypot(u + .165, v + .085) - .112; lay('1f6f73', below(disc) * sd * (f['face'] > .004)); outline(disc, .004, sd * (f['face'] > .004)); lay('e0a52f', below(f['vol'] - .0195) * sd); lay('fbe7b0', below(f['vol'] - .0045) * sd * .75); outline(f['vol'] - .021, .003, sd)
e = f['eye']; lay('2f8f86', below(e - .096) * sd); outline(e - .096, .003, sd); lay('d98f2a', below(e - .088) * sd); lay('8a3f1c', T.sm(.004, .002, np.abs(e - .076)) * sd); lay('1d1819', below(e - .058) * sd); lay('f3ecd4', below(e - .045) * sd); lay('c98a2b', below(e - .030) * sd); lay('120e10', below(e - .019) * sd); lay('fffaf0', below(np.hypot(u + .140, v - .197) - .0055) * sd * .9)
m = f['mouth']; lay('c4551f', below(m - .123) * sd); lay('e79a3a', T.sm(.006, .003, np.abs(m - .100)) * sd * .8); outline(m - .124, .003, sd); lay('3a0d0c', below(m - .080) * T.sm(.02, .0, a - .19)); lay('241c22', below(np.hypot((u - .078) / 1., v + .055) - .05) * (a < .175) * (a > .06))
nn = f['nost']; lay('c98a2b', below(nn - .047) * sd); outline(nn - .048, .003, sd); lay('140f10', below(nn - .025) * sd)
for i, (p, q, r) in enumerate(BEADS): d = np.hypot(u - p, v - q); lay('1c1618', below(d - r - .004) * sd); lay('2f9a8c' if i % 2 else 'efe3c2', below(d - r * .93) * sd); lay('fff6dc', below(np.hypot(u - p + r * .25, v - q - r * .3) - r * .22) * sd * .5)
outline(f['beakline'], .0065, (v > -.13) * (v < .275)); lay('5e1a15', below(v + .345)); lay('b9a98a', below(v + .42))
# patine : creux chauds et sombres, reliefs éclaircis, pigment inégal, suie au bas
cav = np.clip(1 - ao, 0, 1); P = P * (1 - .62 * cav ** .8)[..., None] * np.stack([np.ones_like(cav), 1 - .10 * cav, 1 - .16 * cav], -1); P = P * (1 + .07 * w1 + .045 * w2)[..., None]; rub = T.sm(.55, 1.1, w1 + .5 * w2) * (1 - cav); P = T.mix(P, T.hexc('dcc9a0'), rub * .22); P = T.mix(P, T.hexc('8c7451'), T.sm(-.22, -.37, v) * .30)
T.save_png(f'{TMP}/macaw_head_col.png', P); T.save_png(f'{TMP}/macaw_head_nrm.png', R['nrm']); T.save_png(f'{TMP}/macaw_head_orm.png', np.stack([ao, np.clip(.60 + .10 * w2 + .25 * rub + .2 * cav, 0, 1), 0 * ao], -1)[::2, ::2])
head_material(lo_, 'macaw_head')
q = np.array([q.co for q in lo_.data.vertices]); print('bornes tête', q[q[:, 2] > -.4].min(0), q.max(0))
export('macaw_head', [lo_], pos=0)
