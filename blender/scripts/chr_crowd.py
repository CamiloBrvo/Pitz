"""Public de Copán : variantes posées, cuites dans une planche commune. usage : chr_crowd.py [make v1 v2 ...|all] [view] [pack]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chr_lib import *
import chr_skin, chr_hair as HR, chr_tex as T, chr_people as CP
from chr_tex import mix, fbm
from chr_wear import Wear, materials, MATS
from chr_players import decimate, inner
ATL = 2048; COLS, ROWS = 5, 5; TILE = 408; FT = 136; DATA = TMP + '/crowd'; os.makedirs(DATA, exist_ok=True)
HANG = {'l': ((.20, .06, -1), (.05, -.22, -1)), 'r': ((-.20, .06, -1), (-.05, -.22, -1))}
sg = lambda k: 1 if k == 'l' else -1
# ---------- poses ----------
def stand(arms=None, lean=0., head=(0, 0), weight=0.):
    def f(h):
        a = h.arm
        for k in 'lr':
            d = (arms or {}).get(k, HANG[k])
            if callable(d): d(h, k)
            else: aim(a, f'upperarm_{k}', f'lowerarm_{k}', d[0]); aim(a, f'lowerarm_{k}', f'hand_{k}', d[1])
            aim(a, f'thigh_{k}', f'calf_{k}', (sg(k) * (.10 - weight * sg(k) * .05), -.02 - .05 * (weight * sg(k) < 0), -1)); aim(a, f'calf_{k}', f'foot_{k}', (sg(k) * .03, .05, -1)); rot_bone(a, f'foot_{k}', Euler((0, 0, sg(k) * .15)).to_matrix())
        if lean: rot_bone(a, 'spine_01', Euler((lean, 0, 0)).to_matrix())
        if any(head): rot_bone(a, 'head', Euler((head[0], 0, head[1])).to_matrix())
    return f
def seated(arms=None, spread=.22, head=(0, 0)):
    def f(h):
        a = h.arm; J = h.J; Lt = np.linalg.norm(J['calf_l'] - J['thigh_l']); Lc = J['calf_l'][2] - .0; s = (.528 - Lc) / Lt; stand(arms, 0, head)(h)
        for k in 'lr': aim(a, f'thigh_{k}', f'calf_{k}', (sg(k) * spread, -math.sqrt(max(1 - s * s - spread ** 2, .1)), -s)); aim(a, f'calf_{k}', f'foot_{k}', (0, .02, -1)); ft = J[f'ball_{k}'] - J[f'foot_{k}']; aim(a, f'foot_{k}', f'ball_{k}', (sg(k) * .035, ft[1], ft[2]))
    return f
def reach(t, pole=None):
    """poignet au point t : (x, y, z) fraction de taille ou fonction de h."""
    def f(h, k): p = t(h) if callable(t) else np.array(t); ik(h.arm, k, p, pole or (sg(k) * .6, .25, -1))
    return f
def mouth(h): v = h.V[:NB][h.G['lips'][:NB] > .5]; return np.array([0, v[:, 1].min(), v[:, 2].mean()])
def palm(h, k): return (h.J[f'middle_01_{k}'] + h.J[f'thumb_02_{k}']) / 2 + (h.J[f'middle_02_{k}'] - h.J[f'hand_{k}']) * .05
def facepaint(kind, col='8f2415'):
    def f(s):
        P = s.P; ex, ey, ez, er = s.eyec; mx, mz, my = s.mouth; A = np.abs(P[:, 0]); Z = P[:, 2]; hd = s.w('head') * sstep(ey + .07, ey + .05, P[:, 1]); w = (fbm(P, 60, 2, 9) - .5) * .006
        cheek = sstep(.022, .027, A) * sstep(my + .10, my + .085, P[:, 1]) * hd      # deux traits par joue et le menton : le bas du visage peint d'un bloc se lisait comme un masque
        m = dict(low=np.maximum(np.maximum(sstep(.0042, .003, np.abs(Z + w * .4 - (ez - .034))), sstep(.0042, .003, np.abs(Z + w * .4 - (ez - .047)))) * cheek, .75 * sstep(mz - .012, mz - .016, Z + w * .5) * sstep(.020, .015, A) * sstep(my + .05, my + .035, P[:, 1]) * hd), band=sstep(.010, .008, np.abs(Z + w - (ez - .032))) * hd, dots=np.maximum(sstep(.0075, .006, np.hypot(A - ex * 1.35, Z - ez + .036)), sstep(.006, .005, np.hypot(A, Z - ez - .038))) * hd, brow=sstep(ez + .024, ez + .028, Z + w) * hd, body=(1 - hd) * .55 * sstep(.25, .5, fbm(P, 40, 2, 4)))[kind]
        s.col = mix(s.col, lin(col), m * .80 * (.8 + .4 * fbm(P, 300, 2, 7))).astype(np.float32); s.rough = mix(s.rough, .8, m * .6)
    return f
# ---------- éléments ----------
def hair(h, g, w, tie=(.85, .52), style='pony', high=0., nu=26, **k):
    H = HR.Hair(h, g, HR.hairline(h, high), tie, thick=k.pop('thick', .012), seed=3); H.cap(nu, 6); o, d = H.root(); zt = o[2]
    if style == 'pony': w.lathe(o - d * .002, [(.016, 0), (.019, .004), (.018, .022), (.015, .026)], k.get('tiem', 'red'), 8, axis=d); L = k.get('L', .3); g.sw = lambda V: np.stack([np.zeros(len(V)), np.clip((zt - .03 - V[:, 2]) / L, 0, 1) * .8], 1); H.pony(o + d * .02, d, L=L, r=k.get('r', .032), n=7, cards=0); g.sw = None
    if style == 'bun': w.lathe(o - d * .002, [(.018, 0), (.021, .004), (.018, .018)], k.get('tiem', 'red'), 8, axis=d); u = d; w2 = np.cross(u, [1., 0, 0]); t = np.linspace(0, 1, 7); H.tube(o + d * .012 + np.outer(t * .085, u), .02 * np.array([.8, 1.25, 1.5, 1.45, 1.2, .8, .05]), .85, 8, bump=.05)
    return H
def turban(w, h0=.045, h1=.17, m='white', m2='red', bulge=.014, n=3, tilt=.012, flare=.010):
    zs, of, k = [], [], []
    for i in range(n): a, b = h0 + (h1 - h0) * i / n, h0 + (h1 - h0) * (i + 1) / n; zs += [a + .002, (a + b) / 2, b - .002]; of += [.012 + flare * i, .012 + bulge + flare * i, .014 + flare * i]
    zs = [h0 - .004] + zs; of = [.002] + of; w.headring(zs, of, m, 16, cap=True, tilt=tilt); ez = w.h.eye['l'][0][2]
    if m2: w.headring([h0 + .004, h0 + .012, h0 + .026, h0 + .032], [.016, .026, .026, .016], m2, 16, tilt=tilt)
    return ez + h1
def fan(w, c, n, R, ang, m, L, wd, tilt=.35, bend=(0, .5, -.55), back=.05, rows=2):
    """plumes derrière la coiffe, en deux rangs, longues et étroites, pointes retombantes."""
    r = np.random.default_rng(n)
    for q in range(rows):
        k = n - q
        for i in range(k):
            a = (i / (k - 1) - .5) * ang * (1 - .08 * q) + r.normal(0, .03); d = np.array([np.sin(a), tilt - .12 * q, np.cos(a)]); f = (1 - .34 * q) * r.uniform(.90, 1.06) * (.82 + .18 * np.cos(a)); w.plume(np.asarray(c) + [np.sin(a) * R, back - .014 * q, np.cos(a) * R * .4], d, L * f, wd * r.uniform(.62, .78), m, (d[0] * .7, bend[1] - .1 * q, bend[2] * (1 - .3 * q)), 5, side=(np.cos(a), .15, -np.sin(a)), base_sw=.05)
def hat(w, m='straw', r=.24, crown=.085):
    h = w.h; ez = h.eye['l'][0][2]; hv = h.V[:NB][w.head]; c = np.array([0, (hv[:, 1].min() + .03 + hv[:, 1].max()) / 2, ez + .055]); w.lathe(c, [(r, -.012), (r * .99, -.006), (r * .7, .012), (.110, .018), (.103, .05), (.085, crown), (.05, crown + .016), (.0005, crown + .02)], m, 18, sy=1.08); w.lathe(c, [(r * .99, -.013), (.100, .004)], m, 18, sy=1.08); w.lathe(c, [(.112, .018), (.113, .034), (.108, .036)], 'red', 16, sy=1.08)
def loin(w, z, m='ecru', L=.42, wd=.17, belt='red', wrap=None, back=True):
    if wrap: w.skirt(z, z - wrap[1], wrap[0], .012, 18, 4, .10, uvs=wrap[2] if len(wrap) > 2 else None)
    else: w.skirt(z, z - .15, m, .007, 16, 4, -.01, fold=.002)
    fo = .040 if wrap else .024; w.flap(z, L, wd, 'border', off=fo); 
    if back: w.flap(z, L * .9, wd, 'border', True, off=fo)
    w.belt(z + .004, belt, .020)
def bench(w, x=.24, y=.17, m='darkwood', cloth=None, cy=.03, H=.45):
    def box(a, b, m, s=1.):
        x0, y0, z0 = a; x1, y1, z1 = b; Q = lambda p: w.grid(np.array(p).reshape(2, 2, 3), m, out=((x0 + x1) / 2, (y0 + y1) / 2 - .02 + .02, 0)); c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        for f in ([(x0, y0, z1), (x1, y0, z1), (x0, y1, z1), (x1, y1, z1)], [(x0, y0, z0), (x1, y0, z0), (x0, y0, z1), (x1, y0, z1)], [(x0, y1, z0), (x1, y1, z0), (x0, y1, z1), (x1, y1, z1)], [(x0, y0, z0), (x0, y1, z0), (x0, y0, z1), (x0, y1, z1)], [(x1, y0, z0), (x1, y1, z0), (x1, y0, z1), (x1, y1, z1)]):
            f = np.array(f, float); n = np.cross(f[1] - f[0], f[2] - f[0]); P = f.reshape(2, 2, 3)
            if n @ (f.mean(0) - c) < 0: P = P[:, ::-1]
            w.g.sw = None; du = np.linalg.norm(f[1] - f[0]); dv = np.linalg.norm(f[2] - f[0]); U = np.stack(np.meshgrid([0, du], [0, dv]), -1); w.g.grid(P, w.uv(m, U), m, w.zero, out=False)
    box((-x, cy - y, H - .06), (x, cy + y, H), m); [box((sx * (x - .035) - .025, cy - y + .02, 0), (sx * (x - .035) + .025, cy + y - .02, H - .06), m) for sx in (-1, 1)]
    if cloth: box((-x - .006, cy - y - .008, H - .022), (x + .006, cy + y + .008, H + .004), cloth)
def armband(w, m, t0=.80, t1=.97, limb=('lowerarm', 'hand'), off=.006, ks='lr'):
    for k in ks:
        a, b = w.J[f'{limb[0]}_{k}'], w.J[f'{limb[1]}_{k}']; d = b - a; L = np.linalg.norm(d); d /= L; V = w.V[w.h.w(f'{limb[0]}_{k}', f'{limb[1]}_{k}') > .5]; P = []; e1 = np.cross(d, [0, 1., .01]); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); th = np.arange(8) / 8 * 2 * np.pi
        for t, o in ((t0 - .01, 0), (t0, off), (t1, off), (t1 + .01, 0)): q = V - a; k_ = np.abs(q @ d - t * L); q = q[k_ < max(.012, np.sort(k_)[11])]; c = q.mean(0); u = np.stack([q @ e1 - c @ e1, q @ e2 - c @ e2], 1); r = hull_r_(u, th) + o; P.append(a + d * t * L + e1 * (c @ e1) + e2 * (c @ e2) + np.outer(np.cos(th) * r, e1) + np.outer(np.sin(th) * r, e2))
        P = np.array(P); w.grid(P, m, closed=True, arm=(w.armw(P.reshape(-1, 3)) if limb[0] == 'lowerarm' else 0.))
from chr_gear import hull_r as hull_r_
# ---------- variantes ----------
M_ = lambda age=.55, mus=.55, wt=.5, prop=.5, asian=.7, afr=.2: dict(age=age, muscle=mus, weight=wt, proportions=prop, race=dict(asian=asian, caucasian=1 - asian - afr, african=afr))
W_ = lambda age=.5, wt=.5, asian=.75, afr=.15: dict(gender=0., age=age, muscle=.45, weight=wt, proportions=.45, cupsize=.45, firmness=.5, race=dict(asian=asian, caucasian=1 - asian - afr, african=afr))
F0 = {'nose-hump': .5, 'nose-curve': .5, 'cheek-bones': .6, 'eye-epicanthus': .3, 'forehead-trans': -.3, 'ear-lobe': .5}
def ft(**k): d = dict(F0); d.update({a.replace('_', '-'): v for a, v in k.items()}); return d
ELITE = dict(forehead_trans=-1., head_back_scale_depth=.6, head_scale_vert=.35, nose_greek=.6, nose_hump=.6)
VAR = {}
def var(name, **k):
    def d(fn): VAR[name] = dict(k, dress=fn); return fn
    return d
@var('noble_m1', macro=M_(.62, .45, .55), t=ft(**ELITE, mouth_scale_horiz=.3), H=1.62, skin=dict(base='7d4e34', age=.5), pose=stand(), sculpt=.3)
def _(h, w, g):
    zs = h.J['upperarm_l'][2] - .02; hair(h, g, w, nu=20, style='', tie=(.6, .8)); zp = h.J['pelvis'][2]; loin(w, zp + .05, 'white', .60, .20, 'patA', wrap=('patA', .40)); w.tunic([1.12, .92, .70, .50, .34], 'white', off=.016, flare=.40, nu=24, nf=7, fold=.012, uvs=None, open_=.62); w.collar(.062, .150, 'jade', nu=22); w.necklace(.20, .010, 'beadr', pend='shell'); w.earflare('jade', .024); armband(w, 'jade', .78, .97, off=.007)     # manteau ouvert : les bras en sortent
    z = turban(w, .044, .19, 'white', 'patA', n=3); c = h.V[:NB][w.head].mean(0); fan(w, (0, c[1] + .01, z - .05), 9, .06, 2.3, 'quetzal', .42, .058)
@var('noble_m2', macro=M_(.5, .62, .45), t=ft(**ELITE, nose_width2=.3, chin_width=.3), H=1.64, skin=dict(base='744630', seed=5), pose=stand({'r': ((-.22, .05, -1), (.25, -.9, -.35))}, weight=.5), sculpt=.7, face=facepaint('body', '7e2b1b'))
def _(h, w, g):
    zp = h.J['pelvis'][2]; hair(h, g, w, nu=20, style='pony', tie=(.8, .6)); loin(w, zp + .05, 'white', .55, .20, 'patA', wrap=('jaguar', .34)); w.collar(.060, .150, 'jade', nu=22); w.necklace(.20, .009, 'beadr', pend='shell'); w.earflare('jade', .024); armband(w, 'jade', .74, .97, off=.008); armband(w, 'jade', .80, .92, ('calf', 'foot'), .007)
    z = turban(w, .046, .13, 'red', 'jade', n=2); c = h.V[:NB][w.head].mean(0); fan(w, (0, c[1] + .02, z - .03), 11, .05, 2.6, 'quetzal', .48, .058); fan(w, (0, c[1] + .0, z - .03), 7, .05, 2.0, 'fred', .17, .05, back=.03)
    w.hold = 'hand_r'; p = palm(h, 'r'); w.tube([p + [0, .01, -.10], p, p + [0, -.01, .16]], .009, 'wood', 6, arm=1.); [w.plume(p + [0, -.01, .15], (np.sin(a), -.1, np.cos(a)), .20, .06, 'fwhite', (0, 0, -.2), 4, side=(np.cos(a), 0, -np.sin(a))) for a in np.linspace(-.9, .9, 6)]; w.g.S[-6:] = [np.column_stack([np.ones(len(x)), x[:, 1] * .5]) for x in w.g.S[-6:]]
@var('noble_f1', macro=W_(.5, .48), t=ft(**ELITE, mouth_lowerlip_volume=.3), H=1.50, skin=dict(base='8a5a3e', brow=.8, fem=True, bruises=False, scars=False, lip='7d3527', dust=.1), pose=stand({'l': ((.22, .05, -1), (-.42, -.85, -.1)), 'r': ((-.22, .05, -1), (.42, -.85, -.18))}), face=facepaint('low'))
def _(h, w, g):
    hair(h, g, w, nu=24, tie=(.45, .9), style='', high=.004, thick=.016); w.tunic([1.02, .84, .62, .40, .22, .10], 'patA', 'body', off=.022, flare=.50, nu=22, uvs=1.5, fold=.010); shawl(w, 'white', .90, .02); w.necklace(.30, .010, 'beadj', pend='jade'); w.collar(.058, .10, 'jade'); w.earflare('jade', .022); armband(w, 'jade', .78, .97, off=.007); z = updo(h, w, .20); hands_bowl(h, w, 'clay')
def shawl(w, m, z, flare=.1, off=.028): zs = w.J['upperarm_l'][2] - .02; w.tunic(list(np.linspace(zs - .07, z, 3)), m, 'body', off=off + .012, flare=flare, nu=20, fold=.006, nf=6)
def updo(h, w, H=.18, m='red'):
    """cheveux relevés en colonne, liés de bandes."""
    ez = h.eye['l'][0][2]; c = h.V[:NB][w.head].mean(0); top = h.V[:NB][:, 2].max(); p = np.array([[0, c[1] + .03, top - .02], [0, c[1] + .045, top + H * .3], [0, c[1] + .06, top + H * .65], [0, c[1] + .085, top + H]]); n = len(w.g.M); w.tube(p, [.050, .046, .052, .030], 'dark', 10, sway=[0, .1, .3, .6])
    for i in range(n, len(w.g.M)): w.g.M[i] = 'hair'
    for u in w.g.U[-(len(w.g.M) - n):]: u *= [.9, .2]
    for i in (0, 1): t = .9 + i * .95; q = p[int(t)] * (1 - t % 1) + p[int(t) + 1] * (t % 1); w.lathe(q - [0, 0, .012], [(.050, 0), (.057, .004), (.057, .022), (.050, .026)], m, 12, axis=(0, .25, 1))
    w.headring([.050, .053, .074, .077], [.012, .019, .019, .012], m, 16, tilt=.012); return top + H
def hands_bowl(h, w, m, r=.075):
    w.hold = 'item'; a, b = palm(h, 'l'), palm(h, 'r'); c = (a + b) / 2 + [0, -.02, .015]; w.lathe(c, [(.0005, -.035), (r * .6, -.032), (r * .92, -.005), (r, .025), (r * .93, .025), (r * .8, .0), (.0005, -.012)], m, 14, arm=1.)
@var('noble_m3_seated', macro=M_(.75, .4, .62), t=ft(**ELITE, mouth_angles=-.2, chin_width=.4, eye_bag=.3), H=1.61, skin=dict(base='6f442d', seed=9, age=.9), pose=seated({'l': reach(lambda h: h.J['calf_l'] + [0.10, -.30, .16]), 'r': reach(lambda h: h.J['calf_r'] + [-.10, -.30, .16])}), seat=1, sculpt=.2)
def _(h, w, g):
    z0 = h.J['pelvis'][2]; bench(w, .26, .19, 'wood', 'jaguar', cy=.06); hair(h, g, w, nu=20, style='', tie=(.6, .8)); lap(h, w, 'patB', .10, 1.0); w.tunic([.88, .74, .60, .47], 'white', off=.016, flare=.12, nu=20, nf=6, fold=.010, open_=.62, key='body'); w.collar(.060, .145, 'jade'); w.earflare('jade', .024); w.belt(z0 + .11, 'patA', .018, .07); armband(w, 'jade', .78, .97, off=.007)
    z = turban(w, .044, .16, 'patC', 'white', n=2); c = h.V[:NB][w.head].mean(0); fan(w, (0, c[1] + .02, z - .04), 9, .05, 2.2, 'fblue', .30, .055)
def lap(h, w, m, drop=.1, uvs=1., long=False):
    """étoffe posée sur les cuisses d'une personne assise, retombant devant les genoux."""
    J = h.J; kn = (J['calf_l'] + J['calf_r']) / 2; hp = (J['thigh_l'] + J['thigh_r']) / 2; V = h.V[:NB][h.side('thigh', 'calf') + h.w('pelvis') > .5]; hx = np.abs(V[:, 0]).max() + .02; P = []; zt = J['calf_l'][2] + .075; yk = J['calf_l'][1] - .075; zb = .06 if long else zt - .10 - drop; nx = 13; u = np.linspace(-1, 1, nx)
    for y, zc, k in ((hp[1] - .09, J['thigh_l'][2] + .115, .82), ((hp[1] + yk) / 2, (J['thigh_l'][2] + J['calf_l'][2]) / 2 + .10, .95), (yk + .05, zt + .012, 1.), (yk - .012, zt - .03, 1.02), (yk - .03, (zt + zb) / 2, 1.03), (yk - .03, zb, 1.06)):
        x = u * hx * k; sag = .025 * np.exp(-(u / .22) ** 2) * (1 if zc > zt - .02 else 0); z = zc - sag - np.clip(np.abs(u) - .80, 0, 1) * (.8 if zc > zt - .04 else .0); P.append(np.stack([x, np.full(nx, y) + (.010 * np.sin(u * 9) if zc < zt - .02 else 0), z], 1))
    P = np.array(P); t = np.linspace(1, 0, len(P)) * MATS[m]['tile'][1] * .995; w.grid(P, m, [0, 0, 0, .1, .4, .8], uvm=np.stack(np.meshgrid(np.linspace(0, 1, nx) * uvs * .8, t), -1), out=(0, hp[1] - .05, 0))
    for s in (0, -1):                                                                # côtés
        e = P[:, s].copy(); o = e.copy(); o[:, 2] = np.minimum(e[:, 2], zb if long else np.maximum(e[:, 2] - .16, zb)); o[:4, 0] *= 1.02; w.grid(np.stack([e, o], 1) if s == 0 else np.stack([o, e], 1), m, np.array([[0, .6]] * len(P)) if s == 0 else np.array([[.6, 0]] * len(P)), uvm=np.stack([np.stack([t * 0, t], 1), np.stack([t * 0 + .15, t], 1)], 1), out=(0, hp[1] - .05, 0))
