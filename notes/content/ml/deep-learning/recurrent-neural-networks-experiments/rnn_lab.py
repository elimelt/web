"""Character-level vanilla RNN, LSTM and GRU in NumPy, with hand-written BPTT.

The three cells follow the equations in the note (recurrent-neural-networks):

  vanilla  h_t = tanh(W_x[x_t] + h_{t-1} U + b)
  LSTM     [i f o g] = [s s s tanh](W_x[x_t] + h_{t-1} U + b)
           c_t = f*c_{t-1} + i*g,  h_t = o*tanh(c_t)
  GRU      [z r] = sigmoid(W_x[x_t] + h_{t-1} U_zr + b_zr)
           h~ = tanh(W_xh[x_t] + (r*h_{t-1}) U_h + b_h)
           h_t = (1-z)*h_{t-1} + z*h~

Inputs are one-hot characters (so W_x is a lookup), the readout is a linear
layer and a softmax, the loss is mean cross-entropy in nats per character.

Commands (data: tinyshakespeare, data/tinyshakespeare/input.txt in
github.com/karpathy/char-rnn, 1,115,394 bytes, sha256 86c4e6aa...c565ed):

  python3 rnn_lab.py gradcheck
  for s in 0 1 2; do for a in vanilla gru lstm; do
    OPENBLAS_NUM_THREADS=1 python3 rnn_lab.py train --arch $a --seed $s \
      --steps 3000 --eval_every 500 --data input.txt --out runs/$a-s$s.json
  done; done
  python3 summarize.py runs/*.json > summary.json
"""

import argparse
import json
import platform
import sys
import time

import numpy as np

HIDDEN = {"vanilla": 256, "gru": 148, "lstm": 128}
GATES = {"vanilla": 1, "gru": 3, "lstm": 4}


def sigmoid(x):
    return 0.5 * (1.0 + np.tanh(0.5 * x))


