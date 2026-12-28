"""Transfer the artist's 200-bone weights to the 45-joint game rig."""
import json, re
import numpy as np
from rig import *

RULES = [(r"DEF-tail", "TAIL"), (r"DEF-spine_", "hips"), (r"DEF-spine\.001", "spine1"), (r"DEF-spine\.002", "spine2"), (r"DEF-spine\.003", "chest"), (r"DEF-spine\.004", "neck1"),
         (r"DEF-spine\.005", "neck2"), (r"DEF-spine\.006", "head"), (r"DEF-pelvis", "hips"), (r"DEF-belly", "spine2"), (r"DEF-Breast", "chest"),
         (r"DEF-shoulder\.(L|R)", "scap.{}"), (r"DEF-upper_arm\.(L|R)", "uarm.{}"), (r"DEF-forearm\.(L|R)", "farm.{}"), (r"DEF-(?:hand|f_\w+(?:\.\d+)?)\.(L|R)", "hand.{}"),
         (r"DEF-thigh\.(L|R)", "THIGH.{}"), (r"DEF-shin\.(L|R)", "meta.{}"), (r"DEF-(?:foot|r_\w+(?:\.\d+)?)\.(L|R)", "toes.{}"),
         (r"DEF-(?:jaw|chin|lip\.B|tongue)|teeth\.B", "jaw"), (r"DEF-ear\.(L|R)", "ear.{}"), (r"DEF-lid\.T\.(L|R)", "lidT.{}"), (r"DEF-lid\.B\.(L|R)", "lidB.{}"), (r"ORG-eye\.(L|R)", "eye.{}"), (r".*", "head")]


def smooth(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)


def weights(P, W, G):
    out = np.zeros((len(P), len(ORDER))); special = {}
    for gi, name in enumerate(G):
        for pat, tgt in RULES:
            m = re.match(pat, name)
            if m: break
        t = tgt.format(*(m.groups() or ("",)))
        rows = W[:, 1] == gi
        if not rows.any(): continue
        dst = special.setdefault(t, np.zeros(len(P))) if t.isupper() or t.startswith("THIGH") else None
        v = W[rows, 0].astype(int)
        if dst is not None: np.add.at(dst, v, W[rows, 2])
        else: np.add.at(out[:, IDX[t]], v, W[rows, 2])
    if "TAIL" in special:  # re-segment the tail into 8 joints
        z = P[:, 2]; w = special["TAIL"]; L = TAIL_Z[0] - TAIL_Z[1]
        u = np.clip((TAIL_Z[0] - z) / L, 0, TAIL_N - .001); i = u.astype(int); f = u - i
        prev = np.where(f < .5, np.maximum(i - 1, 0), i); nxt = np.where(f < .5, i, np.minimum(i + 1, TAIL_N - 1)); k = smooth(0, 1, (f + .5) % 1)
        for j in range(TAIL_N): out[:, IDX[f"tail{j+1}"]] += w * ((prev == j) * (1 - k) + (nxt == j) * k)
    for s in "LR":
        if f"THIGH.{s}" not in special: continue
        w = special[f"THIGH.{s}"]; h, k, m = (J[f"{n}.{s}"][1] for n in ("thigh", "shin", "meta"))
        n = unit(unit(k - h) + unit(m - k)); t = smooth(-.024, .024, (P - k) @ n)
        out[:, IDX[f"thigh.{s}"]] += w * (1 - t); out[:, IDX[f"shin.{s}"]] += w * t
    return out / np.maximum(out.sum(1, keepdims=True), 1e-9)


def weld(P):
    _, first, inv = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); return first, inv.ravel()


def normals(P, T):
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, T[:, k], f)
    return unit(N)


def relax(W, T, mask, it):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    deg = np.bincount(e[:, 0], minlength=len(W))[:, None]
    for _ in range(it):
        S = np.zeros_like(W); np.add.at(S, e[:, 0], W[e[:, 1]]); W = W + mask[:, None] * .5 * (S / np.maximum(deg, 1) - W)
    return W / W.sum(1, keepdims=True)


def load_skin(npz):
    d = np.load(npz); G = json.loads(str(d["skin_G"])); P = d["skin_P"]
    W = weights(P, d["skin_W"], G); first, inv = weld(P)
    P, W, T = P[first], W[first], inv[d["skin_T"]]; UV = d["skin_UV"]
    keep = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2]); T, UV = T[keep], UV[keep]
    face = smooth(.215, .235, P[:, 2]); W = relax(W, T, 1 - face, 5)
    return dict(P=P, T=T, UV=UV, W=W, N=normals(P, T))
