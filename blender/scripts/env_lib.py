"""Outils communs des décors de Pitz : maillage paramétrique, SDF, matériaux, cuisson, export, rendu.
Repère de travail = Blender : X est, Y nord, Z haut (glTF : x, y=z, z=-y)."""
import bpy, numpy as np, math, os, sys, json, subprocess
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TMP = os.environ.get('ENV_TMP', '/tmp/pitz_env'); os.makedirs(TMP, exist_ok=True)
OUT = os.path.join(ROOT, 'assets/models/env'); REN = os.path.join(ROOT, 'blender/environment/renders')
os.makedirs(OUT, exist_ok=True); os.makedirs(REN, exist_ok=True)
COURT = json.load(open(os.path.join(ROOT, 'packages/game-core/config/court.json')))
STUC_TILE = 2.5

# ---------- couleurs (sRGB) ----------
PAL = dict(red='a03423', dred='74201a', cream='efe0be', ochre='d99a3a', black='2e2622', bg='35978c', dbg='1f6264', green='5c9150',
           pink='cf8068', white='f6eedb', blue='2f6fa3', yellow='e6b733', floor='e6d3ab', stone='b9b79c', orange='cf6a2b', bone='ead9b0', tuff='9aa58a',
           scarlet='c2281a', wood='9b744d', earth='a9825a', sand='cbb083', daub='c9a36e')
def lin(c):
    if isinstance(c, str):
        c = PAL.get(c, c); c = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        return np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c])
    return np.asarray(c, float)
def cmix(a, b, t): return lin(a) * (1 - t) + lin(b) * t

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------- matériaux ----------
def _img(n, data=False):
    p = f'{TMP}/{n}.png'; im = bpy.data.images.load(p, check_existing=True); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return im