@var('noble_f2_seated', macro=W_(.55, .55), t=ft(**ELITE, cheek_volume=.3, mouth_upperlip_volume=.2), H=1.49, skin=dict(base='85553a', seed=12, brow=.8, fem=True, bruises=False, scars=False, lip='7a2f24', dust=.1), pose=seated({'l': reach(lambda h: h.J['calf_l'] + [-.02, -.20, .235]), 'r': reach(lambda h: h.J['calf_r'] + [.02, -.20, .235])}, spread=.10), seat=1, face=facepaint('band'))
def _(h, w, g):
    z0 = h.J['pelvis'][2]; bench(w, .24, .18, 'wood', 'red', cy=.05); hair(h, g, w, nu=24, tie=(.45, .9), style='', high=.004, thick=.016); lap(h, w, 'patC', .1, 1.2, long=True); w.tunic([.86, .73, .62, .56], 'patC', 'body', off=.022, flare=.05, nu=20, uvs=1.5); w.skirt(.63, .464, 'patC', .030, 18, 4, .02, open_=1.15, fold=.004, uvs=.8); shawl(w, 'patB', .80, .06); w.necklace(.26, .010, 'beadr', pend='shell'); w.collar(.058, .105, 'jade'); w.earflare('jade', .022); updo(h, w, .16, 'white'); armband(w, 'jade', .78, .97, off=.007)
