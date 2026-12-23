"""python pack.py BAKEDIR ASSETDIR   Everything baked -> quantised JSON records, one per line: {n name, t type, s shape, lo, k, d base64}; value = lo + k * q."""
import base64, glob, json, os, sys
import numpy as np, cv2
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT + '/src')
from geometry_util import euler_mat, quat
from world import ground_z
from geo_consts import axis, radius
B, OUT = sys.argv[1], sys.argv[2]
G, L = dict(np.load(B + '/geo.npz')), dict(np.load(B + '/layout.npz'))


class File:
    def __init__(s, name): s.name, s.r = name, []

    def raw(s, n, a, t, lo=None, k=None):
        a = np.ascontiguousarray(a)
        e = dict(n=n, t=t, s=list(a.shape))
        if lo is not None:
            e['lo'], e['k'] = [float('%.7g' % v) for v in np.atleast_1d(lo)], [float('%.7g' % v) for v in np.atleast_1d(k)]
        e['d'] = base64.b64encode(a.tobytes()).decode()
        s.r.append(json.dumps(e, separators=(',', ':')))

    def q(s, n, a, bits=16, per=True, lo=None, hi=None):
        """Quantise; per = own range for each entry of the last axis."""
        a = np.asarray(a, np.float64)
        ax = tuple(range(a.ndim - 1)) if per and a.ndim > 1 else None
        lo = a.min(ax) if lo is None else np.asarray(lo, float)
        hi = a.max(ax) if hi is None else np.asarray(hi, float)
        m = 2 ** bits - 1
        k = np.maximum(hi - lo, 1e-12) / m
        s.raw(n, np.clip(np.rint((a - lo) / k), 0, m).astype(np.uint16 if bits == 16 else np.uint8), f'u{bits}', lo, k)

    def i(s, n, a):
        a = np.asarray(a)
        s.raw(n, a.astype(np.uint16) if a.max() < 65536 else a.astype(np.uint32), 'u16' if a.max() < 65536 else 'u32')

    def u8(s, n, a): s.raw(n, np.clip(np.rint(a), 0, 255).astype(np.uint8), 'u8')

    def f(s, n, a): s.raw(n, np.asarray(a, np.float32), 'f32')

    def done(s):
        p = f'{OUT}/{s.name}.json'
        open(p, 'w').write('[\n' + ',\n'.join(s.r) + '\n]\n')
        print(f'{s.name}.json {os.path.getsize(p) / 1e6:.2f} MB, {len(s.r)} records')


def tri(f): return np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]) if f.shape[1] == 4 else f


# ---------------------------------------------------------------- sunlight: mean over the sun's disc
fine, wide = ([dict(np.load(p)) for p in sorted(glob.glob(f'{B}/vis_{w}_*.npz'))] for w in ('fine', 'wide'))
print('sun samples', len(fine), len(wide))


def mean(S, k):
    a = np.stack([s[k] for s in S])
    ok = a != 255                                                # 255 = outside the window of that map
    n = ok.sum(0)
    return (a * ok).sum(0) * 255. / np.maximum(n, 1), n < len(S) * .6


SH = {k: v.shape[:-1] for k, v in np.load(B + '/points.npz').items()}
V = {k: mean(fine, k)[0].reshape(SH[k]) for k in fine[0] if k != 'leaves'}
lf, bad = mean(fine, 'leaves')
V['leaves'] = np.where(bad, mean(wide, 'leaves')[0], lf)
V['stems'] = mean(wide, 'stems')[0].reshape(SH['stems'])
# how much of the sky a point sees (16 directions, weighted by height); 4 bits beside 4 bits of sun for the leaves
sf, sw = ([dict(np.load(p)) for p in sorted(glob.glob(f'{B}/sky_{w}_*.npz'))] for w in ('fine', 'wide'))
SK = {k: mean(sf, k)[0].reshape(SH[k]) / 255 for k in sf[0] if k != 'leaves'}
a, bad = mean(sf, 'leaves')
sk = np.where(bad, mean(sw, 'leaves')[0], a) / 255
print('sky seen: leaves %.2f' % sk.mean(), {k: round(float(v.mean()), 2) for k, v in SK.items()}, 'samples', len(sf), len(sw))
sk = np.clip(sk / .75, 0, 1)
V['leaves'] = np.rint(V['leaves'] / 255 * 15) + 16 * np.rint(sk * 15)
cv2.imwrite(OUT + '/sky_ground.webp', cv2.resize((SK['ground'].T * 255).round().astype(np.uint8), (770, 450), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 90])
cv2.imwrite(OUT + '/sun_ground.webp', V['ground'].T.round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])


