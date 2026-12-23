"""Os de torsion et formes correctives des joueurs. Aucun os existant n'est renommé ni déplacé."""
from chr_hd import *
import chr_hd as HD
# os : (nom, parent, de, vers, part du parent en fonction de l'abscisse u le long du membre)
TW = (('upperarm_twist', 'upperarm', 'upperarm', 'lowerarm', lambda u: sstep(.75, .0, u) * .85), ('lowerarm_twist', 'lowerarm', 'lowerarm', 'hand', lambda u: sstep(.15, .95, u) * .90), ('thigh_twist', 'thigh', 'thigh', 'calf', lambda u: sstep(.70, .0, u) * .80))
def twist_bones(h):
    """torsion : le bras et la cuisse se détordent près du tronc, l'avant-bras se tord vers le poignet. Sans pilotage, rien ne change."""
    select(h.arm); bpy.ops.object.mode_set(mode='EDIT'); E_ = h.arm.data.edit_bones
    for n, p, a, b, _ in TW:
        for q in 'lr': p_ = E_[f'{p}_{q}']; A, B = Vector(h.J[f'{a}_{q}']), Vector(h.J[f'{b}_{q}']); e = E_.new(f'{n}_{q}'); e.head = A.lerp(B, .667) if n[0] == 'l' else p_.head; e.tail = e.head + p_.vector * .33; e.roll = p_.roll; e.parent = p_; e.use_connect = False; e.use_deform = True      # mêmes axes que le parent
    bpy.ops.object.mode_set(mode='OBJECT')
def share(h, V, W):
    """répartit les poids d'un membre avec son os de torsion."""
    W = np.array(W, np.float32)
    for n, p, a, b, f in TW:
        for q in 'lr': i, j = h.bn.index(f'{p}_{q}'), h.bn.index(f'{n}_{q}'); A, B = h.J[f'{a}_{q}'], h.J[f'{b}_{q}']; v = B - A; k = f(np.clip((V - A) @ v / (v @ v), 0, 1)) * W[:, i]; W[:, j] += k; W[:, i] -= k
    return W
def share_geo(h, *gs_):
    for g in gs_:
        for i in range(len(g.V)): g.W[i] = share(h, np.asarray(g.V[i]), g.W[i])
# ---------- correctives ----------
def rot(ax, a): ax = np.asarray(ax, float) / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def between(a, b): a = a / np.linalg.norm(a); b = np.asarray(b, float) / np.linalg.norm(b); return rot(np.cross(a, b), np.arccos(np.clip(a @ b, -1, 1)))
def quat(R): t = np.trace(R); w = np.sqrt(max(1 + t, 1e-9)) / 2; return np.array([w, (R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w)])
def qmul(a, b): w1, x1, y1, z1 = a.T; w2, x2, y2, z2 = b.T; return np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], 1)
def children(h, root):
    out = {root}; B = h.arm.data.bones
    for b in B:
        p = b
        while p: 
            if p.name == root: out.add(b.name); break
            p = p.parent
    return out