def material(name, tex=None, nrm=None, orm=None, rough=.85, ao=None, vcol=True, alpha=False, nscale=1., nrep=1., col=None, double=False, orm_uv=True):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']; b.inputs['Metallic'].default_value = 0; b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = .5
    m.use_backface_culling = not double
    def tex_node(n, data, rep=1.):
        t = N.new('ShaderNodeTexImage'); t.image = _img(n, data)
        if rep != 1.:
            mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (rep[0], rep[1], 1) if hasattr(rep, '__len__') else (rep, rep, 1)
            uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'; L.new(uv.outputs[0], mp.inputs[0]); L.new(mp.outputs[0], t.inputs[0])
        else:
            uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'; L.new(uv.outputs[0], t.inputs[0])
        return t
    src = None
    if tex:
        t = tex_node(tex, False); src = t.outputs[0]
        if alpha:
            mt = N.new('ShaderNodeMath'); mt.operation = 'GREATER_THAN'; mt.inputs[1].default_value = .5; L.new(t.outputs[1], mt.inputs[0]); L.new(mt.outputs[0], b.inputs['Alpha'])
    if vcol:
        a = N.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
        if src:
            mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
            L.new(src, mx.inputs[6]); L.new(a.outputs[0], mx.inputs[7]); src = mx.outputs[2]
        else: src = a.outputs[0]
    if src: L.new(src, b.inputs['Base Color'])
    elif col: b.inputs['Base Color'].default_value = (*lin(col), 1)
    if orm:
        t = tex_node(orm, True); s = N.new('ShaderNodeSeparateColor'); L.new(t.outputs[0], s.inputs[0]); L.new(s.outputs[1], b.inputs['Roughness'])
    if nrm:
        t = tex_node(nrm, True, nrep); nm = N.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nscale; nm.uv_map = 'UVMap'
        L.new(t.outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal'])
    if ao: wire_ao(m, ao)
    return m
def wire_ao(m, img, uvname='AO'):
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g.nodes.new('NodeGroupInput')
    N = m.node_tree.nodes; L = m.node_tree.links; n = N.new('ShaderNodeGroup'); n.node_tree = g
    t = N.new('ShaderNodeTexImage'); t.image = img; img.colorspace_settings.name = 'Non-Color'
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = uvname; s = N.new('ShaderNodeSeparateColor')
    L.new(uv.outputs[0], t.inputs[0]); L.new(t.outputs[0], s.inputs[0]); L.new(s.outputs[0], n.inputs[0])

def std_materials():
    M = {}
    M['stucco'] = material('MAT_stucco', 'stucco_col', 'stucco_nrm', 'stucco_orm', nscale=.8)
    M['trim'] = material('MAT_trim', 'trim_col', 'trim_nrm', 'trim_orm', nscale=1.)
    M['trim3'] = material('MAT_trim3', 'trim_col', 'trim_nrm', 'trim_orm', nscale=.5)
    M['wood'] = material('MAT_wood', 'wood_col', 'wood_nrm', None, rough=.85); M['cloth'] = material('MAT_cloth', 'cloth_col', 'cloth_nrm', None, rough=.9, double=True)
    return M

# ---------- constructeur ----------
class MB:
    """Accumule des faces ; chaque face porte matériau, couleur (par coin) et UV."""
    def __init__(s): s.V = []; s.F = []; s.fm = []; s.C = []; s.U = []; s.T = Matrix(); s.stack = []; s.smooth = []; s.N = {}; s.A = {}
    def push(s, M): s.stack.append(s.T); s.T = s.T @ M
    def pop(s): s.T = s.stack.pop()
    def at(s, x=0, y=0, z=0, yaw=0, sc=1): return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Scale(sc, 4)
    def face(s, pts, mat='stucco', col='cream', uv=None, tile=STUC_TILE, smooth=False):
        """pts dans l'ordre antihoraire vu de l'extérieur. col : une couleur ou une par coin."""
        P = [s.T @ Vector(p) for p in pts]; i0 = len(s.V); s.V += [tuple(p) for p in P]; s.F.append(tuple(range(i0, i0 + len(P)))); s.fm.append(mat); s.smooth.append(smooth)
        if isinstance(col, (list, tuple)) and not isinstance(col, str) and len(col) == len(P) and np.ndim(col[0]) == 1: s.C += [lin(c) for c in col]
        elif isinstance(col, list): s.C += [lin(c) for c in col]
        else: s.C += [lin(col)] * len(P)
        if uv is None:
            n = Vector((0, 0, 0))
            for a in range(1, len(P) - 1): n += (P[a] - P[0]).cross(P[a + 1] - P[0])
            n = n.normalized() if n.length > 1e-12 else Vector((0, 0, 1))
            if abs(n.z) > .9: ax, ay = Vector((1, 0, 0)), Vector((0, 1, 0))
            else: ax = Vector((-n.y, n.x, 0)).normalized(); ay = n.cross(ax)
            uv = [(p.dot(ax) / tile, p.dot(ay) / tile) for p in P]
        s.U += list(uv)
    def grid(s, P, mat='stucco', col='cream', uv=None, wear=0., tile=STUC_TILE, fn=None, flip=False):
        """nappe à sommets partagés (ombrage lisse) : P[i][j], i vers la droite, j vers le haut, vue de l'extérieur. wear : usure 0..1 (scalaire ou f(i, j))."""
        nu, nv = len(P), len(P[0]); i0 = len(s.V); Q = [[s.T @ Vector(p) for p in r] for r in P]; s.V += [tuple(p) for r in Q for p in r]; base = lin(col)
        du = [0.]; dv = [0.]
        for i in range(1, nu): du.append(du[-1] + (Q[i][nv // 2] - Q[i - 1][nv // 2]).length)
        for j in range(1, nv): dv.append(dv[-1] + (Q[nu // 2][j] - Q[nu // 2][j - 1]).length)
        o = Q[0][0]; e = (Q[-1][0] - o).normalized() if (Q[-1][0] - o).length else Vector((1, 0, 0)); u0 = o.dot(e); v0 = o.z if dv[-1] and abs(Q[0][-1].z - o.z) > .3 * dv[-1] else o.dot(Vector((-e.y, e.x, 0)))
        C = [[fn(q, base) if fn else base for q in r] for r in Q]
        for i in range(nu - 1):
            for j in range(nv - 1):
                k = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; k = k[::-1] if flip else k; s.F.append(tuple(i0 + a * nv + c for a, c in k)); s.fm.append(mat); s.smooth.append(True)
                for a, c in k:
                    w = wear(a, c) if callable(wear) else wear
                    if w: s.A[len(s.C)] = w
                    s.C.append(C[a][c]); s.U.append(uv(a, c) if uv else ((u0 + du[a]) / tile, (v0 + dv[c]) / tile))
    def sweep(s, a, b, groups, up=(0, 0, 1), seg=.12, chip=.012, mat='stucco', seed=0., wob=.002, fn=None):
        """moulure tirée de a (gauche) vers b (droite), vue de l'extérieur. groups = [(couleur, usure, [(saillie, hauteur[, ébréchure 0..1])...])...] de bas en haut ;
        chaque groupe est lisse, les groupes sont séparés par une arête vive. Les points ébréchés reculent par éclats."""
        from mathutils import noise as N_
        a, b, up = Vector(a), Vector(b), Vector(up).normalized(); L = (b - a).length; d = (b - a) / L; out = d.cross(up).normalized(); n = max(1, round(L / seg)); F_ = lambda q, f: N_.noise(q * f)
        last = None
        for col, wr, pts in groups:
            P, K = [], []; first = pts[0]; pts = ([last] if last and math.dist(last[:2], first[:2]) > 1e-4 else []) + list(pts); last = pts[-1]
            for i in range(n + 1):
                q = a + d * (L * i / n); w = s.T @ q; r, kr = [], []
                for p in pts:
                    o, h = p[0], p[1]; c = p[2] if len(p) > 2 else 0.; z = w + up * h + Vector((seed, 0, 0)); g = 0.
                    if c: g = max(0., F_(z, 2.1) * .6 + F_(z, 7.) * .5 + F_(z, 19.) * .35 - .16) * c
                    r.append(q + up * (h + F_(z, 1.3) * wob - g * chip * 2.2) + out * (o + F_(z + Vector((3, 7, 1)), .9) * wob - g * chip * 3.2)); kr.append(min(1., wr + g * 2.6 + .25 * c))
                P.append(r); K.append(kr)
            s.grid(P, mat, col, wear=lambda i, j, K=K: K[i][j], fn=fn)
    def strip3(s, a, b, h, row, depth=.03, up=(0, 0, 1), off=0, base=0., col='ffffff', tris=620):
        """bande d'ornement en vrai relief (planche trim) : depth = saillie en mètres pour 24 px de hauteur."""
        a, b, up = Vector(a), Vector(b), Vector(up).normalized(); L = (b - a).length; d = (b - a) / L; out = d.cross(up).normalized(); n = max(1, round(L / h)); two = n > 1 and n % 2 == 0 and row not in (6, 7); m = n // 2 if two else n; w = L / m; c = lin(col)
        for i in range(m):
            k = (i * 2 + off) % 8 if two else (i + off) % 8; V, F, U = relief(row, k, 2 if two else 1, tris * (2 if two else 1)); o = a + d * (w * i); i0 = len(s.V); s.V += [tuple(s.T @ (o + d * (w * p[0]) + up * (h * p[1]) + out * (base + depth * p[2]))) for p in V]
            for f in F: s.F.append(tuple(i0 + q for q in f)); s.fm.append('trim3'); s.smooth.append(True); s.C += [c] * len(f); s.U += [U[q] for q in f]
    def masonry(s, a, b, h, col='efe0be', course=.27, wide=.50, depth=.016, seed=1, holes=(), out0=0., wear=.07, joint='c4ab7e', keep=None):
        """parement de blocs taillés vus sous leur lait de chaux : joints creux, arêtes adoucies, blocs plus ou moins saillants. a -> b en bas, vu de l'extérieur ; holes = [(u0, u1, v0, v1)] en mètres."""
        a, b = Vector(a), Vector(b); L = (b - a).length; d = (b - a) / L; up = Vector((0, 0, 1)); out = d.cross(up).normalized(); r = np.random.default_rng(seed); m = max(1, round(h / course)); e = .010; vs = np.cumsum(np.r_[0, r.uniform(.78, 1.22, m)]); vs = vs / vs[-1] * h; base = lin(col); g = lambda u, v, o: a + d * u + up * v + out * (out0 + o)
        for j in range(m):
            us = [0.]; u = wide * (.5 if j % 2 else 1.) * r.uniform(.8, 1.15)
            while u < L - wide * .45: us.append(u); u += wide * r.uniform(.55, 1.45)
            us.append(L)
            for u0, u1 in zip(us[:-1], us[1:]):
                v0, v1 = vs[j], vs[j + 1]
                if keep and not keep(u0, u1, v0, v1): continue
                if any(u0 >= q[0] and u1 <= q[1] and v0 >= q[2] and v1 <= q[3] for q in holes): continue
                o = depth * r.uniform(.25, 1.); t = r.uniform(-1, 1); c = base * (1 + .10 * t) * np.array([1, 1 - .02 * r.random(), 1 - .07 * r.random()]); w = wear + .16 * r.random() ** 3; jc = lin(joint); tl = r.uniform(-.003, .003, 4)
                O_ = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]; I_ = [(u0 + e, v0 + e), (u1 - e, v0 + e), (u1 - e, v1 - e), (u0 + e, v1 - e)]; Q = [g(*q, -.004) for q in O_]; R = [g(*q, o + tl[k]) for k, q in enumerate(I_)]; i0 = len(s.C); s.face(R, 'stucco', c)
                for k in range(4): s.A[i0 + k] = w
                for k in range(4):
                    n_ = (k + 1) % 4; i0 = len(s.C); s.face([Q[k], Q[n_], R[n_], R[k]], 'stucco', [jc, jc, c, c])
                    s.A[i0 + 2] = s.A[i0 + 3] = min(1, w + .28)
    def plastered(s, a, b, h, col='efe0be', seed=1, chips=10, thick=.014, tile=.58, fine=.038, fn=None, course=.225, wide=.42, low=.6, mat='stucco', plain=1):
        """mur de pierre enduit : nappe de stuc continue, trouée de rares éclats au bord cassé, au fond desquels se voit l'appareil. a -> b en bas, vu de l'extérieur. Seules les dalles touchées par un éclat sont fines ; low : part des éclats groupés en bas."""
        from mathutils import noise as N_
        a, b = Vector(a), Vector(b); L = (b - a).length; d = (b - a) / L; up = Vector((0, 0, 1)); out = d.cross(up).normalized(); r = np.random.default_rng(seed); nu, nv = max(1, round(L / tile)), max(1, round(h / tile)); tu, tv = L / nu, h / nv
        K = [(r.uniform(.2, L - .2), h * (r.random() ** 2.2 * .8 if r.random() < low else r.uniform(.15, .95)), .09 + .26 * r.random() ** 2.2, r.uniform(.45, .9)) for _ in range(chips)]
        def hole(u, v): return min((math.hypot(u - q[0], (v - q[1]) / q[3]) - q[2] for q in K), default=9.) + .10 * N_.fractal(Vector((u * 5.5, v * 5.5, seed * 3.1)), 1., 2., 2)
        k = max(2, round(tile / fine)); dirty = set()
        for i in range(nu):
            for j in range(nv):
                H = [[hole((i + x / k) * tu, (j + y / k) * tv) for y in range(k + 1)] for x in range(k + 1)]; lo = min(min(q) for q in H); g = lambda u, v, o: tuple(a + d * u + up * v + out * o)
                if lo > .035: s.grid([[g((i + x / plain) * tu, (j + y / plain) * tv, thick) for y in range(plain + 1)] for x in range(plain + 1)], mat, col, fn=fn, wear=.03); continue
                if lo < 0: dirty.add((i, j))
                M_ = [[((i + x / k) * tu, (j + y / k) * tv) for y in range(k + 1)] for x in range(k + 1)]
                for x in range(1, k):                                                     # sommets proches du bord ramenés sur lui : cassure nette, sans escalier
                    for y in range(1, k):
                        h0 = H[x][y]
                        if abs(h0) < tu / k * .75:
                            u_, v_ = M_[x][y]; gx, gy = (hole(u_ + .01, v_) - h0) / .01, (hole(u_, v_ + .01) - h0) / .01; q2 = max(.4, gx * gx + gy * gy); m_ = tu / k * .45; t_ = h0 - math.copysign(.007, h0)
                            M_[x][y] = (u_ - max(-m_, min(m_, gx * t_ / q2)), v_ - max(-m_, min(m_, gy * t_ / q2))); H[x][y] = hole(*M_[x][y])
                P = [[g(*M_[x][y], thick * min(1, max(0, H[x][y] / .012 + .5)) - (.012 if H[x][y] < -.006 else 0) + (.003 * math.exp(-H[x][y] / .03) if 0 < H[x][y] < .1 and 0 < x < k and 0 < y < k else 0)) for y in range(k + 1)] for x in range(k + 1)]
                s.grid(P, mat, col, fn=fn, wear=lambda x, y: float(np.clip(1 - H[x][y] / .045, .03, 1)) if H[x][y] < .045 else .03)
        if dirty: s.masonry(a, b, h, 'cdb88e', course=course, wide=wide, depth=.006, seed=seed, wear=.12, joint='8f7850', keep=lambda u0, u1, v0, v1: any(u0 < (i + 1) * tu and u1 > i * tu and v0 < (j + 1) * tv and v1 > j * tv for i, j in dirty))
    def wavy(s, a, b, h, col='red', amp=.006, step=.4, fn=None, wear=.04, mat='stucco'):
        """mur enduit à la main : nappe à peine ondulée, bords tenus."""
        a, b = Vector(a), Vector(b); L = (b - a).length; d = (b - a) / L; up = Vector((0, 0, 1)); out = d.cross(up).normalized(); from mathutils import noise as N_; n, m = max(1, round(L / step)), max(1, round(h / step))
        s.grid([[tuple(a + d * (L * i / n) + up * (h * j / m) + out * (0 if i in (0, n) or j in (0, m) else amp * N_.fractal(s.T @ (a + d * (L * i / n) + up * (h * j / m)) * 1.1, 1., 2., 3))) for j in range(m + 1)] for i in range(n + 1)], mat, col, fn=fn, wear=wear)
    def cloth(s, P, segs, nu=12, soft=None, reps=1., both=False):
        """étoffe : P(u, t) -> point (u 0..1 en largeur, t 0..1 de haut en bas) ; segs = [(t0, t1, bande, v haut, v bas, teinte, mailles)]. soft(u, t) 0 tenu, 1 libre : lu par le vent."""
        for t0, t1, row, va, vb, tint, nv in segs:
            G = [[tuple(P(i / nu, t1 + (t0 - t1) * j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
            s.grid(G, 'cloth', tint, uv=lambda i, j: (reps * i / nu, (row + vb + (va - vb) * j / nv) / 8), wear=(lambda i, j: soft(i / nu, t1 + (t0 - t1) * j / nv)) if soft else 0.)
    def stairs2(s, w, n, rise, tread, col='e4cd9f', rcol='red', ncol='efe0be', seg=.3, bev=.03, chip=.02, wear=.10, base=0., side=True, scol='red', worn=.012, first=0):
        """escalier à nez arrondis, ébréchés et creusés par les pas ; même repère que stairs."""
        for i in range(first, n):
            y, z = i * tread, i * rise; x0, x1 = -w / 2, w / 2; T_ = lambda q, c: c
            s.sweep((x0, y, z), (x1, y, z), [(rcol, wear, [(.0, .0), (.004, rise * .5), (.0, rise - bev, .5)]), (ncol, wear + .16, [(.0, rise - bev, .5), (-bev * .10, rise - bev * .35, 1.), (-bev * .45, rise - bev * .06, 1.), (-bev * 1.1, rise)])], seg=seg, chip=chip, seed=i * 3.7)
            k = max(2, round(w / max(seg, .5))); s.grid([[(x0 + w * a / k, y + bev * 1.1 + (tread - bev * 1.1) * c, z + rise - worn * math.sin(math.pi * c) * (.4 + .6 * math.sin(math.pi * a / k))) for c in (0, .5, 1)] for a in range(k + 1)], 'stucco', col, wear=lambda a, c: wear + (.14 if c == 0 else 0))
            if side:
                for sx in (-1, 1): q = [(sx * w / 2, y, -base), (sx * w / 2, y + tread, -base), (sx * w / 2, y + tread, z + rise), (sx * w / 2, y, z + rise)]; s.face(q if sx > 0 else q[::-1], 'stucco', scol)
    def quad(s, a, b, c, d, mat='stucco', col='cream', nu=1, nv=1, fn=None, uv=None):
        """quad subdivisé nu (a->b) x nv (a->d) ; fn(p, couleur) -> couleur par sommet."""
        a, b, c, d = map(Vector, (a, b, c, d)); base = lin(col)
        g = lambda u, v: (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
        gu = (lambda u, v: tuple((np.array(uv[0]) * (1 - u) + np.array(uv[1]) * u) * (1 - v) + (np.array(uv[3]) * (1 - u) + np.array(uv[2]) * u) * v)) if uv else None
        for i in range(nu):
            for j in range(nv):
                q = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]; P = [g(*t) for t in q]
                s.face(P, mat, [fn(s.T @ p, base) for p in P] if fn else col, [gu(*t) for t in q] if gu else None)
    def strip(s, a, b, h, row, up=(0, 0, 1), col='ffffff', off=0., flip=False, seg=0):
        """bande d'ornement : a->b en bas, vue de l'extérieur (a à gauche), hauteur h, bande `row` de la planche."""
        a, b, up = Vector(a), Vector(b), Vector(up).normalized(); L = (b - a).length
        e = .004; v0, v1 = row / 8 + e, (row + 1) / 8 - e
        if flip: v0, v1 = v1, v0
        n = max(1, round(L / h)); k = n / 8 if L / h > 1.5 else L / h / 8                       # nombre entier de cellules
        ns = max(1, int(seg and math.ceil(L / seg)))
        for i in range(ns):
            t0, t1 = i / ns, (i + 1) / ns; p, q = a.lerp(b, t0), a.lerp(b, t1)
            s.face([p, q, q + up * h, p + up * h], 'trim', col, [(off + k * t0, v0), (off + k * t1, v0), (off + k * t1, v1), (off + k * t0, v1)])
    def box(s, x0, x1, y0, y1, z0, z1, col='cream', mat='stucco', ch=.025, taper=0., bottom=False, top=True, sides='wens', tcol=None, tile=STUC_TILE, seg=0):
        """boîte chanfreinée ; taper = retrait en haut (fruit du mur)."""
        t = taper; h = z1 - z0; k = lambda z: t * (z - z0) / h if h else 0
        def ring(z, i): d = k(z) + i; return [(x0 + d, y0 + d, z), (x1 - d, y0 + d, z), (x1 - d, y1 - d, z), (x0 + d, y1 - d, z)]
        A = ring(z0, 0); B = ring(z1 - ch, 0) if ch else ring(z1, 0); Ctop = ring(z1, ch) if ch else B; tc = tcol or col
        c = ch * .8
        nm = {'s': (0, 1), 'e': (1, 2), 'n': (2, 3), 'w': (3, 0)}
        for sd in sides:
            i, j = nm[sd]; ln = (Vector(A[i]) - Vector(A[j])).length; n = max(1, math.ceil(ln / seg)) if seg else 1; m = max(1, math.ceil(h / seg)) if seg else 1
            if n * m > 1:
                s.quad(A[i], A[j], B[j], B[i], mat, col, n, m)
            else: s.face([A[i], A[j], B[j], B[i]], mat, col, tile=tile)
            if ch: s.face([B[i], B[j], Ctop[j], Ctop[i]], mat, cmix(col, 'white', .12), tile=tile)
        if top:
            if seg: s.quad(*Ctop, mat, tc, max(1, math.ceil((x1 - x0) / seg)), max(1, math.ceil((y1 - y0) / seg)))
            else: s.face(Ctop, mat, tc, tile=tile)
        if bottom: s.face(A[::-1], mat, col, tile=tile)
    def stairs(s, w, n, rise, tread, col='cream', rcol='red', mat='stucco', row=None, side=True, scol=None, nose=.02, base=0., seg=0):
        """escalier local : monte vers +Y depuis y=0, z=0, centré en x."""
        for i in range(n):
            y, z = i * tread, i * rise; a, b = (-w / 2, y, z), (w / 2, y, z)
            if row is not None:
                r = row[i % len(row)] if hasattr(row, '__len__') else row
                s.strip(a, b, rise - nose, r, off=(i * 3 % 8) / 8, seg=seg)
            else: s.quad(a, b, (w / 2, y, z + rise - nose), (-w / 2, y, z + rise - nose), mat, rcol, max(1, math.ceil(w / seg)) if seg else 1)
            s.quad((-w / 2, y, z + rise - nose), (w / 2, y, z + rise - nose), (w / 2, y + nose, z + rise), (-w / 2, y + nose, z + rise), mat, cmix(col, 'white', .2), max(1, math.ceil(w / seg)) if seg else 1)
            yb = y + tread if i < n - 1 else y + tread
            s.quad((-w / 2, y + nose, z + rise), (w / 2, y + nose, z + rise), (w / 2, yb, z + rise), (-w / 2, yb, z + rise), mat, col, max(1, math.ceil(w / seg)) if seg else 1)
            if side:
                for sx in (-1, 1):
                    q = [(sx * w / 2, y, -base), (sx * w / 2, yb, -base), (sx * w / 2, yb, z + rise), (sx * w / 2, y, z + rise)]
                    s.face(q if sx > 0 else q[::-1], mat, scol or col)
    def add_mesh(s, V, F, mat, C, M=None, U=None, smooth=True, tile=STUC_TILE):
        """maillage triangulé (numpy) avec couleur par sommet, UV cubiques par défaut."""
        T = s.T @ M if M else s.T; R = np.array(T); V2 = V @ R[:3, :3].T + R[:3, 3]; i0 = len(s.V); s.V += [tuple(v) for v in V2]
        C = np.asarray(C)
        for f in F:
            s.F.append(tuple(int(i) + i0 for i in f)); s.fm.append(mat); s.smooth.append(smooth)
            p = V2[list(f)]; n = np.abs(np.cross(p[1] - p[0], p[2] - p[0])); ax = (1, 2) if n[0] >= max(n[1], n[2]) else ((0, 2) if n[1] >= n[2] else (0, 1))
            for i in f: s.C.append(C[i] if C.ndim == 2 else C); s.U.append((V2[i][ax[0]] / tile, V2[i][ax[1]] / tile) if U is None else tuple(U[i]))
    def build(s, name, mats, weather=0.):
        if weather:                                                                  # patine : usure claire, poussière basse, variations douces
            from mathutils import noise as N_; i = 0; cache = {}; dust = lin('d8b27e')
            for f, m in zip(s.F, s.fm):
                for v in f:
                    if m == 'stucco':
                        p = s.V[v]; k = (round(p[0], 2), round(p[1], 2), round(p[2], 2)); r = cache.get(k)
                        if r is None: q = Vector(p); r = cache[k] = (.5 + .5 * N_.fractal(q * .45, 1., 2., 3), .5 + .5 * N_.fractal(q * 2.1 + Vector((7, 3, 1)), 1., 2., 3))
                        c = s.C[i] * (1 + weather * (r[0] - .5) * .5); s.C[i] = cmix(c, dust, min(.6, weather * max(0, r[0] * .5 + r[1] * .6 - .55) * 1.2))
                    i += 1
        me = bpy.data.meshes.new(name); me.from_pydata(s.V, [], s.F); names = list(dict.fromkeys(s.fm))
        for n in names: me.materials.append(mats[n])
        me.polygons.foreach_set('material_index', [names.index(n) for n in s.fm]); me.polygons.foreach_set('use_smooth', s.smooth)
        uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.array(s.U, np.float32).ravel())
        ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); C = np.ones((len(s.C), 4), np.float32); C[:, :3] = np.clip(np.array(s.C), 0, 1)
        for k, w in s.A.items(): C[k, 3] = 1 - min(1, w)
        ca.data.foreach_set('color', C.ravel())
        if s.N:                                                                       # normales sphériques du feuillage
            L = np.zeros((len(s.C), 3), np.float32)
            for k, n in s.N.items(): L[k] = n
            me.normals_split_custom_set([tuple(v) for v in L])
        else: me.validate()
        me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
_REL = {}
def relief(row, cell, span, target):
    """module de relief tiré du champ trim_h : (V en unités de cellule + hauteur/24, F, UV), bords conservés pour s'enchaîner."""
    key = (row, cell % 8, span, target)
    if key in _REL: return _REL[key]
    H = np.load(f'{TMP}/trim_h.npy').astype(np.float32); R = 256; y0 = (7 - row) * R; A = H[y0:y0 + R, :][::-1]; n = 56; e = 1; V, U = [], []
    for i in range(n * span + 1):
        for j in range(n + 1): u, v = i / n, j / n; px = int(cell % 8 * R + min(max(u * R, e), span * R - 1 - e)) % 2048; py = int(min(max(v * R, 3), R - 4)); V.append((u / span, v, float(A[max(0, py - 1):py + 2, max(0, px - 1):px + 2].mean()) / 24)); U.append(((cell % 8 + u) / 8, (row + .016 + v * .968) / 8))
    F = [(i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1) for i in range(n * span) for j in range(n)]
    me = bpy.data.meshes.new('rel'); me.from_pydata([(v[0] * span, v[1], v[2] * .16) for v in V], [], F); uv = me.uv_layers.new(name='UVMap'); li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); uv.data.foreach_set('uv', np.array(U, np.float32)[li].ravel())
    o = bpy.data.objects.new('rel', me); bpy.context.scene.collection.objects.link(o); g = o.vertex_groups.new(name='in'); inner = [i for i, v in enumerate(V) if 1e-4 < v[0] < 1 - 1e-4 and 1e-4 < v[1] < 1 - 1e-4]; g.add(inner, 1., 'REPLACE')
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = target / (2 * len(F)); m.use_collapse_triangulate = True; m.vertex_group = 'in'; m.vertex_group_factor = 4.; select(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.view_layer.objects.active; me = o.data
    V2 = [(v.co.x / span, v.co.y, v.co.z / .16) for v in me.vertices]; F2 = [tuple(p.vertices) for p in me.polygons]; U2 = [((cell % 8 + v[0] * span) / 8, (row + .016 + v[1] * .968) / 8) for v in V2]; bpy.data.objects.remove(o); _REL[key] = (V2, F2, U2); return _REL[key]
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def select(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
def col_array(o, name='Color'):
    a = o.data.color_attributes[name]; C = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', C); return C.reshape(-1, 4)
def set_col(o, C, name='Color'): o.data.color_attributes[name].data.foreach_set('color', np.asarray(C, np.float32).ravel())

# ---------- Cycles ----------
def cycles(samples=32):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type = 'METAL'; p.get_devices()
        for d in p.devices: d.use = d.type == 'METAL'
        sc.cycles.device = 'GPU'
    except Exception as e: print('CPU', e)
    sc.cycles.samples = samples; sc.cycles.use_denoising = True; return sc
def bake_ao_vertex(o, dist=3., samples=48, strength=.75, floor=.0, occluders=()):
    """occlusion cuite puis multipliée dans la couleur de sommet."""
    sc = cycles(samples); w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.light_settings.distance = dist
    a = o.data.color_attributes.new('AOv', 'FLOAT_COLOR', 'CORNER'); o.data.color_attributes.active_color = a; o.data.color_attributes.render_color_index = list(o.data.color_attributes).index(a)
    select(o); sc.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='AO')
    A = col_array(o, 'AOv')[:, 0]; C = col_array(o); f = 1 - strength * (1 - np.clip(A, floor, 1)); C[:, :3] *= f[:, None]
    # ombre chaude : l'occlusion tire vers le brun
    C[:, 2] *= .55 + .45 * f; C[:, 1] *= .72 + .28 * f; set_col(o, C)
    o.data.color_attributes.remove(o.data.color_attributes['AOv']); o.data.color_attributes.active_color = o.data.color_attributes['Color']; o.data.color_attributes.render_color_index = 0
def bake_ao_texture(obs, size=2048, dist=3., samples=64, name='ao', margin=.0015):
    """atlas d'occlusion partagé sur le 2e jeu d'UV (TEXCOORD_1)."""
    sc = cycles(samples); w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.light_settings.distance = dist
    for o in obs: o.data.uv_layers.new(name='AO'); o.data.uv_layers.active = o.data.uv_layers['AO']
    select(*obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0., correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new(name, size, size); img.colorspace_settings.name = 'Non-Color'; img.generated_color = (1, 1, 1, 1)
    mats = {m for o in obs for m in o.data.materials}; tn = []
    for m in mats: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n; tn.append((m, n))
    sc.render.bake.target = 'IMAGE_TEXTURES'; sc.render.bake.margin = 4; sc.render.bake.use_clear = True; bpy.ops.object.bake(type='AO')
    for m, n in tn: m.node_tree.nodes.remove(n)
    P = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(P); P = P.reshape(size, size, 4)
    a = P[..., 0]; k = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5; P[..., :3] = k[..., None]
    img.pixels.foreach_set(P.ravel()); img.filepath_raw = f'{TMP}/{name}.png'; img.file_format = 'PNG'; img.save()
    for o in obs: o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True
    for m in mats: wire_ao(m, img)
    return img

# ---------- export ----------
def export(name, obs=None, tex='1024', quality=78, instance=False, sizes=None, pos=14, cbits=12):
    raw = f'{TMP}/{name}_raw.glb'
    if obs: select(*obs)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=bool(obs), export_apply=False, export_yup=True, export_texcoords=True, export_normals=True,
        export_tangents=False, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_image_format='AUTO', export_cameras=False, export_lights=False, export_extras=False)
    dst = f'{OUT}/{name}.glb'
    sh = f'source ~/.nvm/nvm.sh >/dev/null; cd "{ROOT}"; nvm use >/dev/null; node blender/scripts/env_pack.mjs "{raw}" "{dst}" {quality} {int(instance)} {pos} {cbits}'
    r = subprocess.run(['zsh', '-c', sh], capture_output=True, text=True); print(r.stdout[-3000:], r.stderr[-2000:]); assert r.returncode == 0
    os.remove(raw)

# ---------- SDF -> maillage ----------
class SDF:
    """Champ de distance sur grille, chaque primitive porte sa couleur."""
    def __init__(s, lo, hi, h, col='cream'):
        s.lo = np.array(lo, float); s.h = h; s.n = np.ceil((np.array(hi) - s.lo) / h).astype(int) + 1
        ax = [np.float32(s.lo[i] + np.arange(s.n[i]) * h) for i in range(3)]; s.X, s.Y, s.Z = np.meshgrid(*ax, indexing='ij', copy=True)
        s.d = np.full(s.n, 9., np.float32); s.c = np.empty((*s.n, 3), np.float32); s.c[:] = lin(col)
    def add(s, d, col=None, k=.0, dc=0.):
        d = np.asarray(d, np.float32)
        if col is not None: m = d + dc < s.d; s.c[m] = lin(col)
        if k: h = np.clip(.5 + .5 * (s.d - d) / k, 0, 1); s.d = s.d * (1 - h) + d * h - k * h * (1 - h)
        else: s.d = np.minimum(s.d, d)
        return s
    def cut(s, d, col=None, k=.0, band=.012):
        d = np.asarray(d, np.float32)
        if col is not None: s.c[(d < band) ] = lin(col)
        if k: h = np.clip(.5 - .5 * (s.d + d) / k, 0, 1); s.d = s.d * (1 - h) - d * h + k * h * (1 - h)
        else: s.d = np.maximum(s.d, -d)
        return s
    def paint(s, mask, col, a=1.): s.c[mask] = s.c[mask] * (1 - a) + lin(col) * a; return s
    def emboss(s, mask, h): s.d = s.d - np.float32(mask * h); return s          # mask 0..1, h>0 gonfle
    def mesh(s): return surface_nets(s.d, s.lo, s.h, s.c)
def ell(X, Y, Z, c, r):
    k0 = np.sqrt(((X - c[0]) / r[0]) ** 2 + ((Y - c[1]) / r[1]) ** 2 + ((Z - c[2]) / r[2]) ** 2)
    k1 = np.sqrt(((X - c[0]) / r[0] ** 2) ** 2 + ((Y - c[1]) / r[1] ** 2) ** 2 + ((Z - c[2]) / r[2] ** 2) ** 2); return k0 * (k0 - 1) / (k1 + 1e-6)
def rbox(X, Y, Z, c, b, r=.02):
    q = [np.abs(A - c[i]) - b[i] + r for i, A in enumerate((X, Y, Z))]
    return np.sqrt(sum(np.maximum(a, 0) ** 2 for a in q)) + np.minimum(np.maximum.reduce(q), 0) - r
def caps(X, Y, Z, a, b, r0, r1=None):
    r1 = r0 if r1 is None else r1; a, b = np.array(a, float), np.array(b, float); v = b - a
    t = np.clip(((X - a[0]) * v[0] + (Y - a[1]) * v[1] + (Z - a[2]) * v[2]) / (v @ v + 1e-9), 0, 1)
    return np.sqrt((X - a[0] - t * v[0]) ** 2 + (Y - a[1] - t * v[1]) ** 2 + (Z - a[2] - t * v[2]) ** 2) - (r0 + (r1 - r0) * t)
def tube(X, Y, Z, pts, r0, r1=None):
    r1 = r0 if r1 is None else r1; n = len(pts) - 1; d = None
    for i in range(n):
        e = caps(X, Y, Z, pts[i], pts[i + 1], r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n); d = e if d is None else np.minimum(d, e)
    return d
def line2(U, V, pts):
    d = None
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        vx, vy = bx - ax, by - ay; t = np.clip(((U - ax) * vx + (V - ay) * vy) / (vx * vx + vy * vy + 1e-9), 0, 1); e = np.hypot(U - ax - t * vx, V - ay - t * vy); d = e if d is None else np.minimum(d, e)
    return d
def spiral(cx, cy, r0, r1, turns, a0=0, s=1, n=28):
    t = np.linspace(0, 1, n); r = r0 + (r1 - r0) * t; a = a0 + s * turns * 2 * np.pi * t; return list(zip(cx + r * np.cos(a), cy + r * np.sin(a)))
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def surface_nets(D, lo, h, C):
    s = D < 0; n = np.array(D.shape); idx = -np.ones(n - 1, np.int64)
    cnt = np.zeros(n - 1, np.int8)
    for o in np.ndindex(2, 2, 2): cnt += s[o[0]:n[0] - 1 + o[0], o[1]:n[1] - 1 + o[1], o[2]:n[2] - 1 + o[2]]
    act = (cnt > 0) & (cnt < 8); I = np.argwhere(act); idx[act] = np.arange(len(I)); acc = np.zeros((len(I), 3)); w = np.zeros(len(I))
    cor = list(np.ndindex(2, 2, 2))
    for a in cor:
        for ax in range(3):
            if a[ax]: continue
            b = list(a); b[ax] = 1; da = D[tuple((I + a).T)]; db = D[tuple((I + b).T)]; m = (da < 0) != (db < 0); t = np.where(m, da / np.where(m, da - db, 1), 0)
            p = np.tile(np.array(a, float), (len(I), 1)); p[:, ax] = t; acc[m] += p[m]; w += m
    V = (I + acc / w[:, None]) * h + lo; F = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3; sa = [slice(1, n[k] - 1) for k in range(3)]; sa[ax] = slice(0, n[ax] - 1); sb = list(sa); sb[ax] = slice(1, n[ax])
        A = s[tuple(sa)]; Bb = s[tuple(sb)]; off = np.array([1, 1, 1]); off[ax] = 0
        for flip, M in ((False, A & ~Bb), (True, ~A & Bb)):
            E = np.argwhere(M) + off
            if not len(E): continue
            du = np.zeros(3, int); du[u] = 1; dv = np.zeros(3, int); dv[v] = 1
            q = np.stack([idx[tuple((E - du - dv).T)], idx[tuple((E - dv).T)], idx[tuple(E.T)], idx[tuple((E - du).T)]], 1); F.append(q[:, ::-1] if flip else q)
    F = np.concatenate(F); g = np.round((V - lo) / h).astype(int); col = C[tuple(np.clip(g, 0, n - 1).T)]; return V, F, col
def mesh_obj(name, V, F, C, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist()); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    A = np.ones((len(V), 4), np.float32); A[:, :3] = C; ca.data.foreach_set('color', A.ravel()); me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons)); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def soften(o, it=2):
    me = o.data; E = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2); a = me.color_attributes['Color']; C = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', C); C = C.reshape(-1, 4)
    for _ in range(it):
        S_ = C.copy(); n = np.ones(len(C)); np.add.at(S_, E[:, 0], C[E[:, 1]]); np.add.at(S_, E[:, 1], C[E[:, 0]]); np.add.at(n, E[:, 0], 1); np.add.at(n, E[:, 1], 1); C = S_ / n[:, None]
    a.data.foreach_set('color', C.astype(np.float32).ravel())
KEEP_INVERT = True
def low_from(o, target, smooth_it=2, keep=None, factor=1.):
    """copie lissée et décimée jusqu'à `target` triangles -> (objet)."""
    l = o.copy(); l.data = o.data.copy(); l.name = o.name + '_low'; bpy.context.scene.collection.objects.link(l)
    if smooth_it: m = l.modifiers.new('s', 'SMOOTH'); m.iterations = smooth_it; m.factor = .5
    m = l.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, target / tris(o)); m.use_collapse_triangulate = True
    if keep is not None:                                                              # keep : poids 0..1 par sommet, 1 = détail à préserver
        g = l.vertex_groups.new(name='keep')
        for q in range(1, 11): ix = np.nonzero(np.round(np.clip(keep, 0, 1) * 10).astype(int) == q)[0]; g.add(ix.tolist(), q / 10, 'REPLACE') if len(ix) else None
        m.vertex_group = 'keep'; m.invert_vertex_group = KEEP_INVERT; m.vertex_group_factor = factor
    select(l); bpy.ops.object.convert(target='MESH'); return bpy.context.view_layer.objects.active
def arrays(o):
    """(V, F, C sommet) d'un objet triangulé à couleur POINT."""
    me = o.data; V = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); F = [tuple(p.vertices) for p in me.polygons]
    a = me.color_attributes['Color']; C = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', C); C = C.reshape(-1, 4)[:, :3]
    if a.domain == 'CORNER':
        li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); P = np.zeros((len(me.vertices), 3)); n = np.zeros(len(me.vertices)); np.add.at(P, li, C); np.add.at(n, li, 1); C = P / np.maximum(n, 1)[:, None]
    return V.reshape(-1, 3), F, C
def sculpt(name, sdf, target, ao=.35, smooth_it=1, bake_dist=.4):
    """SDF -> basse définition à couleurs et AO de sommet -> (V, F, C), réutilisable."""
    hi = mesh_obj(name, *sdf.mesh()); lo_ = low_from(hi, target, smooth_it)
    if ao: bake_vao_point(lo_, bake_dist, ao)
    r = arrays(lo_); print(name, 'haut', tris(hi), 'bas', len(r[1])); bpy.data.objects.remove(hi); bpy.data.objects.remove(lo_); return r
def bake_vao_point(o, dist, strength, rays=40):
    """AO de sommet par lancer de rayons (BVH)."""
    me = o.data; bv = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons]); g = (1 + 5 ** .5) / 2; D = []
    for i in range(rays): z = 1 - (i + .5) / rays; r = math.sqrt(1 - z * z); a = 2 * math.pi * i / g; D.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    a = me.color_attributes['Color']; A = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', A); A = A.reshape(-1, 4)
    for i, v in enumerate(me.vertices):
        q = v.normal.to_track_quat('Z', 'Y'); p = v.co + v.normal * .004; h = sum(d.z for d in D if bv.ray_cast(p, q @ d, dist)[0]); f = 1 - strength * min(1, h / (rays * .5)) 
        A[i, :3] *= f; A[i, 2] *= .7 + .3 * f
    a.data.foreach_set('color', A.ravel())

