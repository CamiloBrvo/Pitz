"""surfaces.glb : matières communes à tous les décors, un petit carré par matière. render/surfaces.ts en tire les textures."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
reset(); O = []
for i, (n, orm) in enumerate((('stucco', 1), ('stone', 0), ('trim', 1), ('wood', 1), ('thatch', 0), ('earth', 0), ('cloth', 1))):
    if not os.path.exists(f'{TMP}/{n}_col.png'): print('absent', n); continue
    b = MB(); b.quad((i, 0, 0), (i + .01, 0, 0), (i + .01, .01, 0), (i, .01, 0), 'm', 'ffffff', uv=[(0, 0), (1, 0), (1, 1), (0, 1)]); O.append(b.build('SRF_' + n, {'m': material('SRF_' + n, n + '_col', n + '_nrm', n + '_orm' if orm else None, vcol=False)}))
export('surfaces', O, quality=82)
