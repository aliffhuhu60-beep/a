"""Download the raw source assets into a working folder (not shipped with the game).

usage: python fetch_sources.py <work-dir>

Poly Haven  - CC0 1.0           https://polyhaven.com/license
Objaverse   - mirrors Creative Commons models from Sketchfab; the licence of each
              model is embedded in the GLB (asset.extras) and copied to asset-manifest.json
"""
import concurrent.futures as cf, gzip, json, os, sys, urllib.request

WORK = sys.argv[1]
UA = {"User-Agent": "Mozilla/5.0"}
MODELS = ["rock_moss_set_01", "rock_moss_set_02", "fern_02", "nettle_plant",
          "shrub_sorrel_01", "weed_plant_02", "periwinkle_plant", "grass_medium_01", "root_cluster_01",
          "tree_stump_01", "dead_tree_trunk", "jacaranda_tree", "shrub_01", "moss_01"]
TEXTURES = ["ganges_river_pebbles", "forrest_ground_01", "brown_mud_leaves_01", "mossy_rock",
            "bark_brown_02", "leaves_forest_ground"]
HDRI = "river_walk_1"
PLANTS = ["fern_02", "nettle_plant", "shrub_sorrel_01", "weed_plant_02", "periwinkle_plant", "grass_medium_01", "jacaranda_tree"]
SKETCHFAB = {  # via Objaverse
    "cat": "7a078f6d97c748e3b19a042d71e2f012",       # Cat named Maggie - ChamberSu1996
    "comet": "5adcbf784df540a0b46dae8950bd3ec6",     # Comet goldfish - somitsu
    "ryukin": "df9a7c57c2b34d5a818f360e679b576a",    # Ryukin goldfish - somitsu
    "koi": "602b3cbfc4014fc3b890936c019ffb6f",       # Koi fish - amalie.kma
    "crucian": "d68d50e2a5e54ec8ac8634ada064417d",   # Goldfish / crucian carp - Usagijin
}
jobs = []


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()


def save(url, path):
    if os.path.exists(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    with open(path, "wb") as f:
        f.write(data)


def files(slug):
    return json.loads(get(f"https://api.polyhaven.com/files/{slug}"))


def plan_model(slug):
    g = files(slug)["gltf"]["1k"]["gltf"]
    base = f"{WORK}/ph/{slug}"
    return [(g["url"], f"{base}/{slug}.gltf")] + [(v["url"], f"{base}/{k}") for k, v in g["include"].items()]


def plan_texture(slug):
    f = files(slug)
    out = []
    for key, short in (("Diffuse", "diff"), ("nor_gl", "nor"), ("Rough", "rough"), ("AO", "ao")):
        if key in f:
            out.append((f[key]["2k" if short == "diff" else "1k"]["jpg"]["url"], f"{WORK}/ph/tex/{slug}_{short}.jpg"))
    return out


def plan_alpha(slug):
    f = files(slug)
    k = next(k for k in ("Alpha", "opacity", "leaves_alpha") if k in f)
    return [(f[k]["1k"]["png"]["url"], f"{WORK}/ph/{slug}/alpha.png")]


def plan_hdri(slug):
    f = files(slug)
    return [(f["hdri"]["1k"]["hdr"]["url"], f"{WORK}/ph/{slug}_1k.hdr"),
            (f["tonemapped"]["url"], f"{WORK}/ph/{slug}_tonemapped.jpg")]


with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(lambda t: t[0](t[1]), [(plan_model, m) for m in MODELS] + [(plan_texture, t) for t in TEXTURES] + [(plan_hdri, HDRI)] + [(plan_alpha, p) for p in PLANTS]):
        jobs += r
paths_file = f"{WORK}/object-paths.json.gz"
save("https://huggingface.co/datasets/allenai/objaverse/resolve/main/object-paths.json.gz", paths_file)
paths = json.load(gzip.open(paths_file))
for name, uid in SKETCHFAB.items():
    jobs.append((f"https://huggingface.co/datasets/allenai/objaverse/resolve/main/{paths[uid]}", f"{WORK}/sketchfab/{name}.glb"))
with cf.ThreadPoolExecutor(12) as ex:
    list(ex.map(lambda j: save(*j), jobs))
print("fetched", len(jobs), "files")
