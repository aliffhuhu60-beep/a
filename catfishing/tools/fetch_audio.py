"""Fetch, trim, level and encode the recorded sounds (needs ffmpeg and numpy).
Source: FSD50K, clips from Freesound. Only clips whose own licence is CC0 1.0 are used; the script checks
that against the dataset's metadata and stops if it is not so.
usage: fetch_audio.py <work-dir> <public/assets/audio>"""
import concurrent.futures as cf, json, os, subprocess, sys, urllib.request, wave
import numpy as np
work, out = sys.argv[1:3]
BASE = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main"
# name: (freesound id, start, end, target peak, target rms, highpass Hz)
CLIPS = {
    "creek": (403047, 0, 8.0, .9, .10, 60), "birds": (379249, 0, 5.7, .8, .05, 900), "birds-far": (379251, 0, 30, .8, .05, 900), "wind": (371719, 0, 10.5, .8, .08, 40),
    "meow-oyen": (262312, 0, 9, .85, None, 150), "meow-oyen-2": (262313, 0, 9, .85, None, 150), "meow-hitam": (372900, 0, 9, .85, None, 150), "meow-puteh": (138044, 0, 9, .85, None, 150),
    "purr": (64004, 0, 9, .8, .12, 20), "splash-big": (9508, 0, 2.0, .9, None, 60), "splash-mid": (189504, 0, 1.6, .9, None, 80), "splash-small": (398039, 0, 1.2, .8, None, 80), "plop": (371427, 0, .9, .8, None, 60), "paddle": (423242, .35, 2.1, .8, None, 80),
}
os.makedirs(f"{work}/fsd", exist_ok=True); os.makedirs(out, exist_ok=True)


def get(url, path):
    if not os.path.exists(path): urllib.request.urlretrieve(url, path)


get(f"{BASE}/metadata/dev_clips_info_FSD50K.json", f"{work}/fsd/info.json"); info = json.load(open(f"{work}/fsd/info.json"))


def one(item):
    name, (fid, a, b, peak, rms, hp) = item; meta = info[str(fid)]
    assert "publicdomain/zero" in meta["license"], (fid, meta["license"])
    src = f"{work}/fsd/{fid}.wav"; get(f"{BASE}/clips/dev/{fid}.wav", src); tmp = f"{work}/fsd/{name}.tmp.wav"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", str(a), "-to", str(b), "-i", src, "-af", f"highpass=f={hp}", "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", tmp], check=True)
    w = wave.open(tmp); x = np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768.
    if rms is None:  # one-shot: start on the attack, end where it has died away
        e = np.abs(x) > .04 * np.abs(x).max(); i = np.flatnonzero(e); x = x[max(0, i[0] - 220):i[-1] + 2200].copy(); f = min(2000, len(x) // 4); x[-f:] *= np.linspace(1, 0, f) ** 2; x *= peak / np.abs(x).max()
    else: x = x * rms / np.sqrt((x ** 2).mean()); x = np.tanh(x / peak) * peak
    raw = (x * 32767).astype("<i2").tobytes(); dst = f"{out}/{name}.mp3"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", "44100", "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", dst], input=raw, check=True); os.remove(tmp)
    return dict(file=f"audio/{name}.mp3", title=meta["title"], author=meta["uploader"], id=fid, license=meta["license"], seconds=round(len(x) / 44100, 2), kb=os.path.getsize(dst) // 1024)


with cf.ThreadPoolExecutor(6) as ex: res = list(ex.map(one, CLIPS.items()))
json.dump(res, open(f"{work}/audio.json", "w"), indent=1)
for r in res: print(r["file"], r["id"], r["title"], "|", r["author"], "|", r["license"], r["seconds"], "s", r["kb"], "KB")
