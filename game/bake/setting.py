"""Builds the film's set for the game: same generators, same seeds, but the dressed forest floor covers the whole playable wood.
Shared by layout.py (records where everything stands) and light.py (path traces the light)."""
import compat
from compat import ROOT, SCATTERS, np
import math
import bpy
from mathutils import Matrix, Vector, Euler
import bl
import stage as ST
import floor as FL
import mats as MT
from world import ground_z, path_dist, ACORN, PATH_A
from geo_consts import limb_axis, limb_r, land_axis, axis, radius

PLAY = (-2.6, 12.8, -4.3, 4.7)                       # x0, x1, y0, y1 of the dressed ground, metres
STEP = .02                                           # its height grid
NB = np.array([10.22, -.12])                         # foot of the neighbour oak
AREA = (PLAY[1] - PLAY[0]) * (PLAY[3] - PLAY[2])
FILM_AREA = 4.88 * 4.38
_H = np.load(ROOT + '/build/tex/humus_h.npy').astype(float)
_H = (_H - _H.mean()) * 1.4


def humus(x, y):
    """Bilinear lookup of the humus relief, one tile per metre."""
    n = _H.shape[0]
    u, v = (np.asarray(x, float) % 1) * n, (np.asarray(y, float) % 1) * n
    i, j = np.floor(v).astype(int), np.floor(u).astype(int)
    a, b = v - i, u - j
    i0, i1, j0, j1 = i % n, (i + 1) % n, j % n, (j + 1) % n
    return (_H[i0, j0] * (1 - b) + _H[i0, j1] * b) * (1 - a) + (_H[i1, j0] * (1 - b) + _H[i1, j1] * b) * a


def gz(x, y):
    return ground_z(np.asarray(x, float), np.asarray(y, float)) + humus(x, y)


def patch(g, n):
    e = .05
    return g.uniform(PLAY[0] + e, PLAY[1] - e, n), g.uniform(PLAY[2] + e, PLAY[3] - e, n)


def off_trunk(x, y, r=.40):
    return (np.hypot(x, y) > r) & (np.hypot(x - NB[0], y - NB[1]) > r)


FL.gz, FL.patch, FL.off_trunk = gz, patch, off_trunk


def clear_of(x, y, spots, r):
    return all(math.hypot(x - a, y - b) > r for a, b in spots)


def cover_clumps(seed=151, n=26):
    """Big ferns to hide under when the hawk comes, spread evenly over the playable ground."""
    g = np.random.default_rng(seed)
    C = [tuple(FL.pc(s, d)) for s, d in ((.98, .30), (1.75, .50), (3.16, .16), (3.39, -.40), (1.55, -.55), (.30, .62), (2.45, -.62))]
    own, tries = [], 0
    while len(own) < n and tries < 6000:
        tries += 1
        x, y = g.uniform(PLAY[0] + .7, PLAY[1] - .7), g.uniform(PLAY[2] + .7, PLAY[3] - .7)
        if not off_trunk(np.array(x), np.array(y), .75) or not clear_of(x, y, C, 1.35):
            continue
        if path_dist(np.array(x), np.array(y)) < .28:
            continue
        C.append((x, y))
        own.append((x, y))
    pos, eu, sc, ix = [], [], [], []
    for x, y in own:
        k, t0 = g.uniform(.50, .64), g.uniform(0, 6.28)
        for j in range(int(g.integers(9, 13))):
            t = t0 + j * 2.39996 + g.uniform(-.2, .2)
            le = g.uniform(-.30, .22)
            X = np.array([[math.cos(t) * math.cos(le), math.sin(t) * math.cos(le), -math.sin(le)]])
            p = (x + .018 * math.cos(t), y + .018 * math.sin(t))
            pos.append((*p, float(gz(*p)) - .01))
            eu.append(bl.euler_from(X, np.array([[0, 0, 1.]]))[0])
            sc.append(k * g.uniform(.74, 1.1))
            ix.append(g.integers(0, 4))
    bl.scatter('cferns', [bl.part('fern', f'F{i}', FL.FERNM()) for i in range(4)], pos, eu, sc, ix)
    return np.array(own)


