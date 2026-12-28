"""The game skeleton: 45 joints with identity rest rotation, so a local rotation is always
'rotation away from the standing pose' in model axes (x = left, y = up, z = forward)."""
import numpy as np

J = {}      # name -> (parent, rest position)
ORDER = []


def add(name, parent, p):
    J[name] = (parent, np.array(p, float))
    ORDER.append(name)


add("root", None, (0, 0, 0))
add("hips", "root", (0, .252, -.150))
add("spine1", "hips", (0, .254, -.085))
add("spine2", "spine1", (0, .254, -.015))
add("chest", "spine2", (0, .254, .060))
add("neck1", "chest", (0, .258, .172))
add("neck2", "neck1", (0, .266, .204))
add("head", "neck2", (0, .272, .232))
add("jaw", "head", (0, .236, .250))
for s, k in (("L", 1), ("R", -1)):
    add(f"ear.{s}", "head", (k * .030, .294, .254))
    add(f"eye.{s}", "head", (k * .0178, .2648, .2868))
    add(f"lidT.{s}", "head", (k * .0178, .2648, .2868))
    add(f"lidB.{s}", "head", (k * .0178, .2648, .2868))
TAIL_N = 8
TAIL_Z = np.linspace(-.185, -.600, TAIL_N + 1)
for i in range(TAIL_N):
    add(f"tail{i+1}", "hips" if i == 0 else f"tail{i}", (0, .262 - .001 * i, TAIL_Z[i]))
for s, k in (("L", 1), ("R", -1)):
    add(f"scap.{s}", "chest", (k * .030, .262, .150))
    add(f"uarm.{s}", f"scap.{s}", (k * .043, .190, .124))
    add(f"farm.{s}", f"uarm.{s}", (k * .042, .122, .108))
    add(f"hand.{s}", f"farm.{s}", (k * .0445, .034, .137))
    add(f"thigh.{s}", "hips", (k * .044, .216, -.140))
    add(f"shin.{s}", f"thigh.{s}", (k * .044, .147, -.112))
    add(f"meta.{s}", f"shin.{s}", (k * .041, .092, -.188))
    add(f"toes.{s}", f"meta.{s}", (k * .041, .016, -.178))
IDX = {n: i for i, n in enumerate(ORDER)}
REST = np.array([J[n][1] for n in ORDER])


def rx(a):
    c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(a):
    c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(a):
    c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def euler(p, y, r):
    """pitch (nose down +), yaw (to the cat's left +), roll; degrees."""
    p, y, r = np.radians([p, y, r]); return ry(y) @ rx(p) @ rz(r)


def quat(m):
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2; q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2
        q = [0, 0, 0, (m[k, j] - m[j, k]) / s]; q[i] = s / 4
        q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s
    q = np.array(q); return q / np.linalg.norm(q)


def frame(d, n):
    d = unit(d); n = unit(n - d * np.dot(n, d)); return np.stack([d, n, np.cross(d, n)], 1)


def align(d0, n0, d1, n1):
    return frame(d1, n1) @ frame(d0, n0).T


def two_bone(A, T, la, lb, pole):
    """Mid joint position for a two-bone chain A->mid->T, bending toward pole."""
    v = T - A; L = np.linalg.norm(v); Lm = np.clip(L, abs(la - lb) + 1e-3, (la + lb) * .9985)
    d = v / (L + 1e-9); T2 = A + d * Lm
    c = (la * la + Lm * Lm - lb * lb) / (2 * la * Lm); s = np.sqrt(max(0, 1 - c * c))
    p = pole - d * np.dot(pole, d); p = p / (np.linalg.norm(p) + 1e-9)
    return A + d * (la * c) + p * (la * s), T2


D = dict(
    hip=[0, 0, 0], hr=[0, 0, 0], bend=0, byaw=0, broll=0, neck=0, nyaw=0, head=[0, 0, 0], jaw=0, lid=0, ear=0, eary=0,
    tp=8, tc=[-3, -3, -3, -4, -5, -6, -6, -6], ty=[0] * 8,
    fl=[0, 0, 0, 0], fr=[0, 0, 0, 0], hl=[0, 0, 0, 0], hr_=[0, 0, 0, 0], ml=0, mr=0, scap=1.0, splay=0, eyey=0, eyep=0)


