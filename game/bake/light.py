"""blender -b --factory-startup -P light.py -- OUTDIR MODE [FIRST LAST]
Path traces the light of the set for the game. Modes, independent of each other:
  sun    soft visibility of the sun for every point of points.npz (mean over many depth maps, each seen from another spot of the sun's disc)
  probes ambient cubes: light from the sky and from all bounces, on a grid through the playable air and a coarse one around it
  den    the same light on the inside of the hollow, per vertex
  pano   everything farther than the trees that the game draws, as a panorama"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, math, shutil, time
import setting as S
from setting import np, bpy, ST, bl, MT, Matrix, Vector
A = sys.argv[sys.argv.index('--') + 1:]
OUT, MODE = A[0], A[1]
NEAR_R, C0 = 46., np.array([4., .5])
sv = ST.sun_vec()
t0 = time.time()
S.build(False)
sc = bl.device(1, False)
print('@@ built %.1f' % (time.time() - t0), flush=True)


def hide(pred, **kw):
    for o in bpy.data.objects:
        if pred(o.name):
            for k, v in kw.items():
                setattr(o, k, v)


def read(path, want):
    import OpenImageIO as oiio
    f = oiio.ImageInput.open(path)
    while True:
        s = f.spec()
        ch = [i for i, c in enumerate(s.channelnames) if want(c)]
        if ch:
            a = f.read_image(f.current_subimage(), 0, ch[0], ch[-1] + 1, 'float')
            f.close()
            return np.asarray(a).reshape(s.height, s.width, -1)
        if not f.seek_subimage(f.current_subimage() + 1, 0):
            raise KeyError(s.channelnames)


def exr(depth='32', codec='NONE'):
    f = sc.render.image_settings
    if hasattr(f, 'media_type'):
        f.media_type = 'MULTI_LAYER_IMAGE'
    f.file_format, f.color_depth, f.exr_codec, f.color_mode = 'OPEN_EXR_MULTILAYER', depth, codec, 'RGB'
    sc.render.use_file_extension = False


if MODE in ('sun', 'sky'):                                         # sky: how much of the sky each point sees, from 16 directions
    first, last = int(A[2]), int(A[3])
    hide(lambda n: n in ('hfern', 'cferns', 'ferns', 'carpet', 'log', 'play_ground') or n.startswith('moss_'), hide_render=True)      # the game shades these itself
    sc.world.node_tree.nodes.clear()
    bpy.data.objects['sun'].hide_render = True
    sc.cycles.max_bounces = 0
    sc.cycles.samples = 1
    sc.cycles.pixel_filter_type = 'BOX'
    sc.cycles.filter_width = .01
    vl = sc.view_layers[0]
    vl.use_pass_z = True
    vl.use_pass_combined = False
    exr('32', 'ZIP')                                             # one small file at a time: these maps are large
    P = dict(np.load(OUT + '/points.npz'))
    cam = bpy.data.objects.new('suncam', bpy.data.cameras.new('suncam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.clip_start, cam.data.clip_end = .1, 400
    g = np.random.default_rng(1)
    J = g.permutation(64)
    fine = [k for k in P if k not in ('leaves', 'stems')]
    # the crowns, branches and shoots of the two hero oaks lie in the fine window, the forest in the wide one
    WIN = dict(fine=(np.array([5.1, .2, 3.6]), 17.6, 7168, fine + ['leaves'], 40), wide=(np.array([4., .5, 9.]), 104., 8192, ['leaves', 'stems'], 12))
    for w, (ce, size, res, keys, nj) in WIN.items():
        if len(A) > 4 and w not in A[4]:
            continue
        if MODE == 'sky':
            res, nj = res // 2, 16
        for j in range(first, last):
            if j >= nj:
                continue
            tj = time.time()
            if shutil.disk_usage(OUT).free < 1.5e9:
                sys.exit('disk nearly full, stopping')
            a, r = J[j] * 2.39996, math.sqrt((J[j] % nj + .5) / nj) * .0093 / 2
            side = np.cross([0, 0, 1.], sv); side /= np.linalg.norm(side)
            up = np.cross(sv, side)
            d = sv + side * math.cos(a) * r + up * math.sin(a) * r
            if MODE == 'sky':
                if j >= 16:
                    continue
                u, a = (j + .5) / 16, j * 2.39996 + .7
                d = np.array([math.sqrt(u) * math.cos(a), math.sqrt(u) * math.sin(a), math.sqrt(1 - u) + .02])
            d /= np.linalg.norm(d)
            q = Vector(d).to_track_quat('Z', 'Y')
            cam.matrix_world = Matrix.Translation(Vector(ce + d * 170)) @ q.to_matrix().to_4x4()
            cam.data.ortho_scale = size
            sc.render.resolution_x = sc.render.resolution_y = res
            p = f'{OUT}/_sun_{os.getpid()}.exr'
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            z = read(p, lambda c: c.endswith('Depth.Z') or c.endswith('Depth.V') or c.endswith('.Z'))[..., 0]
            os.remove(p)
            R = np.array(q.to_matrix())
            res_ = {}
            for k in keys:
                X = P[k].reshape(-1, 3).astype(np.float64) - ce
                x, y = X @ R[:, 0] / size + .5, .5 - X @ R[:, 1] / size
                ix, iy = np.floor(x * res).astype(np.int64), np.floor(y * res).astype(np.int64)
                ok = (ix >= 0) & (iy >= 0) & (ix < res) & (iy < res)
                dep = 170 - X @ d
                bias = dict(leaves=.028, stems=.05).get(k, .004)
                v = np.ones(len(X), np.uint8)
                v[ok] = z[iy[ok], ix[ok]] > dep[ok] - bias
                v[~ok] = 255
                res_[k] = v
            np.savez(f"{OUT}/{'vis' if MODE == 'sun' else 'sky'}_{w}_{j:02d}.npz", **res_)
            if MODE == 'sun' and w == 'wide' and j == 0:                               # keep one coarse map for the shafts of light in the mist
                m = z[:8192, :8192].reshape(1024, 8, 1024, 8).transpose(0, 2, 1, 3).reshape(1024, 1024, 64)
                np.savez(OUT + '/shaftmap.npz', z=np.median(m, -1).astype(np.float32), ce=ce, size=size, R=R, dist=170.)
            print(f'@@ {w} {j} {time.time() - tj:.1f}s lit ground', res_.get('ground', np.zeros(1)).mean() if w == 'fine' else '', flush=True)


def bake_cubes(name, V, F, spp, objs=None):
    """Light arriving at faces (E / pi): sky and lamps other than the sun directly, plus everything bounced."""
    if objs is None:
        me = bl.mesh(name, V, F, smooth=False)
        objs = [bl.obj(me)]
    white = bpy.data.materials.new('white')
    white.use_nodes = True
    white.node_tree.nodes.clear()
    t = bl.NT(white.node_tree)
    t.n('ShaderNodeOutputMaterial', {0: t.n('ShaderNodeBsdfDiffuse', {0: (.8, .8, .8, 1)})})
    out = []
    for o in objs:
        old = list(o.data.materials)
        if name:
            o.data.materials.clear()
            o.data.materials.append(white)
        at = o.data.color_attributes.new('lit', 'FLOAT_COLOR', 'CORNER' if name == 'probes' else 'POINT')
        o.data.color_attributes.active_color = at
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        got = []
        for part, sun in (('DIRECT', False), ('INDIRECT', True)):
            bpy.data.objects['sun'].hide_render = not sun
            sc.cycles.samples = spp
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={part}, target='VERTEX_COLORS', use_clear=True)
            at = o.data.color_attributes['lit']
            a = np.empty(len(at.data) * 4, np.float32)
            at.data.foreach_get('color', a)
            got.append(a.reshape(-1, 4)[:, :3].copy())
        out.append(got)
    return out


if MODE in ('probes', 'den'):
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 6
    sc.cycles.transmission_bounces = 6
    sc.cycles.sample_clamp_indirect = 8

if MODE == 'probes':
    grids = dict(play=(np.arange(-2.8, 13.01, .4), np.arange(-4.4, 4.81, .4), np.arange(.12, 8.2, .4)),
                 wide=(np.arange(-44, 53, 4.), np.arange(-44, 46, 4.), np.array([.6, 2.4, 5., 8.5, 12., 15.5, 19.])))
    N = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], float)
    k = A[2]
    x, y, z = grids[k]
    X, Y, Z = np.meshgrid(x, y, z, indexing='ij')
    p = np.stack([X, Y, Z], -1).reshape(-1, 3)
    if k == 'wide':
        p[:, 2] += S.ground_z(p[:, 0], p[:, 1])
    e = 1.5e-3 if k == 'play' else .01
    T1 = np.cross(N, np.array([.31, .52, .79])); T1 /= np.linalg.norm(T1, axis=1, keepdims=True)
    T2 = np.cross(N, T1)
    tri = np.stack([N * e + e * (T1 * math.cos(a) + T2 * math.sin(a)) for a in (0, 2.0944, 4.18879)], 1)      # 6 x 3 x 3, counter-clockwise from outside
    V = (p[:, None, None] + tri[None]).reshape(-1, 3)
    F = np.arange(len(V)).reshape(-1, 3)
    (d, i), = bake_cubes('probes', V, F, int(A[3]))
    f = lambda a: a.reshape(len(x), len(y), len(z), 6, 3, 3).mean(4)
    np.savez(f'{OUT}/probes_{k}.npz', x=x, y=y, z=z, direct=f(d), indirect=f(i))
    print('@@ probes', k, len(p), 'mean', f(d).mean((0, 1, 2)), f(i).mean((0, 1, 2)), '%.1f s' % (time.time() - t0), flush=True)

if MODE == 'den':
    import extras as X
    X.nest()
    X.hollow_light()
    for o in list(bpy.data.objects):
        if o.name.startswith('cache'):
            bpy.data.objects.remove(o, do_unlink=True)
    d = bl.npz('cavity')
    A6 = np.column_stack([d['m_v'], d['m_uv'], d['m_c']]).reshape(420, 420, 6)
    ri, ci = np.unique(np.r_[np.arange(0, 420, 3), 419]), np.arange(0, 420, 3)
    a = A6[np.ix_(ri, ci)]
    n, m = a.shape[:2]
    q = np.arange(n * m).reshape(n, m); r = np.roll(q, -1, 1)
    f = np.stack([q[:-1], r[:-1], r[1:], q[1:]], -1).reshape(-1, 4)
    bpy.data.objects.remove(bpy.data.objects['cavity_m'], do_unlink=True)
    cav = bl.obj(bl.mesh('cav', a.reshape(-1, 6)[:, :3], f, a.reshape(-1, 6)[:, 3:5], dict(c=a.reshape(-1, 6)[:, 5]), MT.hollow()))
    names = ['cav', 'nest_m', 'nestleaves', 'strands']
    R = dict(cav=a, )
    for nme in names:
        o = bpy.data.objects[nme]
        (dr, ind), = bake_cubes('', None, None, 400, [o])
        v = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get('co', v)
        R[nme + '_v'], R[nme + '_l'] = v.reshape(-1, 3), dr + ind
        print('@@ den', nme, len(dr), dr.mean(0), ind.mean(0), '%.1f s' % (time.time() - t0), flush=True)
    np.savez(OUT + '/den.npz', **R)

if MODE == 'pano':
    import air
    air.haze()
    meta = json.loads(str(np.load(OUT + '/layout.npz')['meta']))
    own = ('trunk', 'limb', 'land', 'cavity', 'crown', 'log', 'br', 'sp', 'la', 'moss', 'hfern', 'cferns', 'ferns', 'my', 'bcap', 'bstem', 'acap', 'agill', 'astem', 'awart', 'play_ground')
    for o in bpy.data.objects:
        r = math.hypot(o.matrix_world[0][3] - C0[0], o.matrix_world[1][3] - C0[1])
        if (o.name.startswith('tr_') and r < NEAR_R) or (not o.name.startswith('tr_') and o.name.startswith(own)):
            o.visible_camera = False
    c = bpy.data.cameras.new('pano')
    c.type = 'PANO'
    c.panorama_type = 'EQUIRECTANGULAR'
    c.clip_start, c.clip_end = .1, 600
    c.latitude_min, c.latitude_max = math.radians(-22), math.radians(90)
    o = bl.obj(c, 'pano')
    o.location = (C0[0], C0[1], 3.2)
    o.rotation_euler = (math.pi / 2, 0, 0)                          # centre of the picture looks along +y
    sc.camera = o
    W = int(A[2])
    sc.render.resolution_x, sc.render.resolution_y = W, round(W * 112 / 360)
    sc.cycles.samples = int(A[3])
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 7
    vl = sc.view_layers[0]
    exr('16', 'ZIP')
    sc.render.filepath = OUT + '/pano.exr'
    bpy.ops.render.render(write_still=True)
    a = read(OUT + '/pano.exr', lambda c: 'Combined' in c and c[-1] in 'RGB')
    np.save(OUT + '/pano.npy', a.astype(np.float16))
    print('@@ pano', a.shape, np.percentile(a, [1, 10, 50, 90, 99, 99.9]), '%.1f s' % (time.time() - t0), flush=True)
