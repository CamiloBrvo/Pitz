"""Balle de caoutchouc : bandes de latex enroulées et serrées autour d'un noyau plein.
Statut ROUGE à Copán : l'enroulement est décrit pour la Mésoamérique (Filloy Nadal, Ortiz, cités par Wikipédia, « Mesoamerican rubber balls »),
mais aucune balle maya de 20 cm n'est conservée. Couleur, craquelures et stuc incrusté : supposition. Aucun glyphe, aucun décor.
usage : blender --background --python env_ball.py            ->  assets/models/env/ball.glb (BALL_OUT pour écrire ailleurs)"""
import sys, os, math, json, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from chr_tex import vnoise, fbm
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); TMP = os.environ.get('ENV_TMP', '/tmp/pitz_env'); os.makedirs(TMP, exist_ok=True)
OUT = os.environ.get('BALL_OUT', f'{ROOT}/assets/models/env/ball.glb'); R = json.load(open(f'{ROOT}/packages/game-core/config/physics.json'))['ball']['radius']
N = 640; PAD = 10            # pixels par face du cube, marge comprise
rg = np.random.default_rng(755)
sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lin = lambda h: np.array([((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (0, 2, 4)], np.float32)
FACES = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, -1, 0), (0, 0, 1)), ((0, 1, 0), (-1, 0, 0), (0, 0, 1)), ((0, -1, 0), (1, 0, 0), (0, 0, 1)), ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (-1, 0, 0), (0, 1, 0))]
def ray(k, a, b):
    """direction de la face k, angles a et b en fraction de -1 à 1 (projection équiangle : texels réguliers)."""
    n, u, v = (np.array(q, np.float32) for q in FACES[k]); a, b = np.tan(np.asarray(a) * np.pi / 4), np.tan(np.asarray(b) * np.pi / 4); d = n + a[..., None] * u + b[..., None] * v; return (d / np.linalg.norm(d, axis=-1, keepdims=True)).astype(np.float32)

# ---------- enroulement ----------
def windings():
    """axes en marche lente, comme on tourne une pelote dans les mains ; les derniers tours sont espacés pour couvrir partout."""
    B = []; n = rg.normal(size=3); n /= np.linalg.norm(n)
    for i in range(58):
        s = rg.normal(size=3); n = n + s * (.42 if i % 7 else 1.6); n /= np.linalg.norm(n); e = np.cross(n, [.31, .52, .79]); e /= np.linalg.norm(e)
        B.append(dict(n=n.astype(np.float32), e=e.astype(np.float32), f=np.cross(n, e).astype(np.float32), c=rg.uniform(-.26, .26), w=rg.uniform(.092, .150), ph=rg.uniform(0, 6.28, 3), tone=rg.uniform(-1, 1), warm=rg.uniform(-1, 1), end=rg.uniform(0, 6.28) if i > 36 and rg.random() < .55 else None, s=int(rg.integers(1, 9999))))
    return B
BANDS = windings()
def relief(P, fine=True):
    """hauteur en mètres et canaux de matière aux directions P (n,3)."""
    n = len(P); H = np.zeros(n, np.float32); edge = np.zeros(n, np.float32); ao = np.ones(n, np.float32); S = np.zeros(n, np.float32); A = np.zeros(n, np.float32); tone = np.zeros(n, np.float32); warm = np.zeros(n, np.float32); sd = np.zeros(n, np.float32); lap = np.zeros(n, np.float32)
    wob = (fbm(P, 3.1, 2, 5) - .5) * .05
    for b in BANDS:
        d = np.arcsin(np.clip(P @ b['n'], -1, 1)); a = np.arctan2(P @ b['f'], P @ b['e']); w = b['w'] * (1 + .10 * np.sin(a * 2 + b['ph'][0]) + .06 * np.sin(a * 5 + b['ph'][1])); s = (d - b['c'] - .035 * np.sin(a + b['ph'][2]) - wob * .5) / w
        if b['end'] is not None:      # bout de bande : coupé en biais, rentré sous la suivante
            u = (a - b['end']) % (2 * np.pi); L = 4.1; s = np.where((u < L - .10 * s) & (u > .05 + .07 * s), s, 9.)
            q = np.minimum(L - .10 * s - u, u - .05 - .07 * s) / b['w']; es = 1 - np.clip(q, 0, 1); x = np.where(np.abs(s) < 5, np.maximum(np.abs(s), es), 9.)
        else: x = np.abs(s)
        if fine: x = x + (vnoise(P, 46, b['s']) - .5) * .05 * (x < 2)
        on = x < 1; H0 = H
        # la bande épouse à moitié ce qu'elle recouvre ; bords amincis, dos bombé
        top = .00135 * (1 - np.clip(x, 0, 1) ** 5) + .00030 * (1 - s * s); H = np.where(on, .30 * H0 + top + .00055, H)
        ao = np.where(on, 1 - .30 * sst(.88, 1.0, x), ao * (1 - .68 * np.exp(-np.clip(x - 1, 0, 9) / .085))); lap = np.where(on, 0, np.maximum(lap, np.exp(-np.clip(x - 1, 0, 9) / .055)))
        for t, v in ((edge, x), (S, s * w), (A, a), (tone, b['tone']), (warm, b['warm']), (sd, b['s'] % 97)): t[on] = v[on] if np.ndim(v) else v
    return H, edge, ao, S, A, tone, warm, sd, lap
