"""Tests everything the cheatsheet prints: python3 test_recipes.py

1. Runs recipes.py line by line and compares each value or equation in a
   comment with what the line gives.
2. Tests the functions on random input, against another way to compute.
3. Repeats the silent failures that the page warns of.
4. Checks that the page prints whole sections of recipes.py, and all of them.
"""
import ast
import re
import sys
import types
import warnings
from itertools import combinations
from pathlib import Path

import numpy as np
import scipy
import scipy.linalg as sla

HERE = Path(__file__).parent
SRC = (HERE / "recipes.py").read_text()
LINES = SRC.splitlines()
close = np.allclose
warnings.simplefilter("error")

too_long = [l for l in LINES[1:] if len(l) > 48]  # what a phone shows
assert not too_long, too_long

# 1. The comments
NUM = r"-?\d+\.?\d*(?:[+-]\d+\.?\d*j)?"
env, checked, unchecked = {}, 0, []
for node in ast.parse(SRC).body:
    code = ast.get_source_segment(SRC, node)
    line = LINES[node.end_lineno - 1]
    note = line[node.end_col_offset:].partition("#")[2].strip()
    if isinstance(node, ast.Expr):
        value = eval(code, env)
    else:
        exec(code, env)
    if not note:
        continue
    if note in ("True", "False"):
        assert str(bool(value)) == note, (code, note)
        checked += 1
    elif re.match(r"[\[(]*-?\d", note):
        text = re.split(r", [a-zA-Z]|:", note)[0]
        printed = [complex(n) if "j" in n else float(n) for n in re.findall(NUM, text)]
        places = max((len(m) for m in re.findall(r"\.(\d+)", text)), default=0)
        got = np.concatenate([np.ravel(p) for p in value]) if isinstance(value, tuple) else np.ravel(value)
        assert len(printed) == len(got) and close(printed, got, rtol=0, atol=0.5001 * 10.0**-places), (code, note, got)
        checked += 1
    elif " = " in note and isinstance(node, ast.Assign):
        left, right = note.split(" = ")
        assert close(eval(left, env), eval(right, env)), (code, note)
        checked += 1
    else:
        unchecked.append(f"{code}  # {note}")
print(f"{checked} comments checked by value; by hand below: {unchecked}")

r = types.SimpleNamespace(**env)
A, M, b, S = r.A, r.M, r.b, r.S
assert np.array_equal(r.A.T, A) and np.linalg.cond(S) > 1e16
assert close(r.U * r.s @ r.Vh, M) and r.U.shape == (3, 2)
assert close(np.array([1j]) @ np.array([1j]), -1)
assert close(np.linalg.norm(r.G, 2), np.linalg.svd(r.G)[1][0])
assert close(np.linalg.matrix_power(A, 5), A @ A @ A @ A @ A)
assert close(A @ r.xs, np.column_stack([b, 2 * b])) and close(r.T @ r.y, b)
for x in (np.linalg.solve(A, b), sla.solve(A, b), sla.lu_solve(r.lu, b), sla.cho_solve(r.c, b)):
    assert close(A @ x, b)
assert close(M.T @ (M @ r.z - [1, 2, 4]), 0) and r.rank == 2
assert close(np.exp(np.linalg.slogdet(A)[1]), 18)
assert np.linalg.cond(0.1 * np.eye(400)) < 1.0001 and close(np.linalg.slogdet(0.1 * np.eye(400))[1], 400 * np.log(0.1))
assert close(r.F @ sla.null_space(r.F), 0)

# 2. The functions
rng = np.random.default_rng(1)
for e in (1e-12, 1e-6, 0.5, 2, np.pi - 1e-6):
    assert abs(r.angle(np.array([2.0, 0]), 3 * np.array([np.cos(e), np.sin(e)])) / e - 1) < 1e-9
assert r.independent([1, 0], [1, 1]) and not r.independent([1, 0], [2, 0])
assert not r.independent([1, 0], [0, 1], [1, 1]) and not r.independent([0, 0])
assert r.in_span([1, 1, 0], [1, 0, 0], [0, 1, 0]) and not r.in_span([0, 0, 1], [1, 0, 0], [0, 1, 0])


def det_rank(X):
    """Rank from determinants of small integer matrices, without an SVD."""
    m, n = X.shape
    for k in range(min(m, n), 0, -1):
        if any(round(np.linalg.det(X[np.ix_(i, j)])) for i in combinations(range(m), k) for j in combinations(range(n), k)):
            return k
    return 0