@var('villager_m1', macro=M_(.6, .62, .42), t=ft(nose_width2=.4, mouth_scale_horiz=.3), H=1.58, skin=dict(base='6a4029', seed=2, age=.6, dust=.6), pose=stand(weight=-.5), sculpt=.7)
def _(h, w, g): zp = h.J['pelvis'][2]; hair(h, g, w, L=.24, tie=(.95, .1), r=.024); loin(w, zp + .05, 'ecru', .40, .17, 'rust'); hat(w); w.necklace(.10, .007, 'beadb'); w.earflare('bone', .015)
@var('villager_m2', macro=M_(.45, .5, .5), t=ft(head_round=.4, nose_point=-.3), H=1.60, skin=dict(base='734731', seed=7, dust=.4), pose=stand({'l': ((.22, .02, -1), (-.55, -.75, .10)), 'r': ((-.22, .02, -1), (.55, -.75, .02))}, weight=.4), sculpt=.4)
def _(h, w, g): zp = h.J['pelvis'][2]; hair(h, g, w, style='bun', tie=(.7, .75)); loin(w, zp + .05, 'ecru', .46, .18, 'red', wrap=('stripe', .30)); w.tunic([1.12, .98, .84], 'rust', 'arms', off=.014, flare=.10, nu=20, open_=.75, nf=6); w.earflare('clay', .016)
@var('villager_m3', macro=M_(.7, .72, .42), t=ft(chin_width=.4, eye_bag=.4), H=1.57, skin=dict(base='5f3823', seed=15, age=.8, dust=.7), pose=stand({'l': reach(lambda h: h.J['head'] + [.155, .01, .0], (1, -.5, -.5)), 'r': ((-.25, .0, -1), (-.05, -.35, -1))}, lean=.30, head=(-.10, 0)), sculpt=.8)
def _(h, w, g):
    zp = h.J['pelvis'][2]; hair(h, g, w, L=.12, style='bun', tie=(.9, .3)); loin(w, zp + .05, 'ecru', .36, .17, 'dark'); b = h.V[:NB][w.sets['body']]; yb = b[np.abs(b[:, 2] - 1.12) < .05][:, 1].max(); c = np.array([0, yb + .17, .94]); w.lathe(c, [(.0005, -.02), (.09, -.01), (.16, .09), (.175, .19), (.13, .28), (.07, .325), (.065, .36), (.085, .385), (.075, .385), (.055, .36), (.0005, .34)], 'clay', 16)
    w.headring([.046, .049, .078, .081], [.004, .009, .009, .004], 'rope', 16, tilt=-.02); hv = h.V[:NB][w.head]; ez = h.eye['l'][0][2]; hx = .083
    w.hold = 'span'
    for s in (-1, 1): w.tube([[s * hx, hv[:, 1].mean() - .01, ez + .062], [s * .12, yb - .02, 1.30], [s * .165, c[1] - .02, 1.17], [s * .12, c[1] + .10, 1.02]], .008, 'rope', 5)
    w.hold = None; w.ringtube(c + [0, 0, .19], .178, .178, .008, 'rope', 14, 5); w.ringtube(c + [0, 0, .08], .160, .160, .008, 'rope', 14, 5)
