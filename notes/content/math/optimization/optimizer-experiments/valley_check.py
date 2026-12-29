"""Every number the note gives for the valley J = (x^2 + 100 y^2) / 2.

NumPy only, a few seconds:  python3 valley_check.py
"""
import numpy as np

H = np.array([1.0, 100.0])
c = np.sqrt(0.5)
TURN = np.array([[c, -c], [c, c]])  # 45 degrees


def descent(a):
    return lambda t, s, k, G: (t - a * G @ t, s)


def heavy_ball(a, b):
    def step(t, v, k, G):
        v = b * (0 * t if v is None else v) - a * G @ t
        return t + v, v
    return step


def adam(a, b1=0.9, b2=0.999, eps=1e-8):
    def step(t, s, k, G):
        m, v = (0 * t, 0 * t) if s is None else s
        g = G @ t
        m, v = b1 * m + (1 - b1) * g, b2 * v + (1 - b2) * g * g
        return t - a * (m / (1 - b1**k)) / (np.sqrt(v / (1 - b2**k)) + eps), (m, v)
    return step


def path(step, n, G=np.diag(H), start=(1.0, 1.0)):
    t, s, out = np.array(start), None, [np.array(start)]
    for k in range(1, n + 1):
        t, s = step(t, s, k, G)
        out.append(t)
    return np.array(out)


def steps_to(p, tol=1e-6):
    e = np.linalg.norm(p, axis=1)
    return int(np.argmax(e <= tol * e[0]))


print("Steps until the error from (1, 1) is a millionth of what it was")
B = (9 / 11) ** 2
for name, s, want in (
    ("0.01, again and again", descent(0.01), 1341),
    ("2/101, again and again", descent(2 / 101), 691),
    ("heavy ball, 4/121 and (9/11)^2", heavy_ball(4 / 121, B), 93),
    ("heavy ball without the square", heavy_ball(4 / 121, 9 / 11), 129),
):
    n = steps_to(path(s, 2000))
    print(f"  {name:34s} {n}")
    assert n == want
p = path(heavy_ball(4 / 121, B), 93)
print("  heavy ball, furthest across the valley: %.2f at step %d" % (abs(p[:, 1]).max(), abs(p[:, 1]).argmax()))

for a, b in ((0.02, 0.4), (0.033, 0.67), (0.02, 0.95)):
    print(f"  heavy ball, {a} with memory {b:<13} {steps_to(path(heavy_ball(a, b), 2000))}")
with np.errstate(all="ignore"):
    grid = {(a, b): steps_to(p) for a in range(5, 41) for b in range(0, 96)
            if (p := path(heavy_ball(a / 1000, b / 100), 300))[-1] @ p[-1] < 1e-12}
print("  the figure's quickest: %d, at step and memory" % min(grid.values()), [(a / 1000, b / 100) for (a, b), n in grid.items() if n == min(grid.values())])

print("\nChosen steps")
f = lambda steps, h: np.prod([1 - a * np.asarray(h, float) for a in steps], 0)
print("  0.01 then 1 on 1, 100:     ", f([0.01, 1], [1, 100]))
print("  0.01 then 1 on 1, 10, 100: ", f([0.01, 1], [1, 10, 100]))
print("  and then 0.1:              ", f([0.01, 1, 0.1], [1, 10, 100]))
print("  0.01 a hundred times:       %.3f" % f([0.01] * 100, 1))
hs = np.geomspace(1, 100, 20001)
roots = 50.5 + 49.5 * np.cos(np.pi * (2 * np.arange(1, 17) - 1) / 32)
print("  sixteen spread steps: at most %.3f left, %d above 0.02, largest %.2f"
      % (abs(f(1 / roots, hs)).max(), (1 / roots > 0.02).sum(), 1 / roots.min()))
print("  2/101 sixteen times:  at most %.3f left" % abs(f([2 / 101] * 16, hs)).max())

Q = np.linalg.qr(np.random.default_rng(0).normal(size=(400, 400)))[0]
M, z = Q * np.linspace(1, 100, 400) @ Q.T, Q @ np.ones(400)
roots = 50.5 + 49.5 * np.cos(np.pi * (2 * np.arange(1, 65) - 1) / 128)
for h in roots:  # smallest step first, on a valley of 400 directions that are not the axes
    z = z - M @ z / h
