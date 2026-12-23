"""Outils communs des personnages de Pitz : base humaine MPFB (CC0), textures de peau procédurales, vêtements paramétriques.
Repère Blender : le personnage regarde -Y, sa gauche vers +X, Z haut (glTF : +Z et +X)."""
import os, sys, math, json
os.environ.setdefault('ENV_TMP', os.environ.get('CHR_TMP', '/private/tmp/pitz_chr'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.bvhtree import BVHTree
import env_lib as E
from env_lib import ROOT, TMP, lin, sstep, select, tris, setup_view, shot, cycles
OUT = os.environ.get('CHR_OUT') or os.path.join(ROOT, 'assets/models/chars'); REN = os.path.join(ROOT, 'blender/characters'); os.makedirs(OUT, exist_ok=True); os.makedirs(REN, exist_ok=True)
E.OUT = OUT

def services():
    import addon_utils
    addon_utils.enable('bl_ext.blender_org.mpfb', default_set=False)
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService
    return HumanService, TargetService
_T = {}
def target_files():
    if not _T:
        from bl_ext.blender_org.mpfb.services.locationservice import LocationService
        d = LocationService.get_mpfb_data('targets')
        for r, _, fs in os.walk(d):
            for f in fs:
                if f.endswith('.target.gz'): _T[f[:-10]] = os.path.join(r, f)
    return _T
def expand(t):
    """'eye-scale' : 0.3 -> cibles incr/decr, gauche et droite."""
    T = target_files(); out = []; pairs = [('decr', 'incr'), ('down', 'up'), ('in', 'out'), ('backward', 'forward'), ('concave', 'convex'), ('compress', 'uncompress'), ('pointed', 'triangle'), ('square', 'round')]
    for k, v in t.items():
        ok = 0
        for pre in ('', 'l-', 'r-'):
            if pre + k in T: out.append((pre + k, abs(v))); ok = 1; continue
            for a, b in pairs:
                n = f'{pre}{k}-{b if v > 0 else a}'
                if n in T: out.append((n, abs(v))); ok = 1; break
        if not ok: print('CIBLE INCONNUE', k)
    return out

FINGERS = ('index', 'middle', 'ring', 'pinky')
def human(name, macro, targets, height, curl=.55, rig=True):
    """Maillage MPFB complet (aides comprises), formes appliquées, mis à la taille voulue, doigts détendus. -> (objet, armature)"""
    H, T = services()
    m = dict(gender=1., age=.5, muscle=.6, weight=.5, proportions=.5, height=.5, cupsize=.4, firmness=.6, race=dict(asian=.8, caucasian=.12, african=.08)); m.update(macro)
    o = H.create_human(mask_helpers=False, macro_detail_dict=m); o.name = name
    for n, w in expand(targets): T.load_target(o, target_files()[n], weight=w, name=n)
    T.bake_targets(o)
    V = verts(o); b = V[:13380]; s = height / (b[:, 2].max() - b[:, 2].min()); V = (V - [0, 0, b[:, 2].min()]) * s; set_verts(o, V); o['k'] = float(s)
    arm = None
    if rig:
        arm = H.add_builtin_rig(o, 'game_engine'); arm.name = 'Armature'
        if curl: pose_rest(o, arm, finger_curl(arm, curl))
    return o, arm
def verts(o): V = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', V); return V.reshape(-1, 3)
def set_verts(o, V): o.data.vertices.foreach_set('co', np.asarray(V, float).ravel()); o.data.update()
def rot_bone(arm, bone, R):
    """rotation R (repère du personnage) autour de la tête de l'os, à partir de la pose courante."""
    bpy.context.view_layer.update(); pb = arm.pose.bones[bone]; M = pb.matrix.copy(); p = M.to_translation(); pb.matrix = Matrix.Translation(p) @ R.to_4x4() @ Matrix.Translation(-p) @ M; bpy.context.view_layer.update()
def finger_curl(arm, k):
    def f():
        for s in 'lr':
            B = arm.pose.bones; hd = lambda n: B[n].head
            across = (hd(f'index_01_{s}') - hd(f'pinky_01_{s}')).normalized(); along = (B[f'middle_01_{s}'].tail - hd(f'hand_{s}')).normalized()
            # la paume : les doigts plient vers elle (test par le pouce, situé en avant)
            sg = -1 if s == 'l' else 1
            nz = along.cross(across).normalized(); fd = {fn: (B[f'{fn}_03_{s}'].tail - hd(f'{fn}_01_{s}')) for fn in FINGERS}; pr = lambda v: (v - nz * v.dot(nz)).normalized(); md = pr(fd['middle'])
            for fn in FINGERS:                                                      # doigts resserrés
                d = pr(fd[fn]); an = math.atan2(d.cross(md).dot(nz), d.dot(md)); rot_bone(arm, f'{fn}_01_{s}', Quaternion(nz, an * .72).to_matrix())
            for i, fn in enumerate(FINGERS):
                for j, a in enumerate((.62, .80, .5)):
                    rot_bone(arm, f'{fn}_0{j + 1}_{s}', Quaternion(across, sg * k * a * (1 + .12 * i)).to_matrix())
            th = (B[f'thumb_03_{s}'].tail - hd(f'thumb_01_{s}')).normalized(); ax = along.cross(across).normalized()
            rot_bone(arm, f'thumb_02_{s}', Quaternion(across, sg * k * .25).to_matrix()); rot_bone(arm, f'thumb_03_{s}', Quaternion(across, sg * k * .4).to_matrix())
    return f
def pose_rest(o, arm, fn, others=()):
    """applique la pose fn au maillage, puis en fait la pose au repos."""
    select(arm); bpy.ops.object.mode_set(mode='POSE'); fn(); bpy.ops.object.mode_set(mode='OBJECT')
    for x in (o, *others):
        dg = bpy.context.evaluated_depsgraph_get(); ev = x.evaluated_get(dg); me = ev.to_mesh(); V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); ev.to_mesh_clear(); set_verts(x, V.reshape(-1, 3))
    select(arm); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')

# ---------- données numpy d'un humain ----------
NB = 13380
class Hum:
    def __init__(s, name, macro, targets, height, curl=.55, pose=None, tone=0.):
        o, arm = human(name, macro, targets, height, curl); s.name = name; s.o = o; s.arm = arm; s.k = o['k']
        s.dz = 0.; s.pull()
        if pose: pose_rest(o, arm, lambda: pose(s)); s.pull()
        if tone: s.sculpt(tone); s.pull()
        s.Wr = s.W.copy()
    def sculpt(s, k):
        """relief musculaire du dos, du torse et des cuisses que la base ne donne pas."""
        V = s.V[:NB]; X, Y, Z = V.T; A = np.abs(X); g = lambda d, r: np.exp(-(d / r) ** 2); J = s.J; zs = J['clavicle_l'][2]; zp = J['pelvis'][2]; t = (Z - zp) / (zs - zp); tor = s.w('spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'pelvis'); bk = tor * sstep(.1, .5, s.N[:, 1]); fr = tor * sstep(.1, .5, -s.N[:, 1])
        d = bk * (-.0065 * g(X, .010) * sstep(1.12, .9, t) + .0050 * g(A - .032, .015) * sstep(.95, .55, t) - .0030 * g(A - .066 - .035 * (t - .6), .010) * sstep(.45, .6, t) * sstep(1.0, .85, t) + .0045 * g(A - .092, .024) * g(t - .80, .14) - .0030 * g(t - .60 - .9 * (A - .08), .028) * sstep(.05, .08, A) + .003 * g(A - .05, .03) * g(t - 1.02, .10))
        d += fr * (-.0045 * g(X, .007) * sstep(.45, .7, t) * sstep(1.0, .92, t) + .0045 * g(A - .068, .036) * g(t - .80, .12) - .0035 * g(t - .655 - .25 * A, .022) * sstep(.14, .09, A) + .0030 * g(t - .97 - .15 * A, .018) * sstep(.03, .05, A) * sstep(.16, .12, A))
        for q in 'lr':
            a, b = J[f'thigh_{q}'], J[f'calf_{q}']; u = (V - a) @ (b - a) / ((b - a) @ (b - a)); w = s.w(f'thigh_{q}'); c = a + u[:, None] * (b - a); sx = (X - c[:, 0]) * (1 if q == 'l' else -1); f = sstep(.0, .4, -s.N[:, 1])
            d += w * (.0055 * g(sx - .045, .025) * g(u - .60, .22) * f + .0060 * g(sx + .035, .022) * g(u - .78, .12) * f - .0025 * g(sx - .012, .010) * g(u - .62, .25) * f)
        V2 = s.V.copy(); V2[:NB] += s.N * (d * k)[:, None]; set_verts(s.o, V2)
    def pull(s):
        o = s.o; me = o.data; s.V = verts(o); s.F = np.array([list(p.vertices) for p in me.polygons]); uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); s.UV = uv.reshape(-1, 4, 2)
        k = s.F.max(1) < NB; s.bF = s.F[k]; s.bUV = s.UV[k]; s.bn = [b.name for b in s.arm.data.bones]
        gi = {g.index: g.name for g in o.vertex_groups}; s.W = np.zeros((NB, len(s.bn)), np.float32); s.G = {}
        for v in me.vertices:
            for g in v.groups:
                n = gi[g.group]
                if n in s.bn:
                    if v.index < NB: s.W[v.index, s.bn.index(n)] = g.weight
                elif v.index < NB or n.startswith('helper'): s.G.setdefault(n, np.zeros(len(me.vertices), np.float32))[v.index] = g.weight or 1
        s.W /= np.maximum(s.W.sum(1, keepdims=True), 1e-6)
        s.J = {b.name: np.array(b.head_local) + [0, 0, s.dz] for b in s.arm.data.bones}; s.T = {b.name: np.array(b.tail_local) + [0, 0, s.dz] for b in s.arm.data.bones}
        tr = np.concatenate([s.bF[:, [0, 1, 2]], s.bF[:, [0, 2, 3]]]); s.tri = tr; s.tuv = np.concatenate([s.bUV[:, [0, 1, 2]], s.bUV[:, [0, 2, 3]]])
        s.N = vnormals(s.V[:NB], tr); s.bvh = BVHTree.FromPolygons(s.V[:NB].tolist(), tr.tolist())
        s.eye = {}
        for k in 'lr': e = s.V[s.G[f'helper-{k}-eye'] > 0]; s.eye[k] = (e.mean(0) * .5 + (e.max(0) + e.min(0)) * .25, (e.max(0) - e.min(0)).max() / 2)
    def shift(s, dz): s.dz += dz; set_verts(s.o, s.V + [0, 0, dz]); s.pull()
    def w(s, *names): return sum(s.W[:, s.bn.index(n)] for n in names)
    def side(s, *names): return s.w(*[f'{n}_{k}' for n in names for k in 'lr'])
    def near(s, P):
        """poids de peau au point du corps le plus proche."""
        out = np.zeros((len(P), len(s.bn)), np.float32)
        for i, p in enumerate(P):
            c, n, t, d = s.bvh.find_nearest(Vector(p)); a = s.tri[t]; A, B, C = s.V[a]; v0, v1, v2 = B - A, C - A, np.array(c) - A; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; q = d00 * d11 - d01 * d01 or 1e-12
            v = (d11 * d20 - d01 * d21) / q; w = (d00 * d21 - d01 * d20) / q; out[i] = s.W[a[0]] * (1 - v - w) + s.W[a[1]] * v + s.W[a[2]] * w
        return np.maximum(out, 0)
    def bone(s, *kv):
        w = np.zeros(len(s.bn), np.float32)
        for n, v in kv: w[s.bn.index(n)] = v
        return w
def vnormals(V, tr):
    n = np.cross(V[tr[:, 1]] - V[tr[:, 0]], V[tr[:, 2]] - V[tr[:, 0]]); N = np.zeros_like(V)
    for i in range(3): np.add.at(N, tr[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)

# ---------- pièces ----------
class Geo:
    """Pièce de maillage : sommets, poids, faces avec UV par coin et matériau."""
    def __init__(s, h): s.h = h; s.V = []; s.W = []; s.F = []; s.U = []; s.M = []; s.n = 0; s.S = []; s.sw = None
    def add(s, V, F, U, mat, W):
        V = np.asarray(V, float); W = np.broadcast_to(np.asarray(W, np.float32), (len(V), len(s.h.bn))) if np.ndim(W) == 1 else np.asarray(W, np.float32)
        s.S.append(np.zeros((len(V), 2)) if s.sw is None else np.asarray(s.sw(V) if callable(s.sw) else np.broadcast_to(s.sw, (len(V), 2)), float))
        s.V.append(V); s.W.append(W); s.F += [tuple(int(i) + s.n for i in f) for f in F]; s.U += [np.asarray(u, float) for u in U]; s.M += [mat] * len(F); s.n += len(V); return s.n - len(V)
    def grid(s, P, U, mat, W, closed=False, flip=False, out=None):
        """P (n, m, 3) : n lignes de m points ; U (n, m[+1], 2). closed : la dernière colonne rejoint la première."""
        P = np.asarray(P, float); n, m = P.shape[:2]; F = []; uv = []; mc = m if closed else m - 1; U = np.asarray(U, float)
        for i in range(n - 1):
            for j in range(mc):
                a, b, c, d = i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j; q = (a, b, c, d); u = (U[i, j], U[i, j + 1], U[i + 1, j + 1], U[i + 1, j])
                F.append(q[::-1] if flip else q); uv.append(u[::-1] if flip else u)
        if out is not False:                                                        # faces tournées vers l'extérieur
            c = P.mean(1, keepdims=True) if closed else np.array([[out if out is not None else (0, .02, 0)]]); d = P - c if np.ndim(out) < 2 else np.asarray(out) if np.ndim(out) == 3 else np.asarray(out)[:, None]
            if not closed and np.ndim(out) < 2: d = d * [1, 1, 0]
            a = P[:-1, :-1]; nn = np.cross(P[:-1, 1:] - a, P[1:, :-1] - a); s_ = (nn * np.broadcast_to(d, P.shape)[:-1, :-1]).sum()
            if (s_ < 0) != flip: F = [q[::-1] for q in F]; uv = [u[::-1] for u in uv]
        if callable(W): W = W(P.reshape(-1, 3))
        elif np.ndim(W) == 3: W = np.asarray(W).reshape(n * m, -1)
        return s.add(P.reshape(-1, 3), F, uv, mat, W)
    def build(s, name, mats, arm=None, sway=False):
        V = np.concatenate(s.V); W = np.concatenate(s.W); me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], s.F); names = list(dict.fromkeys(s.M))
        for n in names: me.materials.append(mats[n])
        me.polygons.foreach_set('material_index', [names.index(n) for n in s.M]); me.polygons.foreach_set('use_smooth', [True] * len(s.F))
        uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.concatenate(s.U).astype(np.float32).ravel()); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        if sway:
            S = np.concatenate(s.S); li = np.concatenate([np.array(f) for f in s.F]); u2 = S[li].copy(); u2[:, 1] = 1 - u2[:, 1]; me.uv_layers.new(name='Sway').data.foreach_set('uv', u2.astype(np.float32).ravel())   # glTF inverse v
        if arm: skin_to(o, W, s.h.bn, arm)
        return o
