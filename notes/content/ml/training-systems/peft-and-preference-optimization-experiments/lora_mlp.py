"""LoRA rank sweep on a numpy MLP: pretrain on one Fashion-MNIST task, adapt to another.

Task A (pretraining): classes 1, 5, 7, 8, 9 (trouser, sandal, sneaker, bag, ankle boot).
Task B (adaptation):  classes 0, 2, 3, 4, 6 (T-shirt, pullover, dress, coat, shirt).

Model: 784 -> 256 -> 256 -> 5, ReLU, trained with Adam in float32. For task B the
output head is replaced by a new random one and always trained. The two hidden
layers are then frozen (head only), adapted with LoRA at rank r (h = xW + b +
(alpha/r) x A B, A Gaussian, B zero, alpha = 8 as in the LoRA paper's practice of
fixing alpha to the first r tried), or fully fine-tuned. The full fine-tune's
update dW = W_ft - W_0 is also truncated to its top-r singular directions and
evaluated without further training.

The learning rate of each method is chosen once, on seed 0, from lr_grid by
accuracy on 5,000 held-out task-B training images; the five seeds then reuse it.
Each seed pretrains its own base network (5 epochs), and fine-tuning runs 8
epochs on 10,000 task-B images. Writes results.json and, beside it, the
pretrained and fully fine-tuned weights of each seed (weights-seed*.npz, not
committed).

Usage (DIR holds the four Fashion-MNIST .gz files from
https://github.com/zalandoresearch/fashion-mnist/tree/master/data/fashion):
  OPENBLAS_NUM_THREADS=2 python -I lora_mlp.py --data DIR --out run/results.json --seeds 5
"""
import argparse, gzip, json, os, platform, sys, time
import numpy as np

TASK_A = [1, 5, 7, 8, 9]
TASK_B = [0, 2, 3, 4, 6]
RANKS = [1, 2, 4, 8, 16, 32]
ALPHA = 8.0
H = 256


def load_idx(path):
    with gzip.open(path, "rb") as f:
        data = f.read()
    magic = int.from_bytes(data[0:4], "big")
    ndim = magic & 0xFF
    dims = [int.from_bytes(data[4 + 4 * i: 8 + 4 * i], "big") for i in range(ndim)]
    return np.frombuffer(data, dtype=np.uint8, offset=4 + 4 * ndim).reshape(dims)


def load(data_dir):
    xtr = load_idx(os.path.join(data_dir, "train-images-idx3-ubyte.gz")).reshape(-1, 784)
    ytr = load_idx(os.path.join(data_dir, "train-labels-idx1-ubyte.gz"))
    xte = load_idx(os.path.join(data_dir, "t10k-images-idx3-ubyte.gz")).reshape(-1, 784)
    yte = load_idx(os.path.join(data_dir, "t10k-labels-idx1-ubyte.gz"))
    return xtr, ytr, xte, yte


def subset(x, y, classes):
    m = np.isin(y, classes)
    remap = {c: i for i, c in enumerate(classes)}
    return (x[m].astype(np.float32) / 255.0), np.array([remap[int(c)] for c in y[m]], dtype=np.int64)


def glorot(rng, fan_in, fan_out):
    lim = np.sqrt(6.0 / (fan_in + fan_out))
    return rng.uniform(-lim, lim, size=(fan_in, fan_out)).astype(np.float32)


class Adam:
    def __init__(self, params, lr, b1=0.9, b2=0.999, eps=1e-8):
        self.p = params
        self.lr, self.b1, self.b2, self.eps = lr, b1, b2, eps
        self.m = {k: np.zeros_like(v) for k, v in params.items()}
        self.v = {k: np.zeros_like(v) for k, v in params.items()}
        self.t = 0

    def step(self, grads):
        self.t += 1
        c1 = 1 - self.b1 ** self.t
        c2 = 1 - self.b2 ** self.t
        for k, g in grads.items():
            self.m[k] = self.b1 * self.m[k] + (1 - self.b1) * g
            self.v[k] = self.b2 * self.v[k] + (1 - self.b2) * g * g
            self.p[k] -= self.lr * (self.m[k] / c1) / (np.sqrt(self.v[k] / c2) + self.eps)


def forward(P, x, lora=None):
    """P holds W1,b1,W2,b2,Wh,bh; lora holds A1,B1,A2,B2 and scale s."""
    z1 = x @ P["W1"] + P["b1"]
    u1 = None
    if lora is not None:
        u1 = x @ lora["A1"]
        z1 = z1 + lora["s"] * (u1 @ lora["B1"])
    h1 = np.maximum(z1, 0)
    z2 = h1 @ P["W2"] + P["b2"]
    u2 = None
    if lora is not None:
        u2 = h1 @ lora["A2"]
        z2 = z2 + lora["s"] * (u2 @ lora["B2"])
    h2 = np.maximum(z2, 0)
    logits = h2 @ P["Wh"] + P["bh"]
    return logits, (x, z1, h1, u1, z2, h2, u2)


