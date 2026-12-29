"""Fish step 2: straighten, normalise (nose +Z, back +Y, length 1), repaint, write GLB + webp.
usage: fish_build.py <dir with *.npz> <dir with extracted textures> <public/assets>"""
import json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter
npz, tex, out = sys.argv[1:4]
S = 1024
CC = "CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)"
FISH = dict(
    koi=dict(src="koi", rgba="koi_0", nrm="koi_2", credit=dict(title="Koi fish", author="amalie.kma", source="https://sketchfab.com/3d-models/koi-fish-602b3cbfc4014fc3b890936c019ffb6f")),
    goldfish=dict(src="ryukin", rgba="ryukin_0", nrm="ryukin_2", credit=dict(title="Ryukin goldfish", author="somitsu", source="https://sketchfab.com/3d-models/ryukin-goldfish-df9a7c57c2b34d5a818f360e679b576a")),
    silver=dict(src="crucian", rgba="crucian_0", nrm="crucian_2", credit=dict(title="Goldfish/crucian carp", author="Usagijin", source="https://sketchfab.com/3d-models/goldfish-crucian-carp-d68d50e2a5e54ec8ac8634ada064417d")),
    shubunkin=dict(src="comet", rgba="comet_3", nrm="comet_2", credit=dict(title="Comet goldfish", author="somitsu", source="https://sketchfab.com/3d-models/comet-goldfish-5adcbf784df540a0b46dae8950bd3ec6")),
)


def straighten(P):
    """The koi is posed in a bend: slide every cross-section back onto a straight spine."""
    y = P[:, 1]; bins = np.linspace(y.min(), y.max(), 26); mid = (bins[1:] + bins[:-1]) / 2; cx = []; keep = []
    for a, b, m in zip(bins[:-1], bins[1:], mid):
        q = P[(y >= a) & (y < b)]
        if len(q) < 6: continue
        top = q[q[:, 2] >= np.quantile(q[:, 2], .72)]; cx.append(np.median(top[:, 0])); keep.append(m)
    f = np.polynomial.Polynomial.fit(keep, cx, 4); d = f.deriv(); t = np.linspace(y.min() - 5, y.max() + 5, 900); c = np.column_stack([f(t), t]); arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    i = np.argmin(((P[:, None, :2] - c[None]) ** 2).sum(2), 1); tan = np.column_stack([d(t), np.ones_like(t)]); tan /= np.linalg.norm(tan, axis=1, keepdims=True); r = P[:, :2] - c[i]
    return np.column_stack([r[:, 0] * tan[i, 1] - r[:, 1] * tan[i, 0], P[:, 2], arc[i] + (r * tan[i]).sum(1)])


def orient(name, P):
    if name == "koi": P = straighten(P); P[:, 0] *= -1; P[:, 0] *= -1
    elif name == "crucian": P = np.column_stack([P[:, 0], P[:, 2], -P[:, 1]])
    lo, hi = P.min(0), P.max(0); L = hi[2] - lo[2]
    return (P - [(lo[0] + hi[0]) / 2 if name != "koi" else np.median(P[:, 0]), np.median(P[:, 1]), (lo[2] + hi[2]) / 2]) / L


def normals(P, T):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, T[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def bake(P, N, T, UV):
    """texel -> object position/normal"""
    pm = np.zeros((S, S, 3)); nm = np.zeros((S, S, 3)); hit = np.zeros((S, S), bool); px = np.column_stack([UV.reshape(-1, 2)[:, 0] % 1.0001, 1 - UV.reshape(-1, 2)[:, 1] % 1.0001]).reshape(-1, 3, 2) * S
    for t, q in zip(T, px):
        lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 1, S - 1)
        if (hi - lo).max() > S * .6 or (hi <= lo).any(): continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5); a, b, c = q; det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(det) < 1e-9: continue
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det; v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det; w = 1 - u - v; e = -.06; m = (u > e) & (v > e) & (w > e)
        Y, X = np.where(m); B = np.column_stack([u[m], v[m], w[m]]); pm[Y + lo[1], X + lo[0]] = B @ P[t]; nm[Y + lo[1], X + lo[0]] = B @ N[t]; hit[Y + lo[1], X + lo[0]] = True
    return pm, nm, hit