@var('villager_f1', macro=W_(.55, .52), t=ft(nose_width2=.3), H=1.47, skin=dict(base='744732', seed=21, fem=True, brow=.8, bruises=False, scars=False, dust=.4), pose=stand(weight=.4))
def _(h, w, g): hair(h, g, w, L=.34, tie=(1., -.1), r=.03); w.skirt(.92, .16, 'rust', .012, 20, 5, .35, .010); w.tunic([1.0, .85, .70, .58], 'border', 'body', off=.020, flare=.25, nu=20, uvs=1.2, fold=.008); hat(w, 'straw', .25); w.necklace(.14, .008, 'beadr'); w.earflare('bone', .015)
@var('villager_f2', macro=W_(.42, .45), t=ft(head_oval=.4, mouth_lowerlip_volume=.3), H=1.49, skin=dict(base='80523a', seed=25, fem=True, brow=.8, bruises=False, scars=False, dust=.3, lip='7a2f24'), pose=stand({'l': ((.24, .02, -1), (-.42, -.80, -.05)), 'r': ((-.24, .02, -1), (.42, -.80, -.10))}), face=facepaint('low', '9a2a17'))
def _(h, w, g):
    hair(h, g, w, L=.40, tie=(.95, .3), r=.034, tiem='white'); w.skirt(.95, .14, 'blue', .012, 20, 5, .32, .010); w.tunic([1.0, .90, .80], 'patC', 'body', off=.020, flare=.12, nu=20, uvs=1.3); w.necklace(.12, .009, 'beadj'); w.earflare('jade', .016); a, b = palm(h, 'l'), palm(h, 'r'); c = (a + b) / 2 + [0, -.05, .0]; w.hold = 'item'; w.lathe(c, [(.0005, -.05), (.10, -.045), (.145, .03), (.15, .045), (.138, .045), (.12, .015), (.0005, .012)], 'straw', 16, arm=1.)
    for i in range(9): q = i * 2.4; r = .035 * math.sqrt(i); w.lathe(c + [r * np.cos(q), r * np.sin(q), .028 + .006 * (i % 2)], [(.0005, -.02), (.024, -.006), (.023, .012), (.0005, .022)], 'white', 6, axis=(np.cos(q * 3) * .4, np.sin(q) * .4, 1), arm=1.)
