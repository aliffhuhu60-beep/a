"""Step 1 - read 'Cat named Maggie' (CC-BY 4.0, ChamberSu1996) with Blender and dump the rest-pose
meshes of one cat (skin surface, eyes, mouth, whiskers) plus artist weights to an .npz.

usage: python dump.py <source.glb> <out.npz>      (needs `pip install bpy`)
Output space: metres, x = left, y = up, z = forward (glTF convention).
"""
import bpy, json, sys
import numpy as np

src, out = sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
arm.data.pose_position = "REST"
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
WANT = {"CatFurLayer0": "skin", "EyeBall": "cornea", "CatIris": "iris", "Mouth": "mouth",
        "Teeth": "teeth", "Touge": "tongue"}
res = {}
for o in bpy.data.objects:
    if o.type != "MESH" or not any(m.type == "ARMATURE" for m in o.modifiers):
        continue
    mat = o.data.materials[0].name
    name = WANT.get(mat)
    if mat == "BrowAndBreadAndEarFur":
        name = "earfur" if len(o.data.vertices) > 3000 else "whiskers"
    if not name:
        continue
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    mw = np.array(e.matrix_world)
    P = np.zeros(len(m.vertices) * 3); m.vertices.foreach_get("co", P)
    P = P.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    m.calc_loop_triangles()
    T = np.zeros(len(m.loop_triangles) * 3, int); m.loop_triangles.foreach_get("vertices", T)
    L = np.zeros(len(m.loop_triangles) * 3, int); m.loop_triangles.foreach_get("loops", L)
    uv = np.zeros(len(m.loops) * 2); m.uv_layers[0].data.foreach_get("uv", uv)
    names = [g.name for g in o.vertex_groups]
    W = [(v.index, g.group, g.weight) for v in o.data.vertices for g in v.groups if g.weight > 1e-4]
    res[name + "_P"] = P
    res[name + "_T"] = T.reshape(-1, 3)
    res[name + "_UV"] = uv.reshape(-1, 2)[L].reshape(-1, 3, 2)
    res[name + "_W"] = np.array(W)
    res[name + "_G"] = np.array(json.dumps(names))
    print("mesh", name, P.min(0).round(3), P.max(0).round(3), len(T) // 3)
np.savez_compressed(out, **res)
