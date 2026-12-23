"""python textures.py ASSETDIR   Film textures -> compact web images. Normals are stored as two grey pictures, so no chroma is lost."""
import os, sys
import numpy as np, cv2
from scipy.ndimage import gaussian_filter
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEX, OUT = ROOT + '/build/tex/', sys.argv[1]
sys.path.insert(0, ROOT + '/src')
import leafshape as LS
os.makedirs(OUT, exist_ok=True)


def webp(name, a, q):
    cv2.imwrite(f'{OUT}/{name}.webp', a, [cv2.IMWRITE_WEBP_QUALITY, q])


def normal(h, px):
    """Slopes of a tiling height field (metres, metres per pixel) as two 8-bit pictures; row = +v, column = +u."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    n = 1 / np.sqrt(1 + dx * dx + dy * dy)
    e = lambda a: np.clip(a * 127.5 + 127.5, 0, 255).round().astype(np.uint8)
    return e(-dx * n), e(-dy * n)


# bark: picture row 0 is v = 0, as in the geometry (the film shows its colour upside down against its relief)
col = cv2.imread(TEX + 'bark_col.png')
webp('bark_col', col, 88)
h = np.load(TEX + 'bark_h.npy')
wrapg = lambda a, s: gaussian_filter(a, s, mode='wrap')
fine = h - wrapg(h, 14.)                                         # what the 6 mm surface mesh cannot carry itself
nx, ny = normal(fine, .8 / 2048)
webp('bark_nx', nx, 80); webp('bark_ny', ny, 80)
cav = np.clip((h - wrapg(h, 26.)) / .0075 * 127 + 150, 0, 255).astype(np.uint8)
webp('bark_cav', cv2.resize(cav, (1024, 2048), interpolation=cv2.INTER_AREA), 84)
full = cv2.resize(h, (1024, 2048), interpolation=cv2.INTER_AREA)
nx, ny = normal(full, .8 / 1024)
webp('barkfar_nx', nx, 84); webp('barkfar_ny', ny, 84)
mh = cv2.imread(TEX + 'bark_micro_h.png', -1).astype(float) / 65535
mv = cv2.imread(TEX + 'bark_micro_v.png', -1)
nx, ny = normal(mh * .0009, .1 / 1024)
webp('micro_nx', nx, 88); webp('micro_ny', ny, 88); webp('micro_v', mv, 84)

# leaves: atlas turned so that row 0 is v = 0; second picture: veins, third: signed distance to the outline (128 = edge)
leaf, vein = cv2.imread(TEX + 'leaf_col.png')[::-1], cv2.imread(TEX + 'leaf_vein.png', -1)[::-1]
CW, CH = 1024, 640
mask = np.zeros((CH * 2, CW * 4), np.uint8)
for c in range(8):
    k = 4
    t = np.linspace(0, 1, 700)
    a, b = np.stack(LS.planform(t, np.ones_like(t), c), 1), np.stack(LS.planform(t[::-1], -np.ones_like(t), c), 1)
    P = np.concatenate([a, b])
    st = np.linspace(-.125, .03, 12)
    w = np.interp(st, [-.125, .03], [.0125, .009])
    S_ = np.concatenate([np.stack([st, w], 1), np.stack([st[::-1], -w[::-1]], 1)])
    m = np.zeros((CH * k // 2, CW * k // 2), np.uint8)
    for q in (P, S_):
        z = np.stack([(q[:, 0] - LS.X0) / (LS.X1 - LS.X0) * CW, (q[:, 1] + LS.YR) / (2 * LS.YR) * CH], 1) * (k / 2)
        cv2.fillPoly(m, [np.int32(z * 16)], 255, cv2.LINE_AA, 4)
    d = cv2.distanceTransform((m > 127).astype(np.uint8), cv2.DIST_L2, 5) - cv2.distanceTransform((m <= 127).astype(np.uint8), cv2.DIST_L2, 5)
    d = cv2.resize(d.astype(np.float32), (CW, CH), interpolation=cv2.INTER_AREA) / (k / 2)
    y, x = (c // 4) * CH, (c % 4) * CW
    mask[y:y + CH, x:x + CW] = np.clip(128 + d * 6, 0, 255)
webp('leaf_col', leaf, 90); webp('leaf_vein', vein, 72); webp('leaf_sdf', mask, 92)

hc, hh = cv2.imread(TEX + 'humus_col.png'), np.load(TEX + 'humus_h.npy')
nx, ny = normal(cv2.resize(hh, (1024, 1024), interpolation=cv2.INTER_AREA) * 1.4, 1 / 1024)
webp('humus_col', hc, 84); webp('humus_nx', nx, 80); webp('humus_ny', ny, 80)

# a tile of the leaf carpet seen from above, for the ground beyond the single leaves
N, SZ = 2048, 2.0
g = np.random.default_rng(12)
col = cv2.resize(np.tile(hc, (2, 2, 1)), (N, N), interpolation=cv2.INTER_AREA).astype(np.float32) * .8
hgt = np.zeros((N, N), np.float32)
nrm = np.zeros((N, N, 2), np.float32)
small = [cv2.resize(leaf[(c // 4) * CH:(c // 4 + 1) * CH, (c % 4) * CW:(c % 4 + 1) * CW], (256, 160), interpolation=cv2.INTER_AREA) for c in range(8)]
sm = [cv2.resize(mask[(c // 4) * CH:(c // 4 + 1) * CH, (c % 4) * CW:(c % 4 + 1) * CW], (256, 160), interpolation=cv2.INTER_AREA) for c in range(8)]
n = 2300
for i in range(n):
    c = int(g.choice([2, 3, 4, 5, 6, 7], p=[.04, .09, .25, .30, .17, .15]))
    L = g.uniform(.075, .125) / SZ * N * 1.18
    a = g.uniform(0, 2 * np.pi)
    s = L / 256
    M = np.array([[np.cos(a) * s, -np.sin(a) * s], [np.sin(a) * s, np.cos(a) * s]])
    ce = g.uniform(0, N, 2)
    r = int(L * .62) + 2
    o = np.floor(ce).astype(int) - r
    T = np.column_stack([M, (ce - o) - M @ [128, 80]])
    size = (2 * r, 2 * r)
    A = cv2.warpAffine(small[c], T, size, flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    W = np.clip((cv2.warpAffine(sm[c], T, size, flags=cv2.INTER_LINEAR, borderValue=0).astype(np.float32) - 116) / 24, 0, 1)
    yy, xx = (np.arange(2 * r) + o[1]) % N, (np.arange(2 * r) + o[0]) % N
    ix = np.ix_(yy, xx)
    tilt = g.normal(0, .30, 2)
    sh = cv2.GaussianBlur(W, (0, 0), 7) * .55
    col[ix] = col[ix] * (1 - sh[..., None]) * (1 - W[..., None]) + A * g.uniform(.74, 1.16) * W[..., None]
    X_, Y_ = np.meshgrid(np.arange(2 * r) - r, np.arange(2 * r) - r)
    bend = (np.stack([X_, Y_], -1) / r) * g.normal(0, .45)
    nrm[ix] = nrm[ix] * (1 - W[..., None]) + (tilt + bend) * W[..., None]
webp('carpet_col', np.clip(col, 0, 255).astype(np.uint8), 84)
e = lambda a: np.clip(a * 127.5 + 127.5, 0, 255).astype(np.uint8)
ln = np.sqrt(1 + (nrm ** 2).sum(-1))
webp('carpet_nx', e(nrm[..., 0] / ln), 80); webp('carpet_ny', e(nrm[..., 1] / ln), 80)
print({f: os.path.getsize(f'{OUT}/{f}') // 1024 for f in sorted(os.listdir(OUT)) if f.endswith('.webp')})
