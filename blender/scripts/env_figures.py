"""Sculptures de la cité : souverains de stèles, souverains assis, autels, masques d'angle. Avant = -Y, Z haut."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
SK = 'd9a06f'
def face(S, z, y, s=1., mask=False):
    X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X)
    S.add(ell(X, Y, Z, (0, y + .06 * s, z), (.17 * s, .15 * s, .23 * s)), SK, k=.02); S.add(caps(X, Y, Z, (0, y - .06 * s, z + .10 * s), (0, y - .115 * s, z - .02 * s), .022 * s, .036 * s), SK, k=.02)
    S.add(rbox(X, Y, Z, (0, y - .075 * s, z - .095 * s), (.068 * s, .032 * s, .028 * s), .015 * s), '8e2f22', k=.012); S.add(ell(A, Y, Z, (.075 * s, y - .06 * s, z + .045 * s), (.056 * s, .034 * s, .030 * s)), 'white', k=.004); S.paint((np.hypot(A - .075 * s, Z - z - .045 * s) < .020 * s) & (Y < y), 'black')
    S.add(caps(A, Y, Z, (.03 * s, y - .075 * s, z + .092 * s), (.13 * s, y - .04 * s, z + .10 * s), .016 * s), 'black', k=.004)
    # ornements d'oreilles
    S.add(np.maximum(np.hypot(A - .25 * s, Z - z) - .085 * s, np.abs(Y - y) - .05 * s), 'bg', k=.01); S.add(np.maximum(np.hypot(A - .25 * s, Z - z) - .038 * s, np.abs(Y - y) - .075 * s), 'cream', k=.006); S.add(caps(A, Y, Z, (.25 * s, y, z - .10 * s), (.25 * s, y, z - .22 * s), .035 * s, .02 * s), 'cream', k=.01)
def mask_(S, z, y, s, c='bg', c2='cream'):
    """masque de coiffe stylisé (gueule, crocs, volutes)."""
    X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X)
    S.add(rbox(X, Y, Z, (0, y + .05 * s, z), (.21 * s, .13 * s, .13 * s), .05 * s), c, k=.02); S.add(ell(A, Y, Z, (.11 * s, y - .08 * s, z + .04 * s), (.055 * s, .04 * s, .05 * s)), c2, k=.008); S.paint((np.hypot(A - .11 * s, Z - z - .04 * s) < .02 * s) & (Y < y - .07 * s), 'black')
    S.add(caps(X, Y, Z, (0, y - .06 * s, z + .05 * s), (0, y - .19 * s, z - .03 * s), .055 * s, .04 * s), c, k=.03)
    for i in range(3): S.add(rbox(A, Y, Z, (i * .055 * s, y - .09 * s, z - .125 * s), (.02 * s, .02 * s, .035 * s), .01), c2)
    S.add(tube(A, Y, Z, [(u, y, w) for u, w in spiral(.30 * s, z + .02 * s, .01 * s, .10 * s, 1.15, 2.8, -1, 14)], .03 * s), 'ochre', k=.015)
def ruler(var=0, h=.0165, H=3.55):
    """souverain debout en haut relief sur fût de pierre (hauteur H, base z=0)."""
    S = SDF((-.72, -.72, -.04), (.72, .46, H + .16), h, 'red'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X); O = -Y
    S.add(rbox(X, Y, Z, (0, .10, H / 2), (.50, .30, H / 2), .05), 'red')
    # plumes latérales en épis
    fz = np.mod(Z + A * .8, .115); S.emboss(ln(np.minimum(fz, .115 - fz), .03) * (A > .40) * (Z > .5) * (Y < .3), -.022); S.paint((A > .39) & (Z > .9) & (Y < .2), 'green'); S.paint((A > .39) & (Z > .9) & (Y < .2) & (np.floor((Z + A * .8) / .115) % 3 == 0), 'ochre')
    y = -.26; zf = 2.18
    # jambes, pieds
    S.add(caps(A, Y, Z, (.155, y + .02, 1.10), (.165, y + .02, .22), .125, .085), SK, k=.02); S.add(caps(A, Y, Z, (.17, y - .02, .13), (.26, y - .17, .10), .075, .06), SK, k=.03); S.add(rbox(A, Y, Z, (.19, y - .05, .045), (.13, .17, .03), .02), 'ochre', k=.01)
    for z, c in ((.30, 'bg'), (.37, 'cream'), (.62, 'ochre'), (.69, 'bg')): S.add(np.maximum(np.hypot(A - .16, Y - y - .02) - .125, np.abs(Z - z) - .033), c, k=.01)
    S.add(rbox(X, Y, Z, (0, y - .02, .04), (.42, .22, .05), .03), 'dred', k=.01)
    # torse, pagne, tablier
    S.add(rbox(X, Y, Z, (0, y + .03, 1.62), (.27, .13, .33), .10), SK, k=.03); S.add(rbox(X, Y, Z, (0, y + .02, 1.16), (.30, .155, .20), .05), 'dred', k=.02)
    u = np.mod(X + .06, .12) - .06; S.emboss(ln(np.abs(np.abs(u) - .06), .012) * (Z < 1.24) * (Z > .97) * (O > .3), -.012)
    S.add(rbox(X, Y, Z, (0, y - .02, 1.30), (.33, .17, .065), .03), 'bg', k=.01)
    for i in range(3): S.add(ell(A, Y, Z, (i * .15, y - .20, 1.30), (.055, .05, .06)), 'cream' if i else SK, k=.008)
    S.add(rbox(X, Y, Z, (0, y - .16, .84), (.10, .045, .40), .03), 'ochre', k=.01); 
    for z in (.62, .82, 1.02): S.add(np.maximum(np.abs(np.hypot(X, Z - z) - .05) - .018, np.abs(Y - y + .20) - .03), 'bg', k=.006)
    S.add(tube(A, Y, Z, [(.06, y - .17, .46), (.14, y - .17, .40), (.20, y - .15, .47), (.16, y - .15, .53)], .032), 'red', k=.012)
    # bras et barre cérémonielle à têtes de serpent
    S.add(tube(A, Y, Z, [(.31, y + .02, 1.88), (.38, y - .04, 1.62), (.30, y - .15, 1.50), (.13, y - .24, 1.66)], .078, .055), SK, k=.03); S.add(tube(A, Y, Z, [(.27, y - .17, 1.52), (.20, y - .20, 1.58)], .078), 'bg', k=.01); S.add(ell(A, Y, Z, (.09, y - .25, 1.72), (.055, .06, .08)), SK, k=.02)
    S.add(caps(A, Y, Z, (0, y - .19, 1.78), (.34, y - .17, 1.80), .062), 'cream', k=.012); S.emboss(ln(np.abs(np.mod(X, .09) - .045), .012) * (np.abs(Z - 1.79) < .07) * (O > .38) * (A < .33), -.014)
    S.add(tube(A, Y, Z, [(.34, y - .15, 1.80), (.46, y - .14, 1.90), (.55, y - .10, 1.86), (.56, y - .08, 1.74)], .07, .045), 'green' if var != 1 else 'orange', k=.02); S.add(ell(A, Y, Z, (.44, y - .20, 1.86), (.035, .03, .035)), 'white', k=.006)
    # collier de perles
    for i in range(9): a = (i - 4) * .30; S.add(ell(X, Y, Z, (.24 * math.sin(a), y - .13 + .10 * abs(math.sin(a)), 1.98 - .10 * math.cos(a)), (.043, .043, .043)), 'bg' if i % 2 else 'cream', k=.006)
    face(S, zf, y - .08, 1.08)
    # coiffe
    if var == 0:                                                                     # turban tressé
        S.add(rbox(X, Y, Z, (0, y + .02, 2.60), (.30, .19, .17), .09), 'ochre', k=.02); S.emboss(ln(np.abs(np.mod((A + Z) / .09, 1) - .5) * .09, .014) * (np.abs(Z - 2.6) < .18) * (O > .2), -.02); mask_(S, 2.93, y, .85); top = 3.05
    elif var == 1: mask_(S, 2.55, y - .01, 1.15, 'green'); mask_(S, 2.92, y + .02, .95, 'red'); top = 3.05
    else: S.add(rbox(X, Y, Z, (0, y + .02, 2.52), (.28, .18, .08), .03), 'cream', k=.01); mask_(S, 2.75, y - .02, 1.2, 'ochre'); top = 2.95
    n = 9
    for i in range(n):
        a = (i - (n - 1) / 2) * .27; S.add(tube(X, Y, Z, [(math.sin(a) * .16, y + .10, top - .05), (math.sin(a) * .42, y + .06, top + .08 + math.cos(a) * .26), (math.sin(a) * .56, y + .02, top + .02 + math.cos(a) * .42)], .055, .04), ('green', 'bg', 'ochre')[i % 3], k=.012)
    S.add(tube(A, Y, Z, [(u, y - .02, w) for u, w in spiral(.40, 2.42, .015, .10, 1.2, 1., 1, 14)], .033), 'cream', k=.015); S.add(tube(A, Y, Z, [(u, y - .02, w) for u, w in spiral(.41, 1.32, .015, .09, 1.2, 4., -1, 14)], .03), 'cream', k=.015)
    S.d = np.maximum(S.d, -Z - .02); return S
def seated(h=.02):
    """souverain assis en tailleur (1,9 m avec la coiffe)."""
    S = SDF((-.82, -.72, -.02), (.82, .5, 2.12), h, 'red'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X)
    S.add(rbox(X, Y, Z, (0, .05, .09), (.62, .42, .10), .04), 'cream'); S.add(tube(A, Y, Z, [(.18, .10, .33), (.52, -.12, .33), (.40, -.40, .28), (.06, -.44, .27)], .14, .09), SK, k=.03); S.add(rbox(X, Y, Z, (0, .08, .34), (.30, .22, .13), .06), 'dred', k=.02)
    S.add(rbox(X, Y, Z, (0, .08, .72), (.26, .17, .34), .12), SK, k=.03); S.add(rbox(X, Y, Z, (0, .05, .50), (.29, .20, .06), .03), 'bg', k=.01); S.add(rbox(X, Y, Z, (0, -.14, .36), (.09, .05, .17), .02), 'ochre', k=.01)
    S.add(tube(A, Y, Z, [(.32, .08, .98), (.44, .0, .70), (.30, -.22, .62), (.10, -.26, .74)], .085, .06), SK, k=.03); S.add(caps(A, Y, Z, (0, -.27, .80), (.30, -.24, .84), .055), 'cream', k=.01); S.add(ell(A, Y, Z, (.36, -.22, .86), (.10, .08, .08)), 'green', k=.02)
    for i in range(9): a = (i - 4) * .3; S.add(ell(X, Y, Z, (.25 * math.sin(a), -.08 + .10 * abs(math.sin(a)), 1.03 - .12 * math.cos(a)), (.045,) * 3), 'bg' if i % 2 else 'cream', k=.006)
    face(S, 1.24, 0, 1.0); mask_(S, 1.55, .04, 1.05, 'ochre'); 
    for i in range(11):
        a = (i - 5) * .30; S.add(tube(X, Y, Z, [(math.sin(a) * .15, .16, 1.55), (math.sin(a) * .46, .18, 1.62 + math.cos(a) * .22), (math.sin(a) * .70, .14, 1.58 + math.cos(a) * .42)], .065, .045), ('green', 'bg', 'ochre')[i % 3], k=.012)
    return S
def altar_drum(h=.022):
    S = SDF((-.85, -.85, -.02), (.85, .85, .85), h, 'cream'); X, Y, Z = S.X, S.Y, S.Z; r = np.hypot(X, Y); a = np.arctan2(Y, X)
    S.add(np.maximum(r - .74, np.abs(Z - .38) - .38), 'cream'); S.emboss(ln(np.abs(np.mod(a / (2 * np.pi) * 12, 1) - .5) * .38, .03) * (r > .6) * (np.abs(Z - .4) < .24), -.04); S.paint((r > .6) & (Z < .12), 'red'); S.paint((r > .6) & (Z > .66), 'red')
    for z in (.14, .64): S.add(np.hypot(r - .74, Z - z) - .05, 'ochre', k=.01)
    S.cut(ell(X, Y, Z, (0, 0, .82), (.3, .3, .12)), 'dred', k=.02); return S
def altar_rope(h=.024):
    S = SDF((-.95, -.95, -.02), (.95, .95, 1.25), h, 'cream'); X, Y, Z = S.X, S.Y, S.Z; r = np.hypot(X, Y)
    S.add(np.sqrt(X ** 2 + Y ** 2 + (Z - .55) ** 2) - .66, 'cream')
    for i in range(4):                                                               # cordes sculptées croisées
        t = i * math.pi / 4 + .3; n = (math.cos(t) * .82, math.sin(t) * .82, .57); q = X * n[0] + Y * n[1] + (Z - .55) * n[2]; rr = np.sqrt(np.maximum(X ** 2 + Y ** 2 + (Z - .55) ** 2 - q ** 2, 0)); S.add(np.hypot(rr - .67, q) - .065, 'ochre' if i % 2 else 'red', k=.012)
    S.add(np.maximum(r - .5, np.abs(Z - .08) - .10), 'dred', k=.02); S.d = np.maximum(S.d, -Z); return S
def altar_zoo(h=.026):
    """autel zoomorphe trapu (masque sur chaque grand côté)."""
    S = SDF((-1.15, -.95, -.02), (1.15, .95, 1.15), h, 'cream'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X); B = np.abs(Y)
    S.add(rbox(X, Y, Z, (0, 0, .5), (.95, .66, .5), .14), 'cream'); S.add(ell(A, B, Z, (.42, .66, .68), (.16, .10, .15)), 'white', k=.02); S.paint((np.hypot(A - .42, Z - .68) < .06) & (B > .5), 'black'); S.add(np.maximum(np.abs(np.hypot(A - .42, Z - .68) - .20) - .035, np.abs(B - .66) - .07), 'ochre', k=.02)
    S.add(caps(X, B, Z, (0, .60, .72), (0, .82, .42), .14, .10), 'red', k=.04); S.add(rbox(X, B, Z, (0, .66, .20), (.62, .07, .06), .03), 'dred', k=.02)
    for i in range(4): S.add(rbox(A, B, Z, (.08 + i * .15, .70, .28), (.05, .05, .09), .02), 'cream', k=.01)
    S.add(tube(A, Y, Z, [(.97, u, w) for u, w in spiral(0, .5, .02, .30, 1.4, 0, 1, 18)], .07), 'bg', k=.03); return S
def witz(h=.03):
    """masque de montagne empilable (1,9 x 1,35 m), long nez recourbé, yeux, ornements d'oreilles."""
    S = SDF((-1.15, -1.5, -.06), (1.15, .25, 1.42), h, 'cream'); X, Y, Z = S.X, S.Y, S.Z; A = np.abs(X)
    S.add(rbox(X, Y, Z, (0, .02, .68), (.72, .22, .66), .08), 'red'); S.add(rbox(A, Y, Z, (.36, -.22, .86), (.24, .10, .20), .06), 'cream', k=.02); S.add(ell(A, Y, Z, (.36, -.33, .84), (.13, .07, .13)), 'bg', k=.01); S.paint((np.hypot(A - .36, Z - .84) < .06) & (Y < -.3), 'black')
    S.add(rbox(A, Y, Z, (.36, -.25, 1.12), (.27, .12, .06), .03), 'ochre', k=.02)
    S.add(tube(X, Y, Z, [(0, -.20, .86), (0, -.55, .78), (0, -.90, .80), (0, -1.18, .98), (0, -1.22, 1.20), (0, -1.04, 1.28), (0, -.96, 1.14)], .17, .09), 'bg', k=.03)
    S.add(rbox(X, Y, Z, (0, -.20, .30), (.56, .10, .10), .04), 'dred', k=.02)
    for i in range(4): S.add(rbox(A, Y, Z, (.08 + i * .15, -.27, .20), (.05, .06, .13), .03), 'white', k=.01)
    S.add(tube(A, Y, Z, [(.50, -.24, .34), (.68, -.30, .22), (.70, -.26, .06), (.56, -.24, .04)], .07, .05), 'ochre', k=.02)
    S.add(np.maximum(np.hypot(A - .88, Z - .72) - .22, np.abs(Y + .02) - .16), 'bg', k=.02); S.add(np.maximum(np.hypot(A - .88, Z - .72) - .10, np.abs(Y + .06) - .20), 'cream', k=.01); S.add(tube(A, Y, Z, [(u, -.06, w) for u, w in spiral(.90, 1.12, .02, .14, 1.2, 4, 1, 14)], .055), 'ochre', k=.02); S.add(tube(A, Y, Z, [(u, -.06, w) for u, w in spiral(.90, .30, .02, .14, 1.2, 2, -1, 14)], .055), 'ochre', k=.02)
    return S
def ln(d, w): return 1 - sstep(w * .6, w, d)
def make(which):
    T = dict(r0=(lambda: ruler(0), 6000), r1=(lambda: ruler(1), 6000), r2=(lambda: ruler(2), 6000), seat=(seated, 2200), drum=(altar_drum, 520), rope=(altar_rope, 700), zoo=(altar_zoo, 1200), witz=(witz, 1100))
    return {k: sculpt(k, T[k][0](), T[k][1], ao=.6, bake_dist=.35) for k in which}
if __name__ == '__main__':
    reset(); F = make(['r0', 'r1', 'r2', 'seat', 'drum', 'rope', 'zoo', 'witz']); b = MB(); x = 0
    for k, r in F.items(): b.add_mesh(r[0], r[1], 'stucco', r[2], Matrix.Translation((x, 0, 0))); x += 1.9 if k[0] == 'r' else 2.3
    b.build('T', std_materials()); setup_view(sun=(40, 40)); shot(TMP + '/v_f1.jpg', (3, 1.9, 6.2), (3.2, 1.7, 0), 30); shot(TMP + '/v_f2.jpg', (11.5, 2, 6.5), (11.5, .8, 0), 26)
