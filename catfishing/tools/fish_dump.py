"""Fish step 1 (Blender): merge parts in rest pose, decimate, dump mesh. usage: fish_dump.py <in.glb> <out.npz> <max_tris>"""
import bpy, sys
import numpy as np
src, out, cap = sys.argv[1], sys.argv[2], int(sys.argv[3])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
for a in bpy.data.objects:
    if a.type == "ARMATURE": a.data.pose_position = "REST"
if "Icosphere" in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects["Icosphere"])
bpy.context.view_layer.update()
obs = [o for o in bpy.data.objects if o.type == "MESH"]; total = sum(len(o.data.polygons) for o in obs); ratio = min(1, cap / total)
Ps, Ts, Us, Ms, off = [], [], [], [], 0
mats = []
for o in obs:
    eye = "eye" in o.name.lower() or "eye" in o.data.materials[0].name.lower()
    if ratio < 1 and not eye:
        m = o.modifiers.new("dec", "DECIMATE"); m.ratio = ratio
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); me.calc_loop_triangles(); mw = np.array(e.matrix_world)
    P = np.array([v.co[:] for v in me.vertices]) @ mw[:3, :3].T + mw[:3, 3]
    T = np.array([t.vertices[:] for t in me.loop_triangles]); L = np.array([t.loops[:] for t in me.loop_triangles]); uv = np.array([u.uv[:] for u in me.uv_layers[0].data])
    n = o.data.materials[0].name
    if n not in mats: mats.append(n)
    Ps.append(P); Ts.append(T + off); Us.append(uv[L]); Ms.append(np.full(len(T), mats.index(n))); off += len(P)
P = np.concatenate(Ps); print("fish", src.split("/")[-1], mats, "tris", total, "->", sum(map(len, Ts)), "bbox", P.min(0).round(3), P.max(0).round(3))
np.savez_compressed(out, P=P, T=np.concatenate(Ts), UV=np.concatenate(Us), M=np.concatenate(Ms), mats=np.array(mats))