@var('villager_f3', macro=W_(.8, .6), t=ft(eye_bag=.6, mouth_angles=-.3, cheek_inner=.5), H=1.45, skin=dict(base='6b412c', seed=31, fem=True, brow=.7, age=1., bruises=False, scars=False, dust=.4), pose=stand({'l': ((.22, .02, -1), (-.6, -.65, .0)), 'r': ((-.22, .02, -1), (.6, -.65, -.1))}, lean=.10), hairtone='3a332d')
def _(h, w, g): hair(h, g, w, style='bun', tie=(.95, .25), L=.1); w.skirt(.92, .14, 'dark', .012, 20, 5, .32, .010); w.tunic([1.0, .84, .68], 'ecru', 'body', off=.022, flare=.22, nu=20, fold=.010); shawl(w, 'stripe', 1.0, .10, .026); w.necklace(.10, .007, 'beadb')
@var('servant_m1', macro=M_(.42, .58, .42), t=ft(head_oval=.3), H=1.58, skin=dict(base='5a3421', seed=35, dust=.2), pose=stand({'l': reach(lambda h: np.array([.03, -.30, 1.18])), 'r': reach(lambda h: np.array([-.03, -.28, .98]))}), sculpt=.6, face=facepaint('body', '3f2317'))
def _(h, w, g):
    zp = h.J['pelvis'][2]; hair(h, g, w, L=.22, tie=(.9, .4), r=.026, tiem='white'); loin(w, zp + .05, 'ecru', .40, .17, 'white'); w.necklace(.09, .007, 'beadb'); a, b = palm(h, 'l'), palm(h, 'r'); d = (a - b) / np.linalg.norm(a - b); p0 = b - d * .25; L = (2.18 - p0[2]) / d[2]; top = p0 + d * L; w.hold = 'item'; w.tube([p0, (p0 + top) / 2, top], .012, 'wood', 6, arm=.0)
    w.lathe(top, [(.0005, .05), (.12, .035), (.30, -.02), (.40, -.075), (.405, -.115)], 'patA', 20, sway=[0, 0, .15, .4, .8]); w.lathe(top, [(.405, -.112), (.30, -.028), (.0005, .035)], 'red', 20, sway=[.8, .15, 0]); [w.plume(top + np.array([np.cos(q) * .395, np.sin(q) * .395, -.075]), (np.cos(q) * .8, np.sin(q) * .8, -.5), .13, .085, 'fred' if i % 2 else 'quetzal', (0, 0, -.6), 3, side=(-np.sin(q), np.cos(q), 0), base_sw=.4) for i, q in enumerate(np.arange(18) / 18 * 2 * np.pi)]
@var('servant_f1', macro=W_(.4, .45), t=ft(nose_point=-.2), H=1.47, skin=dict(base='653d28', seed=38, fem=True, brow=.8, bruises=False, scars=False, dust=.2), pose=stand({'l': ((.34, .04, -1), (.30, -.70, .22)), 'r': HANG['r']}))
def _(h, w, g):
    hair(h, g, w, L=.32, tie=(.95, .2), r=.03, tiem='red'); w.tunic([1.04, .92, .78, .60, .40, .20], 'ecru', 'body', off=.016, flare=.26, nu=20, fold=.009); w.belt(.92, 'red', .046, .04); w.necklace(.10, .007, 'beadb'); w.earflare('bone', .014); w.hold = 'hand_l'; p = palm(h, 'l'); d = np.array([.30, -.40, 1.]); d /= np.linalg.norm(d); w.tube([p - d * .16, p, p + d * .24], .009, 'wood', 6, arm=1.); c = p + d * .24; n0 = len(w.g.S)
    for q in np.linspace(-1.9, 1.9, 11): w.plume(c, (np.sin(q), -.2, np.cos(q)), .19, .075, 'fwhite' if int(q * 3) % 2 else 'fblue', (0, 0, 0), 4, side=(np.cos(q), 0, -np.sin(q)))
    w.lathe(c + [0, -.012, 0], [(.05, 0), (.045, .010), (.0005, .014)], 'jade', 10, axis=(0, -1, .2), arm=1.); w.g.S[n0:] = [np.column_stack([np.ones(len(x)), x[:, 1] * .5]) for x in w.g.S[n0:]]
def musi(h, w, g, m='patB', tm='white', tm2='red', n=3, z1=.20, wrap=('ochre', .28)):
    zp = h.J['pelvis'][2]; hair(h, g, w, nu=20, style='', tie=(.7, .7)); loin(w, zp + .05, 'white', .48, .19, m, wrap=wrap); turban(w, .046, z1, tm, tm2, n=n); w.earflare('bone', .018); w.necklace(.12, .009, 'beadj')
@var('musician_m1', macro=M_(.5, .5, .55), t=ft(cheek_volume=.6), H=1.60, skin=dict(base='6d422c', seed=41), pose=stand({'l': reach(lambda h: mouth(h) + [.045, -.48, .06], (.8, .1, -1)), 'r': reach(lambda h: mouth(h) + [-.035, -.22, -.03], (-.8, .1, -1))}), sculpt=.4)
def _(h, w, g):
    musi(h, w, g); w.hold = 'item'; m = mouth(h); d = np.array([0, -1., .24]); d /= np.linalg.norm(d); w.tube([m + d * t for t in (-.004, .05, .45, .85, 1.02)], [.016, .011, .015, .020, .030], 'darkwood', 8, arm=0.); w.lathe(m + d * 1.0, [(.028, 0), (.036, .06), (.058, .13), (.088, .18)], 'darkwood', 14, axis=d); w.lathe(m + d * 1.0, [(.087, .176), (.093, .181), (.092, .189), (.082, .187), (.074, .172)], 'ochre', 14, axis=d); w.lathe(m + d * 1.0, [(.080, .184), (.058, .145), (.040, .105), (.027, .06), (.0005, .055)], 'wood', 14, axis=d); [w.lathe(m + d * t, [(.018, -.012), (.025, -.008), (.025, .008), (.018, .012)], 'red', 8, axis=d) for t in (.30, .62)]
@var('musician_m2', macro=M_(.6, .7, .55), t=ft(nose_width2=.5, chin_width=.4), H=1.61, skin=dict(base='5e3824', seed=44, age=.5), pose=stand({'l': reach(lambda h: np.array([.115, -.33, 1.085]), (1, .1, -.5)), 'r': reach(lambda h: np.array([-.115, -.30, 1.10]), (-1, .1, -.5))}), sculpt=.7)
def _(h, w, g):
    musi(h, w, g, 'patA', 'white', 'blue', 2, .15, ('jaguar', .28)); w.hold = 'root'; c = np.array([0, -.42, 0]); w.lathe(c, [(.13, 0), (.15, .02), (.14, .20), (.135, .30), (.165, .42), (.18, .75), (.175, .98), (.182, 1.0)], 'darkwood', 16); w.lathe(c, [(.186, .93), (.190, .95), (.188, 1.02), (.176, 1.035), (.0005, 1.036)], 'deer', 16); w.ringtube(c + [0, 0, .93], .192, .192, .010, 'rope', 16, 5); w.lathe(c, [(.172, .50), (.187, .51), (.190, .66), (.182, .67)], 'patB', 16)