for _ in range(300):
    X = rng.integers(-1, 2, size=(4, 3)).astype(float)
    y = rng.integers(-1, 2, size=3).astype(float)
    keep = r.basis(*X)
    assert r.independent(*X[:3]) == (det_rank(X[:3]) == 3)
    assert r.in_span(y, *X) == (det_rank(np.vstack([X, y])) == det_rank(X))
    assert keep.shape == (3, det_rank(X)) and all(any((k == row).all() for row in X) for k in keep.T)
    assert keep.shape[1] == 0 or all(r.in_span(row, *keep.T) for row in X)
    if keep.shape[1] == 3:  # its columns feed the page's other functions
        assert close(r.change_basis(keep, np.eye(3)) @ [1, 0, 0], keep[:, 0])

for _ in range(200):  # an error of 1e-9 in one entry
    v1, v2 = rng.normal(size=(2, 3))
    x = 0.3 * v1 + 0.7 * v2 + [1e-9, 0, 0]
    assert not r.in_span(x, v1, v2) and r.in_span(x, v1, v2, rtol=1e-6)
    assert r.independent(v1, v2, x) and not r.independent(v1, v2, x, rtol=1e-6)
    assert r.basis(v1, v2, x).shape == (3, 3) and r.basis(v1, v2, x, rtol=1e-6).shape == (3, 2)

for _ in range(200):
    G = rng.normal(size=(4, 4)) * 10.0 ** rng.integers(-12, 12)
    D = np.linalg.qr(rng.normal(size=(4, 4)))[0]
    lam = rng.normal(size=4) + 0.5
    sym = (D * lam) @ D.T
    assert r.is_symmetric(sym) and r.is_symmetric(sym * 1e-12) and not r.is_symmetric(G) and not r.is_symmetric(G[:1])
    assert r.is_pos_def(sym) == (lam.min() > 0) and not r.is_pos_def(G)
    assert r.is_orthogonal(D) and not r.is_orthogonal(D[:3]) and not r.is_orthogonal(D[:, :3])
    assert r.is_rotation(D) == (np.linalg.eigvals(D).prod().real > 0)
    u, w = rng.normal(size=(2, 3)) * 10.0 ** rng.integers(-9, 9)
    assert r.perpendicular(u, w - (u @ w) / (u @ u) * u) and not r.perpendicular(u, w)

    K, x = rng.normal(size=(5, 3)), rng.normal(size=5)
    assert close(r.project(x, K), K @ np.linalg.lstsq(K, x)[0])
    twice = np.column_stack([K, K[:, 0]])  # dependent columns change nothing
    assert close(r.project(x, twice), r.project(x, K))
    d = rng.normal(size=4)
    assert close(r.onto(d) @ x[:4], r.project(x[:4], d[:, None]))
    H = r.mirror(d)
    side = np.linalg.svd(d[None, :])[2][1:].T  # perpendicular to d
    assert close(H @ d, -d) and close(H @ side, side)
    a, c = rng.uniform(-9, 9, size=2)
    turned = (c + 1j) * np.exp(1j * a)
    assert close(r.rotation(a) @ [c, 1], [turned.real, turned.imag])
    B, C = rng.normal(size=(2, 4, 4))
    assert close(C @ (r.change_basis(B, C) @ d), B @ d)
    A3, t, X = rng.normal(size=(3, 3)), rng.normal(size=3), rng.normal(size=(7, 3))
    assert close(r.apply(r.affine(A3, t), X), [A3 @ p + t for p in X])
    assert close(r.apply(r.affine(A3, t), X[0]), A3 @ X[0] + t)
    two = r.affine(np.eye(3), t) @ r.affine(A3, np.zeros(3))
    assert close(two, r.affine(A3, t))
    assert close(r.apply(r.pinhole(2), X), [2 * p / p[2] for p in X])
    moved = X @ A3.T + t
    assert close(r.apply(r.pinhole(2) @ r.affine(A3, t), X), 2 * moved / moved[:, 2:])
assert close(r.shear(2) @ [5, 1], [7, 1])

# Singular matrices that Cholesky often lets through, and definite ones close to singular
passed = 0
for _ in range(1000):
    X = rng.normal(size=(50, 3)) * 10.0 ** rng.integers(-6, 6)
    X[:, 2] = X[:, 0] + X[:, 1]
    cov = np.cov(X.T)
    assert not r.is_pos_def(cov)
    try:
        np.linalg.cholesky(cov)
        passed += 1
    except np.linalg.LinAlgError:
        pass
