"""Everything the note's smeared photo shows, computed with NumPy.

    python3 smear.py             checks undo.py, prints the numbers, writes
                                 smear_results.json (the page's model is tested against it)
    python3 smear.py --photo F   first makes rat_128.png and the page's copy from the
                                 640 x 640 picture F

The photo is the site owner's own, frontend/public/assets/album/thumbs/IMG_8913.webp in this
repository, in grey, averaged over 5 x 5 blocks.
"""
import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import base64
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from undo import undo

HERE = Path(__file__).resolve().parent
FIGURE = HERE.parents[3] / "src/figures/math/linear-algebra/svd-and-pseudoinverse/parts"
N, WIDTH, REACH = 128, 2.0, 13


def smear_matrix(n=N, width=WIDTH, reach=REACH):
    """Gaussian average over neighbours in a row, with the row mirrored at its ends."""
    w = np.exp(-0.5 * (np.arange(-reach, reach + 1) / width) ** 2)
    w /= w.sum()
    A = np.zeros((n, n))
    for i in range(n):
        for j, weight in zip(range(i - reach, i + reach + 1), w):
            j %= 2 * n
            A[i, j if j < n else 2 * n - 1 - j] += weight
    return A


def rms(E):
    return float(np.sqrt((E**2).mean()))


if "--photo" in sys.argv:
    big = np.asarray(Image.open(sys.argv[sys.argv.index("--photo") + 1]).convert("L"), float)
    small = np.round(big.reshape(N, 5, N, 5).mean((1, 3))).astype(np.uint8)
    Image.fromarray(small).save(HERE / "rat_128.png", optimize=True)
    (FIGURE / "photo.json").write_text(json.dumps({"n": N, "grey": base64.b64encode(small.tobytes()).decode()}) + "\n")

# undo.py against NumPy, on shapes the photo doesn't cover
rng = np.random.default_rng(0)
for m, n, r in [(6, 4, 4), (4, 6, 4), (7, 5, 3), (5, 5, 5), (3, 1, 1)]:
    M = rng.standard_normal((m, r)) @ rng.standard_normal((r, n))
    for b in (rng.standard_normal(m), rng.standard_normal((m, 3))):
        assert np.allclose(undo(M, b, 1e-12), np.linalg.pinv(M, rtol=1e-12) @ b)
        assert np.allclose(undo(M, b, 1e-12), np.linalg.lstsq(M, b, rcond=1e-12)[0])
assert np.allclose(undo(np.array([[2.0, 0], [0, 0]]), np.array([4.0, 3]), 0), [2, 0])
assert np.allclose(undo(np.zeros((3, 2)), np.ones(3), 0), 0)

X = np.asarray(Image.open(HERE / "rat_128.png"), float)
A = smear_matrix()
U, s, Vt = np.linalg.svd(A)
exact = X @ A.T                      # each row of the photo is one x
B = np.round(exact)                  # as an 8-bit file keeps it
smeared = lambda k: X @ ((U[:, :k] * s[:k]) @ Vt[:k]).T
undone = lambda k: B @ ((Vt[:k].T / s[:k]) @ U[:, :k].T).T
off = [rms(undone(k) - X) for k in range(1, N + 1)]
worst = [float(np.abs(smeared(k) - exact).max()) for k in range(1, N + 1)]
share = np.sqrt(((B @ U) ** 2).mean(0))
true_share = np.sqrt(((exact @ U) ** 2).mean(0))
noise = np.sqrt((((B - exact) @ U) ** 2).mean(0))
best = int(np.argmin(off)) + 1
ridge = min((rms(B @ ((Vt.T * (s / (s**2 + l * l))) @ U.T).T - X), l) for l in np.logspace(-4, 0, 161))
# the rule for the file alone: a dot below sqrt(2) times the rounding error is mostly rounding
file_cut = next(k for k in range(N) if share[k] < np.sqrt(2 / 12))
last = lambda e: next(k + 1 for k in range(N) if max(e[k:]) < 0.5)

out = {
    "sigma": s.tolist(),
    "smeared_worst_pixel": worst,
    "undone_rms": off,
    "share": share.tolist(),
    "share_before_rounding": true_share.tolist(),
    "share_of_rounding": noise.tolist(),
    "smear_changes_photo_rms": rms(B - X),
    "rounding_rms": rms(B - exact),
    "best_k": best,
    "parts_kept_by_the_file_alone": file_cut,
    "smear_done_within_half_a_level_from_k": last(worst),
    "rounding_exceeds_picture_from_k": next(k + 1 for k in range(N) if noise[k] > true_share[k]),
    "all_parts_without_rounding_rms": rms(exact @ ((Vt.T / s) @ U.T).T - X),
    "ridge_best": {"rms": ridge[0], "lambda": float(ridge[1])},
    "checksum_of_smeared": int((B * np.arange(1, N * N + 1).reshape(N, N) % 1000003).sum()),
}
(HERE / "smear_results.json").write_text(json.dumps(out) + "\n")

assert np.allclose(undo(A, B.T, 0.022).T, undone(57))
assert np.allclose(undo(A, B.T, 0).T, B @ np.linalg.pinv(A).T, rtol=1e-3, atol=1e3)
print({k: v for k, v in out.items() if not isinstance(v, list)})
for k in (1, 8, 16, 24, 32, 40, 50, 54, 56, 57, 58, 60, 64, 72, 80, 100, 128):
    print(f"{k:4} sigma {s[k-1]:.3g}  1/sigma {1/s[k-1]:.3g}  smear off by {worst[k-1]:.3g}  undone off by {off[k-1]:.3g}"
          f"  share {share[k-1]:.3g}, before rounding {true_share[k-1]:.3g}, rounding {noise[k-1]:.3g}")
print("kept by pinv's default:", int((s > 1e-15 * s[0]).sum()), " A symmetric:", np.allclose(A, A.T))
