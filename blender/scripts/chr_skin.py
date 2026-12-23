"""Peau procédurale dans le dépliage UV de MPFB : couleur, relief, rugosité, peinture d'équipe."""
from chr_lib import *
import chr_tex as T
from chr_tex import fbm, vnoise, mix
def gs(d, r): return np.exp(-(d / r) ** 2)
class Skin:
    def __init__(s, h, N=2048):
        s.h = h; s.N = N; s.R = R = T.Raster(N, h.tri, h.tuv); s.P = R.at(h.V[:NB]); s.Nn = R.at(h.N)
        a3 = np.linalg.norm(np.cross(h.V[h.tri[:, 1]] - h.V[h.tri[:, 0]], h.V[h.tri[:, 2]] - h.V[h.tri[:, 0]]), axis=1); e1 = h.tuv[:, 1] - h.tuv[:, 0]; e2 = h.tuv[:, 2] - h.tuv[:, 0]; a2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
        s.dens = np.clip(np.sqrt(a2 / np.maximum(a3, 1e-12)) * N, 300, 6000)[R.T]
        s.g = lambda n: R.at(h.G[n][:NB] if n in h.G else np.zeros(NB))
        s.w = lambda *n: R.at(h.w(*n)); s.sd = lambda *n: R.at(h.side(*n))
    def limb(s, a, b):
        """abscisse le long du segment a->b (0..1) et distance à l'axe"""
        a = s.h.J[a] if isinstance(a, str) else a; b = s.h.J[b] if isinstance(b, str) else b; v = b - a; t = (s.P - a) @ v / (v @ v); return t, np.linalg.norm(s.P - a - t[:, None] * v, axis=1)
    def make(s, base='7f5036', seed=0, dust=.5, age=0., bruises=True, brow=1., fem=False, lip='74402f', scars=True, paint_face=None, hairline=None, marks=False):
        h = s.h; P = s.P; X, Y, Z = P.T; R = s.R; n = len(P); base = lin(base).astype(np.float32); J = h.J
        head = s.w('head'); hands = s.sd('hand', *[f'{f}_0{i}' for f in (*FINGERS, 'thumb') for i in (1, 2, 3)]); feet = s.sd('foot', 'ball'); arm = s.sd('upperarm', 'lowerarm'); leg = s.sd('thigh', 'calf')
        n1 = fbm(P, 9, 3, seed); n2 = fbm(P, 45, 3, seed + 3); n3 = fbm(P, 260, 2, seed + 5); n4 = vnoise(P, 900, seed + 7)
        col = np.tile(base, (n, 1)); red = np.array([1.22, .80, .74], np.float32); dark = np.array([.62, .55, .52], np.float32)
        Rm = np.zeros(n, np.float32); Dm = np.zeros(n, np.float32); Lm = np.zeros(n, np.float32); H = np.zeros(n, np.float32); rough = np.full(n, .64, np.float32)
        eL, er = h.eye['l']; eR = h.eye['r'][0]; ex, ez, ey = eL[0], eL[2], eL[1]; A = np.abs(X); front = head * sstep(ey + .055, ey + .015, Y)
        lips = s.g('lips'); lv = h.V[:NB][h.G['lips'][:NB] > .5]; mx, mz, my = np.abs(lv[:, 0]).max(), lv[:, 2].mean(), lv[:, 1].min(); s.mouth = (mx, mz, my)
        nose_tip = h.V[:NB][np.where((h.w('head') > .5) & (np.abs(h.V[:NB, 0]) < .02) & (h.V[:NB, 2] > mz + .012), h.V[:NB, 1], 9).argmin()]; nz = nose_tip[2]; s.nose = nose_tip; s.eyec = (ex, ey, ez, er)
        # visage : rougeurs, creux, front
        Rm += front * (.75 * gs(np.hypot(A - ex * 1.25, Z - (ez - .032)), .021) + .7 * gs(np.hypot(X, Z - nz), .016) + .25 * gs(np.abs(Z - mz + .03), .012) * gs(A, .02)) + .7 * s.g('ears')
        Dm += front * (.55 * gs(np.hypot((A - ex) / 1.35, Z - ez + .003), er * 1.02) + .30 * gs(np.hypot((A - ex) / 1.4, Z - ez + er * 1.15), er * .5) + .22 * gs(np.hypot(X, Z - mz + .0) - mx * 1.1, .006))
        Lm += front * (.35 * gs(np.hypot(X, (Z - ez - .045) / 1.2), .03) + .3 * gs(A, .006) * (Z > nz) * (Z < ez))
        # corps
        for k in 'lr':
            kn, el, wr, an = J[f'calf_{k}'], J[f'lowerarm_{k}'], J[f'hand_{k}'], J[f'foot_{k}']; dk = np.linalg.norm(P - kn - [0, -.05, 0], axis=1); de = np.linalg.norm(P - el - [0, .035, 0], axis=1)
            Dm += .5 * gs(dk, .045) + .55 * gs(de, .035); Rm += .5 * gs(dk, .05) + .4 * gs(de, .04)
            for f in FINGERS:
                for i in (1, 2, 3): d = np.linalg.norm(P - J[f'{f}_0{i}_{k}'], axis=1); Rm += .45 * gs(d, .012); Dm += .30 * gs(d, .009) * (s.Nn[:, 2] > 0)
        palm = np.clip(hands * 1.5 - .5, 0, 1) * sstep(.1, .7, -s.Nn[:, 2]); sole = feet * sstep(.5, .9, -s.Nn[:, 2]); Lm += palm * .55 + sole * .5; Rm += palm * .5 + sole * .3 + feet * .25
        nip = s.g('nipple'); Dm += nip * .9; Rm += nip * .3
        Dm += .35 * gs(Z - J['thigh_l'][2] + .05, .05) * gs(A, .06) + .25 * s.w('neck_01') * (Y > 0) + .12 * (s.Nn[:, 1] > .3) * (1 - head)
        Rm += .35 * gs(Z - J['clavicle_l'][2], .05) * (Y < 0) + .3 * sstep(.5, .7, n1) + .25 * s.g('ears')
        Dm += .5 * sstep(.52, .75, fbm(P, 22, 3, seed + 11)) * .45
        col = col * (1 + (n1 - .5)[:, None] * .34 + (n2 - .5)[:, None] * .28 + (n3 - .5)[:, None] * .22)
        col = mix(col, col * red, np.clip(Rm, 0, 1) * .85); col = mix(col, col * dark, np.clip(Dm, 0, 1) * .75); col = mix(col, np.minimum(col * np.array([1.5, 1.42, 1.38]) + .02, 1), np.clip(Lm, 0, 1) * .75)
        fr = sstep(.70, .76, vnoise(P, 420, seed + 21)) * front * .35 * sstep(.45, .65, vnoise(P, 30, seed + 9)); col = mix(col, col * dark, fr)
        # lèvres, ongles
        lp = sstep(.2, .9, lips); lc = lin(lip) * (1 + (vnoise(P * [6, 1, .6], 300, 3) - .5)[:, None] * .35); col = mix(col, lc, lp * .62); rough = mix(rough, .54, lp); H += lp * (vnoise(P * [4, .3, .3], 500, 4) - .5) * .00025
        line = gs(Z - mz - .0005, .0016) * (A < mx * 1.02) * front; 
        nail = np.clip(s.g('fingernails') + s.g('toenails'), 0, 1); col = mix(col, lin('b98a70') * (1 + (n2 - .5)[:, None] * .3), sstep(.4, .9, nail) * .8); rough = mix(rough, .33, sstep(.4, .9, nail)); edge = nail * (1 - nail) * 4; col = mix(col, col * .5, edge * .6)
        # sourcils : poils inclinés
        if brow:
            u = (A - ex * .42) / (ex * 1.35); arch = ez + er * 1.32 + .0065 * np.sin(np.clip(u, 0, 1) * 2.3) - .004 * np.clip(u, 0, 2) ** 2; d = Z - arch; th = .0062 * (1 - .65 * np.clip(u, 0, 1)) * (.85 if fem else 1.05)
            hair = vnoise(np.stack([(A * .8 + Z * -.55) * 1500 + 50, (Z + A * .5) * 260, X * 0 + 3], 1), 1, 5); m = sstep(1.25, .35, np.abs(d) / th) * sstep(-.06, .10, u) * sstep(1.05, .75, u) * front * (s.Nn[:, 1] < 0)
            b = m * sstep(.62 - m * .42, .80 - m * .3, hair) * brow; col = mix(col, lin('17100c'), np.clip(m * .55 * brow + b * .6, 0, .94)); H += b * .0002
        # naissance des cheveux et cuir chevelu
        if hairline is not None:
            hl = R.at(np.clip(hairline(h.V[:NB]), -.05, .05)); s.hl = hl; k = sstep(-.004, .008, hl + (vnoise(P * [3, 3, 1], 700, 8) - .5) * .008); ea = h.V[:NB][h.G['ears'][:NB] > .5][:, 1].mean(); s.fav = sstep(ez + .036, ez + .008, Z) * sstep(ea + .012, ea - .004, Y) * head; k *= 1 - s.fav;     # favoris : poils épars, jamais un aplat
            col = mix(col, lin('1a120d'), k * .9); rough = mix(rough, .7, k)
        else: s.hl = None
        # rides et plis
        H += front * age * (-.0006 * gs(((Z - ez - .045 + .004 * np.cos(X * 60)) % .012) - .006, .0012) * (Z > ez + .028) * (A < .05))
        H -= .0005 * front * gs(np.abs(np.hypot(A - ex, (Z - ez) * 1.1) - er * 1.7), .0012) * (Z < ez) * (.4 + age)
        nl = np.abs((A - .016) - (nz + .004 - Z) * .62); H -= front * (.0004 + .0007 * age) * gs(nl, .0022) * (Z < nz + .003) * (Z > mz - .006)
        for k in 'lr':
            for f in FINGERS:
                for i in (2, 3): t = P - J[f'{f}_0{i}_{k}']; d = np.linalg.norm(t, axis=1); H += .0003 * gs(d, .008) * np.sin(d * 3500) * hands
        # veines avant-bras et mains, mollets
        v = np.abs(vnoise(P * [1, 1, .55], 34, seed + 31) - .5); vein = gs(v, .022) * np.clip(s.sd('lowerarm') + .8 * hands * (s.Nn[:, 2] > 0) + .3 * s.sd('foot'), 0, 1) * (0 if fem else 1); H += vein * .00055; col = mix(col, col * np.array([.88, .95, 1.0]), vein * .5)
        # pores et grain
        H += (n4 - .5) * .00010 * (1 + front) + (vnoise(P, 1700, 41) - .5) * .00006 + (n3 - .5) * .00012; pore = sstep(.72, .9, vnoise(P, 1300, 43)) * front; H -= pore * .00012; col = mix(col, col * .8, pore * .35)
        T_ = front * (gs(A, .02) + gs(np.hypot(A - ex * 1.3, Z - ez + .02), .02) * .6); rough -= T_ * .12; rough += (n2 - .5) * .12
        # bleus, éraflures, cicatrices
        def spot(c, r, i): d = np.linalg.norm((P - c) / r, axis=1); return sstep(1.15, .25, d + (fbm(P, 60, 2, i) - .5) * .9)
        if bruises:
            r = np.random.default_rng(seed + 5)
            for i, (a, b, t, o_) in enumerate((('thigh_l', 'calf_l', .52, (.075, -.035, 0)), ('thigh_r', 'calf_r', .45, (-.06, -.06, 0)), ('thigh_r', 'calf_r', .7, (-.05, .05, 0)), ('upperarm_l', 'lowerarm_l', .55, (.03, .03, .02)), ('lowerarm_r', 'hand_r', .4, (-.03, .03, 0)), ('calf_l', 'foot_l', .35, (.0, -.05, 0)))):
                c = J[a] * (1 - t) + J[b] * t + np.array(o_) + r.normal(0, .008, 3); m = spot(c, .030 + r.random() * .016, i); col = mix(col, col * np.array([.66, .56, .82]), m * .75); col = mix(col, col * np.array([1.05, 1.02, .68]), sstep(.05, .4, m) * sstep(.75, .3, m) * .7)
            for k in 'lr':
                c = J[f'calf_{k}'] + [0, -.055, .0 if k == 'l' else -.01]; m = spot(c, .036, 9); st = sstep(.50, .74, vnoise(P * [1, 1, .22], 420, 12)); col = mix(col, lin('7a2a1e'), m * st * .8); col = mix(col, lin('3f1712'), m * sstep(.72, .85, vnoise(P, 260, 14)) * .8); H += m * st * .0003; rough = mix(rough, .45, m * st * .6)
        if scars:
            for a, b in (((J['lowerarm_l'] + [.03, .01, -.03]), (J['lowerarm_l'] + [.055, -.02, -.055])), ((J['calf_r'] + [-.05, -.03, -.09]), (J['calf_r'] + [-.03, -.05, -.12])), (np.array([eR[0] - .02, ey, ez + .020]), np.array([eR[0] - .012, ey, ez + .032]))):
                v = b - a; t = np.clip((P - a) @ v / (v @ v), 0, 1); d = P - a - t[:, None] * v; d = np.linalg.norm(d * [1, .15, 1], axis=1); m = gs(d, .0016) * (np.linalg.norm(P - (a + b) / 2, axis=1) < .05); col = mix(col, lin('b98568'), m * .7); H += m * .0003
        if marks:
            # ancien champion : cicatrices claires en relief et rides creusées
            Lx = lambda x, z: np.array([x, h.V[:NB][np.argmin(np.abs(h.V[:NB, 0] - x) + np.abs(h.V[:NB, 2] - z) + 9 * (h.V[:NB, 1] > ey + .03)), 1], z])
            tb = h.w('spine_02', 'spine_03') > .5; Tx = lambda x, z: np.array([x, h.V[:NB][np.argmin(np.abs(h.V[:NB, 0] - x) + np.abs(h.V[:NB, 2] - z) + 9 * (h.V[:NB, 1] > 0) + 9 * ~tb), 1], z]); zc = J['clavicle_l'][2]
            for a, b, w in ((Lx(ex + .006, ez + .036), Lx(ex + .018, ez + .014), .0021), (Lx(ex + .014, ez - .018), Lx(ex + .019, ez - .036), .0019), (Lx(-.016, ez + .012), Lx(.010, ez + .004), .0015), (Tx(.05, zc - .06), Tx(.115, zc - .13), .0034), (Tx(-.03, zc - .17), Tx(-.10, zc - .15), .0028), (J['upperarm_r'] + [-.05, -.045, -.02], J['upperarm_r'] + [-.09, -.05, -.07], .0030)):
                v = b - a; t = np.clip((P - a) @ v / (v @ v), 0, 1); d = np.linalg.norm((P - a - t[:, None] * v) * [1, .35, 1], axis=1) + (n2 - .5) * w * 1.6 + (n1 - .5) * w * 1.2 + .0022 * np.sin(t * 5 + w * 900) * w / .003; m = gs(d, w) * np.sin(np.pi * np.clip(t, .06, .94)) ** .35; col = mix(col, col * [1.30, 1.18, 1.16] + [.02, .012, .010], np.clip(m * (.55 + .9 * n1), 0, .85)); col = mix(col, col * [.62, .5, .5], gs(d - w * 1.7, w * .6) * .35); H += m * w * .22; rough = mix(rough, .42, m * .6)
            wr = lambda d, w, k: k * gs(d, w); W_ = front * sum(wr(Z - ez - .034 - i * .0105 - .003 * np.cos(X * 55 + i), .0011, .8) for i in range(3)) * sstep(.050, .034, A)
            cr = np.hypot(A - ex - .016, (Z - ez + .001)); an = np.arctan2(Z - ez + .001, A - ex - .016); W_ += front * gs((an / .42 + .5) % 1 - .5, .10) * sstep(.006, .010, cr) * sstep(.024, .014, cr) * (np.abs(an) < .95) * .8
            W_ += front * gs(A - .007 - .02 * np.clip(Z - ez - .012, 0, .02), .0011) * sstep(ez + .006, ez + .012, Z) * sstep(ez + .032, ez + .022, Z); W_ = np.clip(W_, 0, 1); H -= W_ * .0006; col = mix(col, col * [.60, .52, .50], W_ * .6)
        # poussière
        low = sstep(.42, .0, Z); du = dust * np.clip(.75 * low * (.55 + n1) + .5 * sum(gs(np.linalg.norm(P - J[f'calf_{k}'] - [0, -.05, -.01], axis=1), .06) for k in 'lr') + .35 * s.sd('lowerarm') * n1 + .4 * hands * n1 + .8 * feet * .6 + .25 * sstep(.5, .7, n1), 0, 1) * (.5 + n2) * (.6 + .8 * n3); du = np.clip(du, 0, .72) * (1 - .8 * front)
        col = mix(col, lin('b99a74') * (1 + (n3 - .5)[:, None] * .3), du); rough = mix(rough, .9, du); s.du = du
        s.H = H; s.col = col; s.rough = np.clip(rough, .25, .95); return s
    def add_eye(s, C, Rg, Nm, c=(.915, .915), r=.062, iris='2b160c'):
        """oeil peint dans un coin libre de la planche."""
        N = s.N; x0, x1 = int((c[0] - r * 1.25) * N), int((c[0] + r * 1.25) * N); y0, y1 = int((c[1] - r * 1.25) * N), int((c[1] + r * 1.25) * N); x1 = min(x1, N); y1 = min(y1, N)
        Xx, Yy = np.meshgrid((np.arange(x0, x1) + .5) / N, (np.arange(y0, y1) + .5) / N); u = (Xx - c[0]) / r; v = (Yy - c[1]) / r; d = np.hypot(u, v); a = np.arctan2(v, u); P = np.stack([u, v, u * 0], -1).reshape(-1, 3); n = fbm(P, 5, 3, 3).reshape(d.shape)
        ve = T.vnoise(np.stack([a * 9, d * 3, a * 0], -1).reshape(-1, 3), 1., 9).reshape(d.shape); col = mix(np.broadcast_to(lin('d8cbb8'), (*d.shape, 3)), lin('b5695a'), sstep(.55, 1.0, d) * .35 + sstep(.70, .8, ve) * sstep(.5, .9, d) * .35); col = mix(col, lin('b39a78'), (n - .4) * .5)
        ir = .50; f = T.vnoise(np.stack([a * 14, d * 4, a * 0], -1).reshape(-1, 3), 1., 4).reshape(d.shape); ic = lin(iris) * (1 + (f - .35)[..., None] * 1.6) * (1 + 1.1 * T.blur(np.exp(-((d - ir * .62) / .09) ** 2), 1))[..., None]; ic = ic * (1 - .75 * sstep(ir * .80, ir, d))[..., None]; ic = ic * (1.25 - .7 * np.clip(v / ir, -1, 1) * .8)[..., None]
        col = mix(col, ic, sstep(ir + .035, ir - .03, d)); col = mix(col, lin('060404'), sstep(.215, .19, d)); col = col * (1 - .45 * sstep(.05, .75, v))[..., None] * (1 - .30 * sstep(.6, 1., d))[..., None]
        gl = np.exp(-(((u + .16) / .085) ** 2 + ((v - .24) / .075) ** 2)); col = mix(col, np.array([.62, .66, .70]), gl * .55)
        C[y0:y1, x0:x1] = col; Rg[y0:y1, x0:x1] = .07; Nm[y0:y1, x0:x1] = [.5, .5, 1]; s.eye_uv = (c, r)
    def maps(s, eyes=True):
        R = s.R; C = R.full(s.col, 0); m = R.idx < 0; C[m] = s.col.mean(0); Rg = R.full(s.rough, .6); H = R.full(s.H, 0); D = R.full(s.dens, 1000)
        Nm = T.normal_from(H, D); hole = np.zeros_like(m)
        for ax, sh in ((0, 2), (0, -2), (1, 2), (1, -2)): hole |= np.roll(m, sh, ax)
        Nm[hole] = [.5, .5, 1]
        if eyes: s.add_eye(C, Rg, Nm)
        return C, Nm, Rg
    # ---------- peinture d'équipe ----------
    def paint(s):
        """(R rayures, G points) 0..1, bords faits à la main."""
        h = s.h; P = s.P; X, Y, Z = P.T; A = np.abs(X); wob = (fbm(P, 28, 2, 71) - .5) * .022; head = s.w('head', 'neck_01'); ex, ey, ez, er = s.eyec; mx, mz, my = s.mouth; nz = s.nose[2]
        St = np.zeros(len(P), np.float32); Dt = St.copy(); arm = sstep(.4, .6, s.sd('upperarm', 'lowerarm')); leg = sstep(.4, .6, s.sd('thigh', 'calf')); tor = sstep(.4, .6, s.w('spine_01', 'spine_02', 'spine_03', 'pelvis') + s.sd('clavicle'))
        bar = lambda t, per, w: sstep(w + .0025, w - .0025, np.abs((t / per + .5) % 1 - .5) * per)
        for k, sg in (('l', 1), ('r', -1)):
            on = X * sg > 0; a, b, c = h.J[f'upperarm_{k}'], h.J[f'lowerarm_{k}'], h.J[f'hand_{k}']; L = np.linalg.norm(b - a); t1, _ = s.limb(a, b); t2, _ = s.limb(b, c); fore = np.linalg.norm(P - b, axis=1) * (t2 > 0); sarm = np.where(t2 > 0, L + t2 * np.linalg.norm(c - b), t1 * L) + wob
            St = np.maximum(St, on * arm * bar(sarm - .02, .078, .019)); t3 = h.J[f'thigh_{k}'][2] - Z + wob; St = np.maximum(St, on * leg * bar(t3 - .01, .092, .022) * (Z > .10))
        zt = Z + wob + .25 * (Y ** 2) + .10 * A; St = np.maximum(St, tor * bar(zt - 1.13, .088, .021) * (Z > 1.0) * (A < .19))
        fb = np.maximum(sstep(.0085, .0065, np.abs(Z + wob * .25 - (nz + .012) + A * .10)), sstep(.0062, .0045, np.abs(Z + wob * .25 - (mz - .024) + A * .05))) * (Y < ey + .055); St = np.maximum(St, fb * s.w('head') * (np.hypot(A - ex, Z - ez) > er * 1.35) * (s.g('lips') < .3)); 
        # points : semis régulier sur la surface, écart d'environ 8 cm
        cs = s.dots(.082); d = np.full(len(P), 9., np.float32)
        for c in cs: d = np.minimum(d, np.linalg.norm(P - c, axis=1))
        r = .0235 + (fbm(P, 60, 2, 5) - .5) * .008; ok = np.clip(arm + leg + tor, 0, 1) * (1 - sstep(.3, .5, s.w('head', 'neck_01'))) * (Z > .10); Dt = sstep(r + .002, r - .002, d) * ok
        for cx, cz, rr in ((ex * 1.45, ez - .033, .0085), (ex * 1.15, ez - .056, .0065), (0, ez + .040, .0085), (0, mz - .027, .0075)): Dt = np.maximum(Dt, sstep(rr + .0008, rr - .0008, np.hypot(A - cx, Z - cz) + (n_ := (fbm(P, 200, 2, 6) - .5) * .003)) * s.w('head') * (Y < ey + .05))
        wear = sstep(.28, .52, .55 * fbm(P, 70, 3, 91) + .45 * fbm(P, 420, 2, 92) + .06); brush = .82 + .18 * vnoise(P * [1, 1, 5], 160, 93); f = wear * brush * (1 - .35 * s.du)
        hd = 1 if s.hl is None else sstep(.003, -.003, s.hl); return s.R.full(St * f * hd), s.R.full(Dt * f * hd)
    def dots(s, d):
        V = s.h.V[:NB]; r = np.random.default_rng(3); ok = V[r.permutation(NB)]; out = []
        for p in ok:
            if all((p - q) @ (p - q) > d * d for q in out): out.append(p)
        return np.array(out)