def skin_to(o, W, bn, arm):
    W = np.array(W); k = np.argsort(-W, 1)[:, 4:]; np.put_along_axis(W, k, 0, 1); W[W < .01] = 0; W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    o.vertex_groups.clear()
    for j, n in enumerate(bn):
        if n == 'Root': continue
        g = o.vertex_groups.new(name=n); ix = np.nonzero(W[:, j])[0]; q = np.round(W[ix, j], 3)
        for v in np.unique(q): g.add(ix[q == v].tolist(), float(v), 'REPLACE')
    o.parent = arm; m = o.modifiers.new('Armature', 'ARMATURE'); m.object = arm
def pbr(name, col, nrm, orm, double=False, alpha=False, thin=False):
    """matériau couleur + normale + ORM (occlusion R, rugosité G), métal 0."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links; b = N['Principled BSDF']; b.inputs['Metallic'].default_value = 0; m.use_backface_culling = not double
    t = N.new('ShaderNodeTexImage'); t.image = col; L.new(t.outputs[0], b.inputs['Base Color'])
    if alpha: mt = N.new('ShaderNodeMath'); mt.operation = 'GREATER_THAN'; mt.inputs[1].default_value = .5; L.new(t.outputs[1], mt.inputs[0]); L.new(mt.outputs[0], b.inputs['Alpha'])
    if nrm: t = N.new('ShaderNodeTexImage'); t.image = nrm; k = N.new('ShaderNodeNormalMap'); k.uv_map = 'UVMap'; L.new(t.outputs[0], k.inputs['Color']); L.new(k.outputs[0], b.inputs['Normal'])
    if orm:
        t = N.new('ShaderNodeTexImage'); t.image = orm; q = N.new('ShaderNodeSeparateColor'); L.new(t.outputs[0], q.inputs[0]); L.new(q.outputs[1], b.inputs['Roughness'])
        if thin: L.new(q.outputs[2], b.inputs['Metallic'])                              # canal B : finesse (lumière qui traverse) ; chr_pack.mjs remet le métal à 0
        E.wire_ao(m, orm, 'UVMap'); g = [n for n in N if n.type == 'GROUP'][0]; L.new(q.outputs[0], g.inputs[0])
    else: b.inputs['Roughness'].default_value = .6
    return m

def export(name, obs, size=2048, quality=84):
    import subprocess
    raw = f'{TMP}/{name}_raw.glb'; select(*obs)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT', export_vertex_color='NONE', export_animations=False, export_image_format='AUTO', export_cameras=False, export_lights=False, export_extras=False, export_skins=True, export_influence_nb=4, export_def_bones=False)
    r = subprocess.run(['zsh', '-c', f'source ~/.nvm/nvm.sh >/dev/null; cd "{ROOT}"; nvm use >/dev/null; node blender/scripts/chr_pack.mjs "{raw}" "{OUT}/{name}.glb" {size} {quality}'], capture_output=True, text=True); print(r.stdout[-3000:], r.stderr[-1500:]); assert r.returncode == 0; os.environ.get('CHR_RAW') or os.remove(raw)

def webp(name, q=85):
    import subprocess
    r = subprocess.run(['zsh', '-c', f'source ~/.nvm/nvm.sh >/dev/null; cd "{ROOT}"; nvm use >/dev/null; node blender/scripts/chr_webp.mjs "{TMP}/{name}.png" "{OUT}/{name}.webp" {q}'], capture_output=True, text=True); print(r.stdout, r.stderr); assert r.returncode == 0

def aim(arm, bone, child, d):
    """tourne l'os pour que bone -> child suive la direction d (repère du personnage)."""
    bpy.context.view_layer.update(); B = arm.pose.bones; a = B[bone].head; b = B[child].head if child in B else B[bone].tail; v = (b - a).normalized(); rot_bone(arm, bone, v.rotation_difference(Vector(d).normalized()).to_matrix())

def ik(arm, k, target, pole):
    """bras à deux os : le poignet va au point voulu, le coude vers pole."""
    bpy.context.view_layer.update(); B = arm.pose.bones; a = B[f'upperarm_{k}'].head.copy(); L1 = (B[f'lowerarm_{k}'].head - a).length; L2 = (B[f'hand_{k}'].head - B[f'lowerarm_{k}'].head).length; v = Vector(target) - a; d = min(v.length, (L1 + L2) * .995); u = v.normalized(); x = (L1 * L1 - L2 * L2 + d * d) / (2 * d); h = math.sqrt(max(L1 * L1 - x * x, 0)); q = Vector(pole); q -= u * q.dot(u); q.normalize(); e = a + u * x + q * h; aim(arm, f'upperarm_{k}', f'lowerarm_{k}', e - a); aim(arm, f'lowerarm_{k}', f'hand_{k}', a + u * d - B[f'lowerarm_{k}'].head)