@var('musician_m3', macro=M_(.55, .45, .6), t=ft(head_round=.5), H=1.57, skin=dict(base='74482f', seed=47), pose=stand({'l': ((.26, .06, -1), (-.62, -.80, .12)), 'r': ((-.26, .02, -1), (.45, -.95, -.05))}), sculpt=.3)
def _(h, w, g):
    musi(h, w, g, 'patC', 'ochre', 'red', 3, .20, ('white', .28)); w.hold = 'item'; a = palm(h, 'l'); b = h.V[:NB][w.sets['body']]; y = b[np.abs(b[:, 2] - a[2]) < .03][:, 1].min(); c = np.array([.05, y - .055, a[2] - .01]); w.lathe(c, [(.135, .0), (.142, -.006), (.135, .030), (.105, .062), (.055, .082), (.0005, .088)], 'turtle', 14, axis=(0, -1, .1), sx=1.18); w.lathe(c, [(.135, .002), (.0005, .0)], 'bone', 14, axis=(0, -1, .1), sx=1.18); w.hold = 'hand_r'; p = palm(h, 'r'); w.tube([p + [-.05, .02, -.03], p, p + [.07, -.06, .05], p + [.12, -.05, .10]], [.009, .010, .009, .005], 'bone', 6, arm=1.); w.tube([p + [.05, -.045, .035], p + [.10, -.10, .04]], [.007, .004], 'bone', 5, arm=1.)
@var('musician_m4', macro=M_(.45, .55, .45), t=ft(nose_hump=.8), H=1.60, skin=dict(base='6a402a', seed=51), pose=stand({'l': ((.45, -.25, -1), (.10, -.55, .80)), 'r': ((-.45, -.25, -1), (-.10, -.55, .62))}), sculpt=.5)
def _(h, w, g):
    musi(h, w, g, 'patA', 'white', 'patC', 3, .22, ('green', .30)); n0 = len(w.g.S)
    for k in 'lr': w.hold = 'hand_' + k; p = palm(h, k); d = np.array([sg(k) * .1, -.35, 1.]); d /= np.linalg.norm(d); w.tube([p - d * .07, p + d * .10], .009, 'wood', 6, arm=1.); w.lathe(p + d * .15, [(.0005, -.055), (.032, -.042), (.048, 0), (.036, .040), (.0005, .056)], 'rattle', 10, axis=d, arm=1.); [w.plume(p + d * .20, (np.sin(q) * .7, 0, 1), .11, .035, 'fred', (0, 0, -.2), 3, side=(np.cos(q), .2, 0)) for q in (-.7, 0, .7)]
    w.g.S[n0:] = [np.column_stack([np.ones(len(x)), x[:, 1] * .5]) for x in w.g.S[n0:]]
@var('priest_m1', macro=M_(.85, .35, .4), t=ft(**ELITE, cheek_inner=.8, eye_bag=.6, mouth_angles=-.2), H=1.60, skin=dict(base='63402c', seed=55, age=1.2), pose=stand({'l': HANG['l'], 'r': ((-.22, .02, -1), (.12, -.9, -.12))}), hairtone='2a2624', face=facepaint('brow', '1d1715'))
def _(h, w, g):
    hair(h, g, w, L=.42, tie=(.95, .1), r=.036); w.tunic([1.05, .88, .68, .46, .26, .12], 'dark', 'body', off=.020, flare=.40, nu=20, fold=.012); w.flap(1.0, .40, .20, 'jaguar', off=.105); w.skirt(1.0, .955, 'jaguar', .030, 18, 3, 0); w.collar(.060, .14, 'bone'); w.necklace(.26, .009, 'beadj', pend='jade'); w.earflare('jade', .022); w.headring([.044, .05, .14, .24, .30], [.006, .016, .012, .020, .030], 'patB', 16, cap=True, tilt=.01); w.headring([.050, .054, .075, .079], [.018, .025, .025, .018], 'jade', 16); c = h.V[:NB][w.head].mean(0); ez = h.eye['l'][0][2]; fan(w, (0, c[1] + .03, ez + .24), 7, .05, 1.6, 'fblue', .26, .055)
    w.hold = 'hand_r'; p = palm(h, 'r'); w.lathe(p + [0, 0, -.12], [(.0005, -.10), (.045, -.09), (.055, -.02), (.035, .05), (.018, .11), (.024, .125)], 'white', 10, arm=1.); w.lathe(p + [0, 0, -.20], [(.050, 0), (.058, .004), (.060, .03), (.052, .034)], 'patA', 10, arm=1.)
@var('guard_m1', macro=M_(.5, .8, .48), t=ft(chin_width=.5, nose_width2=.3), H=1.66, skin=dict(base='5e3825', seed=58), pose=stand({'r': reach(lambda h: np.array([-.33, -.20, 1.12]), (-1, .4, -.6)), 'l': ((.30, .04, -1), (.10, -.55, -1))}), sculpt=1., face=facepaint('band', '1f1714'))
def _(h, w, g):
    zp = h.J['pelvis'][2]; hair(h, g, w, style='pony', L=.26, tie=(.6, .8)); loin(w, zp + .05, 'ecru', .46, .19, 'leather', wrap=('deer', .30)); w.tunic([1.12, 1.0, .90], 'jaguar', 'body', off=.022, flare=.03, nu=20, fold=.003); w.necklace(.10, .011, 'beadr'); w.earflare('bone', .018); armband(w, 'leather', .55, .95, off=.007); armband(w, 'leather', .55, .90, ('calf', 'foot'), .008); w.headring([.046, .05, .085, .10], [.004, .014, .016, .010], 'leather', 16, tilt=.01); c = h.V[:NB][w.head].mean(0); ez = h.eye['l'][0][2]; fan(w, (0, c[1] + .02, ez + .06), 7, .05, 1.5, 'fred', .20, .055)
    w.hold = 'item'; p = palm(h, 'r'); w.tube([[p[0], p[1], .01], p, [p[0], p[1], 1.80]], .013, 'wood', 7); w.lathe([p[0], p[1], 1.78], [(.014, 0), (.040, .04), (.034, .12), (.0005, .24)], 'stone', 6, sy=.28); w.ringtube((p[0], p[1], 1.77), .014, .014, .008, 'red', 8, 5); w.hold = 'hand_l'; q = palm(h, 'l'); w.lathe(q + [.035, -.02, -.02], [(.0005, .022), (.10, .018), (.20, .004), (.205, -.004), (.0005, .004)], 'straw', 16, axis=(1, -.35, 0), arm=.0); w.lathe(q + [.035, -.02, -.02], [(.19, .012), (.21, .006), (.21, -.006), (.19, -.004)], 'red', 16, axis=(1, -.35, 0), arm=.0)
# ---------- fabrication ----------
def hidden(h, geos, rays=20):
    """sommets de peau invisibles : tous les rayons sortants touchent un vêtement."""
    V = h.V[:NB]; vs = []; fs = []; n = 0
    for g in geos:
        for a in g.V: vs.append(a)
        fs += [f for f, m in zip(g.F, g.M) if m != 'skin']; n += g.n
    A = np.concatenate(vs); bv = BVHTree.FromPolygons(A.tolist(), fs); r = np.random.default_rng(1); D = r.normal(size=(rays, 3)); D /= np.linalg.norm(D, axis=1, keepdims=True); hid = np.zeros(NB, bool)
    for i in range(NB):
        nn = h.N[i]; p = Vector(V[i] + nn * .001); ok = True
        for d in D:
            d = d * np.sign(d @ nn) + nn * .4
            if bv.ray_cast(p, Vector(d), .9)[0] is None: ok = False; break
        hid[i] = ok
    return hid