def loss_grad(P, x, y, mode, lora=None):
    """Mean cross-entropy and gradients for the trainable set of `mode`."""
    logits, (x, z1, h1, u1, z2, h2, u2) = forward(P, x, lora)
    logits = logits - logits.max(1, keepdims=True)
    e = np.exp(logits)
    p = e / e.sum(1, keepdims=True)
    n = x.shape[0]
    loss = float(-np.log(p[np.arange(n), y] + 1e-12).mean())
    d = p
    d[np.arange(n), y] -= 1
    d /= n
    g = {"Wh": h2.T @ d, "bh": d.sum(0)}
    if mode == "head":
        return loss, g
    dz2 = (d @ P["Wh"].T) * (z2 > 0)
    if mode == "full":
        g["W2"] = h1.T @ dz2
        g["b2"] = dz2.sum(0)
        dz1 = (dz2 @ P["W2"].T) * (z1 > 0)
        g["W1"] = x.T @ dz1
        g["b1"] = dz1.sum(0)
        return loss, g
    s = lora["s"]
    g["B2"] = s * (u2.T @ dz2)
    du2 = s * (dz2 @ lora["B2"].T)
    g["A2"] = h1.T @ du2
    dh1 = dz2 @ P["W2"].T + du2 @ lora["A2"].T
    dz1 = dh1 * (z1 > 0)
    g["B1"] = s * (u1.T @ dz1)
    du1 = s * (dz1 @ lora["B1"].T)
    g["A1"] = x.T @ du1
    return loss, g


def accuracy(P, x, y, lora=None):
    logits, _ = forward(P, x, lora)
    return float((logits.argmax(1) == y).mean())


def train(params, trainable, x, y, mode, lr, epochs, rng, lora=None, batch=128):
    opt_params = {k: (lora[k] if lora is not None and k in lora else params[k]) for k in trainable}
    opt = Adam(opt_params, lr)
    n = x.shape[0]
    losses = []
    for _ in range(epochs):
        perm = rng.permutation(n)
        tot = 0.0
        for i in range(0, n, batch):
            idx = perm[i:i + batch]
            loss, g = loss_grad(params, x[idx], y[idx], mode, lora)
            opt.step({k: g[k] for k in trainable})
            tot += loss * len(idx)
        losses.append(tot / n)
    return losses


def pretrain(xa, ya, seed, epochs):
    rng = np.random.default_rng(1000 + seed)
    P = {"W1": glorot(rng, 784, H), "b1": np.zeros(H, np.float32),
         "W2": glorot(rng, H, H), "b2": np.zeros(H, np.float32),
         "Wh": glorot(rng, H, 5), "bh": np.zeros(5, np.float32)}
    losses = train(P, list(P), xa, ya, "full", 1e-3, epochs, rng)
    return P, losses


def new_head(P0, rng):
    P = {k: v.copy() for k, v in P0.items()}
    P["Wh"] = glorot(rng, H, 5)
    P["bh"] = np.zeros(5, np.float32)
    return P


def adapt(P0, method, r, lr, xb, yb, epochs, seed):
    rng = np.random.default_rng(seed)
    P = new_head(P0, rng)
    lora = None
    if method == "head":
        trainable = ["Wh", "bh"]
        mode = "head"
    elif method == "full":
        trainable = list(P)
        mode = "full"
    else:
        # A ~ N(0, 1/fan_in), B = 0, so the adapted model starts equal to the base.
        lora = {"A1": (rng.standard_normal((784, r)) / np.sqrt(784)).astype(np.float32),
                "B1": np.zeros((r, H), np.float32),
                "A2": (rng.standard_normal((H, r)) / np.sqrt(H)).astype(np.float32),
                "B2": np.zeros((r, H), np.float32),
                "s": np.float32(ALPHA / r)}
        trainable = ["Wh", "bh", "A1", "B1", "A2", "B2"]
        mode = "lora"
    losses = train(P, trainable, xb, yb, mode, lr, epochs, rng, lora)
    n_train = sum(int((lora[k] if lora is not None and k in lora else P[k]).size) for k in trainable)
    return P, lora, losses, n_train


def features(P, x):
    h1 = np.maximum(x @ P["W1"] + P["b1"], 0)
    return np.maximum(h1 @ P["W2"] + P["b2"], 0)