class Net:
    def __init__(self, arch, V, H, rng, dtype=np.float32, forget_bias=1.0):
        self.arch, self.V, self.H = arch, V, H
        G = GATES[arch]
        k = 1.0 / np.sqrt(H)  # PyTorch's default nn.RNN/LSTM/GRU initialisation
        u = lambda *s: rng.uniform(-k, k, size=s).astype(dtype)
        self.p = {
            "Wx": u(V, G * H),
            "U": u(H, G * H),
            "b": u(G * H),
            "Wy": u(H, V),
            "by": np.zeros(V, dtype),
        }
        if arch == "lstm":
            self.p["b"][H:2 * H] += forget_bias  # Gers et al. (2000); Jozefowicz et al. (2015)

    def zero_state(self, B):
        z = np.zeros((B, self.H), self.p["U"].dtype)
        return (z, z.copy()) if self.arch == "lstm" else (z,)

    # ---- forward over a window --------------------------------------------
    def forward(self, X, state):
        p, H, arch = self.p, self.H, self.arch
        B, T = X.shape
        cache = []
        h = state[0]
        c = state[1] if arch == "lstm" else None
        hs = np.empty((B, T, H), h.dtype)
        for t in range(T):
            xw = p["Wx"][X[:, t]]
            if arch == "vanilla":
                hn = np.tanh(xw + h @ p["U"] + p["b"])
                cache.append((h, hn))
            elif arch == "lstm":
                z = xw + h @ p["U"] + p["b"]
                i = sigmoid(z[:, :H]); f = sigmoid(z[:, H:2 * H])
                o = sigmoid(z[:, 2 * H:3 * H]); g = np.tanh(z[:, 3 * H:])
                cn = f * c + i * g
                tc = np.tanh(cn)
                hn = o * tc
                cache.append((h, c, i, f, o, g, tc))
                c = cn
            else:  # gru
                a = xw[:, :2 * H] + h @ p["U"][:, :2 * H] + p["b"][:2 * H]
                zg = sigmoid(a[:, :H]); r = sigmoid(a[:, H:])
                rh = r * h
                hc = np.tanh(xw[:, 2 * H:] + rh @ p["U"][:, 2 * H:] + p["b"][2 * H:])
                hn = (1 - zg) * h + zg * hc
                cache.append((h, zg, r, rh, hc))
            h = hn
            hs[:, t] = h
        logits = hs @ p["Wy"] + p["by"]
        new_state = (h, c) if arch == "lstm" else (h,)
        return logits, hs, cache, new_state

    # ---- backward ----------------------------------------------------------
    def backward(self, X, dlogits, hs, cache, record=False):
        """BPTT through one window. dlogits: dL/dlogits (B,T,V).
        Returns grads and, if record, the per-step state-gradient norms
        ||dL/ds_t|| (B,T), where s_t = h_t (vanilla, GRU) or (h_t, c_t) (LSTM),
        each treated as an independent variable."""
        p, H, arch = self.p, self.H, self.arch
        B, T, _ = dlogits.shape
        g = {k: np.zeros_like(v) for k, v in p.items()}
        g["Wy"] = np.einsum("bth,btv->hv", hs, dlogits)
        g["by"] = dlogits.sum((0, 1))
        dhs = dlogits @ p["Wy"].T
        dh = np.zeros((B, H), hs.dtype)
        dc = np.zeros((B, H), hs.dtype)
        norms = np.zeros((B, T)) if record else None
        dWx_rows = []
        for t in reversed(range(T)):
            dh = dh + dhs[:, t]
            if record:
                n2 = (dh.astype(np.float64) ** 2).sum(1)
                if arch == "lstm":
                    n2 += (dc.astype(np.float64) ** 2).sum(1)
                norms[:, t] = np.sqrt(n2)
            if arch == "vanilla":
                hp, hn = cache[t]
                da = dh * (1 - hn * hn)
                g["U"] += hp.T @ da
                dh = da @ p["U"].T
            elif arch == "lstm":
                hp, cp, i, f, o, gg, tc = cache[t]
                do = dh * tc
                dcc = dc + dh * o * (1 - tc * tc)
                da = np.concatenate([
                    dcc * gg * i * (1 - i),
                    dcc * cp * f * (1 - f),
                    do * o * (1 - o),
                    dcc * i * (1 - gg * gg)], axis=1)
                dc = dcc * f
                g["U"] += hp.T @ da
                dh = da @ p["U"].T
            else:
                hp, zg, r, rh, hc = cache[t]
                dhc = dh * zg
                dz = dh * (hc - hp)
                dhp = dh * (1 - zg)
                dah = dhc * (1 - hc * hc)
                g["U"][:, 2 * H:] += rh.T @ dah
                drh = dah @ p["U"][:, 2 * H:].T
                dr = drh * hp
                dhp += drh * r
                dazr = np.concatenate([dz * zg * (1 - zg), dr * r * (1 - r)], axis=1)
                g["U"][:, :2 * H] += hp.T @ dazr
                dhp += dazr @ p["U"][:, :2 * H].T
                da = np.concatenate([dazr, dah], axis=1)
                dh = dhp
            g["b"] += da.sum(0)
            dWx_rows.append((X[:, t], da))
        for idx, da in dWx_rows:
            np.add.at(g["Wx"], idx, da)
        return g, dh, (dc if arch == "lstm" else None), norms


def xent(logits, Y):
    m = logits.max(-1, keepdims=True)
    e = np.exp(logits - m)
    s = e.sum(-1, keepdims=True)
    logp = logits - m - np.log(s)
    loss = -np.take_along_axis(logp, Y[..., None], -1).mean()
    probs = e / s
    return loss, probs, logp


def loss_and_grad(net, X, Y, state, record=False, last_only=False):
    logits, hs, cache, new_state = net.forward(X, state)
    B, T = X.shape
    if last_only:
        # Loss at the final step only, summed over the batch, so each
        # sequence's state gradients are its own.
        _, probs, logp = xent(logits[:, -1:], Y[:, -1:])
        loss = -np.take_along_axis(logp, Y[:, -1:, None], -1).sum()
        d = np.zeros_like(logits)
        d[:, -1] = probs[:, 0]
        d[np.arange(B), -1, Y[:, -1]] -= 1
    else:
        loss, probs, _ = xent(logits, Y)
        d = probs.copy()
        np.put_along_axis(d, Y[..., None], np.take_along_axis(d, Y[..., None], -1) - 1, -1)
        d /= B * T
    grads, dh0, dc0, norms = net.backward(X, d.astype(logits.dtype), hs, cache, record)
    return loss, grads, new_state, norms, (dh0, dc0)


