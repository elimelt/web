"""A small network's top curvature under full-batch gradient descent, when
the step size is doubled halfway. The effect is that of Cohen et al. (2021),
https://arxiv.org/abs/2103.00065, on a network small enough for any machine.

tanh network 2-24-24-1, squared loss, 40 points of a made-up target.

python3 step_doubled.py            prints a summary for seeds 0 to 3
python3 step_doubled.py OUT.json   also writes seed 2, for the figure
"""
import json
import sys

import numpy as np

SIZES = [2, 24, 24, 1]
SHAPES = [((a, b), (b,)) for a, b in zip(SIZES, SIZES[1:])]
STEPS, SWITCH = 30_000, 15_000


class Net:
    def __init__(self, seed):
        rng = np.random.default_rng(seed)
        self.X = rng.uniform(-1, 1, (40, 2))
        self.y = np.sin(3 * self.X[:, 0]) * np.cos(3 * self.X[:, 1])
        self.w0 = np.concatenate([np.r_[(rng.normal(size=A) / np.sqrt(A[0])).ravel(), np.zeros(b)] for A, b in SHAPES])

    def loss_and_grad(self, w):
        parts, i = [], 0
        for A, b in SHAPES:
            n = A[0] * A[1]
            parts.append((w[i:i + n].reshape(A), w[i + n:i + n + b[0]]))
            i += n + b[0]
        h = [self.X]
        for j, (A, b) in enumerate(parts):
            z = h[-1] @ A + b
            h.append(np.tanh(z) if j < 2 else z)
        r = h[-1][:, 0] - self.y
        d, out = r[:, None] / len(r), []
        for j in (2, 1, 0):
            out.append(np.r_[(h[j].T @ d).ravel(), d.sum(0)])
            if j:
                d = (d @ parts[j][0].T) * (1 - h[j] ** 2)
        return 0.5 * np.mean(r * r), np.concatenate(out[::-1])

    def top_curvature(self, w, v, rounds=60):
        """Largest eigenvalue of the Hessian, by power iteration from v."""
        for _ in range(rounds):
            u = (self.loss_and_grad(w + 1e-4 * v)[1] - self.loss_and_grad(w - 1e-4 * v)[1]) / 2e-4
            s, v = u @ v, u / np.linalg.norm(u)
        return s, v

    def top_curvature_checked(self, w):
        """The same from the whole Hessian, column by column."""
        E = np.eye(w.size) * 1e-4
        H = np.array([(self.loss_and_grad(w + e)[1] - self.loss_and_grad(w - e)[1]) / 2e-4 for e in E])
        return np.linalg.eigvalsh((H + H.T) / 2)[-1]


def train(net, step_at, every=100, near=()):
    w, v = net.w0.copy(), np.ones(net.w0.size) / np.sqrt(net.w0.size)
    curvature, losses, checks = [], [], []
    for k in range(STEPS + 1):
        loss, g = net.loss_and_grad(w)
        losses.append(loss)
        if k % every == 0 or k in near:
            s, v = net.top_curvature(w, v)
            curvature.append((k, s))
            if k % 5000 == 0:
                checks.append((k, s, net.top_curvature_checked(w)))
        w = w - step_at(k) * g
    return curvature, np.array(losses), checks


if __name__ == "__main__":
    for seed in range(4):
        net = Net(seed)
        near = {*range(0, 300, 10), *range(SWITCH, SWITCH + 300, 5)} if seed == 2 else ()
        curvature, losses, checks = train(net, lambda k: 0.2 if k < SWITCH else 0.4, near=near)
        at = dict(curvature)
        print(f"seed {seed}: curvature {at[0]:.2f} at first, {at[SWITCH]:.2f} at step {SWITCH}, {at[STEPS]:.2f} at the end")
        print(f"  loss {losses[0]:.4f} at first, {losses[SWITCH]:.5f} at step {SWITCH}, "
              f"then up to {losses[SWITCH:].max():.2f} at step {SWITCH + losses[SWITCH:].argmax()}, {losses[-1]:.5f} at the end")
        first = next(k for k, s in curvature if s >= 9.9)
        held = [s for k, s in curvature if first <= k <= SWITCH]
        print(f"  curvature first above 9.9 at step {first}, then between {min(held):.2f} and {max(held):.2f} until step {SWITCH}")
        print("  steps that raised the loss: %d of the first half, %d of the second"
              % ((np.diff(losses[:SWITCH + 1]) > 0).sum(), (np.diff(losses[SWITCH:]) > 0).sum()))
        print("  power iteration against the whole Hessian, largest difference %.4f" % max(abs(a - b) for _, a, b in checks))
        if seed == 2 and len(sys.argv) > 1:
            bins = [losses[i:i + 100] for i in range(0, STEPS, 100)]
            json.dump({
                "curvature": [[k, round(float(s), 3)] for k, s in curvature],
                "loss": [[i * 100, float(f"{b.min():.3g}"), float(f"{b.max():.3g}")] for i, b in enumerate(bins)],
                "raised": int((np.diff(losses[SWITCH:]) > 0).sum()),
                "checked": [[k, round(float(b), 3)] for k, _, b in checks],
            }, open(sys.argv[1], "w"), separators=(",", ":"))
        always, _, _ = train(net, lambda k: 0.4, every=STEPS)
        print(f"  step 0.4 from the start: curvature {always[-1][1]:.2f} at the end")
