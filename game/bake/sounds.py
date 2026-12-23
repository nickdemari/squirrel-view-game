"""python sounds.py ASSETDIR   The film's own synthesiser, played for a game: single paw touches, calls and loops instead of one 30 s track."""
import os, sys, subprocess, tempfile, wave
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.abspath(sys.argv[1])
sys.path.insert(0, ROOT + '/src')
sys.argv = ['audio.py', '/dev/null']
import audio as A
from audio import SR, ring, burst, put, thump, claws, moss, crunch, shell, noise, band, flut, hump, ss, rng, tone, note, drift, st
from scipy.signal import fftconvolve


def save(name, x, rate='96k', peak=.9, gain=None):
    x = np.asarray(x, float)
    x = x[:, None] if x.ndim == 1 else x
    x = x * (peak / (np.abs(x).max() + 1e-9) if gain is None else gain)
    p = tempfile.mktemp('.wav')
    w = wave.open(p, 'wb'); w.setnchannels(x.shape[1]); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', p, '-c:a', 'libmp3lame', '-b:a', rate, f'{OUT}/{name}.mp3'], check=True)
    os.remove(p)


def strip(items, slot):
    """Several one-shots in one file, each in a slot of equal length."""
    o = np.zeros(int(len(items) * slot * SR))
    for i, x in enumerate(items):
        x = x[:int(slot * SR) - 200]
        put(o, i * slot, x / (np.abs(x).max() + 1e-9) * .9)
    return o


g = rng(5)
save('claws', strip([claws(g) for _ in range(10)], .25))
save('moss', strip([moss(g) for _ in range(8)], .25))
save('crunch', strip([crunch(g, s) for s in (.8, 1, 1.1, .9, 1.2, .7, 1, 1.3, .85, 1.05)], .5))
save('shell', strip([shell(g) for _ in range(6)] + [shell(g, True) for _ in range(6)], .2))
q = lambda d: np.arange(int(d * SR)) / SR


def landing(leafy):
    x = np.zeros(int(1.6 * SR)); f = 58 + 92 * np.exp(-q(.5) / .035)
    put(x, 0, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-q(.5) / .085), 1.); put(x, 0, burst(.3, 90, 900, g, .001, .035), .30); put(x, 0, burst(.2, 900, 6000, g, .001, .014), .10)
    for a in (0, .012, .031, .052, .085):
        put(x, a, claws(g, 1.3), .34)
    z = np.linspace(0, 1, int(1.5 * SR))
    put(x, .02, A.rustle(1.5, g, dens=1.7) * (1 - z) ** 2, .75)
    if leafy:
        put(x, 0, crunch(g, 2.4), .9); put(x, .03, crunch(g, 1.8), .7)
    return x


save('land_branch', landing(False)); save('land_ground', landing(True))
x = np.zeros(int(1.2 * SR))
for a in (0, .03, .055): put(x, a, claws(g, 1.7, 9), .42)
z = np.linspace(0, 1, int(1.1 * SR)); put(x, .015, A.rustle(1.1, g) * (1 - z) ** 1.6, .42)
save('leap', x)
save('rustle', strip([A.rustle(.7, g, dens=1.2) * hump(int(.7 * SR), .2, .6) for _ in range(4)], .8))


def beat(s=1.):
    x = np.zeros(int(.5 * SR))
    for off, f, k in ((0, 62, 1.), (.105 / s, 78, .62)):
        w = np.arange(int(.30 / s * SR)) / SR; ph = 2 * np.pi * np.cumsum(f * s * (1 + .9 * np.exp(-w * s / .018))) / SR
        put(x, off, np.tanh(2.2 * np.sin(ph) * np.exp(-w * s / .045) * (1 - np.exp(-w / .003))) + .10 * burst(len(w) / SR, 90, 420, g, .003, .016), k)
    return x


save('heart', beat())


def puff(d, out=True, sharp=False):
    n = int(d * SR)
    f = (lambda f: band(320, 1500, 1)(f) + .55 * band(1300, 2400, 2)(f)) if out else (lambda f: .6 * band(700, 2100, 1)(f) + .7 * band(2300, 4600, 2)(f))
    return noise(n, g.integers(1 << 30), f) * (hump(n, .10, .55) if sharp else hump(n, .38, .5)) ** 1.4


save('breath', strip([puff(.14, False), puff(.16), puff(.13, False), puff(.15), puff(.30, False), puff(.42), puff(.085, False, True), puff(.085, False, True)], .5))
sn = np.zeros(int(1.1 * SR))
for a in (0, .125, .26, .40, .56, .70): put(sn, a, puff(.085, False, True), 1.); put(sn, a + .075, puff(.045, True), .4)
save('sniff', sn)

# calls, with the wood's own echo
echo = lambda x: np.stack([np.r_[x, np.zeros(int(.8 * SR))]] * 2, 1) * .75 + np.stack([fftconvolve(np.r_[x, np.zeros(int(.8 * SR))], A.FAR[:, k])[:len(x) + int(.8 * SR)] for k in range(2)], 1) * .8