print("singular covariances that cholesky accepts:", passed, "of 1000")
thin = np.array([[.1, .3], [.3, .9]])
np.linalg.cholesky(thin)  # no error
assert np.linalg.matrix_rank(thin) == 1 and not r.is_pos_def(thin)
assert r.is_pos_def(sla.hilbert(8)) and r.is_pos_def(np.diag([1, 1e-11])) and not r.is_pos_def(np.diag([1, 1e-13]))
assert not r.is_pos_def(np.zeros((2, 2))) and not r.is_pos_def(-np.eye(2))

# Calls that the page only names in a sentence
from scipy.spatial.transform import Rotation

for _ in range(50):
    axis, p, a = rng.normal(size=3), rng.normal(size=3), rng.uniform(-3, 3)
    axis /= np.linalg.norm(axis)
    spun = p * np.cos(a) + np.cross(axis, p) * np.sin(a) + axis * (axis @ p) * (1 - np.cos(a))
    assert close(Rotation.from_rotvec(a * axis).as_matrix() @ p, spun)
assert close(np.linalg.pinv(M) @ [1, 2, 4], r.z)
assert close(r.apply(r.affine(np.eye(3), t), X), X + t)
assert close(r.apply(r.pinhole(2), [1, 1, -4]), [-0.5, -0.5, 2])  # behind the camera, still drawn

# 3. The silent failures
K = rng.normal(size=(4, 4))
vals, vecs = np.linalg.eigh(K + K.T)
assert close((K + K.T) @ vecs[:, 0], vals[0] * vecs[:, 0]) and not close((K + K.T) @ vecs[0], vals[0] * vecs[0])
assert (b - b[:, None]).shape == (3, 3) and (b - b[:, None][:, 0]).shape == (3,)
assert np.linalg.solve(A, b).shape == (3,) and np.linalg.solve(A, b[:, None]).shape == (3, 1)
G = r.G
assert close(G**2, [[1, 4], [9, 16]]) and close(G @ G, [[7, 10], [15, 22]])
ints = np.array([1, 2, 3])
ints[0] = 2.9
assert ints[0] == 2
turn, pts = r.rotation(np.pi / 2), np.array([[1.0, 0]])
assert close(pts @ turn, [[0, -1]]) and close(pts @ turn.T, [[0, 1]])

bad = np.array([[4.0, 99], [2, 3]])
lower = np.tril(bad) + np.tril(bad, -1).T
assert close(np.linalg.eigh(bad)[0], np.linalg.eigvalsh(lower)) and close(np.linalg.cholesky(bad), np.linalg.cholesky(lower))
print("eigh of [[4, 99], [2, 3]]:", np.linalg.eigh(bad)[0], "its eigenvalues:", np.linalg.eigvals(bad))
assert close(sla.cho_factor(bad.T)[0][0, 1], 1)  # SciPy's reads the upper half
assert close(sla.cholesky(A), np.linalg.cholesky(A).T)
print("inv of a singular matrix, largest entry: %.1e" % np.abs(np.linalg.inv(S)).max())
for f in (sla.solve, lambda S, _: sla.inv(S)):
    try:
        f(S, b)
        raise AssertionError("no warning")
    except sla.LinAlgWarning:
        pass
np.linalg.solve(S, b)  # no warning
try:
    np.linalg.inv([[1.0, 2], [2, 4]])
    raise AssertionError("no error")
except np.linalg.LinAlgError:
    pass
try:
    sla.solve(np.array([[1.0, 2], [2, 4]]), [1, 2])
    raise AssertionError("no error")
except np.linalg.LinAlgError:
    pass
hil = sla.hilbert(12)
rhs = hil @ np.ones(12)
miss = [np.linalg.norm(hil @ x - rhs) / np.linalg.norm(rhs) for x in (np.linalg.inv(hil) @ rhs, np.linalg.solve(hil, rhs))]
print("12 x 12 Hilbert, relative miss: inv %.1e, solve %.1e" % tuple(miss))
assert miss[0] > 1e-3 and miss[1] < 1e-14
off = [np.linalg.norm(x - 1) / np.sqrt(12) for x in (np.linalg.inv(hil) @ rhs, np.linalg.solve(hil, rhs))]
print("  condition number %.1e, x is off by: inv %.0f%%, solve %.0f%%" % (np.linalg.cond(hil), 100 * off[0], 100 * off[1]))
assert off[0] > off[1] > 0.01
assert np.linalg.eig(A).eigenvalues.dtype == complex and np.linalg.eigh(A).eigenvalues.dtype == float
assert (np.diff(np.linalg.eigvalsh(A)) > 0).all() and (np.diff(np.linalg.svd(A)[1]) < 0).all()
assert len(np.linalg.lstsq(A, b)[1]) == 0 and len(np.linalg.lstsq(np.ones((3, 2)), b)[1]) == 0
wide = np.array([[1.0, 0, 1], [0, 1, 1]])
assert close(np.linalg.lstsq(wide, [1, 2])[0], wide.T @ np.linalg.solve(wide @ wide.T, [1, 2]))
stack, rhs = np.stack([A, 2 * A, 3 * A]), rng.normal(size=(3, 3))
assert np.linalg.solve(stack, rhs).shape == (3, 3, 3)
assert close(np.linalg.solve(stack, rhs[..., None])[1, :, 0], np.linalg.solve(2 * A, rhs[1]))
try:
    np.linalg.solve(stack[:2], rhs[:2])
    raise AssertionError("no error")
