"""Assemble plants.glb (modèles, planche de feuilles, écorces) et plants_far.glb (images de substitution), puis compresse. usage : python3 veg_pack.py"""
from veg_lib import *
import veg_trees, veg_plants, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); OUT = f'{ROOT}/assets/models/env'
def pack(raw, dst, *a):
    r = subprocess.run(['zsh', '-c', f'source ~/.nvm/nvm.sh >/dev/null; cd "{ROOT}"; nvm use >/dev/null; node blender/scripts/veg_pack.mjs "{raw}" "{dst}"'], capture_output=True, text=True); print(r.stdout[-1500:], r.stderr[-1500:]); assert r.returncode == 0; os.remove(raw)
nodes = {f'VEG_{n}_LOD{l}': o for n in [*veg_trees.ALL, *veg_plants.ALL] for l, o in enumerate(load(n))}
write_glb(f'{TMP}/p.glb', nodes, dict(bark=dict(col=f'{TMP}/bark_col.png', nrm=f'{TMP}/bark_nrm.png'), leaf=dict(col=f'{TMP}/atlas_col.png', cut=True))); pack(f'{TMP}/p.glb', f'{OUT}/plants.glb')
S = json.load(open(f'{TMP}/far.json')); quad = lambda s: dict(far=dict(P=V(-s, 0, 0, s, 0, 0, s, 0, 2 * s, -s, 0, 2 * s).reshape(4, 3) / 2, N=np.tile(V(0, -1, 0), (4, 1)), UV=V(0, 1, 1, 1, 1, 0, 0, 0).reshape(4, 2), C=np.ones((4, 3)), W=np.ones(4), F=np.array([[0, 1, 2], [0, 2, 3]])))
write_glb(f'{TMP}/f.glb', {f'VEG_{n}_FAR{i}': quad(s) for i, (n, s) in enumerate(S.items())}, dict(far=dict(col=f'{TMP}/far_col.png', nrm=f'{TMP}/far_nrm.png', cut=True))); pack(f'{TMP}/f.glb', f'{OUT}/plants_far.glb')