CORR = ('arm_up', 'arm_fwd', 'elbow', 'hip', 'knee')
def correctives(h, k=1.):
    """{nom_l / nom_r : écarts au repos}, pleins à : bras à 150° sur le côté avec clavicule montée de 40° (arm_up) ; bras à l'horizontale devant (arm_fwd) ; coude et genou à 120° ; cuisse à 90° vers l'avant (hip)."""
    V = h.V[:NB]; W = np.array(h.W); q_ = np.argsort(-W, 1)[:, 4:]; np.put_along_axis(W, q_, 0, 1); W /= np.maximum(W.sum(1, keepdims=True), 1e-6); adj = smooth_op(h); out = {}; ny = np.array([0, -1., 0]); sub = lambda b: W[:, [i for i, x in enumerate(h.bn) if x in kids[b]]].sum(1); kids = {f'{b}_{q}': children(h, f'{b}_{q}') for b in ('clavicle', 'upperarm', 'lowerarm', 'thigh', 'calf') for q in 'lr'}
    for q, sg in (('l', 1.), ('r', -1.)):
        J = h.J; cl, ua, la, ha, th, ca, fo = (J[f'{n}_{q}'] for n in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot')); u = la - ua; ax = np.cross(u, ny); Rc = rot([0, -sg, 0], np.radians(40)); ua2 = Rc @ (ua - cl) + cl
        # chaque pose : (os, rotation, centre au repos, centre posé), du tronc vers le bout
        P = {'arm_up': [('clavicle', Rc, cl, cl), ('upperarm', between(u, [sg * .5, -.03, .866]), ua, ua2)], 'arm_fwd': [('upperarm', between(u, [sg * .10, -1., -.05]), ua, ua)], 'elbow': [('lowerarm', rot(ax, np.radians(120)), la, la)], 'hip': [('thigh', between(ca - th, [sg * .10, -1., 0.]), th, th)], 'knee': [('calf', rot([1, 0, 0], np.radians(120)), ca, ca)]}
        for n, bs in P.items():
            ms = [sub(f'{b}_{q}') for b, *_ in bs]; ms = [m - (ms[i + 1] if i + 1 < len(ms) else 0) for i, m in enumerate(ms)]; m0 = 1 - sum(ms); M = np.eye(3)[None] * m0[:, None, None]; lbs = V * m0[:, None]; Q = np.zeros((NB, 4)); Q[:, 0] = m0; D_ = np.zeros((NB, 4)); T = {}
            for m, (b, R, c, c2) in zip(ms, bs): t = c2 - R @ c; qr = quat(R); T[b] = (R, t); M = M + m[:, None, None] * R[None]; lbs = lbs + m[:, None] * (V @ R.T + t); Q += m[:, None] * qr; D_ += m[:, None] * .5 * qmul(np.append(0, t)[None], qr[None])
            L = np.linalg.norm(Q, axis=1, keepdims=True); Q /= L; D_ /= L; cj = Q * [1, -1, -1, -1]; dq = qmul(qmul(Q, np.concatenate([np.zeros((NB, 1)), V], 1)), cj)[:, 1:] + 2 * qmul(D_, cj)[:, 1:]         # rotation mêlée : garde le volume
            good = lbs + (dq - lbs) * {'arm_up': .80, 'arm_fwd': .80, 'elbow': .90, 'hip': .85, 'knee': .85}[n]
            if n == 'arm_up':                                                      # la peau pincée derrière l'épaule se détend
                zone = np.clip(1.4 * (h.w(f'upperarm_{q}') + h.w(f'clavicle_{q}')) , 0, 1) * np.exp(-((V - ua) ** 2).sum(1) / .11 ** 2); g2 = good.copy()
                for _ in range(14): g2 = adj(g2)
                good = good + (g2 - good) * (zone * .75)[:, None]
                ax_ = np.exp(-((V - ua - [-sg * .030, -.030, -.075]) ** 2).sum(1) / .075 ** 2); g2 = good.copy()           # aisselle : les plis en éventail s'ouvrent
                for _ in range(34): g2 = adj(g2)
                good = good + (g2 - good) * np.clip(ax_ * 1.35, 0, .95)[:, None]
            if n in ('elbow', 'knee'):                                             # arrondi de l'articulation pliée
                g2 = good.copy(); z_ = np.exp(-((V - (la if n == 'elbow' else ca)) ** 2).sum(1) / (.058 if n == 'elbow' else .080) ** 2)
                for _ in range(8): g2 = adj(g2)
                good = good + (g2 - good) * (z_ * .65)[:, None]
            Nn = vnormals(good, h.tri); G = lambda p, r: np.exp(-((V - p) ** 2).sum(1) / r ** 2); b_ = np.zeros(NB)
            if n == 'arm_up': b_ += .0075 * G(ua + [sg * .015, 0, .040], .045) + .0055 * G(ua + [-sg * .055, .055, -.09], .05) + .004 * G(cl + [sg * .06, .05, .03], .04) - .0035 * G(ua + [-sg * .03, -.03, -.05], .03)
            if n == 'arm_fwd': b_ += .005 * G(ua + [-sg * .02, -.06, .0], .045) + .005 * G(ua + [-sg * .06, .07, -.04], .05)
            if n == 'elbow': o = np.cross(ax, u); o /= np.linalg.norm(o); o = o if o @ ny > 0 else -o; b_ += .0085 * G(ua + u * .60 + o * .035, .045) + .0085 * G(la - o * .030, .026)
            if n == 'hip': b_ += .009 * G(th + [sg * .03, .10, -.05], .07) - .004 * G(th + [0, -.07, .0], .035)
            if n == 'knee': b_ += .0065 * G(ca + [0, -.055, .012], .030) + .006 * G(ca + [0, .05, -.10], .045) + .005 * G(ca + [0, .05, .11], .05)
            good = good + Nn * (b_ * k)[:, None]; D = good - lbs
            for _ in range(8 if n == 'arm_up' else 4): D = adj(D)
            det = np.abs(np.linalg.det(M)); M = np.where((det > .08)[:, None, None], M, M + np.eye(3)[None] * .35); D = np.linalg.solve(M, D[..., None])[..., 0]; L = np.linalg.norm(D, axis=1); D *= np.minimum(1, .060 / np.maximum(L, 1e-9))[:, None]; D[np.linalg.norm(D, axis=1) < 1.5e-4] = 0; out[f'{n}_{q}'] = D
    return out