# ---------------------------------------------------------------- the two oaks
O = File('oak')
for k in ('trunk', 'nb'):
    O.q(k + '_r', G[k + '_r'], per=False)
    O.u8(k + '_moss', G[k + '_moss'] * 255)
    O.u8(k + '_sun', V[k]); O.u8(k + '_sky', np.clip(SK[k] / .5, 0, 1) * 255)
O.u8('trunk_hole', np.clip(G['trunk_q'], 0, 5) * 51)
O.f('nb_c', G['nb_c'])
for k in ('limb', 'land'):
    A = G[k]
    O.q(k + '_v', A[..., :3]); O.u8(k + '_moss', A[..., 5] * 255); O.f(k + '_uvy', A[:, 0, 4]); O.f(k + '_s', G[k + '_s']); O.u8(k + '_sun', V[k]); O.u8(k + '_sky', np.clip(SK[k] / .7, 0, 1) * 255)


def scat(F, name, pos, eul, scl, idx, sun=None):
    n = len(pos)
    o = np.lexsort((np.floor(pos[:, 1]), np.floor(pos[:, 0])))            # square metre by square metre
    F.q(name + '_p', pos[o]); F.raw(name + '_q', np.rint(quat(euler_mat(eul))[o] * 127).astype(np.int8), 'i8')
    F.q(name + '_s', scl[o, 0], 8, False); F.u8(name + '_i', idx[o])
    if sun is not None:
        F.u8(name + '_sun', sun[o])


for k in ('moss_limb', 'moss_land', 'moss_trunk'):
    scat(O, k, *(L[f's_{k}_{q}'] for q in ('pos', 'eul', 'scl', 'idx')), V[k])
O.done()

# ---------------------------------------------------------------- forest floor
F = File('floor')
F.f('play', L['play']); F.q('ground_z', G['ground_z'], per=False); F.f('litter_params', G['litter_params']); F.f('leaf_hull', G['leaf_hull']); F.f('cover', L['cover'])
for name, ks in (('litter', ['litter']), ('gmoss', ['gmoss']), ('sorrel', ['sorrel', 'wsorrel']), ('sticks', ['sticks']), ('grass', ['grass']), ('ferns', ['hfern', 'cferns', 'ferns'])):
    a = [np.concatenate([L[f's_{k}_{q}'] for k in ks]) for q in ('pos', 'eul', 'scl', 'idx')]
    scat(F, name, *a)
for k in ('moss0', 'moss1', 'moss2', 'fern0', 'fern1', 'fern2', 'sorrel0', 'sorrel1', 'stick', 'grass'):
    F.q(k + '_v', G[k + '_v'])
    F.u8(k + '_c', np.clip(G[k + '_c'], 0, 2) * 127)
    if k + '_uv' in G and k[:4] != 'stic':
        F.u8(k + '_uv', np.clip(G[k + '_uv'], 0, 1) * 255)
F.f('shrooms', L['shrooms'])


def nz2(x, y, s, seed=0):                                         # src/floor.py
    g = np.random.default_rng(seed); z = 0
    for k in range(7): a, f, p = g.uniform(0, 6.28), s * g.uniform(.6, 1.7), g.uniform(0, 6.28); z = z + np.sin((x * np.cos(a) + y * np.sin(a)) * f + p + 1.3 * np.sin((y * np.cos(a) - x * np.sin(a)) * f * .6 + p * 2))
    return .5 + z / 9


x0, x1, y0, y1, st = L['play']
X, Y = np.meshgrid(np.arange(x0, x1 + 1e-6, st), np.arange(y0, y1 + 1e-6, st), indexing='ij')
t = np.clip((nz2(X, Y, 5.5, 3) - .60) / .12, 0, 1)
F.u8('ground_moss', t * t * (3 - 2 * t) * 255)
for k in ('my0', 'my1', 'my2', 'my3', 'bo', 'am'):
    F.q(f'x_{k}_v', G[f'x_{k}_v']); F.i(f'x_{k}_f', tri(G[f'x_{k}_f'])); F.u8(f'x_{k}_c', G[f'x_{k}_c'] * 255); F.u8(f'x_{k}_u', G[f'x_{k}_u'] * 255); F.u8(f'x_{k}_m', G[f'x_{k}_mat'])
F.q('acorn_v', G['acorn_v']); F.i('acorn_f', tri(G['acorn_f'])); F.u8('acorn_c', G['acorn_c'] * 255); F.q('acorn_uv', G['acorn_uv']); F.u8('acorn_m', G['acorn_mat'])
meta = json.loads(str(L['meta']))
F.f('log_M', next(m for (n, _), m in zip(meta['objects'], L['obj_M']) if n == 'log'))
F.done()