def refit_head(P, xb, yb, lr, epochs, seed, batch=128):
    """Train a fresh head on the frozen features of P (cheap: features computed once)."""
    rng = np.random.default_rng(seed)
    f = features(P, xb)
    hp = {"Wh": glorot(rng, H, 5), "bh": np.zeros(5, np.float32)}
    opt = Adam(hp, lr)
    n = len(yb)
    for _ in range(epochs):
        perm = rng.permutation(n)
        for i in range(0, n, batch):
            idx = perm[i:i + batch]
            z = f[idx] @ hp["Wh"] + hp["bh"]
            z -= z.max(1, keepdims=True)
            p = np.exp(z)
            p /= p.sum(1, keepdims=True)
            p[np.arange(len(idx)), yb[idx]] -= 1
            p /= len(idx)
            opt.step({"Wh": f[idx].T @ p, "bh": p.sum(0)})
    out = dict(P)
    out.update(hp)
    return out


def merged_delta(P0, P, lora):
    if lora is None:
        return P["W1"] - P0["W1"], P["W2"] - P0["W2"]
    return lora["s"] * lora["A1"] @ lora["B1"], lora["s"] * lora["A2"] @ lora["B2"]


def truncate(d, r):
    U, S, Vt = np.linalg.svd(d.astype(np.float64), full_matrices=False)
    return (U[:, :r] * S[:r]) @ Vt[:r], S


def subspace_sim(dl, df, r):
    """LoRA paper eq. (4)-style overlap: ||U_l^T U_f||_F^2 / r for the top-r left
    singular subspaces (left = input side) of two updates; 1 = same subspace."""
    Ul = np.linalg.svd(dl.astype(np.float64), full_matrices=False)[0][:, :r]
    Uf = np.linalg.svd(df.astype(np.float64), full_matrices=False)[0][:, :r]
    return float(np.linalg.norm(Ul.T @ Uf) ** 2 / r)