except ValueError:
    pass
assert not r.independent([1, 0], [0, 1e-20])
assert not r.in_span([0, 1e17], [1, 0], [0, 1]) and r.in_span([0, 1], [1, 0], [0, 1])
assert stack.mT.shape == (3, 3, 3) and close(r.xs.T, r.xs.mT)
assert np.linalg.cond(np.linalg.eig(np.array([[1.0, 1], [0, 1]]))[1]) > 1e15
assert np.isclose(np.dot([1e-5, 0], [1e-5, 0]), 0) and not r.perpendicular([1e-5, 0], [1e-5, 0])
c, s = np.cos(1e-8), np.sin(1e-8)
assert np.arccos(np.dot([1, 0], [c, s])) == 0 and close(r.angle(np.array([1, 0]), np.array([c, s])), 1e-8, atol=0)
got = {"0": 0, "nan": 0, "other": 0}
for _ in range(1000):
    u, p = rng.normal(size=(2, 3))
    p -= p @ u / (u @ u) * u
    w = u * c + p * s * np.linalg.norm(u) / np.linalg.norm(p)
    assert close(r.angle(u, w), 1e-8, rtol=1e-6, atol=0)
    with np.errstate(invalid="ignore"):
        a = np.arccos(u @ w / np.linalg.norm(u) / np.linalg.norm(w))
    got["nan" if np.isnan(a) else "0" if a == 0 else "other"] += 1
print("arccos for an angle of 1e-8, 1000 pairs:", got)
assert got["0"] and got["nan"]
try:
    np.cross([1, 0], [0, 1])
    raise AssertionError("no error")
except ValueError:
    pass

# 4. The page
page = HERE.parent / "python-cheatsheet.mdx"
if page.exists():
    marks = [i for i, l in enumerate(LINES, 1) if l.startswith("# --- ")]
    want = []
    for start, stop in zip(marks, marks[1:] + [len(LINES) + 1]):
        body = [i for i in range(start + 1, stop) if LINES[i - 1].strip()]
        want.append((body[0], body[-1], LINES[start - 1][6:]))
    have = {tuple(map(int, m)) for m in re.findall(r'recipes\.py" lines="(\d+)-(\d+)"', page.read_text())}
    for first, last, name in want:
        print(f'  {name}: lines="{first}-{last}"', "" if (first, last) in have else "  NOT ON THE PAGE")
    assert have == {w[:2] for w in want}

# The drawing, on Matplotlib if it is there, else on a stand-in that records
from arrows import arrows

try:
    import matplotlib

    matplotlib.use("Agg")
    for vs in ([[1, 2], [3, -1]], [[1, 2, 3], [0, 1, -1]]):
        ax = arrows(*vs)
        assert [np.array(l.get_data_3d() if len(vs[0]) == 3 else l.get_data())[:, 1].tolist() for l in ax.lines] == vs
        ax.figure.canvas.draw()
    print("arrows: Matplotlib", matplotlib.__version__)
except ImportError:
    drawn = []
    ax = types.SimpleNamespace(plot=lambda *a: drawn.append(a), set_aspect=lambda a: None, grid=lambda a: None)
    plt = types.ModuleType("matplotlib.pyplot")
    plt.subplots = lambda subplot_kw: (None, ax)
    sys.modules["matplotlib"] = types.ModuleType("matplotlib")
    sys.modules["matplotlib"].pyplot = sys.modules["matplotlib.pyplot"] = plt
    arrows([1, 2], [3, -1])
    assert drawn == [((0, 1), (0, 2), "-o"), ((0, 3), (0, -1), "-o")]
    print("arrows: Matplotlib isn't installed, coordinates checked on a stand-in")

print("all pass: Python", sys.version.split()[0], "NumPy", np.__version__, "SciPy", scipy.__version__)