def bake_high_low(hi, lo_, size, name, ext=.02, ao_dist=.5, ao_mul=.55, rough=.72, margin=.004):
    """cuisson haute -> basse : couleur (avec AO légère), normale ; AO séparée sur le même jeu d'UV recopié en TEXCOORD_1."""
    sc = cycles(32); select(lo_); me = lo_.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin); bpy.ops.object.mode_set(mode='OBJECT')
    mh = bpy.data.materials.new('H'); mh.use_nodes = True; nt = mh.node_tree; e = nt.nodes.new('ShaderNodeEmission'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
    nt.links.new(a.outputs[0], e.inputs[0]); out = nt.nodes['Material Output']; bs = nt.nodes['Principled BSDF']; hi.data.materials.clear(); hi.data.materials.append(mh)
    ml = bpy.data.materials.new('L'); ml.use_nodes = True; me.materials.clear(); me.materials.append(ml); R = {}
    w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.light_settings.distance = ao_dist
    for k, ty in (('col', 'EMIT'), ('nrm', 'NORMAL'), ('ao', 'AO')):
        im = bpy.data.images.new(f'{name}_{k}', size, size, float_buffer=False); im.colorspace_settings.name = 'sRGB' if k == 'col' else 'Non-Color'
        t = ml.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; ml.node_tree.nodes.active = t
        nt.links.new((e if ty == 'EMIT' else bs).outputs[0], out.inputs[0]); hi.hide_render = False; select(hi, lo_); bpy.context.view_layer.objects.active = lo_
        sc.cycles.samples = 48 if ty == 'AO' else 4; sc.render.bake.target = 'IMAGE_TEXTURES'; sc.render.bake.margin = 8
        bpy.ops.object.bake(type=ty, use_selected_to_active=True, cage_extrusion=ext, max_ray_distance=ext * 2.5, margin=8, use_clear=True)
        P = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(P); R[k] = P.reshape(size, size, 4)[::-1, :, :3].copy()
    import env_tex as T
    ao = R['ao'][..., 0]; f = 1 - ao_mul * (1 - ao); n1 = T.noise(size, size, 2., 5, lo=4); n2 = T.noise(size, size, 1., 6, lo=60); worn = T.sm(.62, .74, .5 * n1 + .5 * n2)
    c = R['col'] * f[..., None] * np.stack([np.ones_like(f), .8 + .2 * f, .65 + .35 * f], -1); c = c * (.9 + (n1 - .5) * .25 + (n2 - .5) * .2)[..., None]; c = T.mix(c, T.CREAM * .9 * f[..., None], worn * .22)
    T.save_png(f'{TMP}/{name}_col.png', c); T.save_png(f'{TMP}/{name}_nrm.png', R['nrm']); T.save_png(f'{TMP}/{name}_orm.png', np.stack([ao, np.clip(rough + worn * .15 + (n2 - .5) * .15, 0, 1), 0 * ao], -1))
    m = material('MAT_' + name, name + '_col', name + '_nrm', None, vcol=False); me.materials.clear(); me.materials.append(m)
    g = m.node_tree; t = g.nodes.new('ShaderNodeTexImage'); t.image = _img(name + '_orm', True); s_ = g.nodes.new('ShaderNodeSeparateColor'); uv = g.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    g.links.new(uv.outputs[0], t.inputs[0]); g.links.new(t.outputs[0], s_.inputs[0]); g.links.new(s_.outputs[1], g.nodes['Principled BSDF'].inputs['Roughness'])
    wire_ao(m, t.image, 'UVMap'); gn = [n for n in g.nodes if n.type == 'GROUP'][0]; g.links.new(s_.outputs[0], gn.inputs[0])
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    return m

# ---------- rendu de contrôle ----------
def setup_view(sun=(35, 128), strength=4.2, sky=.9, res=(960, 540), samples=24, exposure=0.):
    sc = cycles(samples); sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = exposure
    w = bpy.data.worlds.new('Ciel'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.50, .68, .92, 1); bg.inputs[1].default_value = sky
    l = bpy.data.lights.new('Soleil', 'SUN'); l.energy = strength; l.color = (1, .87, .68); l.angle = .01; o = bpy.data.objects.new('Soleil', l); sc.collection.objects.link(o)
    o.rotation_euler = (math.radians(90 - sun[0]), 0, math.radians(sun[1])); return sc
def shot(path, eye, look, lens=24, fmt='JPEG', q=82):
    """eye/look en coordonnées JEU (x est, y haut, z sud)."""
    sc = bpy.context.scene; c = bpy.data.cameras.get('Cam') or bpy.data.cameras.new('Cam'); o = bpy.data.objects.get('Cam')
    if not o: o = bpy.data.objects.new('Cam', c); sc.collection.objects.link(o)
    g = lambda p: Vector((p[0], -p[2], p[1])); c.lens = lens; c.clip_end = 3000; o.location = g(eye); o.rotation_euler = (g(look) - g(eye)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = o
    sc.render.image_settings.file_format = fmt; sc.render.image_settings.quality = q; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
def load(name, vfix=True):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{OUT}/{name}.glb'); new = [o for o in bpy.data.objects if o not in before]
    for m in bpy.data.materials:                                               # couleur de sommet multipliée, comme Three.js
        if not m.use_nodes or m.get('vf'): continue
        us = [o for o in new if o.type == 'MESH' and m.name in o.data.materials]
        if not us or not us[0].data.color_attributes: continue
        m['vf'] = 1; nt = m.node_tree; b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if any(n.type in ('VERTEX_COLOR', 'ATTRIBUTE') for n in nt.nodes) or not b: continue
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = us[0].data.color_attributes[0].name; s = b.inputs['Base Color']
        if s.is_linked:
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; nt.links.new(s.links[0].from_socket, mx.inputs[6]); nt.links.new(a.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], s)
        else: nt.links.new(a.outputs[0], s)
    return new
def bake_maps(hi, lo_, size, name, ext=.02, ao_dist=.5, margin=.004, unwrap=None):
    """cuisson haute -> basse : couleur de sommet brute (`pos`, linéaire), normale, occlusion -> tableaux."""
    sc = cycles(32); select(lo_); me = lo_.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    if unwrap: unwrap(lo_)
    else: bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin); bpy.ops.object.mode_set(mode='OBJECT')
    mh = bpy.data.materials.new('H'); mh.use_nodes = True; nt = mh.node_tree; e = nt.nodes.new('ShaderNodeEmission'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'
    nt.links.new(a.outputs[0], e.inputs[0]); out = nt.nodes['Material Output']; bs = nt.nodes['Principled BSDF']; hi.data.materials.clear(); hi.data.materials.append(mh)
    ml = bpy.data.materials.new('L'); ml.use_nodes = True; me.materials.clear(); me.materials.append(ml); R = {}
    w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.light_settings.distance = ao_dist
    for k, ty in (('pos', 'EMIT'), ('nrm', 'NORMAL'), ('ao', 'AO')):
        im = bpy.data.images.new(f'{name}_{k}', size, size, float_buffer=k == 'pos'); im.colorspace_settings.name = 'Non-Color'
        t = ml.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im; ml.node_tree.nodes.active = t
        nt.links.new((e if ty == 'EMIT' else bs).outputs[0], out.inputs[0]); hi.hide_render = False; select(hi, lo_); bpy.context.view_layer.objects.active = lo_
        sc.cycles.samples = 48 if ty == 'AO' else 4; sc.render.bake.target = 'IMAGE_TEXTURES'; sc.render.bake.margin = 8
        bpy.ops.object.bake(type=ty, use_selected_to_active=True, cage_extrusion=ext, max_ray_distance=ext * 2.5, margin=8, use_clear=True)
        P = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(P); R[k] = P.reshape(size, size, 4)[::-1, :, :3].copy()
    return R
def head_material(lo_, name):
    me = lo_.data
    m = material('MAT_' + name, name + '_col', name + '_nrm', None, vcol=False); me.materials.clear(); me.materials.append(m)
    g = m.node_tree; t = g.nodes.new('ShaderNodeTexImage'); t.image = _img(name + '_orm', True); s_ = g.nodes.new('ShaderNodeSeparateColor'); uv = g.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    g.links.new(uv.outputs[0], t.inputs[0]); g.links.new(t.outputs[0], s_.inputs[0]); g.links.new(s_.outputs[1], g.nodes['Principled BSDF'].inputs['Roughness'])
    wire_ao(m, t.image, 'UVMap'); gn = [n for n in g.nodes if n.type == 'GROUP'][0]; g.links.new(s_.outputs[0], gn.inputs[0])
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    return m

def unwrap_charts(o, label, flat, shrink=None, margin=.006, it=6):
    """dépliage par grandes faces : label(centre, normale) -> numéro de pièce ; les petits îlots rejoignent leur voisinage. flat = {numéro: (axe u, axe v)} projeté à plat, le reste déplié par angles. shrink = {numéro: échelle}."""
    import bmesh
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); L = [label(f.calc_center_median(), f.normal) for f in bm.faces]; nb = [[g.index for e in f.edges for g in e.link_faces if g is not f] for f in bm.faces]
    for _ in range(it):
        N = list(L)
        for i, q in enumerate(nb):
            c = [L[j] for j in q]; m = max(set(c), key=c.count) if c else L[i]
            if c.count(m) >= 2 and c.count(L[i]) < 2: N[i] = m
        L = N
    seen = [False] * len(L)                                                        # îlots de moins de 60 faces absorbés
    for i in range(len(L)):
        if seen[i]: continue
        st = [i]; seen[i] = True; isl = []; rim = []
        while st:
            j = st.pop(); isl.append(j)
            for k in nb[j]:
                if L[k] == L[i]:
                    if not seen[k]: seen[k] = True; st.append(k)
                else: rim.append(L[k])
        if len(isl) < 60 and rim:
            m = max(set(rim), key=rim.count)
            for j in isl: L[j] = m
    for e in bm.edges: e.seam = len(e.link_faces) != 2 or L[e.link_faces[0].index] != L[e.link_faces[1].index]
    bm.to_mesh(me); bm.free(); select(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=.001); bpy.ops.object.mode_set(mode='OBJECT')
    uv = me.uv_layers.active.data
    for p in me.polygons:
        f = flat.get(L[p.index])
        if f:
            for i in p.loop_indices: c = me.vertices[me.loops[i].vertex_index].co; uv[i].uv = (c.dot(Vector(f[0])) + 3 * L[p.index], c.dot(Vector(f[1])))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT'); uv = me.uv_layers.active.data
    for p in me.polygons:
        s_ = (shrink or {}).get(L[p.index])
        if s_:
            for i in p.loop_indices: uv[i].uv = uv[i].uv * s_
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=margin, rotate=True); bpy.ops.object.mode_set(mode='OBJECT'); print('pièces', len(set(L)))
