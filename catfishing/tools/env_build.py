"""Decimate the Poly Haven models and pack them as small GLB kits + webp textures.
usage (needs the bpy module): env_build.py <ph-dir> <public/assets> <kit|textures>"""
import json, os, struct, sys
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
PH, OUT, KIT = sys.argv[1:4]
# kit -> (folder, [(model, source object, name, triangle cap, flat-top quantile or None)], texture size)
KITS = {
    "rocks_a": ("rocks", [("rock_moss_set_01", f"rock_moss_set_01_rock0{i}", f"a{i}", 2600, None) for i in range(1, 7)], 1024),
    "rocks_b": ("rocks", [("rock_moss_set_02", f"rock_moss_set_02_rock{i:02d}", f"b{i}", 1500, None) for i in (7, 8, 9, 10, 11, 12, 13)] + [("rock_moss_set_02", f"rock_moss_set_02_rock{i:02d}", f"perch{k}", 3400, .55) for k, i in enumerate((8, 9, 10, 12))], 1024),
    "roots": ("trees", [("root_cluster_01", "root_cluster_01", "roots", 9000, None)], 1024),
    "stump": ("trees", [("tree_stump_01", "tree_stump_01", "stump", 4000, None)], 1024),
    "log": ("trees", [("dead_tree_trunk", "dead_tree_trunk", "log", 3000, None)], 1024),
    "fern": ("vegetation", [("fern_02", f"fern_02_{c}", f"fern_{c}", 2400, None) for c in "abcd"], 1024),
    "nettle": ("vegetation", [("nettle_plant", f"nettle_plant_{c}_LOD0", f"nettle_{i}", 900, None) for i, c in enumerate(("tall_a", "tall_b", "medium_a"))], 512),
    "sorrel": ("vegetation", [("shrub_sorrel_01", f"shrub_sorrel_01_{c}", f"sorrel_{c}", 170, None) for c in "abe"], 512),
    "weed": ("vegetation", [("weed_plant_02", f"weed_plant_02_{c}_LOD0", f"weed_{c}", 700, None) for c in "abc"], 512),
    "periwinkle": ("vegetation", [("periwinkle_plant", f"periwinkle_plant_{c}_LOD0", f"peri_{c}", 1500, None) for c in ("03", "04", "05")], 512),
    "grass": ("vegetation", [("grass_medium_01", f"grass_medium_01_{c}_LOD0", f"grass_{i}", 700, None) for i, c in enumerate(("tall_a", "tall_b", "tall_c", "mid_b", "small_a"))], 1024),
}


def write(path, meshes, extras):
    b = b""; j = dict(asset=dict(version="2.0", generator="catfishing tools/env_build.py", extras=extras), scene=0, scenes=[dict(nodes=list(range(len(meshes))))], nodes=[], meshes=[], accessors=[], bufferViews=[])
    for name, P, N, U, T in meshes:
        a0 = len(j["accessors"])
        for a, ty, tg in ((P.astype("f"), "VEC3", 34962), (N.astype("f"), "VEC3", 34962), (U.astype("f"), "VEC2", 34962), (T.reshape(-1).astype("H"), "SCALAR", 34963)):
            b += b"\0" * (-len(b) % 4); j["bufferViews"].append(dict(buffer=0, byteOffset=len(b), byteLength=a.nbytes, target=tg)); q = dict(bufferView=len(j["bufferViews"]) - 1, componentType=5123 if ty == "SCALAR" else 5126, count=len(a), type=ty)
            if len(j["accessors"]) == a0: q["min"], q["max"] = [float(v) for v in a.min(0)], [float(v) for v in a.max(0)]
            j["accessors"].append(q); b += a.tobytes()
        j["nodes"].append(dict(name=name, mesh=len(j["meshes"]))); j["meshes"].append(dict(name=name, primitives=[dict(attributes=dict(POSITION=a0, NORMAL=a0 + 1, TEXCOORD_0=a0 + 2), indices=a0 + 3)]))
    b += b"\0" * (-len(b) % 4); j["buffers"] = [dict(byteLength=len(b))]; js = json.dumps(j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4); os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(b)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(b), 0x004E4942) + b)


def grow(rgb, a, n=24):
    """bleed leaf colour into the transparent area so mip-maps have no dark fringe"""
    im = rgb.astype(float); hit = a > .5
    if hit.all(): return rgb
    for _ in range(n):
        acc = np.zeros_like(im); w = np.zeros(hit.shape)
        for s, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)): h = np.roll(hit, s, ax); acc += np.roll(im, s, ax) * h[..., None]; w += h
        g = ~hit & (w > 0); im[g] = acc[g] / w[g][:, None]; hit |= g
    im[~hit] = im[a > .5].mean(0); return im.round().astype(np.uint8)


def tex(src, dst, size, alpha=None, q=84):
    os.makedirs(os.path.dirname(dst), exist_ok=True); im = Image.open(src).convert("RGB")
    if alpha: a = np.array(Image.open(alpha).convert("L").resize(im.size)) / 255.; im = Image.fromarray(np.dstack([grow(np.array(im), a), (a * 255).round().astype(np.uint8)]))
    im.resize((size, size), Image.LANCZOS).save(dst, quality=q, method=6, exact=True)