# ---- gradient check ----------------------------------------------------------
def gradcheck():
    out = {}
    rng = np.random.default_rng(0)
    for arch in ["vanilla", "lstm", "gru"]:
        net = Net(arch, 7, 6, np.random.default_rng(1), dtype=np.float64)
        for k in net.p:
            net.p[k] += rng.normal(0, 0.3, net.p[k].shape)
        X = rng.integers(0, 7, (3, 9)); Y = rng.integers(0, 7, (3, 9))
        st = tuple(rng.normal(0, 0.5, (3, 6)) for _ in net.zero_state(3))
        for last in (False, True):
            loss, grads, _, _, (dh0, dc0) = loss_and_grad(net, X, Y, st, last_only=last)
            worst = 0.0
            f = lambda: loss_and_grad(net, X, Y, st, last_only=last)[0]
            for k, P in net.p.items():
                for idx in [tuple(rng.integers(0, s) for s in P.shape) for _ in range(12)]:
                    old = P[idx]; eps = 1e-5
                    P[idx] = old + eps; lp = f(); P[idx] = old - eps; lm = f(); P[idx] = old
                    num = (lp - lm) / (2 * eps)
                    worst = max(worst, abs(num - grads[k][idx]) / max(1e-6, abs(num) + abs(grads[k][idx])))
            # initial state
            for j, (S, dS) in enumerate(zip(st, (dh0, dc0))):
                for idx in [tuple(rng.integers(0, s) for s in S.shape) for _ in range(8)]:
                    old = S[idx]; eps = 1e-5
                    S[idx] = old + eps; lp = f(); S[idx] = old - eps; lm = f(); S[idx] = old
                    num = (lp - lm) / (2 * eps)
                    worst = max(worst, abs(num - dS[idx]) / max(1e-6, abs(num) + abs(dS[idx])))
            out[f"{arch}{'-last' if last else ''}"] = worst
    print(json.dumps(out, indent=1))
    assert max(out.values()) < 1e-5, out
    return out


# ---- training -----------------------------------------------------------------
def load(path):
    text = open(path, encoding="utf-8").read()
    chars = sorted(set(text))
    stoi = {c: i for i, c in enumerate(chars)}
    data = np.array([stoi[c] for c in text], dtype=np.int64)
    n = int(0.9 * len(data))
    return data[:n], data[n:], chars


def streams(data, B):
    L = (len(data) - 1) // B
    return data[: B * L + 1], L


def evaluate(net, val, B=32, T=128):
    """Mean cross-entropy over the validation split, run as B contiguous
    streams with the state carried across windows."""
    L = (len(val) - 1) // B
    xs = val[: B * L].reshape(B, L)
    ys = val[1: B * L + 1].reshape(B, L)
    state = net.zero_state(B)
    tot, n = 0.0, 0
    for s in range(0, L, T):
        X, Y = xs[:, s:s + T], ys[:, s:s + T]
        logits, _, _, state = net.forward(X, state)
        loss, _, _ = xent(logits.astype(np.float64), Y)
        tot += loss * X.size; n += X.size
    return tot / n


def reach(net, val, K=64, warm=100, T=100, seed=123):
    """Median over K validation windows of ||dL_T/ds_{T-k}|| / ||dL_T/ds_T||,
    k = 0..T-1, where L_T is the loss at the window's last character. Each
    window starts from a state warmed up on the preceding `warm` characters."""
    rng = np.random.default_rng(seed)
    starts = rng.integers(0, len(val) - warm - T - 1, K)
    Xw = np.stack([val[s:s + warm] for s in starts])
    _, _, _, state = net.forward(Xw, net.zero_state(K))
    X = np.stack([val[s + warm:s + warm + T] for s in starts])
    Y = np.stack([val[s + warm + 1:s + warm + T + 1] for s in starts])
    *_, norms, _ = loss_and_grad(net, X, Y, state, record=True, last_only=True)
    ratio = norms / norms[:, -1:]
    med = np.median(ratio, axis=0)[::-1]  # index k = steps back from T
    return [float(v) for v in med]


def spectral_radius(net):
    H = net.H
    U = net.p["U"].astype(np.float64)
    blocks = {"vanilla": [U], "lstm": [U[:, 3 * H:]], "gru": [U[:, 2 * H:]]}[net.arch]
    return float(max(np.abs(np.linalg.eigvals(b)).max() for b in blocks))


