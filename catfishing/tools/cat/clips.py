"""Every cat clip, authored as animated pose parameters (see rig.solve). In-place unless noted:
the game moves the root along the ground / through the air."""
import numpy as np
from rig import D

FPS = 30
pi2 = 2 * np.pi


def ss(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)


def lerp(a, b, t):
    if isinstance(a, (list, tuple, np.ndarray)) or isinstance(b, (list, tuple, np.ndarray)):
        a = np.broadcast_to(np.array(a, float), np.shape(b) or np.shape(a)); return list(a + (np.array(b, float) - a) * t)
    return a + (b - a) * t


def keyed(keys):
    """keys: [(time, pose dict)] with smooth easing; missing params fall back to the previous key."""
    full = []; cur = dict(D)
    for t, p in keys:
        cur = {**cur, **p}; full.append((t, dict(cur)))

    def f(t):
        for (t0, a), (t1, b) in zip(full, full[1:]):
            if t <= t1:
                u = ss(t0, t1, t); return {k: lerp(a[k], b[k], u) for k in a}
        return dict(full[-1][1])
    return f


def plus(p, **kw):
    p = dict(p)
    for k, v in kw.items():
        p[k] = lerp(np.array(p[k], float), np.array(p[k], float) + np.array(v, float), 1) if not np.isscalar(p[k]) else p[k] + v
    return p


def sway(t, amp, freq=1, lag=.55, grow=1.0):
    return [amp * (.35 + grow * i / 7) * np.sin(pi2 * freq * t - lag * i) for i in range(8)]


STAND = {**D, "fl": [0, 0, -.016, 0], "fr": [0, 0, -.016, 0]}
UP_TAIL = dict(tp=52, tc=[4, 3, 2, 0, -2, 8, 16, 20])
SIT = dict(hip=[0, -.152, -.040], hr=[-46, 0, 0], bend=17, neck=6, head=[0, 0, 0],
           hl=[.018, 0, .118, 0], hr_=[-.018, 0, .118, 0], ml=-80, mr=-80,
           fl=[-.014, 0, -.088, 0], fr=[.014, 0, -.088, 0], splay=.45,
           tp=36, tc=[5, 3, 1, 0, 0, 0, 0, 0], ty=[14, 18, 20, 20, 18, 16, 14, 12])
CROUCH = dict(hip=[0, -.088, -.030], hr=[-3, 0, 0], bend=5, neck=4, head=[2, 0, 0],
              hl=[.012, 0, .050, 0], hr_=[-.012, 0, .050, 0], ml=-46, mr=-46,
              fl=[.004, 0, -.020, 0], fr=[-.004, 0, .002, 0], splay=.35, tp=-14, tc=[3, 2, 1, 0, 0, 0, 0, 0], ear=6)


def idle(t):  # 4 s
    b = np.sin(pi2 * 2 * t)
    return {**STAND, "hip": [.004 * np.sin(pi2 * t), -.004 + .0012 * b, 0], "hr": [.6 * b, 0, 1.2 * np.sin(pi2 * t)], "bend": 1.4 * b,
            "neck": -8 - 1.0 * b, "head": [1.5 * np.sin(pi2 * t + 1), 5 * np.sin(pi2 * t), 0], "tp": 2, "tc": [-4, -4, -3, 0, 5, 9, 12, 14], "ty": sway(t, 7),
            "lid": blink(t, .46), "ear": [6 * bump(t, .7, .03), 4 * bump(t, .2, .03)]}


def bump(t, c, w):
    return float(np.exp(-((t - c) / w) ** 2))


def blink(t, *cs, w=.018):
    return float(np.clip(sum(1.25 * bump(t, c, w) for c in cs), 0, 1))


def sit(t):  # 5 s
    b = np.sin(pi2 * 2 * t)
    p = plus(SIT, bend=1.2 * b, neck=-1.0 * b)
    p["head"] = [2 * np.sin(pi2 * t + .6), 6 * np.sin(pi2 * t), 2 * np.sin(pi2 * t + 2)]
    w = sway(t, 9, 1); p["ty"] = [a + c * (i / 7) for i, (a, c) in enumerate(zip(SIT["ty"], w))]
    p["tc"] = [4, 2, 0, 0, 0, 0, 0, 3 + 5 * np.sin(pi2 * 2 * t)]
    p["lid"] = blink(t, .3, .72); p["ear"] = [10 * bump(t, .55, .025), 0]
    return p