def solve(p):
    """Pose parameters -> (local rotations per joint, root-space hips offset)."""
    q = {**D, **p}; R = {}; P = {}; I = np.eye(3)
    g = lambda n: J[n][1]
    R["root"] = I; P["root"] = np.zeros(3)
    R["hips"] = euler(*q["hr"]); P["hips"] = g("hips") + np.array(q["hip"], float)

    def fk(n, r):
        par = J[n][0]; P[n] = P[par] + R[par] @ (g(n) - g(par)); R[n] = r
    # bend > 0 rounds the back (chest pitches down relative to the hips)
    b = euler(q["bend"] / 3, q["byaw"] / 3, q["broll"] / 3)
    fk("spine1", R["hips"] @ b); fk("spine2", R["spine1"] @ b); fk("chest", R["spine2"] @ b)
    nk = euler(q["neck"] / 2, q["nyaw"] / 2, 0)
    fk("neck1", R["chest"] @ nk); fk("neck2", R["neck1"] @ nk)
    fk("head", euler(*q["head"]))
    fk("jaw", R["head"] @ rx(np.radians(q["jaw"])))
    for s, k in (("L", 1), ("R", -1)):
        ea = q["ear"] if np.isscalar(q["ear"]) else q["ear"][0 if k > 0 else 1]
        fk(f"ear.{s}", R["head"] @ ry(np.radians(k * q["eary"])) @ rx(np.radians(-ea)) @ rz(np.radians(-k * abs(ea) * .45)))
        fk(f"eye.{s}", R["head"] @ euler(q["eyep"], q["eyey"], 0))
        fk(f"lidT.{s}", R["head"] @ rx(np.radians(46 * (.17 + .83 * q["lid"]))))
        fk(f"lidB.{s}", R["head"] @ rx(np.radians(-16 * q["lid"])))
    r = R["hips"] @ rx(np.radians(q["tp"]))
    for i in range(TAIL_N):
        r = r @ euler(q["tc"][i], q["ty"][i], 0); fk(f"tail{i+1}", r)
    for s, k, paw, hpaw, m in (("L", 1, q["fl"], q["hl"], q["ml"]), ("R", -1, q["fr"], q["hr_"], q["mr"])):
        # fore limb
        ph = R["root"] @ euler(paw[3], 0, 0)
        W = g(f"hand.{s}") + np.array(paw[:3], float)
        rc = R["chest"]
        S0 = P["chest"] + rc @ (g(f"scap.{s}") - g("chest"))
        rel = rc.T @ (W - S0); a0 = np.arctan2(-(g(f"hand.{s}") - g(f"scap.{s}"))[2], .228)
        ang = np.arctan2(-rel[2], max(.06, -rel[1])) - a0
        fk(f"scap.{s}", rc @ rx(np.clip(ang * .5 * q["scap"], -.75, .6)))
        n = f"uarm.{s}"; A = P[f"scap.{s}"] + R[f"scap.{s}"] @ (g(n) - g(f"scap.{s}"))
        d1, d2 = g(f"farm.{s}") - g(n), g(f"hand.{s}") - g(f"farm.{s}")
        pole = rc @ np.array([k * (.12 + q["splay"]), -.15, -1.0])
        E, W2 = two_bone(A, W, np.linalg.norm(d1), np.linalg.norm(d2), pole)
        side0 = np.array([1., 0, 0]); side1 = rc @ side0
        nn = np.cross(E - A, W2 - E); nn = nn / (np.linalg.norm(nn) + 1e-9)
        if np.dot(nn, side1) < 0: nn = -nn
        side1 = unit(side1 * .5 + nn * .5)
        fk(n, align(d1, side0, E - A, side1)); fk(f"farm.{s}", align(d2, side0, W2 - E, side1)); fk(f"hand.{s}", ph)
        # hind limb
        th = euler(hpaw[3], 0, 0)
        T = g(f"toes.{s}") + np.array(hpaw[:3], float)
        n = f"thigh.{s}"; A = P["hips"] + R["hips"] @ (g(n) - g("hips"))
        for _ in range(40):  # a folded leg lowers its hock until thigh and shin have room
            H = T - euler(m, 0, 0) @ (g(f"toes.{s}") - g(f"meta.{s}"))
            if np.linalg.norm(A - H) > .092 or m < -80 or m > 20: break
            m -= 3
        d1, d2 = g(f"shin.{s}") - g(n), g(f"meta.{s}") - g(f"shin.{s}")
        pole = R["hips"] @ np.array([k * (.10 + q["splay"]), .35, 1.0])
        K, H2 = two_bone(A, H, np.linalg.norm(d1), np.linalg.norm(d2), pole)
        side1 = R["hips"] @ side0; nn = np.cross(K - A, H2 - K); nn = nn / (np.linalg.norm(nn) + 1e-9)
        if np.dot(nn, side1) < 0: nn = -nn
        side1 = unit(side1 * .5 + nn * .5)
        fk(n, align(d1, side0, K - A, side1)); fk(f"shin.{s}", align(d2, side0, H2 - K, side1))
        fk(f"meta.{s}", align(g(f"toes.{s}") - g(f"meta.{s}"), side0, T - H2, unit(side1 * .6 + side0 * .4)))
        fk(f"toes.{s}", th)
    loc = np.array([R[n] if J[n][0] is None else R[J[n][0]].T @ R[n] for n in ORDER])
    global ERR
    ERR = max(np.linalg.norm(P[f"hand.{s}"] - g(f"hand.{s}") - np.array(w[:3])) for s, w in (("L", q["fl"]), ("R", q["fr"]))), max(np.linalg.norm(P[f"toes.{s}"] - g(f"toes.{s}") - np.array(w[:3])) for s, w in (("L", q["hl"]), ("R", q["hr_"])))
    G = np.array([R[n] for n in ORDER]); X = np.array([P[n] for n in ORDER])
    return loc, X, G, np.array(q["hip"], float)