def cracks(P, S, A, sd, f):
    """craquelures : cellules allongées, tirées en travers de la bande par l'étirement."""
    Q = np.stack([A * f * 1.0 + (vnoise(P, 30, 3) - .5) * .7, S * f * .55 + (vnoise(P, 30, 4) - .5) * .7, sd * 7.3], 1); I = np.floor(Q[:, :2]).astype(np.int64); d1 = np.full(len(P), 9., np.float32); d2 = d1.copy()
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            c = I + [i, j]; h = np.sin(c[:, 0] * 127.1 + c[:, 1] * 311.7 + sd * 17.7) * 43758.5453; h2 = np.sin(c[:, 0] * 269.5 + c[:, 1] * 183.3 + sd * 11.1) * 43758.5453; d = np.hypot(c[:, 0] + (h - np.floor(h)) - Q[:, 0], c[:, 1] + (h2 - np.floor(h2)) - Q[:, 1]); d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    return d2 - d1
def surface(P):
    H, x, ao, S, A, tone, warm, sd, lap = relief(P); K = np.stack([A * 2.2, S * 62, sd * 3.1], 1).astype(np.float32); fibre = fbm(K, 1.6, 3, 11); grain = fbm(P, 150, 2, 21); fine = vnoise(P, 420, 29); big = fbm(P, 2.3, 3, 41); mid = fbm(P, 9, 3, 43)
    where = sst(.50, .66, fbm(P, 5.2, 2, 61)); g = cracks(P, S, A, sd, 17.); g2 = cracks(P, S, A, sd + 31, 44.); cr = np.clip(sst(.085, .0, g) * where + .55 * sst(.12, .0, g2) * sst(.52, .70, mid), 0, 1) * sst(1.0, .86, x)
    pol = sst(.47, .62, big * .55 + mid * .45) * sst(.0009, .0021, H) * (1 - lap); groove = np.clip(np.maximum(sst(.90, 1.0, x) * .8, lap), 0, 1)
    pits = sst(.80, .90, vnoise(P, 120, 71)) * (1 - pol)
    # poussière dans les creux, stuc écrasé sur quelques zones de choc, grains retenus
    dust = np.clip(groove * sst(.30, .62, fbm(P, 12, 3, 81)) * .85 + cr * .55 * sst(.42, .60, mid) + pits * .35, 0, 1); hit = sst(.655, .74, fbm(P, 3.4, 2, 91)); stucco = hit * sst(.50, .66, fbm(P, 38, 3, 93)) * sst(.30, .55, fibre + .2 * grain); dots = sst(.90, .95, vnoise(P, 88, 95)) * sst(.50, .68, big); stucco = np.clip(stucco * .62 + dots * .55, 0, 1) * (1 - .6 * pol)
    h = H + (fibre - .5) * .00028 * (1 - .55 * pol) + (grain - .5) * .00016 * (1 - .75 * pol) + (fine - .5) * .00002 - cr * .00042 - pits * .00022 + stucco * .00016
    base = lin('2b1e17')[None] * (1 + .20 * tone[:, None]) ; base = base + (lin('452e1f') - lin('2b1e17'))[None] * (np.clip(warm, 0, 1) * .55 + .30 * sst(.45, .7, fibre))[:, None]; base = base * (.78 + .44 * grain[:, None]) * (.80 + .40 * mid[:, None])
    base = base * (1 - .34 * pol)[:, None]; base = base * (1 - .62 * np.maximum(groove * .8, cr))[:, None]
    haze = sst(.40, .75, 1 - big) * (1 - pol) * .07; base = base * (1 - haze)[:, None] + lin('b79f7c')[None] * haze[:, None]
    for m, c in ((dust * .40, '9c8160'), (stucco * .62, 'cdb891')): base = base * (1 - m)[:, None] + lin(c)[None] * m[:, None]
    rough = .56 + .10 * (grain - .5) - .22 * pol + .26 * dust + .34 * stucco + .14 * haze * 10 * .5 + .08 * (fibre - .5); ao = np.clip(ao * (1 - .45 * cr), 0, 1)
    return h, np.clip(base, 0, 1), np.clip(rough, .27, .97), ao