def gait(t, ph, duty, stride, lift, reach=0.0, curl=60):
    """One paw: returns [x, y, z, pitch]; stance slides back at constant speed."""
    u = (t + ph) % 1.0
    if u < duty:
        k = u / duty; return [0, 0, stride * (.5 - k) + reach, 22 * ss(.80, 1, k)]
    k = (u - duty) / (1 - duty); e = k * k * (3 - 2 * k)
    return [0, lift * np.sin(np.pi * k) ** .9, stride * (-.5 + e) + reach, 22 * (1 - ss(0, .15, k)) + curl * np.sin(np.pi * min(1, k * 1.25)) * (k < .8) - 14 * bump(k, .88, .08)]


def walk_cycle(t, stride=.250, duty=.64, lift=.030, low=0.0, amp=1.0, neck=-6, headp=0):
    # lateral sequence: HL, FL, HR, FR
    hl, fl, hr, fr = gait(t, 0, duty, stride, lift, .004, 40), gait(t, .77, duty, stride, lift, -.018), gait(t, .5, duty, stride, lift, .004, 40), gait(t, .27, duty, stride, lift, -.018)
    f = lambda paw: 14 * -np.sin(pi2 * 0) + 60 * paw[1] * 6 - 55 * max(0, -paw[2]) * -1.4
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    return {**STAND, "hip": [.006 * amp * np.sin(pi2 * t + .9), -.012 - low + .0045 * np.cos(2 * pi2 * t + .6), 0],
            "hr": [0, 3.2 * amp * c, 2.6 * amp * np.sin(pi2 * t + .9)], "byaw": -6.5 * amp * c, "broll": -3 * amp * s, "bend": 1.5 * np.cos(2 * pi2 * t),
            "neck": neck + 1.5 * np.cos(2 * pi2 * t + 1), "nyaw": 2.5 * amp * c, "head": [headp + 1.2 * np.cos(2 * pi2 * t), 0, 0],
            "hl": hl, "hr_": hr, "fl": fl, "fr": fr, "ml": f(hl) - low * 260, "mr": f(hr) - low * 260,
            "tp": 14, "tc": [-2, 0, 3, 5, 7, 8, 9, 10], "ty": sway(t, 5.5, 1, .5)}


def walk(t):
    return walk_cycle(t)


def stalk(t):  # low, slow, head level
    p = walk_cycle(t, stride=.170, duty=.72, lift=.026, low=.070, amp=.7, neck=16, headp=1)
    p.update(tp=-6, tc=[2, 1, 0, 0, 0, 0, 2, 3], ty=sway(t, 4, 1, .5), ear=2, splay=.3); p["bend"] = p["bend"] + 2
    return p


def run(t):  # rotary gallop
    d = .30; st = .30
    hl, hr, fl, fr = gait(t, .02, d, st, .060, .02, 70), gait(t, .10 - .16, d, st, .060, .02, 70), gait(t, .56, d, st, .055, .0, 80), gait(t, .46, d, st, .055, .0, 80)
    s = np.sin(pi2 * t)
    flex = np.cos(pi2 * (t + .10))
    f = lambda paw: 60 * paw[1] * 7 + 70 * max(0, -paw[2])
    return {**STAND, "hip": [0, -.010 + .016 * np.sin(2 * pi2 * t + .5), .014 * flex], "hr": [7 * np.cos(pi2 * t + 2.4) + 8 * flex, 0, 0], "bend": 20 * flex, "neck": 2 - 12 * flex - 6 * np.cos(pi2 * t + 2.4),
            "head": [3 * s, 0, 0], "hl": hl, "hr_": hr, "fl": fl, "fr": fr, "ml": f(hl), "mr": f(hr), "tp": 14 + 8 * np.cos(pi2 * t + 1.2), "tc": [-2, -1, 1, 3, 4, 5, 5, 5], "ty": sway(t, 3), "ear": 16}