if KIT == "textures":
    for n in ("ganges_river_pebbles", "forrest_ground_01", "brown_mud_leaves_01", "mossy_rock", "bark_brown_02", "leaves_forest_ground"): tex(f"{PH}/tex/{n}_diff.jpg", f"{OUT}/textures/{n}_diff.webp", 1024); tex(f"{PH}/tex/{n}_nor.jpg", f"{OUT}/textures/{n}_nor.webp", 512)
    tex(f"{PH}/jacaranda_tree/textures/jacaranda_tree_leaves_diff_1k.jpg", f"{OUT}/environment/trees/leaves.webp", 1024, f"{PH}/jacaranda_tree/alpha.png")
    im = Image.open(f"{PH}/river_walk_1_tonemapped.jpg").convert("RGB"); w, h = im.size
    im.resize((4096, 2048), Image.LANCZOS).crop((0, 0, 4096, 1280)).save(f"{OUT}/environment/forest_backdrop.webp", quality=80, method=6); im.resize((2048, 1024), Image.LANCZOS).crop((0, 0, 2048, 640)).save(f"{OUT}/environment/forest_backdrop_low.webp", quality=78, method=6)
    sys.exit()

import bpy
folder, items, size = KITS[KIT]; model = items[0][0]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f"{PH}/{model}/{model}.gltf"); out = []
for _, obj, name, cap, flat in items:
    o = bpy.data.objects[obj]; o.location = (0, 0, 0); o.modifiers.clear(); n = len(o.data.polygons)
    if n > cap: m = o.modifiers.new("d", "DECIMATE"); m.ratio = cap / n
    bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); me.calc_loop_triangles(); mw = np.array(o.matrix_world)[:3, :3]
    P = np.array([v.co[:] for v in me.vertices]) @ mw.T; T = np.array([t.vertices[:] for t in me.loop_triangles]); L = np.array([t.loops[:] for t in me.loop_triangles]); UV = np.array([u.uv[:] for u in me.uv_layers[0].data])[L]
    CN = np.array([c.vector[:] for c in me.corner_normals]) @ mw.T; CN = CN[L]
    P = np.column_stack([P[:, 0], P[:, 2], -P[:, 1]]); CN = np.stack([CN[..., 0], CN[..., 2], -CN[..., 1]], -1)
    if flat is not None:  # stepping stone: squash everything above a level into a gently domed, walkable top
        lo, hi = P[:, 1].min(), P[:, 1].max(); cut = lo + (hi - lo) * flat; r = np.linalg.norm(P[:, [0, 2]] - np.median(P[:, [0, 2]], 0), axis=1) / np.abs(P[:, [0, 2]]).max(); y = P[:, 1]; k = .05
        P[:, 1] = np.where(y > cut - k, cut - k + k * np.tanh((y - cut + k) / k) * (1 + .5 * (1 - r)) + .035 * (y - cut) / (hi - cut + 1e-6) * .6, y); P[:, 1] -= P[:, 1].max(); c0 = np.median(P[:, [0, 2]], 0); P[:, [0, 2]] = c0 + (P[:, [0, 2]] - c0) * (1 + .62 * np.clip(-P[:, 1:2] / .33, 0, 1.2) ** .8)  # widen the hidden base like a half-buried boulder
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); V = np.zeros_like(P)
        for i in range(3): np.add.at(V, T[:, i], fn)
        V /= np.maximum(np.linalg.norm(V, axis=1, keepdims=True), 1e-12); CN = V[T]
    key = np.column_stack([T.reshape(-1), np.round(UV.reshape(-1, 2) * 8192), np.round(CN.reshape(-1, 3) * 6)]).astype(int); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); u = UV.reshape(-1, 2)[first]
    q = P[T.reshape(-1)[first]]; out.append((name, q, CN.reshape(-1, 3)[first], np.column_stack([u[:, 0], 1 - u[:, 1]]), inv.ravel().reshape(-1, 3))); print(KIT, name, n, "->", len(T), "verts", len(first), "min", q.min(0).round(2), "max", q.max(0).round(2))
d = f"{OUT}/environment/{folder}"; write(f"{d}/{KIT}.glb", out, dict(title=model, author="Poly Haven", license="CC0-1.0", source=f"https://polyhaven.com/a/{model}"))
al = f"{PH}/{model}/alpha.png"; tex(f"{PH}/{model}/textures/{model}_diff_1k.jpg", f"{d}/{KIT}_diff.webp", size, al if os.path.exists(al) else None); tex(f"{PH}/{model}/textures/{model}_nor_gl_1k.jpg", f"{d}/{KIT}_nor.webp", 512)
print(KIT, [os.path.getsize(f"{d}/{KIT}{s}") // 1024 for s in (".glb", "_diff.webp", "_nor.webp")], "KB")
