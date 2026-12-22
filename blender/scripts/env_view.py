"""Rendus de contrôle des GLB exportés. usage : env_view.py fichiers,séparés nom:ex,ey,ez:lx,ly,lz[:focale] ..."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_lib import *
a = sys.argv[sys.argv.index('--') + 1:]; reset()
for f in a[0].split(','):
    if f.startswith('heads'):
        o = load('macaw_head'); r = [x for x in o if not x.parent]; 
        for sx in (-1, 1):
            for z in COURT['macaw']['z']:
                y = COURT['bench']['lipHeight'] + (8.55 - 3.5) / 5.5 * 3 + .4
                for q in r: c = q.copy(); bpy.context.scene.collection.objects.link(c); c.matrix_world = Matrix.Translation((sx * 8.55, -z, y)) @ Matrix.Rotation(math.radians(90 if sx > 0 else -90), 4, 'Z') @ q.matrix_world
        for q in o: q.hide_render = True
    else: load(f)
setup_view(samples=int(os.environ.get('SPP', 24)), sun=tuple(map(float, os.environ.get('SUN', '35,128').split(','))), exposure=float(os.environ.get('EXPO', 0)))
for s in a[1:]:
    p = s.split(':'); n = p[0]; e, l = [tuple(map(float, q.split(','))) for q in p[1:3]]; shot((REN + '/' + n[1:] if n[0] == '@' else TMP + '/v_' + n) + '.jpg', e, l, float(p[3]) if len(p) > 3 else 24)
