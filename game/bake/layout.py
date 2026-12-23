"""blender -b --factory-startup -P layout.py -- OUTDIR
Writes layout.npz: every scatter, every placed object's matrix, and the meshes that only exist inside Blender (nest, crown, hawk)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json
import setting as S
from setting import np, bpy

OUT = sys.argv[sys.argv.index('--') + 1]
cover = S.build(True)
D = dict(cover=cover, play=np.array([*S.PLAY, S.STEP]), shrooms=np.array([(('my', 'bo', 'am').index(a), *r) for a, *r in S.SHROOMS], float))
meta = dict(scatters={}, objects=[])
for k, s in S.SCATTERS.items():
    meta['scatters'][k] = s['meshes']
    for q in ('pos', 'eul', 'scl', 'idx'):
        D[f's_{k}_{q}'] = s[q]
M = []
for o in bpy.data.objects:
    if o.type == 'MESH' and o.name not in S.SCATTERS and o.users_collection and o.users_collection[0] == bpy.context.scene.collection:
        meta['objects'].append([o.name, o.data.name])
        M.append(np.array(o.matrix_world))
D['obj_M'] = np.array(M)


def grab(me, attrs=('c',)):
    """Triangulated copy of a Blender mesh with per-corner uv folded into split vertices."""
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    li = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get('loops', li)
    vi = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', vi)
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    uv = np.zeros((len(me.loops), 2), np.float32)
    if me.uv_layers:
        me.uv_layers[0].uv.foreach_get('vector', uv.ravel()) if False else None
        buf = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers[0].uv.foreach_get('vector', buf)
        uv = buf.reshape(-1, 2)
    key = np.column_stack([vi, np.round(uv * 65536).astype(np.int64)])
    u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    out = dict(v=v[vi[first]], uv=uv[first], f=inv[li].reshape(-1, 3).astype(np.int32))
    for a in attrs:
        at = me.attributes.get(a)
        q = np.zeros(len(me.vertices), np.float32)
        if at is not None:
            at.data.foreach_get('value', q)
        out[a] = q[vi[first]]
    return out


def keep(name, me, attrs=('c',)):
    for k, a in grab(me, attrs).items():
        D[f'm_{name}_{k}'] = a


keep('crown', bpy.data.meshes['crown'])
import extras as X
before = set(o.name for o in bpy.data.objects)
X.nest()
for n in ('nest_m', 'nestleaves', 'strands'):
    keep(n, bpy.data.meshes[n])
for q in ('pos', 'eul', 'scl', 'idx'):
    D[f's_nestmoss_{q}'] = S.SCATTERS['nestmoss'][q]
B, A, H = X.hawk_parts()
for n, p in (('hawkb', B), ('hawka', A), ('hawkh', H)):
    keep(n, p.build(n).data, ('c', 'k'))
D['hawk_joints'] = np.stack([X.SH, X.WR])
D['nestM'] = np.array(dict(np.load(S.ROOT + '/build/geo/nest.npz'))['M'])
D['meta'] = np.array(json.dumps(meta))
np.savez(OUT + '/layout.npz', **D)
print('@@', {k: len(S.SCATTERS[k]['pos']) for k in S.SCATTERS}, 'objects', len(M), 'cover', len(cover), 'shrooms', len(S.SHROOMS))