def crouch(t):  # 3 s, eyes locked, tail tip twitching, a wiggle in the last third
    w = ss(.52, .62, t) * (1 - ss(.92, 1, t)); a = np.sin(pi2 * 11 * t) * w
    b = np.sin(pi2 * 2 * t)
    p = plus(CROUCH, hip=[.0075 * a, .001 * b + .008 * w, 0], hr=[2 * w, 0, 3.4 * a])
    p["ty"] = [5 * a * .3] * 3 + [16 * (i / 4) ** 2 * np.sin(pi2 * 3 * t - i * .5) for i in range(5)]
    p["ml"] = -46 + 8 * a * 1; p["mr"] = -46 - 8 * a
    p["head"] = [2, 0, 0]; p["ear"] = 2 + 2 * b
    return p


# air / attack clips -------------------------------------------------------------------------
LAUNCH = dict(hip=[0, -.028, .050], hr=[-26, 0, 0], bend=-8, neck=6, head=[-4, 0, 0], hl=[0, 0, -.030, 25], hr_=[0, 0, -.030, 25], ml=34, mr=34,
              fl=[0, .110, .100, 40], fr=[0, .125, .095, 45], tp=2, tc=[0] * 8, ear=10, splay=.2)
FLY = dict(hip=[0, .010, .010], hr=[-6, 0, 0], bend=-14, neck=10, head=[6, 0, 0], hl=[0, .055, -.150, 75], hr_=[0, .060, -.140, 75], ml=75, mr=75,
           fl=[.008, .100, .120, -18], fr=[-.008, .110, .120, -18], tp=16, tc=[2, 2, 2, 2, 2, 2, 2, 2])
REACH = dict(hip=[0, .020, -.010], hr=[20, 0, 0], bend=2, neck=2, head=[24, 0, 0], hl=[0, .080, -.080, 55], hr_=[0, .085, -.070, 55], ml=55, mr=55,
             fl=[.004, .030, .085, 10], fr=[-.004, .036, .090, 10], tp=34, tc=[5, 4, 3, 2, 0, -2, -3, -4])
LAND = dict(hip=[0, -.055, -.010], hr=[14, 0, 0], bend=6, neck=-4, head=[12, 0, 0], hl=[.004, 0, .055, 0], hr_=[-.004, 0, .055, 0], ml=-22, mr=-22,
            fl=[.004, 0, .030, 0], fr=[-.004, 0, .040, 0], tp=36, tc=[6, 5, 2, 0, -2, -4, -4, -4])

pounce = keyed([(0, CROUCH), (.14, {**CROUCH, "hip": [0, -.118, -.052], "hr": [-3, 0, 0]}), (.26, LAUNCH), (.46, FLY), (.68, REACH), (.80, LAND),
                (.90, {**LAND, "hip": [0, -.075, 0], "hr": [18, 0, 0]}), (1, LAND)])
jump = keyed([(0, {}), (.18, {**CROUCH, "hip": [0, -.080, -.030], "head": [-4, 0, 0]}), (.32, {**LAUNCH, "ear": 0}), (.52, {**FLY, "fl": [0, .075, .060, 20], "fr": [0, .085, .055, 25], "bend": -6}),
              (.70, {**REACH, "head": [12, 0, 0]}), (.82, LAND), (1, {**STAND, "hip": [0, -.006, 0], "tp": 14})])


def swat(t):  # sit-crouch, two quick right-paw swipes at the water in front and below
    base = dict(hip=[0, -.050, -.030], hr=[10, 0, 0], bend=8, neck=6, head=[20, -4, 0], hl=[.006, 0, .040, 0], hr_=[-.006, 0, .040, 0], ml=-30, mr=-30,
                fl=[0, 0, .012, 0], fr=[0, 0, .012, 0], tp=4, tc=[-2, 0, 2, 4, 6, 8, 8, 8], ear=4, splay=.2)
    up = [-.012, .105, .085, 5]; hit = [.022, -.058, .112, 34]; cock = [-.020, .070, .070, 20]
    k = keyed([(0, base), (.16, {"fr": up, "head": [16, -6, 4], "hr": [6, 0, -2]}), (.27, {"fr": hit, "head": [24, -4, -3], "hr": [15, 0, 2]}), (.40, {"fr": cock}),
               (.50, {"fr": up, "head": [16, -6, 4], "hr": [6, 0, -2]}), (.60, {"fr": hit, "head": [25, -4, -3], "hr": [15, 0, 2]}), (.76, {"fr": [0, .02, .03, 10], "hr": [9, 0, 0]}), (1, base)])
    p = k(t); p["ty"] = sway(t, 10, 2); return p