def tuck(h, g):
    """rentre sous l'étoffe la peau qui l'affleure (mains et tête exclues)."""
    fs = [f for f, m in zip(g.F, g.M) if m != 'skin']; bv = BVHTree.FromPolygons(np.concatenate(g.V).tolist(), fs); V = h.V; k = (h.w('head') < .3) & (h.side('foot', 'ball') < .5) & (h.side('hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)]) < .3); D = np.zeros(NB)
    for i in np.nonzero(k[:NB])[0]:
        p, n = Vector(V[i]), Vector(h.N[i]); a = bv.ray_cast(p + n * .022, -n, .022 + .012)
        if a[0] is not None: D[i] = min(max(.012 - (a[3] - .022), 0), .034)
    for f in (h.bF[:, [0, 1, 2]], h.bF[:, [0, 2, 3]]):                             # lissage
        for _ in range(2): S = np.zeros(NB); C = np.zeros(NB); [np.add.at(S, f[:, x], D[f].mean(1)) for x in range(3)]; [np.add.at(C, f[:, x], 1) for x in range(3)]; D = np.maximum(D, .8 * S / np.maximum(C, 1))
    V[:NB] -= h.N[:NB] * (D * (k[:NB]))[:, None]
def bake_pass(ty, img, hi, lo, mat, ext, sc, samples):
    n = mat.node_tree.nodes['BAKE']; n.image = img; sc.cycles.samples = samples; select(hi, lo); bpy.context.view_layer.objects.active = lo; kw = dict(pass_filter={'COLOR'}) if ty == 'DIFFUSE' else {}
    bpy.ops.object.bake(type=ty, use_selected_to_active=True, cage_extrusion=ext, max_ray_distance=ext * 2.5, margin=5, use_clear=True, **kw); return T.pixels(img)[..., :3].copy()
def unwrap(lo, head_c, k, margin):
    me = lo.data; V = verts(lo); d = np.linalg.norm((V - head_c) * [1, 1, .9], axis=1); s = 1 + (k - 1) * sstep(.17, .11, d); set_verts(lo, head_c + (V - head_c) * s[:, None]); a = me.uv_layers.new(name='Atlas'); me.uv_layers.active = a; select(lo); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=margin, area_weight=0., correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); set_verts(lo, V)
def assemble(name, N=1024, tone=None):
    c = VAR[name]; h = Hum(name, c['macro'], c['t'], c['H'], c.get('curl', .75), c['pose'], tone=c.get('sculpt', 0)); 
    if c.get('seat'): V = h.V[:NB]; b = V[(h.w('pelvis') > .5)]; h.shift(.452 - b[:, 2].min())
    s = chr_skin.Skin(h, N); k = dict(dust=.3); k.update(c['skin']); s.make(hairline=HR.hairline(h), **k)
    if c.get('face'): c['face'](s)
    C, Nm, Rg = s.maps(); a0 = int(.83 * N); C[a0:, a0:] *= .42 if N < 2048 else .9; g = Geo(h); w = Wear(h); c['dress'](h, w, w.g); g = w.g
    CH, NH, OH, _ = HR.hair_maps(512, c.get('hairtone', '15100c'), 0)
    M = dict(MATS); M['skin'] = pbr('SRC_skin', T.image('cs_c', C), T.image('cs_n', Nm, True), T.image('cs_o', np.stack([Rg * 0 + 1, Rg, Rg * 0], -1), True)); M['hair'] = pbr('SRC_hair', T.image('ch_c', CH), T.image('ch_n', NH, True), T.image('ch_o', OH, True), double=True); ge = Geo(h); HR.eyes(h, ge, **(dict(ns=8, rings=(26, 55, 88)) if N < 2048 else {}))
    tuck(h, g); hid = hidden(h, [g]) ; inn = inner(h); keep = ~(hid | inn)[h.bF].all(1); return c, h, s, w, g, ge, M, keep
def silhouette(lo, far, hc):
    """maillage lointain : enveloppe fermée du modèle proche, réduite d'un bloc pour ne perdre ni jambe ni objet."""
    fa = lo.copy(); fa.data = lo.data.copy(); bpy.context.scene.collection.objects.link(fa); select(fa)
    m = fa.modifiers.new('s', 'SOLIDIFY'); m.thickness = .022; m.offset = 0; bpy.ops.object.modifier_apply(modifier='s'); m = fa.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .010; bpy.ops.object.modifier_apply(modifier='r')
    import bmesh
    bm = bmesh.new(); bm.from_mesh(fa.data); bm.verts.ensure_lookup_table(); seen = set(); out = []; comps = []
    for v in bm.verts:
        if v.index in seen: continue
        st = [v]; seen.add(v.index); c = []
        while st:
            x = st.pop(); c.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen: seen.add(y.index); st.append(y)
        comps.append(c)
    n0 = max(map(len, comps)); [out.extend(c) for c in comps if len(c) < n0 * .02]; bmesh.ops.delete(bm, geom=out, context='VERTS'); bm.to_mesh(fa.data); bm.free()
    for k in range(10):
        n = tris(fa)
        if n <= 299: break
        P = verts(fa); w = np.where(np.linalg.norm((P - hc) * [1, 1, .8], axis=1) < .15, .62, .22); decimate(fa, 1500 if k == 0 else far if k == 1 else .97 * far, w)     # tête mieux tenue
    lo.data.calc_loop_triangles(); bv = BVHTree.FromPolygons(verts(lo).tolist(), [tuple(t.vertices) for t in lo.data.loop_triangles]); P = verts(fa)      # sommets aberrants de la réduction rabattus sur la surface
    for i, p in enumerate(P):
        q = bv.find_nearest(Vector(p))
        if q[0] is not None and q[3] > .05: P[i] = np.array(q[0])
    set_verts(fa, P)
    # poids d'animation repris du modèle proche
    S = np.empty(len(lo.data.loops) * 2); lo.data.uv_layers['Sway'].data.foreach_get('uv', S); lv = np.empty(len(lo.data.loops), int); lo.data.loops.foreach_get('vertex_index', lv); vs = np.zeros((len(lo.data.vertices), 2)); vs[lv] = S.reshape(-1, 2); from mathutils.kdtree import KDTree; V = verts(lo); kd = KDTree(len(V)); [kd.insert(p, i) for i, p in enumerate(V)]; kd.balance(); w = np.array([np.mean([vs[i] for _, i, _ in kd.find_n(p, 4)], 0) for p in verts(fa)])
    for l in list(fa.data.uv_layers): fa.data.uv_layers.remove(l)
    lv = np.empty(len(fa.data.loops), int); fa.data.loops.foreach_get('vertex_index', lv); fa.data.uv_layers.new(name='Sway').data.foreach_set('uv', w[lv].astype(np.float32).ravel()); fa.data.polygons.foreach_set('use_smooth', [True] * len(fa.data.polygons)); return fa
def make(name, near=2980, far=296, tile=TILE, ss=2, N=1024):
    before = set(bpy.data.objects); c, h, s, w, g, ge, M, keep = assemble(name, N); V = h.V[:NB]; hc = V[h.w('head') > .5].mean(0); objs = []
    gb = Geo(h); gb.sw = w.body_sway(); gb.add(V, h.bF[keep], h.bUV[keep], 'skin', w.zero); body = gb.build('body', M, sway=True); cl = g.build('cloth', M, sway=True); ey = ge.build('eyes', M, sway=True)
    hi = []
    for o in (body, cl, ey): x = o.copy(); x.data = o.data.copy(); bpy.context.scene.collection.objects.link(x); hi.append(x)
    select(*hi); bpy.ops.object.join(); hi = bpy.context.view_layer.objects.active; t = tris(cl) + tris(ey); nb = near - t; print(name, 'habits', tris(cl), 'corps', nb); assert nb > 500, 'trop de triangles de vêtement'
    f = h.w('head') * (V[:, 1] < hc[1] + .01); q_ = .4 if near > 5000 else 1; imp = np.clip(.30 + .42 * f + .12 * h.w('head') - .22 * q_ * h.side('foot', 'ball') - .16 * q_ * h.side('hand', *[f'{x}_0{i}' for x in (*FINGERS, 'thumb') for i in (1, 2, 3)]), .02, .9); decimate(body, max(nb * 2.2, 3200), imp) if nb * 2.2 < tris(body) else None; decimate(body, nb); print('corps final', tris(body)); select(body, cl, ey); bpy.ops.object.join(); lo = bpy.context.view_layer.objects.active
    fa = silhouette(lo, far, hc)
    sc = cycles(8); wd = sc.world or bpy.data.worlds.new('W'); sc.world = wd; wd.light_settings.distance = .5; sc.render.bake.target = 'IMAGE_TEXTURES'; out = {}
    for tag, o, px, ext in (('near', lo, tile, .006 if tile == TILE else .003), ('far', fa, FT, .05)):
        unwrap(o, hc, (2.4 if tile == TILE else 1.7) if tag == 'near' else 1.5, .006 * TILE / px if tag == 'near' else .012); bm = bpy.data.materials.new('B'); bm.use_nodes = True; n = bm.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; bm.node_tree.nodes.active = n; o.data.materials.clear(); o.data.materials.append(bm); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons)); S = px * (ss if tag == 'near' else 2)
        im = bpy.data.images.new('bk', S, S); im.colorspace_settings.name = 'sRGB'; im2 = bpy.data.images.new('bk2', S, S); im2.colorspace_settings.name = 'Non-Color'; hi.hide_render = False; lo.hide_render = o is not lo; fa.hide_render = o is not fa; h.o.hide_render = True
        def full(e, n):
            c_ = bake_pass('DIFFUSE', im, hi, o, bm, e, sc, 4); a_ = bake_pass('AO', im2, hi, o, bm, e, sc, n)[..., 0]; r_ = bake_pass('ROUGHNESS', im2, hi, o, bm, e, sc, 2)[..., 0]; return c_, a_, r_, bake_pass('NORMAL', im2, hi, o, bm, e, sc, 4) if tag == 'near' else np.full((S, S, 3), [.5, .5, 1.])
        A1 = full(ext, 48); miss = A1[2] < .02
        if True: A2 = full(.045 if tag == 'near' else .14, 24); A1 = [np.where(miss if x.ndim == 2 else miss[..., None], y, x) for x, y in zip(A1, A2)]     # rayons perdus : seconde passe plus large
        col, ao, rg, nm = A1; rg = np.where(rg < .02, .7, rg); nm = np.where((nm.sum(-1) < .1)[..., None], [.5, .5, 1.], nm)
        ao = .28 + .72 * ao; f_ = 1 - .40 * (1 - ao); col = col * np.stack([f_, f_ ** 1.15, f_ ** 1.25], -1) ** (1 / 1.6)
        me = o.data; me.calc_loop_triangles(); L = np.array([t.loops for t in me.loop_triangles]); vi = np.array([t.vertices for t in me.loop_triangles]); uv = {}
        for q in ('Atlas', 'Sway'): a = np.empty(len(me.loops) * 2); me.uv_layers[q].data.foreach_get('uv', a); uv[q] = a.reshape(-1, 2)[L]
        out.update({tag + '_V': verts(o), tag + '_F': vi, tag + '_U': uv['Atlas'], tag + '_S': uv['Sway'], tag + '_col': T.shrink(col, S // px), tag + '_ao': T.shrink(ao, S // px), tag + '_rg': T.shrink(rg, S // px), tag + '_nm': T.shrink(nm, S // px)}); print(name, tag, len(vi)); bpy.data.images.remove(im); bpy.data.images.remove(im2)
    np.savez_compressed(f'{DATA}/{name}.npz', **out)
    for o in set(bpy.data.objects) - before: bpy.data.objects.remove(o)
    for coll in (bpy.data.meshes, bpy.data.armatures):
        for x in list(coll):
            if not x.users: coll.remove(x)
def pack(names=None):
    names = names or list(VAR); C = np.full((ATL, ATL, 3), .3, np.float32); Nm = np.full((ATL, ATL, 3), [.5, .5, 1], np.float32); O = np.ones((ATL, ATL, 3), np.float32) * [1, .8, 0]; obs = []; meshes = []
    for i, n in enumerate(names):
        d = np.load(f'{DATA}/{n}.npz'); x, y = (i % COLS) * TILE, (i // COLS) * TILE; k = COLS * ROWS - 3 + i // 9; j = i % 9; fx, fy = (k % COLS) * TILE + (j % 3) * FT, (k // COLS) * TILE + (j // 3) * FT
        for tag, x0, y0, px in (('near', x, y, TILE), ('far', fx, fy, FT)): C[y0:y0 + px, x0:x0 + px] = d[tag + '_col']; Nm[y0:y0 + px, x0:x0 + px] = d[tag + '_nm']; O[y0:y0 + px, x0:x0 + px, 0] = d[tag + '_ao']; O[y0:y0 + px, x0:x0 + px, 1] = d[tag + '_rg']; meshes.append((f'CHR_{n}_{tag}', d[tag + '_V'], d[tag + '_F'], (d[tag + '_U'] * px + [x0, y0]) / ATL, d[tag + '_S']))
    lc = np.where(C <= .04045, C / 12.92, ((C + .055) / 1.055) ** 2.4); m = pbr('MAT_crowd', T.image('crowd_col', lc), T.image('crowd_nrm', Nm, True), T.image('crowd_orm', O, True), double=True)
    for nm, V, F, U, S in meshes:
        _, u1 = np.unique(np.sort(F, 1), axis=0, return_index=True); u1 = np.sort(u1); F, U, S = F[u1], U[u1], np.clip(S[u1], 0, 1); U = np.clip(U, 0, 1)
        me = bpy.data.meshes.new(nm); me.from_pydata(V.tolist(), [], F.tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', U.astype(np.float32).ravel()); me.uv_layers.new(name='Sway').data.foreach_set('uv', S.astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(m); me.update(); o = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(o); obs.append(o)
    export('crowd', obs, 2048, 70); return obs
def lineup(obs, path, fmt='near', gap=.85, res=(2200, 800), eye=1.5, lens=None):
    L = [o for o in obs if o.name.endswith(fmt)]
    for o in obs: o.hide_render = o not in L
    for i, o in enumerate(L): o.location.x = i * gap
    W = gap * (len(L) - 1); setup_view(sun=(40, 30), res=res); D = 8; shot(path, (W / 2, 1.4, D), (W / 2, 1.0, 0), 36 / max(W + 1.1, 2.35 * res[0] / res[1]) * D)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; E.reset(); names = list(VAR) if 'all' in a else [n for n in VAR if n in a]
    if names: materials(); [make(n) for n in names]
    if 'view' in a: lineup(pack(names), TMP + '/crowd.jpg'); 
    if 'pack' in a: pack()