# ---------------------------------------------------------------- trees
W = File('trees')
kinds = [k for k in ('oakA', 'oakB', 'oakC', 'under', 'under2', 'br0', 'br1', 'br2', 'sp0', 'sp1', 'sp2', 'sp3', 'sp4', 'sp5')]
octa = lambda n: (lambda p: np.where(n[:, 2:3] < 0, (1 - np.abs(p[:, ::-1])) * np.where(p >= 0, 1, -1), p))(n[:, :2] / np.abs(n).sum(1, keepdims=True))
for k in kinds:
    t = lambda q: G[f't_{k}_{q}']
    W.q(k + '_p', t('pos')); W.u8(k + '_ax', octa(t('ax')) * 127.5 + 127.5); W.u8(k + '_nr', octa(t('nr')) * 127.5 + 127.5)
    W.q(k + '_sz', t('size'), 8, False); W.u8(k + '_tc', np.floor(t('tint') * 31.99) * 8 + t('cell'))
    for q in ('hi', 'lo'):
        if f't_{k}_{q}_v' in G:
            W.q(f'{k}_{q}_v', t(q + '_v')); W.i(f'{k}_{q}_f', tri(t(q + '_f'))); W.q(f'{k}_{q}_uv', t(q + '_uv'))
W.raw('tree_kind', np.array([kinds.index(k) for k in G['tree_kind']], np.uint8), 'u8')
W.f('tree_M', G['tree_M'][:, :3]); W.u8('tree_flag', G['tree_flag']); W.u8('stem_sun', V['stems'])
for q in ('v', 'uv', 'f'):
    getattr(W, 'i' if q == 'f' else 'q')('crown_' + q, L['m_crown_' + q])
W.done()
S = File('leafsun')
S.u8('leaf_sun', V['leaves'])
S.done()

# ---------------------------------------------------------------- bounce light
P = File('light')
for k in ('play', 'wide'):
    d = dict(np.load(f'{B}/probes_{k}.npz'))
    a = d['direct'] + d['indirect']
    X, Y, Z = np.meshgrid(d['x'], d['y'], d['z'], indexing='ij')
    ok = np.ones(X.shape, bool)
    if k == 'play':                                              # probes inside wood or soil know nothing: they take over their neighbours
        c = axis(Z); ok &= np.hypot(X - c[..., 0], Y - c[..., 1]) > radius(Z) + .02
        zi = np.interp(Z, G['nb_z'], np.arange(len(G['nb_z']))).round().astype(int)
        ok &= np.hypot(X - G['nb_c'][zi, 0], Y - G['nb_c'][zi, 1]) > .36
        ok &= Z > ground_z(X, Y) + .015
    a = np.where(ok[..., None, None], a, 0); w = ok.astype(float)
    for _ in range(4):
        s, n = np.zeros_like(a), np.zeros_like(w)
        for axn in range(3):
            for d1 in (1, -1):
                r = np.roll(a * w[..., None, None], d1, axn); rw = np.roll(w, d1, axn)
                sl = [slice(None)] * 3; sl[axn] = 0 if d1 == 1 else -1
                rw[tuple(sl)] = 0; r[tuple(sl)] = 0
                s += r; n += rw
        f = (w == 0) & (n > 0)
        a[f] = s[f] / n[f][:, None, None]; w[f] = 1
    print('probes', k, a.shape, 'invalid', (~ok).sum(), 'mean', a.mean((0, 1, 2)).round(3).tolist(), 'max', a.max())
    top = np.quantile(a, .9995)
    P.raw(f'probe_{k}', np.clip(np.rint(np.sqrt(np.clip(a / top, 0, 1)) * 255), 0, 255).astype(np.uint8), 'u8', [0], [top])
    P.f(f'probe_{k}_x', d['x']); P.f(f'probe_{k}_y', d['y']); P.f(f'probe_{k}_z', d['z'])
m = dict(np.load(B + '/shaftmap.npz'))
P.q('shaft', np.clip(m['z'], 90, 250), 8, False, 90, 250)
P.f('shaft_R', m['R']); P.f('shaft_ce', np.r_[m['ce'], m['size'], m['dist']])
P.done()
lut = dict(np.load(ROOT + '/build/agx.npz'))
a = lut['mhc']                                                   # [r][g][b] over log2 -14 .. 8
cv2.imwrite(OUT + '/agx.png', np.clip(a.transpose(2, 1, 0, 3).reshape(65 * 65, 65, 3)[..., ::-1] * 255 + .5, 0, 255).astype(np.uint8))

# ---------------------------------------------------------------- the hollow
N = File('den')
d = dict(np.load(B + '/den.npz'))


def lit(n, a): N.raw(n, np.clip(np.rint(np.sqrt(np.clip(a / 1.5, 0, 1)) * 255), 0, 255).astype(np.uint8), 'u8', [0], [1.5])


a = d['cav']
N.q('cav_v', a[..., :3]); N.q('cav_c', a[..., 5], 8, False); lit('cav_l', d['cav_l'].reshape(*a.shape[:2], 3))
nst = dict(np.load(ROOT + '/build/geo/nest.npz'))
N.q('nest_v', d['nest_m_v']); N.i('nest_f', tri(nst['m_f'])); lit('nest_l', d['nest_m_l'])