def train(args):
    rng = np.random.default_rng(args.seed)
    tr, val, chars = load(args.data)
    V = len(chars)
    H = args.hidden or HIDDEN[args.arch]
    net = Net(args.arch, V, H, rng)
    nparams = sum(v.size for v in net.p.values())
    B, T = args.batch, args.seq
    data, L = streams(tr, B)
    xs = data[: B * L].reshape(B, L)
    ys = data[1: B * L + 1].reshape(B, L)
    # Adam
    m = {k: np.zeros_like(v) for k, v in net.p.items()}
    v2 = {k: np.zeros_like(v) for k, v in net.p.items()}
    b1, b2, eps = 0.9, 0.999, 1e-8
    rec = {"arch": args.arch, "seed": args.seed, "hidden": H, "params": int(nparams),
           "batch": B, "seq": T, "lr": args.lr, "clip": args.clip, "steps": args.steps,
           "vocab": V, "train_chars": int(len(tr)), "val_chars": int(len(val)),
           "rho_init": spectral_radius(net), "log": [], "evals": []}
    rec["reach_init"] = reach(net, val)
    rec["evals"].append({"step": 0, "val": evaluate(net, val)})
    state = net.zero_state(B)
    pos = 0
    t0 = time.process_time(); w0 = time.time()
    clipped = 0
    gn_hist = []
    run_loss = []
    for step in range(1, args.steps + 1):
        if pos + T > L:
            pos = 0; state = net.zero_state(B)
        X, Y = xs[:, pos:pos + T], ys[:, pos:pos + T]
        pos += T
        loss, grads, state, _, _ = loss_and_grad(net, X, Y, state)
        gn = float(np.sqrt(sum((g.astype(np.float64) ** 2).sum() for g in grads.values())))
        gn_hist.append(gn); run_loss.append(float(loss))
        scale = 1.0
        if args.clip > 0 and gn > args.clip:
            scale = args.clip / gn; clipped += 1
        lr = args.lr * (0.5 * (1 + np.cos(np.pi * step / args.steps)) if args.cosine else 1.0)
        for k in net.p:
            gk = grads[k] * scale
            m[k] = b1 * m[k] + (1 - b1) * gk
            v2[k] = b2 * v2[k] + (1 - b2) * gk * gk
            mh = m[k] / (1 - b1 ** step); vh = v2[k] / (1 - b2 ** step)
            net.p[k] -= (lr * mh / (np.sqrt(vh) + eps)).astype(net.p[k].dtype)
        if step % args.log_every == 0:
            rec["log"].append({"step": step, "train": float(np.mean(run_loss)),
                               "gnorm_median": float(np.median(gn_hist)),
                               "gnorm_max": float(np.max(gn_hist))})
            run_loss, gn_hist = [], []
        if step % args.eval_every == 0 or step == args.steps:
            ev = evaluate(net, val)
            rec["evals"].append({"step": step, "val": ev})
            print(f"{args.arch} s{args.seed} step {step} val {ev:.4f} cpu {time.process_time()-t0:.0f}s", flush=True)
    rec["clipped_frac"] = clipped / args.steps
    rec["cpu_seconds"] = time.process_time() - t0
    rec["wall_seconds"] = time.time() - w0
    rec["val_final"] = rec["evals"][-1]["val"]
    rec["rho_final"] = spectral_radius(net)
    rec["reach_final"] = reach(net, val)
    rec["env"] = {"python": platform.python_version(), "numpy": np.__version__, "machine": platform.machine()}
    json.dump(rec, open(args.out, "w"))
    if args.save:
        np.savez(args.save, **net.p)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["gradcheck", "train"])
    ap.add_argument("--arch", default="lstm", choices=list(HIDDEN))
    ap.add_argument("--hidden", type=int, default=0)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--data", default="input.txt")
    ap.add_argument("--out", default="run.json")
    ap.add_argument("--steps", type=int, default=3000)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--seq", type=int, default=64)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--clip", type=float, default=5.0)
    ap.add_argument("--cosine", type=int, default=1)
    ap.add_argument("--log_every", type=int, default=100)
    ap.add_argument("--eval_every", type=int, default=1000)
    ap.add_argument("--save", default="")
    a = ap.parse_args()
    gradcheck() if a.cmd == "gradcheck" else train(a)