def gradcheck():
    rng = np.random.default_rng(0)
    P = {"W1": glorot(rng, 784, H), "b1": rng.standard_normal(H).astype(np.float32) * 0.1,
         "W2": glorot(rng, H, H), "b2": rng.standard_normal(H).astype(np.float32) * 0.1,
         "Wh": glorot(rng, H, 5), "bh": np.zeros(5, np.float32)}
    P = {k: v.astype(np.float64) for k, v in P.items()}
    lora = {"A1": rng.standard_normal((784, 3)) / 28, "B1": rng.standard_normal((3, H)) * 0.1,
            "A2": rng.standard_normal((H, 3)) / 16, "B2": rng.standard_normal((3, H)) * 0.1, "s": 8 / 3}
    x = rng.random((7, 784))
    y = rng.integers(0, 5, 7)
    worst = 0.0
    for mode, keys, lo in (("full", ["W1", "W2", "Wh"], None), ("lora", ["A1", "B1", "A2", "B2"], lora)):
        _, g = loss_grad(P, x, y, mode, lo)
        for k in keys:
            T = lo if (lo is not None and k in lo) else P
            for _ in range(4):
                i = tuple(rng.integers(0, s) for s in T[k].shape)
                old = T[k][i]
                T[k][i] = old + 1e-6
                lp, _ = loss_grad(P, x, y, mode, lo)
                T[k][i] = old - 1e-6
                lm, _ = loss_grad(P, x, y, mode, lo)
                T[k][i] = old
                num = (lp - lm) / 2e-6
                worst = max(worst, abs(num - g[k][i]) / max(1e-8, abs(num) + abs(g[k][i])))
    return worst


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--seeds", type=int, default=5)
    ap.add_argument("--pre-epochs", type=int, default=5)
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--n-train", type=int, default=10000)
    ap.add_argument("--quick", action="store_true")
    a = ap.parse_args()
    t0 = time.time()
    gc = gradcheck()
    print(f"gradcheck worst relative error {gc:.2e}", flush=True)
    xtr, ytr, xte, yte = load(a.data)
    xa, ya = subset(xtr, ytr, TASK_A)
    xa_te, ya_te = subset(xte, yte, TASK_A)
    xb_all, yb_all = subset(xtr, ytr, TASK_B)
    xb_te, yb_te = subset(xte, yte, TASK_B)
    # Fixed split of task-B training images: 5,000 for validation (LR choice), the
    # next n_train (default 10,000) for adaptation.
    split = np.random.default_rng(12345).permutation(len(yb_all))
    xb_val, yb_val = xb_all[split[:5000]], yb_all[split[:5000]]
    xb, yb = xb_all[split[5000:5000 + a.n_train]], yb_all[split[5000:5000 + a.n_train]]
    if a.quick:
        xb, yb = xb[:3000], yb[:3000]
    print(f"task A train {len(ya)}, test {len(ya_te)}; task B train {len(yb)}, val {len(yb_val)}, test {len(yb_te)}", flush=True)

    methods = [("head", 0)] + [("lora", r) for r in RANKS] + [("full", 0)]
    lr_grid = [1e-3, 3e-3, 1e-2, 3e-2]
    res = {"config": {"task_a": TASK_A, "task_b": TASK_B, "hidden": H, "alpha": ALPHA, "ranks": RANKS,
                      "pre_epochs": a.pre_epochs, "epochs": a.epochs, "batch": 128, "lr_grid": lr_grid,
                      "n_train_b": int(len(yb)), "n_val_b": int(len(yb_val)), "n_test_b": int(len(yb_te)),
                      "numpy": np.__version__, "python": sys.version.split()[0], "platform": platform.platform()},
           "gradcheck_rel_err": gc, "lr": {}, "lr_sweep": {}, "seeds": []}

    # Learning-rate choice: seed 0 only, validation accuracy.
    P0, _ = pretrain(xa, ya, 0, a.pre_epochs)
    for m, r in methods:
        key = f"{m}{r}" if m == "lora" else m
        scores = []
        for lr in lr_grid:
            P, lo, _, _ = adapt(P0, m, r, lr, xb, yb, a.epochs, seed=7)
            scores.append(accuracy(P, xb_val, yb_val, lo))
        res["lr_sweep"][key] = scores
        res["lr"][key] = lr_grid[int(np.argmax(scores))]
        print(f"lr {key}: {res['lr'][key]} val {['%.4f' % s for s in scores]}  ({time.time()-t0:.0f}s)", flush=True)

    for seed in range(a.seeds):
        P0, pre_losses = pretrain(xa, ya, seed, a.pre_epochs)
        rec = {"seed": seed, "pretrain_loss": pre_losses, "task_a_test_acc": accuracy(P0, xa_te, ya_te), "runs": {}}
        full = None
        for m, r in methods:
            key = f"{m}{r}" if m == "lora" else m
            P, lo, losses, ntr = adapt(P0, m, r, res["lr"][key], xb, yb, a.epochs, seed=100 + seed)
            run = {"test_acc": accuracy(P, xb_te, yb_te, lo), "trainable": ntr, "loss": losses}
            if m == "lora":
                d1, d2 = merged_delta(P0, P, lo)
                run["dW_fro"] = [float(np.linalg.norm(d1)), float(np.linalg.norm(d2))]
                run["_d"] = (d1, d2)
            rec["runs"][key] = run
            if m == "full":
                full = P
        # Spectrum and truncation of the full fine-tune's update.
        d1, d2 = merged_delta(P0, full, None)
        rec["full_dW_fro"] = [float(np.linalg.norm(d1)), float(np.linalg.norm(d2))]
        rec["W0_fro"] = [float(np.linalg.norm(P0["W1"])), float(np.linalg.norm(P0["W2"]))]
        trunc = {}
        trunc_refit = {}
        for r in [0] + RANKS + [64, 128]:
            Pt = {k: v.copy() for k, v in full.items()}
            if r == 0:
                Pt["W1"], Pt["W2"] = P0["W1"].copy(), P0["W2"].copy()
            else:
                t1, S1 = truncate(d1, r)
                t2, S2 = truncate(d2, r)
                Pt["W1"] = (P0["W1"] + t1).astype(np.float32)
                Pt["W2"] = (P0["W2"] + t2).astype(np.float32)
            trunc[str(r)] = accuracy(Pt, xb_te, yb_te)
            # Same truncated hidden layers, with a new head trained on them.
            Pr = refit_head(Pt, xb, yb, res["lr"]["head"], a.epochs, seed=200 + seed)
            trunc_refit[str(r)] = accuracy(Pr, xb_te, yb_te)
        rec["trunc_acc"] = trunc
        rec["trunc_refit_acc"] = trunc_refit
        np.savez_compressed(os.path.join(os.path.dirname(os.path.abspath(a.out)), f"weights-seed{seed}.npz"),
                            **{f"P0_{k}": v for k, v in P0.items()}, **{f"full_{k}": v for k, v in full.items()})
        S1 = np.linalg.svd(d1.astype(np.float64), compute_uv=False)
        S2 = np.linalg.svd(d2.astype(np.float64), compute_uv=False)
        rec["sv_W1"] = [float(s) for s in S1]
        rec["sv_W2"] = [float(s) for s in S2]
        for r in RANKS:
            run = rec["runs"][f"lora{r}"]
            l1, l2 = run.pop("_d")
            run["subspace_sim_vs_full"] = [subspace_sim(l1, d1, r), subspace_sim(l2, d2, r)]
        res["seeds"].append(rec)
        accs = {k: round(v["test_acc"], 4) for k, v in rec["runs"].items()}
        print(f"seed {seed}: taskA {rec['task_a_test_acc']:.4f} {accs} trunc {trunc} refit {trunc_refit} ({time.time()-t0:.0f}s)", flush=True)
    res["wall_s"] = time.time() - t0
    with open(a.out, "w") as f:
        json.dump(res, f)
    print(f"wrote {a.out} in {res['wall_s']:.0f}s")


if __name__ == "__main__":
    main()