def near(v, l, q):
    from scipy.spatial import cKDTree
    return l[cKDTree(v).query(q)[1]]


for k, n in (('nestleaves', 'nl'), ('strands', 'st')):
    v = L[f'm_{k}_v']
    f, uv, c = (L[f'm_{k}_{q}'] for q in ('f', 'uv', 'c'))
    if n == 'nl':                                                # 73 x 13 vertices a leaf (and its stalk) -> 15 x 5
        i = (np.r_[np.arange(0, 73, 6), 70, 72][:, None] * 13 + np.array([0, 3, 6, 9, 12])).ravel(); i.sort()
        j = (np.arange(len(v) // 969)[:, None] * 969 + i).ravel()
        r = np.arange(14)[:, None] * 5 + np.arange(4); r = r.ravel()
        t = np.concatenate([np.stack([r, r + 1, r + 6], 1), np.stack([r, r + 6, r + 5], 1)])
        f = (t[None] + (np.arange(len(v) // 969) * 75)[:, None, None]).reshape(-1, 3)
        v, uv, c = v[j], uv[j], c[j]
    N.q(n + '_v', v); N.i(n + '_f', f); N.q(n + '_uv', uv); N.u8(n + '_c', c * 255); lit(n + '_l', near(d[k + '_v'], d[k + '_l'], v))
N.f('nestM', L['nestM']); N.f('nestH', nst['H']); N.f('nesthx', nst['hx']); N.f('nesthy', nst['hy'])
N.done()

# ---------------------------------------------------------------- hawk
K = File('hawk')
for k in 'bah':
    n = 'hawk' + k
    K.q(k + '_v', L[f'm_{n}_v']); K.i(k + '_f', L[f'm_{n}_f']); K.q(k + '_uv', L[f'm_{n}_uv']); K.u8(k + '_c', L[f'm_{n}_c'] * 255); K.u8(k + '_k', L[f'm_{n}_k'] * 255)
K.f('joints', L['hawk_joints'])
K.done()

# ---------------------------------------------------------------- forelimb: skin, claws, coat
A = File('paw')
p = dict(np.load(ROOT + '/build/geo/paw.npz'))
A.q('v', p['V']); A.i('f', p['F'])
o = np.argsort(-p['W'], 1)[:, :4]
w = np.take_along_axis(p['W'], o, 1); w = w / w.sum(1, keepdims=True)
A.u8('wi', o); A.u8('ww', w * 255)
A.f('H', p['H']); A.f('T', p['T']); A.u8('par', p['PAR'] + 1)
A.q('cv', p['CV']); A.i('cf', tri(p['CF'])); A.u8('cb', p['CB']); A.u8('cc', p['CC'] * 255)
E = p['V'][p['F'][p['ti']]].astype(float)
root = (E * p['ba'][..., None]).sum(1)
un = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
e = un(E[:, 1] - E[:, 0]); nn = un(np.cross(E[:, 1] - E[:, 0], E[:, 2] - E[:, 0])); fr = np.stack([e, np.cross(nn, e), nn], 1)
off = np.einsum('nki,nij->nkj', p['loc'].astype(float), fr)
off = off - off[:, :1]
g = np.random.default_rng(3); r = g.permutation(len(root))       # any prefix is a fair thinning of the coat
hw = np.einsum('nk,nkb->nb', p['ba'], p['W'][p['F'][p['ti']]]); hi = np.argsort(-hw, 1)[:, :2]; h2 = np.take_along_axis(hw, hi, 1); h2 /= h2.sum(1, keepdims=True)
A.q('h_r', root[r]); A.q('h_o', off[r][:, 1:], 8); A.raw('h_n', np.rint(nn[r] * 127).astype(np.int8), 'i8')
A.u8('h_b', np.column_stack([hi, h2[:, 0] * 255])[r]); A.q('h_x', p['hx'][r], 8, False); A.u8('h_z', p['hz'][r] * 127.5 + 127.5); A.u8('h_h', np.clip(p['hue'][r], 0, 1.5) * 170)
A.done()

# ---------------------------------------------------------------- the far wood
if os.path.exists(B + '/pano.npy'):
    a = np.load(B + '/pano.npy').astype(np.float32)
    c = np.clip(a / 4., 0, 1) ** (1 / 2.4) * 255
    c = c + np.random.default_rng(0).uniform(-.5, .5, c.shape)
    cv2.imwrite(OUT + '/pano.webp', np.clip(np.rint(c), 0, 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 88])
    print('pano', a.shape, os.path.getsize(OUT + '/pano.webp') / 1e6)
print('total MB', sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(OUT) for f in fs) / 1e6)