DIP = dict(hip=[0, -.055, -.020], hr=[24, 0, 0], bend=16, neck=26, head=[48, 0, 0], hl=[.004, 0, .030, 0], hr_=[-.004, 0, .030, 0], ml=-14, mr=-14,
           fl=[.010, 0, .016, 0], fr=[-.010, 0, .016, 0], splay=.5, tp=30, tc=[4, 3, 1, 0, 2, 5, 8, 8])
HOLD = dict(hip=[0, -.010, 0], hr=[-1, 0, 0], bend=-3, neck=-28, head=[-10, 0, 0], jaw=17, **UP_TAIL)


def catch(t):  # dive in with the jaws, grab, lift the fish high
    k = keyed([(0, LAND), (.14, {**DIP, "jaw": 4}), (.26, {**DIP, "head": [54, 0, 0], "jaw": 30, "neck": 32}), (.34, {**DIP, "jaw": 17, "head": [50, 0, 0]}),
               (.58, {**HOLD, "head": [-16, 0, 0]}), (.72, {**HOLD, "head": [-12, 9, 5]}), (.84, {**HOLD, "head": [-12, -7, -4]}), (1, HOLD)])
    p = k(t); p["ty"] = sway(t, 6 * ss(.4, .8, t), 1); return p


def hold(t):  # 3 s loop, proud with the fish
    b = np.sin(pi2 * 2 * t)
    p = plus(HOLD, bend=1.2 * b, neck=-1 * b); p["head"] = [-10 + 1.5 * b, 6 * np.sin(pi2 * t), 3 * np.sin(pi2 * t + 1)]
    p["ty"] = sway(t, 8, 1); p["lid"] = .35 + .3 * np.sin(pi2 * t) ** 2; return p


def miss(t):  # paws down, stare into the water, puzzled head tilt, look up
    look = dict(LAND, hip=[0, -.045, -.010], hr=[12, 0, 0], neck=14, head=[30, 0, 0], ear=0, tp=8, tc=[-2, 0, 2, 4, 6, 8, 8, 8])
    k = keyed([(0, LAND), (.18, look), (.34, {**look, "head": [28, 16, 14]}), (.52, {**look, "head": [28, -18, -16]}),
               (.72, {**STAND, "hip": [0, -.01, 0], "neck": -8, "head": [6, 0, 12], "ear": [18, 0], "tp": 6, "tc": [-3, -2, 0, 3, 6, 9, 10, 10]}), (1, {**STAND, "neck": -8, "tp": 2, "tc": [-4, -4, -3, 0, 5, 9, 12, 14]})])
    p = k(t); p["ty"] = sway(t, 12, 2); p["lid"] = blink(t, .44, .8, w=.03); return p


FLOAT = dict(hip=[0, 0, 0], hr=[-10, 0, 0], bend=-4, neck=-22, head=[-10, 0, 0], ear=14, tp=-4, tc=[-1] * 8, splay=.3, scap=.6)