def scream(d, f0, seed):
    n = int(d * SR); w = np.linspace(0, 1, n); f = f0 * (1 + .10 * np.sin(np.pi * w) - .14 * w) * (1 + .035 * noise(n, seed, band(40, 260, 1))); ph = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sin(k * ph + k) * a for k, a in ((1, .5), (2, 1.), (3, .8), (4, .45), (5, .25)))
    return (x * (.55 + .45 * np.sin(2 * np.pi * 118 * w * d) ** 2) * .5 + noise(n, seed + 1, band(1400, 5200, 1)) * .42) * hump(n, .06, .25)


s = np.zeros(int(2.2 * SR)); put(s, 0, scream(.40, 1080, 2133)); put(s, .53, scream(.36, 1130, 2186), .8); put(s, 1.5, scream(.34, 1060, 2295), .4)
save('jay', echo(s))


def hawkcall(seed):
    n = int(1.02 * SR); w = np.linspace(0, 1, n); f = (2350 + 900 * ss(0, .10, w) - 1130 * w ** 1.25) * (1 + .012 * noise(n, seed, band(50, 170, 1))); ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) + .55 * np.sin(2 * ph + .4) + .28 * np.sin(3 * ph) + .10 * np.sin(4 * ph)) * (.8 + .2 * noise(n, seed + 1, band(60, 300, 1))) * hump(n, .07, .55)


save('hawk', echo(hawkcall(71)))
x = np.zeros(int(1.4 * SR))
for i, a in enumerate((0, .21, .42, .62, .80)):
    m = int(.36 * SR); w = np.linspace(0, 1, m); e = ss(0, .32, w) * (1 - ss(.36, 1, w)); put(x, a, noise(m, 700 + i, band(55, 330, 2)) * e + noise(m, 800 + i, band(500, 1900, 1)) * e ** 1.6 * .28, .7 + .08 * i)
save('wings', x)
n = int(1.5 * SR); w = np.linspace(0, 1, n)
save('stoop', noise(n, 91, lambda f: band(300, 3800, 1)(f)) * w ** 2.4 * (1 - ss(.94, 1, w)) + .5 * noise(n, 92, band(90, 420, 1)) * w ** 3 * (1 - ss(.95, 1, w)))
c = 0; n = int(.7 * SR)
cr = sum(np.sin(2 * np.pi * np.cumsum(f0 * (1 + .10 * np.sin(2 * np.pi * 1.3 * q(.7)[:n])) * (1 + .05 * noise(n, 60 + j, band(5, 40)))) / SR) * a for j, (f0, a) in enumerate(((172, 1.), (346, .6), (517, .45), (694, .25)))) * np.clip(noise(n, 66, band(18, 55, 1)), 0, 3) ** 1.5 * hump(n, .1, .6)
save('creak', cr)


def loop(x, fade=2.5):
    """Folds the end over the start, so that the file can run round."""
    k = int(fade * SR); w = np.linspace(0, 1, k)[:, None] if x.ndim == 2 else np.linspace(0, 1, k)
    y = x[:-k].copy(); y[:k] = y[:k] * np.sqrt(w) + x[-k:] * np.sqrt(1 - w)
    return y


# loops: the wood's wind and leaves, its birds, and the air in the ears
def wind(sec):
    n = int(sec * SR); gu = np.exp(.30 * drift(11, .16, n) + .13 * drift(12, .6, n)); gu /= gu.mean(); o = np.empty((n, 2))
    for k in range(2):
        a = noise(n, 20 + k, band(70, 420, 1)) * gu * .60 + noise(n, 22 + k, band(350, 1500, 1)) * gu ** 1.4 * .28
        o[:, k] = a + noise(n, 28 + k, band(1900, 6800, 1)) * gu ** 1.9 * flut(n, 24 + k, 4, 38, .85) * .20 + noise(n, 30 + k, band(4200, 11000, 1)) * gu ** 2.1 * flut(n, 26 + k, 9, 70, .95) * .085
    return o


save('wind', loop(wind(26.)), '112k', .7)
sec = 62.
A.WN = int(sec * SR)
o = np.zeros((A.WN, 2))
for fn, first, gap, pos, lev, seed in A.BIRDS:
    s = A.sung(fn, first, gap * 1.35, seed) * lev; d = np.hypot(pos[0], pos[1]); pan = pos[1] / d * .72; v = 10 / max(d, 2.)
    o[:, 0] += s * v * np.sqrt(.5 * (1 + pan)); o[:, 1] += s * v * np.sqrt(.5 * (1 - pan))
wet = np.stack([fftconvolve(o[:, k], A.FAR[:, k])[:A.WN] for k in range(2)], 1)
save('birds', loop(o * .42 + wet * .95), '112k', .8)
n = int(9 * SR); o = np.empty((n, 2))
for k in range(2):
    o[:, k] = sum(noise(n, 300 + 10 * k + j, band(f * .7, f * 1.4, 2)) * flut(n, 600 + 10 * k + j, 1.5 + f / 400, 9 + f / 90, .45) / (1 + (f / 900.) ** 1.1) for j, f in enumerate((90, 180, 360, 720, 1440, 2900)))
save('rush', loop(o, 1.5), '96k', .8)
tt = np.arange(int(12 * SR)) / SR
save('drone', np.sin(2 * np.pi * 41 * tt) + .6 * np.sin(2 * np.pi * 43.25 * tt) + .22 * np.sin(2 * np.pi * 87 * tt), '64k', .8)
print({f: os.path.getsize(f'{OUT}/{f}') // 1024 for f in sorted(os.listdir(OUT)) if f.endswith('.mp3')})
