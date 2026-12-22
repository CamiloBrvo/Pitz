"""Visages et corps des quatre joueurs : réglages MPFB par personnage (traits mayas individualisés)."""
# nez busqué, pommettes hautes, front fuyant : communs, avec dosage par personne
A = dict(macro=dict(age=.52, muscle=.92, weight=.38, proportions=.62, race=dict(asian=.70, caucasian=.10, african=.20)), height=1.62, targets={
    'nose-hump': .75, 'nose-curve': .55, 'nose-scale-vert': .25, 'nose-width2': .25, 'nose-nostrils-width': .35, 'nose-point': -.25, 'nose-greek': .25, 'cheek-bones': .75, 'cheek-inner': .2, 'forehead-trans': -.45, 'head-scale-horiz': .1,
    'mouth-lowerlip-volume': .15, 'mouth-upperlip-volume': .05, 'mouth-scale-horiz': .3, 'mouth-angles': -.15, 'eye-epicanthus': .4, 'eye-corner2': .25, 'eye-scale': .15, 'chin-jaw-drop': .2, 'chin-width': .35, 'chin-prominent': -.2, 'head-square': .35,
    'upperleg-muscle': .7, 'upperleg-scale-horiz': .25, 'lowerleg-muscle': .6, 'hip-scale-horiz': .15, 'buttocks-volume': .3, 'torso-muscle-pectoral': .3, 'torso-muscle-dorsi': .5, 'upperarm-muscle': .5, 'upperarm-shoulder-muscle': .5, 'lowerarm-muscle': .5, 'stomach-tone': .7, 'neck-scale-horiz': .1, 'foot-scale': .1, 'ear-lobe': .5})

def hair_a(h, g, hl, b):
    """longue queue haute liée de coton."""
    from chr_hair import Hair
    from chr_gear import uvr
    H = Hair(h, g, hl, (.94, .34), thick=.013, seed=1); H.cap(); H.strands(26); o, d = H.tie(.017, .040, 'gear', uvr('tie')); H.pony(o, d, L=.33, r=.031, cards=16)
A['hair'] = hair_a; A['hl'] = .007

B = dict(macro=dict(age=.62, muscle=.88, weight=.52, proportions=.40, race=dict(asian=.62, caucasian=.08, african=.30)), height=1.60, hl=.002, tone=.8, knee='l', body_tris=12600, skin=dict(base='6a402a', seed=40, age=.55, dust=.65, lip='5f3426', brow=1.), targets={
    'nose-hump': .35, 'nose-curve': .75, 'nose-scale-vert': .35, 'nose-width2': .55, 'nose-width3': .35, 'nose-nostrils-width': .6, 'nose-volume': .35, 'nose-point': -.4, 'cheek-bones': .55, 'cheek-volume': .15, 'forehead-trans': -.25, 'head-scale-horiz': .3, 'head-round': .45, 'head-fat': .1,
    'mouth-lowerlip-volume': .3, 'mouth-upperlip-volume': .15, 'mouth-scale-horiz': .5, 'mouth-angles': -.3, 'mouth-laugh-lines': .2, 'eye-epicanthus': .25, 'eye-corner2': -.1, 'eye-bag': .25, 'eye-scale': .05, 'chin-width': .5, 'chin-jaw-drop': .35, 'chin-height': -.2, 'eyebrows-trans': -.2,
    'upperleg-muscle': .8, 'upperleg-scale-horiz': .35, 'lowerleg-muscle': .8, 'hip-scale-horiz': .3, 'buttocks-volume': .4, 'torso-muscle-pectoral': .4, 'torso-muscle-dorsi': .6, 'torso-scale-horiz': .3, 'upperarm-muscle': .6, 'upperarm-shoulder-muscle': .6, 'lowerarm-muscle': .6, 'stomach-tone': .3, 'neck-scale-horiz': .35, 'foot-scale': .15, 'ear-lobe': .8, 'ear-scale': .15, 'asym-brown-1-l': .4, 'asym-nose-1-l': .35, 'asym-mouth-1-r': .3})
def hair_b(h, g, hl, b):
    """chignon replié, frange courte et mèches latérales coupées net, bandeau de coton."""
    from chr_hair import Hair
    from chr_gear import uvr
    H = Hair(h, g, hl, (.74, .70), thick=.012, seed=8); H.cap(); H.strands(24); o, d = H.tie(.018, .026, 'gear', uvr('tie')); H.bun(o, d); f = H.f
    for sg in (-1, 1):
        for i, (dy, L, dz) in enumerate(((-.040, .070, .034), (-.030, .082, .032), (-.022, .088, .028), (-.034, .074, .036))): H.lock(sg, f['eay'] + dy, f['ez'] + dz, L, .017, off=.004 + .002 * (i % 2))
    g2 = H.g; H.g = b.g; H.headband(.060, .024); H.g = g2
B['hair'] = hair_b; B['armL'] = (.62, .88); B['armR'] = (.30, .84); B['ankles'] = 'lr'

