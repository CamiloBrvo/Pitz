"""PNJ : pose de liage par variante (bras libres écartés du corps), étoffes dominantes, variantes ajoutées (enfants, porteuse).
Enfants : vêtements simples, toujours couverts (PROMPT section 6, ROUGE)."""
from chr_crowd import *
from chr_crowd import _  # noqa
OPEN = {'l': ((.36, .03, -1), (.20, -.16, -1)), 'r': ((-.36, .03, -1), (-.20, -.16, -1))}; NEAR = {'l': ((.24, .03, -1), (.10, -.16, -1)), 'r': ((-.24, .03, -1), (-.10, -.16, -1))}
hold = lambda **k: stand({**OPEN, **k})
BIND = dict(noble_m1=stand(NEAR), noble_m2=hold(r=((-.30, .05, -1), (.05, -.9, -.35))), villager_m1=stand(OPEN), villager_m2=stand(OPEN), villager_f1=stand(OPEN), villager_f3=stand(OPEN), servant_f1=stand({'l': ((.34, .04, -1), (.30, -.70, .22)), 'r': OPEN['r']}), musician_m4=stand(OPEN), musician_m2=stand(OPEN), priest_m1=stand({'l': NEAR['l'], 'r': ((-.30, .02, -1), (-.05, -.9, -.12))}))
SLOT = {}; MORE = {}
def more(name, **k):
    def d(fn): MORE[name] = dict(k, dress=fn); return fn
    return d
K_ = lambda g, age, **k: dict(gender=g, age=age, muscle=.4, weight=.5, proportions=.5, race=dict(asian=.75, caucasian=.1, african=.15), **k)
@more('child_m1', macro=K_(1., .20), t=ft(nose_hump=.1), H=1.22, skin=dict(base='744732', seed=61, bruises=False, scars=False, dust=.4, brow=.8), pose=stand(OPEN))
def _(h, w, g): zp = h.J['pelvis'][2]; hair(h, g, w, L=.12, tie=(.9, .3), r=.02); w.skirt(zp + .06, zp - .26, 'rust', .012, 18, 4, .06); w.belt(zp + .055, 'white', .020, .035); w.tunic([.80, .72, zp + .02], 'ecru', 'body', off=.014, flare=.10, nu=20, nf=6); w.necklace(.06, .006, 'beadb')
@more('child_f1', macro=K_(0., .19), t=ft(nose_hump=.0, cheek_volume=.3), H=1.16, skin=dict(base='7d4e36', seed=64, fem=True, bruises=False, scars=False, dust=.3, brow=.7), pose=stand(OPEN))
def _(h, w, g): hair(h, g, w, L=.22, tie=(.97, .1), r=.022, tiem='red'); w.tunic([.78, .66, .52, .38, .24], 'border', 'body', off=.016, flare=.34, nu=20, uvs=1.2, fold=.009); w.necklace(.08, .006, 'beadr')
@more('villager_f4', macro=W_(.5, .5), t=ft(nose_width2=.2, mouth_lowerlip_volume=.2), H=1.48, skin=dict(base='784a33', seed=71, fem=True, brow=.8, bruises=False, scars=False, dust=.4), pose=stand({'l': reach(lambda h: h.J['head'] + [.150, -.02, .17], (1, .1, .1)), 'r': OPEN['r']}))
def _(h, w, g):
    """vendeuse : panier de maïs porté sur la tête, tenu d'une main (JAUNE pour la vente de nourriture à Calakmul, ROUGE pour le port)."""
    hair(h, g, w, style='bun', tie=(.98, .0), L=.1); w.skirt(.93, .15, 'ochre', .012, 20, 5, .34, .010); w.tunic([1.0, .86, .72, .62], 'white', 'body', off=.020, flare=.22, nu=20, fold=.008); w.necklace(.13, .008, 'beadr'); w.earflare('bone', .015); top = h.V[:NB][:, 2].max() + .008; cy = h.V[:NB][w.head][:, 1].mean(); c = np.array([0, cy, top + .035]); w.ringtube(c - [0, 0, .018], .062, .062, .018, 'red', 14, 6); w.hold = 'head'
    w.lathe(c, [(.0005, 0), (.10, .004), (.165, .065), (.185, .10), (.178, .105), (.15, .07), (.0005, .06)], 'straw', 20); r = np.random.default_rng(4)
    for i in range(17): q = i * 2.4; R = .034 * math.sqrt(i); a = q + r.normal(0, .5); d = np.array([np.cos(a), np.sin(a), .25]); p = c + [R * np.cos(q), R * np.sin(q), .085 + .012 * (i % 3) - R * .12]; w.tube([p - d * .055, p - d * .02, p + d * .03, p + d * .065], [.014, .019, .017, .006], 'ochre' if i % 3 else 'ecru', 7)
@more('villager_m4', macro=M_(.55, .55, .52), t=ft(nose_width2=.5, head_round=.3, chin_width=.3), H=1.59, skin=dict(base='6d412b', seed=74, age=.4, dust=.5), pose=stand(OPEN), sculpt=.4)
def _(h, w, g): zp = h.J['pelvis'][2]; hair(h, g, w, L=.2, tie=(.9, .3), r=.024, tiem='white'); w.tunic([1.12, .98, .84, .70, .56], 'stripe', 'body', off=.016, flare=.22, nu=20, nf=7, fold=.010); w.belt(zp + .10, 'red', .040, .04); w.headring([.044, .050, .074, .080], [.004, .013, .013, .004], 'white', 16, tilt=.01); w.earflare('clay', .016)