def fall(t):  # slip: scrabble, tip over the edge, tumble in with legs out
    a = np.sin(pi2 * 5 * t) * (1 - ss(.3, .5, t))
    k = keyed([(0, {**STAND, "hip": [0, -.02, 0]}), (.22, {**STAND, "hip": [.012, -.035, .01], "hr": [6, 0, 16], "broll": 6, "head": [-6, 0, -14], "tp": 40, "tc": [6, 5, 3, 0, -4, -8, -8, -8], "ear": 24}),
               (.48, {**STAND, "hip": [.045, -.030, .02], "hr": [10, 10, 58], "broll": 14, "head": [-4, 10, 22], "fl": [.10, .06, .05, 20], "fr": [.04, .12, .06, 30], "hl": [.10, .06, -.05, 30], "hr_": [.05, .11, -.03, 30], "ml": 20, "mr": 20, "tp": 60, "ear": 34, "jaw": 12, "splay": .6}),
               (.70, {"hr": [-8, 6, 30], "hip": [.02, -.01, 0], "broll": 4, "head": [-14, 0, 6], "jaw": 14}), (1, {**FLOAT, "jaw": 0, "broll": 0, "fl": [0, .06, .04, 40], "fr": [0, .04, 0, 40], "hl": [0, .05, -.02, 30], "hr_": [0, .05, .02, 30], "ml": 20, "mr": 20})])
    p = k(t); p["ty"] = [22 * a] * 8 if t < .5 else sway(t, 10, 2)
    p["fl"] = [p["fl"][0], p["fl"][1] + .02 * abs(a), p["fl"][2] + .03 * a, p["fl"][3]]; p["fr"] = [p["fr"][0], p["fr"][1] + .02 * abs(a), p["fr"][2] - .03 * a, p["fr"][3]]
    p["lid"] = bump(t, .72, .1); return p


def swim(t):  # dog-paddle loop
    def paddle(ph, z, amp, y0, dy):
        u = pi2 * (t + ph); return [0, y0 + dy * np.cos(u), z + amp * np.sin(u), 45 + 35 * np.cos(u + .8)]
    p = {**FLOAT, "fl": paddle(0, .055, .060, .070, .040), "fr": paddle(.5, .055, .060, .070, .040), "hl": paddle(.62, -.020, .050, .050, .020), "hr_": paddle(.12, -.020, .050, .050, .020)}
    p["ml"] = 24 + 18 * np.cos(pi2 * (t + .62)); p["mr"] = 24 + 18 * np.cos(pi2 * (t + .12))
    p["hip"] = [0, .004 * np.sin(2 * pi2 * t), 0]; p["hr"] = [-10 + 1.5 * np.sin(2 * pi2 * t), 0, 4 * np.sin(pi2 * t)]; p["byaw"] = 5 * np.sin(pi2 * t); p["ty"] = sway(t, 9, 1, .7); p["head"] = [-8, 0, -3 * np.sin(pi2 * t)]
    return p


climb = keyed([(0, {**FLOAT, "fl": [0, .10, .08, 0], "fr": [0, .07, .05, 20], "hl": [0, .02, 0, 20], "hr_": [0, .03, 0, 20]}),
               (.18, {**FLOAT, "hr": [-34, 0, 0], "fl": [0, .175, .090, 0], "fr": [0, .175, .080, 0], "hl": [0, .02, .02, 10], "hr_": [0, .04, .04, 10], "ml": -10, "mr": -20}),
               (.42, {**STAND, "hip": [0, -.01, .02], "hr": [-30, 0, 4], "bend": 14, "neck": 6, "head": [4, 0, 0], "fl": [0, .120, .050, 0], "fr": [0, .120, .035, 0], "hl": [0, .055, .055, 0], "hr_": [0, .005, .01, 15], "ml": -44, "mr": 10, "tp": 10}),
               (.66, {**STAND, "hip": [0, -.05, .01], "hr": [-10, 0, -3], "bend": 12, "neck": -4, "head": [4, 0, 0], "fl": [0, .03, .03, 0], "fr": [0, .03, .02, 0], "hl": [0, .01, .06, 0], "hr_": [0, .045, .06, 10], "ml": -40, "mr": -46, "tp": 14}),
               (.84, {**STAND, "hip": [0, -.05, 0], "hr": [4, 0, 0], "bend": 4, "ml": -20, "mr": -20, "hl": [0, 0, .03, 0], "hr_": [0, 0, .03, 0]}), (1, {**STAND, "hip": [0, -.012, 0], "tp": -8, "tc": [-2] * 8})])