C = dict(macro=dict(age=.49, muscle=.80, weight=.24, proportions=.78, race=dict(asian=.80, caucasian=.12, african=.08)), height=1.66, hl=.010, tone=1.0, skin=dict(base='8d5d3e', seed=90, age=0., dust=.5, lip='84493a', brow=.8), targets={
    'nose-hump': .8, 'nose-curve': .45, 'nose-scale-vert': .5, 'nose-width2': -.15, 'nose-nostrils-width': .05, 'nose-point': .1, 'nose-greek': .55, 'cheek-bones': 1., 'cheek-inner': .55, 'cheek-volume': -.2, 'forehead-trans': -.7, 'head-scale-horiz': -.25, 'head-oval': .5,
    'mouth-lowerlip-volume': .4, 'mouth-upperlip-volume': .3, 'mouth-scale-horiz': .05, 'mouth-angles': .1, 'eye-epicanthus': .75, 'eye-corner2': .55, 'eye-scale': .3, 'chin-jaw-drop': -.1, 'chin-width': -.15, 'chin-height': .25, 'chin-prominent': .1, 'eyebrows-trans': .2,
    'upperleg-muscle': .6, 'upperleg-scale-horiz': .1, 'lowerleg-muscle': .45, 'hip-scale-horiz': .05, 'buttocks-volume': .2, 'torso-muscle-pectoral': .15, 'torso-muscle-dorsi': .3, 'upperarm-muscle': .3, 'upperarm-shoulder-muscle': .35, 'lowerarm-muscle': .35, 'stomach-tone': .9, 'neck-scale-horiz': -.05, 'foot-scale': .1, 'ear-lobe': .3})
def hair_c(h, g, hl, b):
    """jeune coureur : attache au sommet du crâne, longue queue ligaturée jusqu'au milieu du dos, mèches aux tempes."""
    from chr_hair import Hair
    from chr_gear import uvr
    H = Hair(h, g, hl, (.50, .86), thick=.010, seed=21); H.cap(); H.strands(26); o, d = H.tie(.017, .046, 'gear', uvr('tie')); H.bound(o, d, L=.46, r=.031, rect=uvr('tie')); f = H.f
    for sg in (-1, 1):
        for i, (dy, L) in enumerate(((-.034, .066), (-.026, .076))): H.lock(sg, f['eay'] + dy, f['ez'] + .030, L, .013, off=.0035 + .0015 * i, n=10, flat=True)
C.update(hair=hair_c, armL=(.70, .90), armR=(.70, .90), ankles='r', knee='r', front=(.38, .140), back=(.38, .135), hide=dict(a0=.80, zb=(.200, .175), seed=4), ears=dict(r=.021), belt=dict(th_=.90), hairtone='120d0b')

D = dict(macro=dict(age=.745, muscle=.86, weight=.60, proportions=.50, race=dict(asian=.68, caucasian=.14, african=.18)), height=1.58, hl=.018, tone=.55, knee='l', body_tris=12600, skin=dict(base='75492f', seed=140, age=1., dust=.6, lip='64392c', brow=.65, marks=True), targets={
    'nose-hump': 1., 'nose-curve': .9, 'nose-scale-vert': .5, 'nose-width2': .35, 'nose-width3': .25, 'nose-nostrils-width': .4, 'nose-point': -.55, 'nose-volume': .15, 'cheek-bones': .9, 'cheek-inner': .85, 'cheek-volume': -.35, 'forehead-trans': -.55, 'head-scale-horiz': .1, 'head-square': .6,
    'mouth-lowerlip-volume': -.1, 'mouth-upperlip-volume': -.2, 'mouth-scale-horiz': .4, 'mouth-angles': -.35, 'mouth-laugh-lines': .7, 'eye-epicanthus': .45, 'eye-corner2': -.2, 'eye-bag': .65, 'eye-scale': -.1, 'chin-width': .6, 'chin-jaw-drop': .5, 'chin-prominent': .15, 'eyebrows-trans': -.35,
    'upperleg-muscle': .75, 'upperleg-scale-horiz': .3, 'lowerleg-muscle': .75, 'hip-scale-horiz': .35, 'buttocks-volume': .25, 'torso-muscle-pectoral': .3, 'torso-muscle-dorsi': .65, 'torso-scale-horiz': .4, 'upperarm-muscle': .55, 'upperarm-shoulder-muscle': .65, 'lowerarm-muscle': .75, 'stomach-tone': .05, 'neck-scale-horiz': .3, 'foot-scale': .2, 'ear-lobe': 1., 'ear-scale': .3, 'asym-brown-1-l': .5, 'asym-nose-1-l': .8, 'asym-mouth-1-r': .3})
def hair_d(h, g, hl, b):
    """ancien champion : cheveux grisonnants, front dégarni, queue basse et courte sur la nuque, large bandeau."""
    from chr_hair import Hair
    from chr_gear import uvr
    H = Hair(h, g, hl, (.99, -.10), thick=.010, seed=33); H.cap(); H.strands(28); o, d = H.tie(.016, .030, 'gear', uvr('tie')); H.pony(o, d, L=.20, r=.027, cards=16)
    g2 = H.g; H.g = b.g; H.headband(.056, .036, tail=False); H.g = g2
D.update(hair=hair_d, armL=(.12, .90), armR=(.55, .90), ankles='l', front=(.27, .20), back=(.26, .21), hide=dict(a0=.55, zb=(.275, .250), seed=9), ears=dict(r=.019), belt=dict(th_=1.08), hairtone='2e2a26', grey=.55)
