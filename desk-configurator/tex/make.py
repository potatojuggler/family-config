# desk-configurator/tex/make.py
# Generates walnut.jpg / oak.jpg (colour) and *_r.jpg (roughness+bump). Colours sampled from the owner's desk photo.
import numpy as np
from PIL import Image
rng = np.random.default_rng(7)

def noise(h, w, sy, sx):
    """Tileable gaussian-filtered noise, feature size sy × sx pixels, unit variance."""
    f = np.fft.rfft2(rng.standard_normal((h, w)))
    ky = np.fft.fftfreq(h)[:, None]; kx = np.fft.rfftfreq(w)[None]
    n = np.fft.irfft2(f * np.exp(-2 * np.pi**2 * ((ky * sy)**2 + (kx * sx)**2)), (h, w))
    return n / n.std()

def ramp(t, stops):
    t = np.clip(t, 0, 1); xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[1][c] for s in stops]) for c in range(3)], -1)

def grain(h, w, flitches, rings, warp):
    """Sliced-veneer figure: growth rings of tilted cones, one per flitch, giving straight grain and cathedrals."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); y /= h; x /= w
    y = y + warp * (noise(h, w, h*.09, w*.10) + .35 * noise(h, w, h*.025, w*.035))
    out = np.zeros((h, w)); tone = np.zeros((h, w)); edges = np.linspace(0, 1, flitches + 1)
    for i in range(flitches):
        a, b = edges[i], edges[i+1]; c = (a+b)/2 + rng.uniform(-.7, .7)*(b-a); cx = rng.uniform(.1, .9)
        r = np.sqrt((y - c)**2 + (rng.uniform(.03, .07)*(x - cx))**2 + 1e-5)
        m = np.clip((y - a)*h/14 + .5, 0, 1) * np.clip((b - y)*h/14 + .5, 0, 1)
        out += m * (r * rings + rng.uniform(0, 9)); tone += m * rng.uniform(-1, 1)
    p = out % 1.0
    return p**1.8 * np.clip((1 - p)*9, 0, 1), tone   # slow darkening, sharp latewood edge

def save(name, rgb, rough, q=88):
    Image.fromarray(np.uint8(np.clip(rgb, 0, 255))).save(f'tex/{name}.jpg', quality=q, subsampling=0)
    Image.fromarray(np.uint8(np.clip(rough*255, 0, 255))).resize((rough.shape[1]//2, rough.shape[0]//2)).save(f'tex/{name}_r.jpg', quality=82)

# --- walnut desktop, 74 × 25.625 in
h, w = 1418, 4096
g, tone = grain(h, w, 6, 44, .009)
fib = noise(h, w, .8, 130); fine = noise(h, w, .8, 24); mott = noise(h, w, 5, 260); band = noise(h, w, 26, 900)
pore = np.clip(noise(h, w, .8, 15) - 1.55, 0, 1)
t = .50 - .17*g + .075*band + .035*tone + .062*fib + .03*fine + .05*mott
rgb = ramp(t, [(0, (30, 19, 14)), (.25, (55, 37, 27)), (.5, (86, 60, 43)), (.72, (109, 79, 57)), (1, (137, 102, 75))])
rgb *= (1 - .42*pore)[..., None]; rgb = rgb*.84 + rgb.mean(-1, keepdims=True)*.16
save('walnut', rgb, .56 + .10*g + .05*fib*.5 + .25*pore)

# --- oak floor: 12 rows × staggered planks, 6.5 in wide
h, w = 2048, 2048; rows = 8; ph = h // rows
rgb = np.zeros((h, w, 3)); ro = np.zeros((h, w))
for i in range(rows):
    g, _ = grain(ph, w, 1, 5.5, .05)
    fib = noise(ph, w, .8, 40); pore = np.clip(noise(ph, w, .7, 12) - 1.4, 0, 1); blot = noise(ph, w, 40, 200)
    cuts = np.sort((rng.uniform(0, 1) + np.array([0, .5]) + rng.uniform(-.08, .08, 2)) % 1) * w
    xx = np.arange(w); plank = np.where((xx > cuts[0]) & (xx < cuts[1]), rng.uniform(-1, 1), rng.uniform(-1, 1))
    t = .55 - .20*g + .04*fib + .05*blot + .085*plank[None]
    for _ in range(rng.integers(0, 3)):   # knots
        ky, kx = rng.uniform(.2, .8)*ph, rng.uniform(0, 1)*w; yy = np.arange(ph)[:, None]
        t -= .5*np.exp(-(((yy-ky)/9)**2 + ((xx-kx)/17)**2))
    c = ramp(t, [(0, (62, 40, 24)), (.3, (124, 88, 56)), (.55, (164, 124, 84)), (.8, (190, 151, 108)), (1, (208, 173, 132))])
    seam = np.ones((ph, w)); seam[:2] = .42; seam[2:4] = .8
    for q in cuts: seam[:, int(q) % w] = .42; seam[:, (int(q)+1) % w] = .6
    rgb[i*ph:(i+1)*ph] = c * (seam * (1 - .28*pore))[..., None]; ro[i*ph:(i+1)*ph] = .50 + .12*g + .2*pore + .3*(1-seam)
save('oak', rgb, ro, 85)