def shake(t):  # the wave travels from head to tail
    e = lambda c, w: np.exp(-((t - c) / w) ** 2)
    f = np.sin(pi2 * 12 * t); g_ = np.sin(pi2 * 12 * t - .9); h = np.sin(pi2 * 12 * t - 1.8)
    base = {**STAND, "hip": [0, -.026 * ss(0, .1, t) * (1 - ss(.85, 1, t)), 0], "tp": -4, "tc": [-2, -2, -2, 0, 2, 4, 5, 6], "splay": .25}
    A, B, C = e(.32, .17), e(.45, .19), e(.60, .18)
    base.update(head=[10 * A, 8 * A * g_, 46 * A * f], ear=[22 * A * (1 + f), 22 * A * (1 - f)], broll=26 * B * g_, hr=[0, 0, 15 * C * h], nyaw=8 * A * f, lid=min(1, 1.6 * A), ml=-6, mr=-6)
    base["ty"] = [30 * e(.72, .16) * np.sin(pi2 * 12 * t - 2.4 - .6 * i) * (.5 + i / 9) for i in range(8)]
    return base


def victory(t):  # sits up tall, happy slow blink, one paw wave, meow
    k = keyed([(0, SIT), (.18, {**SIT, "neck": 18, "head": [-16, 0, 0], "jaw": 0}), (.26, {"jaw": 22, "head": [-20, 0, 4]}), (.36, {"jaw": 0, "head": [-10, 0, 0]}),
               (.48, {"fr": [.006, .150, .060, -30], "head": [-6, -8, -8]}), (.55, {"fr": [.030, .165, .070, -10]}), (.62, {"fr": [.000, .150, .060, -45]}), (.69, {"fr": [.030, .165, .070, -10]}),
               (.82, {**SIT, "head": [-4, 0, 6]}), (1, SIT)])
    p = k(t); p["lid"] = max(.85 * bump(t, .85, .07), blink(t, .12)); w = sway(t, 14, 2); p["ty"] = [a + c * i / 7 for i, (a, c) in enumerate(zip(SIT["ty"], w))]; return p


def play(t):  # sitting low at the edge, patting the water with alternating curiosity
    base = dict(hip=[0, -.040, -.020], hr=[8, 0, 0], bend=8, neck=10, hl=[.006, 0, .036, 0], hr_=[-.006, 0, .036, 0], ml=-26, mr=-26, splay=.2, tp=26, tc=[2, 2, 0, -2, 2, 8, 12, 14])
    a = max(0, np.sin(pi2 * 3 * t)) * (1 - ss(.55, .62, t)); 
    up = ss(.02, .10, t) * (1 - ss(.55, .64, t))
    p = {**D, **base}; p["fr"] = [.004 * a, up * (.045 - .075 * a), .012 + up * .085, 18 * up + 16 * a]; p["fl"] = [0, 0, .012, 0]
    p["head"] = [26 - 6 * ss(.6, .7, t), -8 * up + 22 * ss(.68, .78, t) * (1 - ss(.92, 1, t)), 10 * np.sin(pi2 * t)]; p["ty"] = sway(t, 14, 2); p["ear"] = [0, 8 * bump(t, .8, .04)]
    p["lid"] = blink(t, .66); return p


CLIPS = {  # name: (function, seconds, loops, ground speed in m/s that matches the paws)
    "idle": (idle, 4.0, True, 0), "sit": (sit, 5.0, True, 0), "walk": (walk, .86, True, .250 / .64 / .86), "run": (run, .44, True, .30 / .30 / .44), "stalk": (stalk, 1.30, True, .170 / .72 / 1.30),
    "crouch": (crouch, 3.0, True, 0), "jump": (jump, .95, False, 0), "pounce": (pounce, 1.05, False, 0), "swat": (swat, 1.35, False, 0), "catch": (catch, 1.9, False, 0), "hold": (hold, 3.0, True, 0),
    "miss": (miss, 2.6, False, 0), "fall": (fall, 1.0, False, 0), "swim": (swim, .80, True, .42), "climb": (climb, 1.5, False, 0), "shake": (shake, 1.7, False, 0), "victory": (victory, 3.4, False, 0), "play": (play, 3.2, True, 0),
}