def image(name, a, data):
    h, w = a.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; q = np.ones((h, w, 4), np.float32); q[..., :3] = a; im.pixels.foreach_set(q.ravel()); im.filepath_raw = f'{TMP}/{name}.png'; im.file_format = 'PNG'; im.save(); return im
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
def bake():
    C = np.zeros((2 * N, 3 * N, 3), np.float32); Nm = C.copy(); O = C.copy(); inner = N - 2 * PAD; t = (np.arange(N) + .5 - PAD) / inner * 2 - 1; a, b = np.meshgrid(t, t)
    for k in range(6):
        D = ray(k, a, b); h, col, ro, ao = surface(D.reshape(-1, 3)); h = h.reshape(N, N); P = D * R
        gu = np.gradient(h, axis=1) / np.linalg.norm(np.gradient(P, axis=1), axis=2); gv = np.gradient(h, axis=0) / np.linalg.norm(np.gradient(P, axis=0), axis=2); n = np.stack([-gu, -gv, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=2, keepdims=True); y, x = (k // 3) * N, (k % 3) * N
        C[y:y + N, x:x + N] = srgb(col).reshape(N, N, 3); Nm[y:y + N, x:x + N] = n * .5 + .5; O[y:y + N, x:x + N] = np.stack([ao, ro, ao * 0], -1).reshape(N, N, 3); print('face', k, flush=True)
    return image('ball_col', C, False), image('ball_nrm', Nm, True), image('ball_orm', O, True)
def mesh(name, m, mat):
    """sphère de cube déplacée : silhouette bosselée, rayon moyen gardé."""
    V = []; F = []; U = []; g = np.linspace(-1, 1, m + 1); a, b = np.meshgrid(g, g); inner = (N - 2 * PAD) / N
    for k in range(6):
        D = ray(k, a, b).reshape(-1, 3); o = len(V); V.extend(D); u = ((a * .5 + .5) * inner + PAD / N + k % 3) / 3; v = ((b * .5 + .5) * inner + PAD / N + k // 3) / 2; U.extend(np.stack([u.ravel(), v.ravel()], 1))
        for j in range(m):
            for i in range(m): q = o + j * (m + 1) + i; F.append((q, q + 1, q + m + 2, q + m + 1))
    V = np.array(V, np.float32); H = relief(V, False)[0]; H = H - H.mean() + (fbm(V, 1.7, 2, 7) - .5) * .0042; H -= H.mean(); V = V * (R + H)[:, None]; me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, q)) for q in V], [], F); uv = me.uv_layers.new(name='UVMap'); L = np.empty(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', L); uv.data.foreach_set('uv', np.array(U, np.float32)[L].ravel()); me.materials.append(mat); me.polygons.foreach_set('use_smooth', [True] * len(F))
    # normales de la sphère douce, identiques des deux côtés des coutures : le relief fin est dans la planche
    me.normals_split_custom_set_from_vertices([tuple(map(float, q)) for q in V / np.linalg.norm(V, axis=1, keepdims=True)]); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); print(name, len(F) * 2, 'triangles, rayon', np.linalg.norm(V, axis=1).min().round(4), np.linalg.norm(V, axis=1).max().round(4)); return ob
if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True); c, n, o = bake(); m = bpy.data.materials.new('MAT_ball'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value = 0; tx = []
    for im in (c, n, o): t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; tx.append(t)
    nt.links.new(tx[0].outputs[0], b.inputs['Base Color']); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tx[1].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal']); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tx[2].outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness'])
    g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = g; nt.links.new(sp.outputs[0], gn.inputs[0])
    mesh('PRP_ball_LOD0', 22, m); mesh('PRP_ball_LOD1', 6, m); raw = f'{TMP}/ball_raw.glb'
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', export_yup=True, export_tangents=False, export_animations=False, export_image_format='AUTO')
    r = subprocess.run(['zsh', '-c', f'source ~/.nvm/nvm.sh >/dev/null; cd "{ROOT}"; nvm use >/dev/null; METHOD=FILTER node blender/scripts/env_squeeze.mjs "{raw}" "{OUT}" --png "{TMP}"'], capture_output=True, text=True); print(r.stdout[-1500:], r.stderr[-1500:]); assert r.returncode == 0
