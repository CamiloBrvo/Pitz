"""Images de substitution : chaque arbre photographié sans lumière sous 4 azimuts et 2 hauteurs (5° et 40°), couleur x occlusion puis normales.
usage : Blender --background --python blender/scripts/veg_far.py [-- vue nom]   ->  far_col.png, far_nrm.png (2048²), far.json (tailles)"""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from veg_lib import *
from veg_tex import png, bleed
CELL = 256; ORDER = ['ceiba', 'amate', 'guanacaste', 'caoba', 'corozo', 'coyol', 'pino', 'bosque']; ELEV = (5, 40)

def grove():
    """bosquet : un pan de canopée de 40 m, pour les pentes éloignées"""
    rng = np.random.default_rng(5); T = {n: load(n)[1] for n in ('ceiba', 'amate', 'guanacaste', 'caoba', 'corozo')}; it = []
    for n, x, y, s in (('caoba', -13, 3, .92), ('amate', -6, -7, .95), ('guanacaste', 4, 4, .95), ('ceiba', 1, 12, .62), ('amate', 13, -4, 1.05), ('caoba', 9, 9, .85), ('corozo', -1, -12, 1.0), ('amate', -14, -5, .8), ('caoba', 16, 5, .7), ('amate', 5, -10, .75)):
        a = rng.uniform(0, tau); R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]) * s; it.append((T[n], R, V(x, y, 0)))
    o = join(it)
    for b in o.values(): b['C'] = b['C'] * (.42 + .58 * sstep(1, 12, b['P'][:, 2]))[:, None]
    return o

def image(p, data): im = bpy.data.images.load(p, check_existing=True); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return im
def mat(kind, normals):
    m = bpy.data.materials.new(kind + str(normals)); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; N.clear(); out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); tx = N.new('ShaderNodeTexImage'); tx.image = image(f'{TMP}/{"bark" if kind == "bark" else "atlas"}_col.png', False); a = N.new('ShaderNodeVertexColor'); a.layer_name = 'nrm' if normals else 'col'
    if normals: L.new(a.outputs[0], em.inputs[0])
    else: mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; L.new(tx.outputs[0], mx.inputs[6]); L.new(a.outputs[0], mx.inputs[7]); L.new(mx.outputs[2], em.inputs[0])
    if kind == 'leaf': g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .45; L.new(tx.outputs[1], g.inputs[0]); tr = N.new('ShaderNodeBsdfTransparent'); ms = N.new('ShaderNodeMixShader'); L.new(g.outputs[0], ms.inputs[0]); L.new(tr.outputs[0], ms.inputs[1]); L.new(em.outputs[0], ms.inputs[2]); L.new(ms.outputs[0], out.inputs[0])
    else: L.new(em.outputs[0], out.inputs[0])
    return m
def place(o, M):
    obs = []
    for k, b in o.items():
        me = bpy.data.meshes.new(k); me.from_pydata(b['P'].tolist(), [], b['F'].tolist()); uv = me.uv_layers.new(name='UVMap'); F = b['F'].ravel(); U = b['UV'][F].copy(); U[:, 1] = 1 - U[:, 1]; uv.data.foreach_set('uv', U.astype(np.float32).ravel())
        for n, v in (('col', b['C']), ('nrm', b['N'] * .5 + .5)): c = me.color_attributes.new(n, 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.concatenate([v, np.ones((len(v), 1))], 1).astype(np.float32).ravel())
        ob = bpy.data.objects.new(k, me); me.materials.append(M[k]); bpy.context.scene.collection.objects.link(ob); obs.append((ob, k))
    return obs
def setup(res):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 64; s.cycles.max_bounces = 0; s.render.film_transparent = True; s.render.resolution_x = s.render.resolution_y = res; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.cycles.pixel_filter_type = 'BOX' if hasattr(s.cycles, 'pixel_filter_type') else None
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', d.type == 'METAL') for d in p.devices]; s.cycles.device = 'GPU'
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.clip_end = 400; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o; return s, c, o
def shoot(s, cam, ob, S, az, el, path, raw, mid=None):
    a, e = math.radians(az), math.radians(el); d = V(math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)); cam.ortho_scale = S; p = V(0, 0, S / 2 if mid is None else mid) + d * 150; ob.location = p; ob.rotation_euler = (math.pi / 2 - e, 0, a); s.view_settings.view_transform = 'Raw' if raw else 'Standard'; s.render.filepath = path; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'; n = im.size[0]; q = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(q); bpy.data.images.remove(im); os.remove(path); return q.reshape(n, n, 4)[::-1]
if __name__ == '__main__':
    A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if A and A[0] == 'vue':                                                              # planche de contrôle, trois niveaux
        rows = []
        for n in A[1:]:
            s, cam, ob = setup(560); M = {k: mat(k, False) for k in ('bark', 'leaf')}; r = []; L = load(n); P = np.concatenate([b['P'] for b in L[0].values()]); S = max(P[:, 2].max() - min(0, P[:, 2].min()), 2 * np.abs(P[:, :2]).max()) * 1.05
            for o in L:
                obs = place(o, M); q = shoot(s, cam, ob, S, 30, 12, f'{TMP}/_v.png', False, (P[:, 2].max() + P[:, 2].min()) / 2); bg = np.array([.62, .72, .82]); r.append(q[..., :3] * q[..., 3:] + bg * (1 - q[..., 3:])); [bpy.data.objects.remove(x) for x, _ in obs]
            rows.append(np.concatenate(r, 1))
        png(f'{TMP}/vue.png', np.concatenate(rows, 0)); sys.exit()
    s, cam, ob = setup(CELL); C = np.zeros((8 * CELL, 8 * CELL, 4), np.float32); Nn = np.zeros((8 * CELL, 8 * CELL, 4), np.float32); size = {}
    for r, n in enumerate(ORDER):
        Mc = {k: mat(k, False) for k in ('bark', 'leaf')}; Mn = {k: mat(k, True) for k in ('bark', 'leaf')}; o = grove() if n == 'bosque' else load(n)[0]; P = np.concatenate([b['P'] for b in o.values()]); S = max(P[:, 2].max() + .2, 2 * np.percentile(np.hypot(P[:, 0], P[:, 1]), 99.7)) * 1.04; size[n] = round(float(S), 3); obs = place(o, Mc)
        for e, el in enumerate(ELEV):
            for a in range(4):
                sl = (slice(r * CELL, (r + 1) * CELL), slice((e * 4 + a) * CELL, (e * 4 + a + 1) * CELL))
                for x, k in obs: x.data.materials[0] = Mc[k]
                C[sl] = shoot(s, cam, ob, S, a * 90, el, f'{TMP}/_v.png', False)
                for x, k in obs: x.data.materials[0] = Mn[k]
                Nn[sl] = shoot(s, cam, ob, S, a * 90, el, f'{TMP}/_v.png', True)
        [bpy.data.objects.remove(x) for x, _ in obs]; print(n, S, flush=True)
    for q, f in ((C, 'far_col'), (Nn, 'far_nrm')): q[..., :3] = bleed(q[..., :3], q[..., 3])
    png(f'{TMP}/far_col.png', C); png(f'{TMP}/far_nrm.png', Nn[..., :3]); json.dump(size, open(f'{TMP}/far.json', 'w'))