rng = np.random.default_rng(5)
LAT = rng.random((64, 64, 64))


def noise(p, f, seed=0):
    q = p * f + seed * 7.31 + 200; i = np.floor(q).astype(int); t = q - i; t = t * t * (3 - 2 * t); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1): r = r + LAT[(i[..., 0] + dx) % 64, (i[..., 1] + dy) % 64, (i[..., 2] + dz) % 64] * np.where(dx, t[..., 0], 1 - t[..., 0]) * np.where(dy, t[..., 1], 1 - t[..., 1]) * np.where(dz, t[..., 2], 1 - t[..., 2])
    return r


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * (t[..., None] if np.ndim(t) else t)
C = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def detail(rgb, r=14):
    """fine scale / fin-ray relief with the flat colour divided out"""
    l = rgb @ [.3, .55, .15]; b = np.array(Image.fromarray((l * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))) / 255.
    return np.clip(l / np.maximum(b, .05), .55, 1.5)


EYE = None
ball = lambda pm, c, r: step(r, r * .82, np.sqrt((np.abs(pm[..., 0]) - c[0]) ** 2 + (pm[..., 1] - c[1]) ** 2 + (pm[..., 2] - c[2]) ** 2))


def paint(sp, rgb, a, pm, nm):
    hue = rgb.max(2) - rgb.min(2); d = detail(rgb); y, z = pm[..., 1], pm[..., 2]
    if sp == "silver":
        eye = ball(pm, EYE, .034)
        up = np.clip(nm[..., 1] * .5 + .5, 0, 1); body = mix(mix(C("e9ebe4"), C("b9c1bd"), step(.15, .5, up)), C("56604f"), step(.55, .95, up)); body = mix(body, C("9aa18f"), .25 * noise(pm, 9)); fins = mix(C("b9b2a2"), C("a8735a"), .35 * step(-.05, -.3, y))
        col = mix(body, fins, step(.97, .6, a)) * np.clip(1 + (d - 1) * 1.5, .5, 1.5)[..., None]; return mix(col, rgb, eye)
    if sp == "shubunkin":
        eye = ball(pm, EYE, .024)
        base = mix(C("e9ece9"), C("7f9bb0"), step(.38, .72, noise(pm, 7, 1)) * step(-.12, .06, y)); n = noise(pm, 7.5, 9) + .3 * noise(pm, 19, 3) + .18 * step(-.05, .1, y) - .3 * step(-.12, -.3, z); base = mix(base, C("d0601c"), step(.80, .90, n)); s = noise(pm, 34, 4) + .3 * noise(pm, 90, 5); base = mix(base, C("1d2024"), step(.93, 1.0, s) * .92)
        fin = step(.97, .6, a); rays = np.clip(1 + (d - 1) * 1.6, .55, 1.4); return mix(np.clip(base * rays[..., None], 0, 1), rgb * [.9, .82, .7], eye) * mix(np.ones(3), np.array([.97, .98, 1.0]), fin)
    if sp == "goldfish": return np.clip(mix(rgb, rgb * [.98, .80, .62], np.clip(hue * 1.6, 0, 1)), 0, 1)
    return np.clip(mix(rgb, rgb * [.93, .72, .55], np.clip((hue - .35) * 2, 0, 1)) * [.97, .96, .93], 0, 1)


def pad(im, hit, n=10):
    """grow colour past the UV island edges so mip-maps do not bleed"""
    im = im.copy(); hit = hit.copy()
    for _ in range(n):
        acc = np.zeros_like(im); w = np.zeros(hit.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): h = np.roll(hit, (dy, dx), (0, 1)); acc += np.roll(im, (dy, dx), (0, 1)) * h[..., None]; w += h
        g = (~hit) & (w > 0); im[g] = acc[g] / w[g][:, None]; hit |= g
    return im