def wide_sorrel(seed=141, patches=44):
    g = np.random.default_rng(seed)
    X = []
    for _ in range(patches):
        x, y = patch(g, 1)
        X.append(np.column_stack([x, y]) + g.normal(0, g.uniform(.09, .20), (int(g.integers(50, 130)), 2)))
    X = np.concatenate(X)
    m = off_trunk(X[:, 0], X[:, 1], .5) & (X[:, 0] > PLAY[0]) & (X[:, 0] < PLAY[1]) & (X[:, 1] > PLAY[2]) & (X[:, 1] < PLAY[3])
    X = X[m]
    n = len(X)
    bl.scatter('wsorrel', [bl.part('sorrel', f'S{i}', MT.green('sorrel', (.050, .125, .016), (.115, .225, .030), .46, .42, 1.55)) for i in range(5)],
               np.stack([X[:, 0], X[:, 1], gz(*X.T) - .002], 1), FL.frames_up(g, n, .10), g.uniform(.8, 1.35, n), g.integers(0, 5, n))


SHROOMS = []


def wide_shrooms(seed=171):
    """More mushrooms in the film's three kinds, away from its own path."""
    g = np.random.default_rng(seed)

    def note(kind, k, x, y, z, s):
        SHROOMS.append((kind, k, x, y, z, s, g.uniform(0, 6.28), g.normal(0, .09), g.normal(0, .09)))
    P = FL.pc
    spots = [(P(.56, -.135), 13, .038), (P(1.40, .20), 7, .03), (P(FL.LEN + .20, .17), 9, .032)]
    for _ in range(15):
        x, y = patch(g, 1)
        spots.append((np.array([x[0], y[0]]), int(g.integers(5, 13)), g.uniform(.028, .045)))
    for c, n, r in spots:
        if not off_trunk(*c, .45):
            continue
        own = []
        for _ in range(400):
            q = c + g.normal(0, r, 2)
            if all(np.hypot(*(q - p)) > .017 for p in own):
                own.append(q)
            if len(own) == n:
                break
        for q in own:
            note('my', int(g.integers(0, 4)), *q, float(gz(*q)) - .002, g.uniform(.75, 1.35))
    for s, d, k in ((FL.LEN + .34, -.10, .92), (FL.LEN + .40, -.165, .62), (FL.LEN + .285, -.18, .45)):
        q = P(s, d)
        note('bo', 0, *q, float(gz(*q)) + .070 * k, k)
    for s, d, k in ((1.98, -.20, 1.05), (2.13, -.30, .70)):
        q = P(s, d)
        note('am', 0, *q, float(gz(*q)) + .076 * k, k)
    for _ in range(9):
        x, y = patch(g, 1)
        kind = g.choice(['bo', 'am'])
        for _ in range(int(g.integers(1, 4))):
            q = np.array([x[0], y[0]]) + g.normal(0, .07, 2)
            k = g.uniform(.5, 1.05)
            if off_trunk(*q, .5):
                note(kind, 0, *q, float(gz(*q)) + (.070 if kind == 'bo' else .076) * k, k)


def ground_mesh():
    """Playable ground on the 2 cm grid and the far ground around it."""
    x, y = np.arange(PLAY[0], PLAY[1] + 1e-6, STEP), np.arange(PLAY[2], PLAY[3] + 1e-6, STEP)
    X, Y = np.meshgrid(x, y, indexing='ij')
    n, m = X.shape
    q = np.arange(n * m).reshape(n, m)
    f = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4)
    v = np.stack([X, Y, gz(X, Y)], -1).reshape(-1, 3)
    return x, y, v, f


def build(litter=True):
    """The whole set. litter=False leaves out what only the game's own near shadows need."""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    ST.light(sun=9.5, sky=.21, col=(1.0, .83, .62))
    ST.home()
    ST.neighbour()
    ST.dress_moss()
    ST.forest()
    _, _, v, f = ground_mesh()
    bl.obj(bl.mesh('play_ground', v, f, v[:, :2], dict(c=0 * v[:, 0]), MT.humus()))
    far = bl.part('ground', 'far', MT.humus())
    o = bl.obj(far)
    o.location.z = -.02
    ins = lambda x, y, e=.35: (x > PLAY[0] + e) & (x < PLAY[1] - e) & (y > PLAY[2] + e) & (y < PLAY[3] - e)
    ST.carpet(keep=(lambda x, y: ~ins(x, y)) if litter else None)
    if litter:
        k = AREA / FILM_AREA
        FL.litter(n=int(9500 * k))
        FL.ground_moss(n=int(11000 * k))
        FL.sorrel()
        wide_sorrel()
        FL.sticks(n=int(150 * k))
    FL.fern_clumps()
    cover = cover_clumps()
    FL.herbs()
    FL.log()
    wide_shrooms()
    ST.twigs_near()
    bpy.context.view_layer.update()
    return cover
