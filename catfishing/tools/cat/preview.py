"""Fast software preview of clips (point splats) - for checking poses without a GPU.
usage: preview.py <cat.npz> <out.png> [clip:n ...]"""
import sys
import numpy as np
import rig
from PIL import Image, ImageDraw
from rig import *
from clips import CLIPS
from skin import load_skin

npz, out, *names = sys.argv[1:]
sk = load_skin(npz)
P, T, N, W = sk["P"], sk["T"], sk["N"], sk["W"]
rng = np.random.default_rng(0)
a = P[T]; area = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1)
ti = rng.choice(len(T), 130000, p=area / area.sum()); b = rng.dirichlet((1, 1, 1), len(ti))
SP = (P[T[ti]] * b[..., None]).sum(1); SN = unit((N[T[ti]] * b[..., None]).sum(1)); SW = (W[T[ti]] * b[..., None]).sum(1)


def draw(pose, az, size=250, scale=330):
    loc, X, G, _ = solve(pose); errs.append(rig.ERR)
    M = np.einsum("pj,jab->pab", SW, G); tr = SW @ (X - np.einsum("jab,jb->ja", G, REST))
    p = np.einsum("pab,pb->pa", M, SP) + tr; n = unit(np.einsum("pab,pb->pa", M, SN))
    r = ry(np.radians(az)); p = p @ r.T; n = n @ r.T
    e = rx(np.radians(12)); p = p @ e.T; n = n @ e.T
    img = np.full((size, size + 60, 3), 70, np.uint8); z = np.full(img.shape[:2], -9.)
    u = (p[:, 0] * scale + (size + 60) / 2).astype(int); v = (size * .86 - p[:, 1] * scale).astype(int)
    sh = np.clip(.35 + .65 * (n @ unit(np.array([.4, .8, .6]))), .1, 1); o = np.argsort(p[:, 2])
    for du in (0, 1):
        for dv in (0, 1):
            uu, vv = np.clip(u[o] + du, 0, size + 59), np.clip(v[o] + dv, 0, size - 1); img[vv, uu] = (sh[o, None] * np.array([235, 170, 110]))
    g = int(size * .86); img[g:g + 1] = (img[g:g + 1] * .5 + 60).astype(np.uint8)
    return img


rows = []; errs = []
for spec in names or list(CLIPS):
    c, _, k = spec.partition(":"); k = int(k or 6); f, dur, loop, _s = CLIPS[c]
    ts = np.linspace(0, 1, k, endpoint=not loop)
    errs.clear()
    row = Image.fromarray(np.concatenate([draw(f(t), 68) for t in ts], 1)); ImageDraw.Draw(row).text((4, 4), c, fill="white"); rows.append(row); print(c, 'max paw miss (m) fore/hind', np.array(errs).max(0).round(3))
S = Image.new("RGB", (max(r.width for r in rows), sum(r.height for r in rows))); y = 0
for r in rows: S.paste(r, (0, y)); y += r.height
S.save(out)
