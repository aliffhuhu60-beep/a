"""Step 2 - build the three game cats and the shared clip library.

usage: python build.py <cat.npz> <source.glb> <public/assets>
Writes characters/<id>/{<id>.glb,coat.webp,iris.webp}, characters/fur-mask.webp and animations/cat-clips.glb
Base mesh, UVs, eyes, mouth, whiskers and fur-stroke detail: "Cat named Maggie" by ChamberSu1996 (CC-BY 4.0).
Changed here: new skeleton, weights, body shapes, coats, eye textures and all animation clips.
"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter
from rig import *
from skin import load_skin, weights, weld, normals, smooth
from clips import CLIPS, FPS

npz, src, out = sys.argv[1:4]
SIZE = 2048
d = np.load(npz)
sk = load_skin(npz); P0, T, UV, W = sk["P"], sk["T"], sk["UV"], sk["W"]
w = lambda *n: sum(W[:, IDX[x]] for x in n)
LR = lambda n: w(f"{n}.L", f"{n}.R")
TAILW = sum(W[:, IDX[f"tail{i+1}"]] for i in range(TAIL_N))
HEADW = w("head", "jaw", "neck2") + LR("ear") + LR("lidT") + LR("lidB")
x, y, z = P0.T


# ---- noise --------------------------------------------------------------------------------
def vnoise(p, seed):
    r = np.random.default_rng(seed).random((32, 32, 32)); i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); s = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                k = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                s = s + k * r[(i[..., 0] + a) % 32, (i[..., 1] + b) % 32, (i[..., 2] + c) % 32]
    return s


def fbm(p, seed, o=4):
    return sum(vnoise(p * 2 ** k + 7.3 * k, seed + k) * .5 ** k for k in range(o)) / sum(.5 ** k for k in range(o))


# ---- fur direction (rest space) and length --------------------------------------------------
def fur():
    dirs = np.zeros_like(P0)
    nose = np.array([0, .245, .325])
    radial = unit(P0 - nose); radial[:, 2] -= .55; radial = unit(radial)
    back = np.array([0, -.10, -1.0])
    dirs += (w("hips", "spine1", "spine2", "chest", "neck1") + TAILW)[:, None] * back + HEADW[:, None] * radial
    for s in "LR":
        for a, b in (("scap", "uarm"), ("uarm", "farm"), ("farm", "hand"), ("thigh", "shin"), ("shin", "meta"), ("meta", "toes")):
            v = unit(J[f"{b}.{s}"][1] - J[f"{a}.{s}"][1]); v = unit(v + np.array([0, -.2, -.35])); dirs += W[:, IDX[f"{a}.{s}"]][:, None] * v
        dirs += (W[:, IDX[f"hand.{s}"]] + W[:, IDX[f"toes.{s}"]])[:, None] * np.array([0, -.5, .8])
    N = sk["N"]; t = unit(dirs); t = unit(t - N * (t * N).sum(1, keepdims=True))
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    for _ in range(12):
        s = t.copy(); np.add.at(s, e[:, 0], t[e[:, 1]]); t = unit(s - N * (s * N).sum(1, keepdims=True))
    front = smooth(.262, .300, z)                      # muzzle / eye region
    body = .0085 + .004 * smooth(.20, .165, y) * (np.abs(z) < .16)
    ln = body.copy()
    ln = ln * (1 - TAILW) + TAILW * .0125 * (1 - .55 * smooth(-.56, -.62, z))
    legs = LR("farm") + LR("hand") + LR("meta") + LR("toes") + .5 * (LR("uarm") + LR("shin"))
    ln = ln * (1 - legs) + legs * (.0048 - .0020 * smooth(.05, .01, y))
    ruff = np.exp(-(((z - .215) / .035) ** 2)) * smooth(.29, .22, y)
    ln += .006 * ruff
    cheek = np.exp(-(((z - .245) / .022) ** 2)) * smooth(.026, .040, np.abs(x)) * smooth(.29, .27, y)
    h = smooth(.225, .245, z)
    ln = ln * (1 - h) + h * (.0052 * (1 - front) + .0019 * front + .0045 * cheek)
    ln = ln * (1 - .75 * np.clip(LR("ear"), 0, 1))
    return t, ln


DIRS, LEN = fur()


# ---- texel maps -----------------------------------------------------------------------------
def raster(attrs):
    buf = np.zeros((SIZE, SIZE, attrs.shape[1]), np.float32); hit = np.zeros((SIZE, SIZE), bool)
    A = attrs[T]; U = UV * SIZE; U = np.stack([U[..., 0], SIZE - U[..., 1]], -1)
    for t in range(len(T)):
        a, b, c = U[t]; lo = np.maximum(np.floor(U[t].min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(U[t].max(0)).astype(int) + 1, SIZE - 1)
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); px, py = X + .5, Y + .5
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        l0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den; l1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den; l2 = 1 - l0 - l1
        m = (l0 >= -.02) & (l1 >= -.02) & (l2 >= -.02)
        if m.any(): buf[Y[m], X[m]] = l0[m, None] * A[t, 0] + l1[m, None] * A[t, 1] + l2[m, None] * A[t, 2]; hit[Y[m], X[m]] = True
    return buf, hit


legw = LR("uarm") + LR("farm") + LR("hand") + LR("thigh") + LR("shin") + LR("meta") + LR("toes")
M, HIT = raster(np.column_stack([P0, TAILW, legw, HEADW, sk["N"][:, 1], LR("ear")]))


def source_texture(i):
    b = open(src, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[20 + n + 8:]
    v = j["bufferViews"][j["images"][i]["bufferView"]]; o = v.get("byteOffset", 0)
    return Image.open(io.BytesIO(B[o:o + v["byteLength"]])).convert("RGB")


SRC = source_texture(7).resize((SIZE, SIZE), Image.LANCZOS)
S = np.asarray(SRC, np.float32) / 255
lum = S @ np.array([.3, .55, .15], np.float32)
blur = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)), np.float32) / 255
DETAIL = np.clip(lum / np.maximum(blur, .05), .55, 1.6)
u_ = (np.arange(SIZE) + .5) / SIZE; UU, VV = np.meshgrid(u_, 1 - u_)
PX, PY, PZ, TL, LG, HD, NY, ER = [M[..., i] for i in range(8)]
AX = np.abs(PX); PP = M[..., :3]
pads_isl = (UU < .075) & (VV > .510) & (VV < .72)
pink = (S[..., 0] - S[..., 1] > .13) & (S[..., 0] > .55) & (lum > .5)
PADS = np.asarray(Image.fromarray(((pads_isl & pink) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4)), np.float32) / 255
eyeD = np.sqrt((AX - .0195) ** 2 + (PY - .2645) ** 2 * 1.35 + (PZ - .296) ** 2)
RIM = smooth(.0113, .0092, eyeD) * (HD > .5)
NOSE = smooth(.0010, -.0004, AX - (.0016 + .0050 * np.clip((PY - .2415) / .0075, 0, 1))) * smooth(.2408, .2418, PY) * smooth(.2515, .2500, PY) * smooth(.3115, .3135, PZ)
LIP = np.maximum(smooth(.0016, .0006, np.abs(PY - (.2352 - .16 * AX + 6 * AX ** 2))) * smooth(.300, .306, PZ) * smooth(.016, .010, AX), smooth(.0011, .0004, AX) * smooth(.2342, .2352, PY) * smooth(.2425, .2415, PY) * smooth(.312, .315, PZ)) * .8
INNER_EAR = np.clip(ER, 0, 1) * smooth(.25, .7, (S[..., 0] - S[..., 2]) * 2.2) * smooth(.45, .6, lum)
MOUTH_ISL = (UU < .1) & (VV > .719)
rgb = lambda *c: np.array(c, np.float32) / 255


def mix(a, b, k):
    return a + (b - a) * k[..., None]


def finish(col, nose, pad, rim, ear, lip, detail):
    col = col * (1 + (DETAIL[..., None] - 1) * detail)
    col = mix(col, ear * (.85 + .3 * vnoise(PP * 400, 5))[..., None], INNER_EAR * .85)
    col = mix(col, np.broadcast_to(rim, col.shape), RIM * .92); col = mix(col, np.broadcast_to(lip, col.shape), LIP * .8)
    col = mix(col, nose * (.9 + .2 * vnoise(PP * 900, 6))[..., None], NOSE); col = mix(col, pad * (.88 + .24 * vnoise(PP * 700, 7))[..., None], PADS)
    return np.clip(col, 0, 1)


def oyen():
    n1, n2 = fbm(PP * 22, 11), fbm(PP * 60, 21); wob = (n1 - .5)
    base = mix(np.broadcast_to(rgb(205, 128, 62), PP.shape), np.broadcast_to(rgb(180, 100, 42), PP.shape), smooth(.35, .65, n1)); dark = rgb(126, 58, 22); light = rgb(246, 226, 196)
    def band(ph, lo, hi): return smooth(lo, hi, np.sin(ph) * .5 + .5)
    flank = band((PZ + (PY - .24) * .30 + wob * .045) * 2 * np.pi / .036 + 1.2 * np.sin(PZ * 40), .46, .86) * smooth(.180, .215, PY) * (.55 + .7 * smooth(.35, .6, n2))
    spine = smooth(.016, .006, AX + wob * .012) * smooth(.268, .285, PY)
    legs = band((PY + AX * .3 + wob * .03) * 2 * np.pi / .030, .55, .9) * smooth(.03, .06, PY)
    tail = band((PZ + wob * .03) * 2 * np.pi / .052, .45, .8) * .95
    tail = np.maximum(tail, smooth(-.575, -.600, PZ)); tail = np.maximum(tail, .5 * smooth(.262, .272, PY))
    st = flank * (1 - LG) + legs * LG * .85; st = np.maximum(st, spine * .8 * (1 - LG)); st = st * (1 - TL) + tail * TL
    fore = band(AX * 2 * np.pi / .0125 + .4 + (PZ - .27) * 30, .45, .85) * smooth(.281, .288, PY) * smooth(.305, .292, PZ) * smooth(.030, .022, AX)
    crown = band(AX * 2 * np.pi / .016, .4, .85) * smooth(.293, .300, PY) * smooth(.262, .250, PZ)
    ck = band((PY + (.30 - PZ) * .38 + wob * .008) * 2 * np.pi / .0135 + 1.6, .5, .85) * smooth(.028, .034, AX) * smooth(.222, .232, PY) * smooth(.278, .270, PY)
    st = st * (1 - HD) + np.maximum(np.maximum(fore, crown), ck) * HD
    col = mix(base, np.broadcast_to(dark, PP.shape), np.clip(st, 0, 1) * .80)
    belly = smooth(.198, .172, PY + wob * .02) * (1 - LG) * (1 - TL) * (1 - HD) + LG * smooth(.045, .018, PY + wob * .02) * .75 + .55 * smooth(.030, .018, AX) * smooth(.24, .20, PY) * smooth(.12, .19, PZ)
    muzzle = np.maximum(smooth(.2430, .2310, PY + wob * .012) * smooth(.250, .285, PZ), smooth(.0215, .0125, np.sqrt(AX ** 2 + (PY - .240) ** 2 + (PZ - .312) ** 2) + wob * .010)) * HD
    spec = smooth(.0190, .0125, eyeD + wob * .012) * HD * .42
    col = mix(col, np.broadcast_to(light, PP.shape), np.clip(np.maximum(np.maximum(belly, muzzle), spec), 0, 1) * .88)
    return finish(col, rgb(178, 96, 82), rgb(208, 132, 118), rgb(92, 52, 36), rgb(226, 168, 146), rgb(120, 66, 50), .75)


def hitam():
    n = fbm(PP * 26, 31); g = smooth(.3, .7, n)
    col = mix(np.broadcast_to(rgb(20, 18, 18), PP.shape), np.broadcast_to(rgb(38, 32, 29), PP.shape), g * .7)
    ghost = smooth(.6, .95, np.sin((PZ + (PY - .24) * .3) * 2 * np.pi / .04) * .5 + .5) * .16 * (1 - HD)
    col = col * (1 - ghost[..., None]) + rgb(48, 36, 28) * (smooth(.20, .17, PY) * .10 * (1 - LG))[..., None]
    return finish(col, rgb(24, 21, 22), rgb(44, 37, 38), rgb(10, 9, 10), rgb(74, 58, 56), rgb(12, 11, 11), .55)


def puteh():
    n = fbm(PP * 24, 41); col = mix(np.broadcast_to(rgb(232, 228, 220), PP.shape), np.broadcast_to(rgb(214, 206, 194), PP.shape), smooth(.35, .75, n) * .6)
    col = mix(col, np.broadcast_to(rgb(214, 203, 188), PP.shape), LG * smooth(.03, .0, PY) * .35)
    return finish(col, rgb(208, 130, 124), rgb(226, 160, 154), rgb(186, 132, 124), rgb(240, 190, 180), rgb(200, 140, 134), .30)


def pad_edges(img):
    """Bleed colours past the UV borders so mip-maps never show seams."""
    a = Image.fromarray((img * 255).astype(np.uint8)); m = HIT.copy(); arr = np.asarray(a).astype(np.float32); arr[~m] = 0; k = m.astype(np.float32)
    for r in (2, 4, 8, 16, 40):
        c = np.stack([np.asarray(Image.fromarray(arr[..., i].astype(np.uint8)).filter(ImageFilter.BoxBlur(r)), np.float32) for i in range(3)], -1); kk = np.asarray(Image.fromarray((k * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r)), np.float32) / 255
        fill = (~m) & (kk > .02); arr[fill] = c[fill] / kk[fill][:, None]; m |= fill; k = m.astype(np.float32)
    arr[~m] = arr[HIT].mean(0); return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def iris(inner, outer, ring, slit):
    n = 512; g = (np.arange(n) + .5) / n; X, Y = np.meshgrid(g, 1 - g); X = (X - .5038) / .2467; Y = (Y - .5005) / .2467
    r = np.hypot(X, Y); a = np.arctan2(Y, X); rr = np.random.default_rng(3); k = np.interp((a + np.pi) / (2 * np.pi) * 720, np.arange(721), np.append(v := rr.random(720), v[0])); k2 = np.interp((a + np.pi) / (2 * np.pi) * 150, np.arange(151), np.append(v := rr.random(150), v[0]))
    t = smooth(.25, .95, r + (k2 - .5) * .22); c = inner[None, None] * (1 - t[..., None]) + outer[None, None] * t[..., None]
    c = c * (.74 + .5 * (.6 * k + .4 * k2))[..., None]; c = mix(c, np.broadcast_to(ring, c.shape), smooth(.80, 1.0, r) * .9)
    pup = np.sqrt((X / slit) ** 2 + (Y / .60) ** 2); c = c * (smooth(.92, 1.12, pup) * .97 + .03)[..., None]
    return Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8))


CATS = {
    "oyen": dict(coat=oyen, iris=(rgb(232, 170, 60), rgb(196, 110, 26), rgb(66, 32, 10), .43), whisk=(.96, .93, .88), skin=(.55, .32, .25),
                 shape=lambda: .0060 * bellyw + .0030 * cheekw + .0015 * thighw + .0012 * chestw, fur=1.0),
    "hitam": dict(coat=hitam, iris=(rgb(250, 206, 66), rgb(214, 160, 24), rgb(58, 40, 6), .42), whisk=(.30, .29, .30), skin=(.16, .11, .11),
                  shape=lambda: -.0060 * bellyw - .0016 * cheekw - .0010 * legw, fur=1.0),
    "puteh": dict(coat=puteh, iris=(rgb(168, 212, 236), rgb(84, 146, 196), rgb(28, 52, 82), .45), whisk=(.98, .98, .97), skin=(.72, .46, .42),
                  shape=lambda: .0010 * bellyw + .0018 * cheekw, fur=1.0),
}
torso = w("hips", "spine1", "spine2", "chest"); bellyw = torso * smooth(.29, .20, y) * np.exp(-((z + .03) / .13) ** 2); chestw = torso * smooth(.28, .2, y) * np.exp(-((z - .14) / .06) ** 2)
cheekw = HEADW * np.exp(-((z - .255) / .022) ** 2) * smooth(.024, .038, np.abs(x)) * smooth(.292, .275, y) * (1 - LR("ear")); thighw = LR("thigh") * smooth(.10, .16, y)


# ---- GLB writer -----------------------------------------------------------------------------
class Glb:
    def __init__(s): s.j = dict(asset=dict(version="2.0", generator="catfishing tools/cat/build.py"), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[]); s.b = b""

    def acc(s, a, typ, norm=False, target=None, mm=False):
        ct = {"f": 5126, "B": 5121, "H": 5123, "I": 5125, "h": 5122}[a.dtype.char if a.dtype.char != "L" else "I"]
        s.b += b"\0" * (-len(s.b) % 4); v = dict(buffer=0, byteOffset=len(s.b), byteLength=a.nbytes)
        if target: v["target"] = target
        s.b += a.tobytes(); s.j["bufferViews"].append(v); r = dict(bufferView=len(s.j["bufferViews"]) - 1, componentType=ct, count=len(a) if a.ndim > 0 else 1, type=typ)
        if norm: r["normalized"] = True
        if mm: q = a.reshape(len(a), -1); r["min"], r["max"] = [float(v) for v in q.min(0)], [float(v) for v in q.max(0)]
        s.j["accessors"].append(r); return len(s.j["accessors"]) - 1

    def skeleton(s):
        b = len(s.j["nodes"])
        for n in ORDER: par, p = J[n]; s.j["nodes"].append(dict(name=n, translation=[float(v) for v in (p - (J[par][1] if par else 0))]))
        for n in ORDER:
            ch = [b + IDX[c] for c in ORDER if J[c][0] == n]
            if ch: s.j["nodes"][b + IDX[n]]["children"] = ch
        s.j["scenes"][0]["nodes"].append(b + IDX["root"]); return b

    def skin(s, b):
        ib = np.tile(np.eye(4, dtype=np.float32), (len(ORDER), 1, 1)); ib[:, 3, :3] = -REST
        s.j["skins"] = [dict(inverseBindMatrices=s.acc(ib.reshape(-1, 16), "MAT4"), joints=list(range(b, b + len(ORDER))), skeleton=b)]

    def mesh(s, name, P, N, U, W, T, mat, furv=None):
        o = np.argsort(-W, 1)[:, :4]; q = np.take_along_axis(W, o, 1); q = q / q.sum(1, keepdims=True); q8 = np.round(q * 255).astype(int); q8[:, 0] += 255 - q8.sum(1)
        at = dict(POSITION=s.acc(P.astype("f"), "VEC3", target=34962, mm=True), NORMAL=s.acc(N.astype("f"), "VEC3", target=34962), TEXCOORD_0=s.acc(U.astype("f"), "VEC2", target=34962),
                  JOINTS_0=s.acc(np.where(q8 > 0, o, 0).astype("B"), "VEC4", target=34962), WEIGHTS_0=s.acc(q8.astype("B"), "VEC4", norm=True, target=34962))
        if furv is not None: at["_FUR"] = s.acc(furv.astype("f"), "VEC4", target=34962)
        ix = s.acc(T.reshape(-1).astype("H" if len(P) < 65536 else "I"), "SCALAR", target=34963)
        s.j["meshes"].append(dict(name=name, primitives=[dict(attributes=at, indices=ix, material=mat)])); s.j["nodes"].append(dict(name=name, mesh=len(s.j["meshes"]) - 1, skin=0)); s.j["scenes"][0]["nodes"].append(len(s.j["nodes"]) - 1)

    def material(s, name, c, rough, **k):
        s.j["materials"].append(dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1.0], metallicFactor=0, roughnessFactor=rough), **k)); return len(s.j["materials"]) - 1

    def save(s, path):
        s.b += b"\0" * (-len(s.b) % 4); s.j["buffers"] = [dict(byteLength=len(s.b))]; s.j = {k: v for k, v in s.j.items() if v != []}
        js = json.dumps(s.j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4); os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(s.b)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(s.b), 0x004E4942) + s.b); print(path, os.path.getsize(path) // 1024, "KB")


def split_uv(T, UV, *arrs):
    """glTF needs one vertex per (position, uv) pair."""
    k = np.column_stack([T.reshape(-1), np.round(UV.reshape(-1, 2) * 8192)]).astype(int); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    return inv.ravel().reshape(-1, 3), UV.reshape(-1, 2)[first], [a[T.reshape(-1)[first]] for a in arrs]


CREDIT = dict(author="ChamberSu1996 (base mesh); modified for CATFISHING", license="CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)", source="https://sketchfab.com/3d-models/cat-named-maggie-7a078f6d97c748e3b19a042d71e2f012", title="Cat named Maggie")
only = os.environ.get("CATS", "oyen,hitam,puteh").split(",")
for cid in only:
    c = CATS[cid]; os.makedirs(f"{out}/characters/{cid}", exist_ok=True)
    pad_edges(c["coat"]()).resize((SIZE, SIZE)).save(f"{out}/characters/{cid}/coat.webp", quality=86, method=6)
    iris(*c["iris"]).save(f"{out}/characters/{cid}/iris.webp", quality=90)
    P = P0 + sk["N"] * c["shape"]()[:, None]; N = normals(P, T); g = Glb(); g.j["asset"]["extras"] = CREDIT; b = g.skeleton(); g.skin(b)
    mats = dict(skin=g.material("coat", (1, 1, 1), .9), iris=g.material("iris", (1, 1, 1), .35), cornea=g.material("cornea", (1, 1, 1), .04, alphaMode="BLEND"), mouth=g.material("mouth", c["skin"], .55), teeth=g.material("teeth", (.90, .86, .76), .35), tongue=g.material("tongue", (.78, .42, .42), .5), whiskers=g.material("whiskers", c["whisk"], .5, doubleSided=True))
    TT, U2, (Pv, Nv, Wv, Dv, Lv) = split_uv(T, UV, P, N, W, DIRS, LEN); U2 = np.column_stack([U2[:, 0], 1 - U2[:, 1]])
    g.mesh("skin", Pv, Nv, U2, Wv, TT, mats["skin"], np.column_stack([Dv, Lv]))
    for name in ("iris", "cornea", "mouth", "teeth", "tongue", "whiskers"):
        Pm = d[name + "_P"]; Wm = weights(Pm, d[name + "_W"], json.loads(str(d[name + "_G"]))); first, inv = weld(Pm); Tm = inv[d[name + "_T"]]; Pm, Wm = Pm[first], Wm[first]
        if name in ("iris", "cornea"): Wm = np.zeros_like(Wm); Wm[Pm[:, 0] > 0, IDX["eye.L"]] = 1; Wm[Pm[:, 0] <= 0, IDX["eye.R"]] = 1
        if name in ("teeth", "tongue", "mouth"): lower = Pm[:, 1] < (.2385 if name == "teeth" else .236); Wm = np.zeros_like(Wm); Wm[lower, IDX["jaw"]] = 1; Wm[~lower, IDX["head"]] = 1
        if name == "whiskers": Wm = np.zeros_like(Wm); Wm[:, IDX["head"]] = 1
        Nm = normals(Pm, Tm); tt, uu, (p_, n_, w_) = split_uv(Tm, d[name + "_UV"], Pm, Nm, Wm); g.mesh(name, p_, n_, np.column_stack([uu[:, 0], 1 - uu[:, 1]]), w_, tt, mats[name])
    g.save(f"{out}/characters/{cid}/{cid}.glb")
bare = np.clip(np.maximum.reduce([PADS * 1.2, NOSE, RIM, LIP, INNER_EAR * .8]), 0, 1); FM = np.where(HIT, (1 - bare) * (.88 + .12 * np.clip(DETAIL, 0, 1)), 0); FM[MOUTH_ISL] = 0.25
Image.fromarray((FM * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f"{out}/characters/fur-mask.webp", quality=88)

# ---- clips ----------------------------------------------------------------------------------
g = Glb(); b = g.skeleton(); g.j["asset"]["extras"] = dict(author="CATFISHING project", license="project-original", title="Cat clip library"); g.j["animations"] = []
for name, (f, dur, loop, speed) in CLIPS.items():
    n = int(round(dur * FPS)); ts = np.linspace(0, 1, n + 1); Q = np.zeros((n + 1, len(ORDER), 4)); H = np.zeros((n + 1, 3))
    for i, t in enumerate(ts):
        loc, _, _, h = solve(f(0.0 if loop and i == n else t)); H[i] = REST[IDX["hips"]] + h
        for k in range(len(ORDER)): Q[i, k] = quat(loc[k])
    for i in range(1, n + 1): s = np.sign((Q[i] * Q[i - 1]).sum(1)); s[s == 0] = 1; Q[i] *= s[:, None]
    ti = g.acc((ts * dur).astype("f"), "SCALAR", mm=True); ch, sm = [], []
    for k, jn in enumerate(ORDER):
        if jn == "root": continue
        a = np.round(Q[:, k] * 32767).astype("h"); 
        if np.abs(a - a[0]).max() < 12: a = a[[0, -1]]; tk = g.acc(np.array([0, dur], "f"), "SCALAR", mm=True)
        else: tk = ti
        sm.append(dict(input=tk, output=g.acc(a, "VEC4", norm=True), interpolation="LINEAR")); ch.append(dict(sampler=len(sm) - 1, target=dict(node=b + k, path="rotation")))
    sm.append(dict(input=ti, output=g.acc(H.astype("f"), "VEC3"), interpolation="LINEAR")); ch.append(dict(sampler=len(sm) - 1, target=dict(node=b + IDX["hips"], path="translation")))
    g.j["animations"].append(dict(name=name, channels=ch, samplers=sm, extras=dict(loop=loop, speed=round(speed, 3))))
g.save(f"{out}/animations/cat-clips.glb")

# ---- shared eye-white ------------------------------------------------------------------------
b_ = open(src, "rb").read(); n_ = struct.unpack("<I", b_[12:16])[0]; j_ = json.loads(b_[20:20 + n_]); v_ = j_["bufferViews"][j_["images"][14]["bufferView"]]; o_ = 28 + n_ + v_.get("byteOffset", 0)
sc = np.asarray(Image.open(io.BytesIO(b_[o_:o_ + v_["byteLength"]])).convert("RGBA").resize((512, 256), Image.LANCZOS), np.float32); sc[..., :3] = sc[..., :3] * .42 + 14
Image.fromarray(sc.astype(np.uint8)).save(f"{out}/characters/sclera.webp", quality=85, exact=True)