def glb(path, P, N, U, T, credit):
    b = b""; j = dict(asset=dict(version="2.0", generator="catfishing tools/fish_build.py", extras=dict(**credit, license=CC, note="modified for CATFISHING: straightened, normalised, repainted")), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name="fish")], accessors=[], bufferViews=[], materials=[dict(name="fish", doubleSided=True, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.4))])
    for a, ty, tg in ((P.astype("f"), "VEC3", 34962), (N.astype("f"), "VEC3", 34962), (U.astype("f"), "VEC2", 34962), (T.reshape(-1).astype("H"), "SCALAR", 34963)):
        b += b"\0" * (-len(b) % 4); j["bufferViews"].append(dict(buffer=0, byteOffset=len(b), byteLength=a.nbytes, target=tg)); q = dict(bufferView=len(j["accessors"]), componentType=5123 if ty == "SCALAR" else 5126, count=len(a), type=ty)
        if len(j["accessors"]) == 0: q["min"], q["max"] = [float(v) for v in a.min(0)], [float(v) for v in a.max(0)]
        j["accessors"].append(q); b += a.tobytes()
    b += b"\0" * (-len(b) % 4); j["buffers"] = [dict(byteLength=len(b))]; j["meshes"] = [dict(name="fish", primitives=[dict(attributes=dict(POSITION=0, NORMAL=1, TEXCOORD_0=2), indices=3, material=0)])]; js = json.dumps(j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
    open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(b)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(b), 0x004E4942) + b)


for sp in (os.environ.get("FISH") or ",".join(FISH)).split(","):
    f = FISH[sp]; d = np.load(f"{npz}/{f['src']}.npz"); P = orient(f["src"], d["P"]); T = d["T"]; UV = d["UV"]; im = Image.open(f"{tex}/{f['rgba']}.png").convert("RGBA").resize((S, S), Image.LANCZOS); A = np.array(im) / 255.; rgb, al = A[..., :3], A[..., 3]
    if sp == "koi": al = np.ones_like(al)
    c = UV.mean(1); at = al[np.clip((1 - c[:, 1] % 1) * S, 0, S - 1).astype(int), np.clip(c[:, 0] % 1 * S, 0, S - 1).astype(int)]; ok = at > .06
    vol = np.einsum("ij,ij->i", P[T[:, 0]], np.cross(P[T[:, 1]], P[T[:, 2]])).sum()
    if vol < 0: T = T[:, ::-1]; UV = UV[:, ::-1]
    N = normals(P, T); pm, nm, hit = bake(P, N, T[ok], UV[ok]); T, UV = T[ok], UV[ok]
    if f['src'] == 'comet': e = P[np.unique(d['T'][d['M'] == list(d['mats']).index('M_CometEyes')])]; EYE = [np.abs(e[:, 0]).mean(), e[:, 1].mean(), e[:, 2].mean()]
    if f['src'] == 'crucian': m = hit & (rgb[..., 0] > .55) & (rgb[..., 2] < .3) & (rgb[..., 1] > .4) & (pm[..., 2] > .3); e = pm[m]; EYE = [np.median(np.abs(e[:, 0])), np.median(e[:, 1]), np.median(e[:, 2])]
    print(sp, 'eye', EYE)
    rgb = pad(np.clip(paint(sp, rgb, al, pm, nm), 0, 1), hit); d_ = f"{out}/fish/{sp}"; os.makedirs(d_, exist_ok=True)
    Image.fromarray((np.dstack([rgb, al]) * 255).round().astype(np.uint8)).save(f"{d_}/color.webp", quality=88, method=6, exact=True)
    Image.open(f"{tex}/{f['nrm']}.png").convert("RGB").resize((512, 512), Image.LANCZOS).save(f"{d_}/normal.webp", quality=86, method=6)
    k = np.column_stack([T.reshape(-1), np.round(UV.reshape(-1, 2) * 8192)]).astype(int); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); u = UV.reshape(-1, 2)[first]; v = T.reshape(-1)[first]
    glb(f"{d_}/{sp}.glb", P[v], N[v], np.column_stack([u[:, 0], 1 - u[:, 1]]), inv.ravel().reshape(-1, 3), f["credit"]); print(sp, len(T), "tris", len(first), "verts", "flip", vol < 0, "bbox", P.min(0).round(2), P.max(0).round(2), [os.path.getsize(f"{d_}/{x}") // 1024 for x in (f"{sp}.glb", "color.webp", "normal.webp")], "KB")