print("  64 of them in order of size, in floating point: %.0e times the error left" % abs(Q.T @ z).max())

print("\nThe same count, first reached, with the valley as it was and turned 45 degrees")
R = TURN @ np.diag(H) @ TURN.T
newton = lambda t, s, k, G: (t - np.linalg.solve(G, G @ t), s)
for name, s, want in (
    ("2/101", descent(2 / 101), (691, 691)),
    ("heavy ball", heavy_ball(4 / 121, B), (93, 93)),
    ("Newton", newton, (1, 1)),
    ("Adam 0.003", adam(0.003), (1496, 7855)),
    ("Adam 0.01", adam(0.01), (351, 4408)),
    ("Adam 0.03", adam(0.03), (161, 2040)),
    ("Adam 0.1", adam(0.1), (189, 749)),
):
    straight, turned = path(s, 8000), path(s, 8000, R, TURN @ np.ones(2))
    got = steps_to(straight), steps_to(turned)
    print(f"  {name:12s} {got[0]:5d} {got[1]:5d}   {got[1] / got[0]:.1f} times")
    assert got == want
print("  Adam 0.01, turned, with no error across: %d, none along the floor: %d"
      % tuple(steps_to(path(adam(0.01), 8000, R, TURN @ np.array(x))) for x in ((1.0, 0.0), (0.0, 1.0))))
p = path(adam(0.01), 20_000)
print("  Adam 0.01, valley as it was: its two errors differ by at most %.0e until step 351," % abs(p[:352, 0] - p[:352, 1]).max())
print("  and after step 351 the distance is once again %.3f, at step %d" % ((d := np.linalg.norm(p[351:], axis=1)).max(), 351 + d.argmax()))

np.seterr(all="ignore")
print("\nDoes the path change? Largest difference over 200 steps")
U = np.diag([1.0, 10.0])  # the second weight measured in units ten times larger: t = U u
for name, s in (("gradient descent", descent(0.01)), ("heavy ball", heavy_ball(4 / 121, B)),
                ("Newton", newton), ("Adam", adam(0.01))):
    base = path(s, 200)
    turned = path(s, 200, R, TURN @ np.ones(2)) @ TURN
    units = path(s, 200, U @ np.diag(H) @ U, np.linalg.solve(U, np.ones(2))) @ U
    moved = abs(units - base).max()
    print(f"  {name:18s} turned {abs(turned - base).max():8.1e}   new units {f'{moved:8.1e}' if moved < 100 else 'blows up'}")

print("\nThe step a noisy gradient allows: loss left per direction, noise variance 1")
rng = np.random.default_rng(0)
for a in (0.01, 0.005):
    t, acc = np.ones((4000, 2)), []
    for k in range(9000):
        t = t - a * (H * t + rng.normal(size=t.shape))
        if k > 1500 and k % 20 == 0:
            acc.append((0.5 * H * t * t).mean(0))
    print(f"  step {a:<6} simulated {np.round(np.mean(acc, 0), 5)}   a / (2 (2 - a h)) = {np.round(a / (2 * (2 - a * H)), 5)}")

print("\nThe same with a constant step when the model fits every example, and when it can't")
for d, off in ((100, 0.0), (10, 1.0)):  # 40 examples, d weights, batches of 4
    A = rng.normal(size=(40, d))
    y = A @ rng.normal(size=d) + off * rng.normal(size=40)
    low = np.linalg.lstsq(A, y, rcond=None)[0]
    w = np.zeros(d)
    for k in range(20_000):
        i = rng.integers(0, 40, 4)
        w = w - 0.01 * A[i].T @ (A[i] @ w - y[i]) / 4
    print(f"  {d} weights: {np.mean((A @ w - y) ** 2) / 2 - np.mean((A @ low - y) ** 2) / 2:.0e} above the lowest loss")

print("\nHeavy ball on the function of Lessard, Recht and Packard, section 4.6 (kappa 25)")
g = lambda x: 25 * x if x < 1 else x + 24 if x < 2 else 25 * x - 24
a, b = 3.3, 3.3
seq = []
for k in range(600):
    a, b = 13 / 9 * a - 4 / 9 * b - g(a) / 9, a
    seq.append(a)
x = 3.3
for k in range(600):
    x -= 2 / 26 * g(x)
print("  from 3.3, steps 595 to 600:", np.round(seq[-6:], 2), "  plain descent:", f"{x:.0e}")
