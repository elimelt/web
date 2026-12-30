"""Which distances does a recurrent network learn to recall?

A sequence is one letter out of 8, then n more drawn at random. After the last
one the network has to name the first. Guessing is right 1 time in 8. What the
state holds of the first letter crosses n steps, so a cell that starts by
keeping a fraction k of its state per step starts with k^n of it at the end.

  python3 recall.py one lstm 50 3 0           # cell, n, starting bias, seed
  python3 recall.py one lstm 50 1 0 10000 0.001   # the same with a budget and a learning rate
  python3 recall.py sweep results/recall.jsonl  # every run of the note, resumable
  python3 recall.py table results/recall.jsonl > results/recall.json

Cells: lstm (32 units) and gru (37) with the bias of the gate that keeps the
old state set as given and all other biases 0; rnn (tanh, 64 units), whose
"bias" picks the start of the recurrent matrix: 0 PyTorch's, otherwise an
orthogonal one times that number.
Embedding of 16, linear readout, Adam at 3e-3, batches of 64, gradient norm
clipped at 1. "Learned" is 99% right on 1,000 fresh sequences, checked every
50 updates; a run stops there or when its budget ends.
"""

import json
import os
import sys

UNITS = {"rnn": 64, "lstm": 32, "gru": 37}
LETTERS, BUDGET, SEEDS = 8, 2000, 5


def run(cell, n, bias, seed, budget=BUDGET, rate=3e-3):
    import torch

    torch.set_num_threads(1)
    torch.set_flush_denormal(True)
    torch.manual_seed(seed)
    draw = torch.Generator().manual_seed(1000 + seed)
    H = UNITS[cell]
    emb = torch.nn.Embedding(LETTERS, 16)
    rnn = getattr(torch.nn, cell.upper())(16, H, batch_first=True)
    out = torch.nn.Linear(H, LETTERS)
    with torch.no_grad():
        if cell == "rnn":
            if bias:
                torch.nn.init.orthogonal_(rnn.weight_hh_l0, gain=bias)
        else:
            # PyTorch adds two biases, so one of them is left at 0. Units H to
            # 2H are the LSTM's forget gate and, in its GRU, the gate that
            # keeps the old state (1 - z in the note).
            rnn.bias_hh_l0.zero_()
            rnn.bias_ih_l0.zero_()
            rnn.bias_ih_l0[H : 2 * H] = bias
    params = [*emb.parameters(), *rnn.parameters(), *out.parameters()]
    adam = torch.optim.Adam(params, rate)

    def batch(size):
        x = torch.randint(0, LETTERS, (size, n + 1), generator=draw)
        return x, x[:, 0]

    def answer(x):
        return out(rnn(emb(x))[0][:, -1])

    @torch.no_grad()
    def keep():
        """Mean value of the keeping gate over fresh sequences, None for tanh."""
        if cell == "rnn":
            return None
        x, _ = batch(100)
        e = emb(x)
        h = rnn(e)[0]
        before = torch.cat([torch.zeros_like(h[:, :1]), h[:, :-1]], 1)
        a = e @ rnn.weight_ih_l0[H : 2 * H].T + before @ rnn.weight_hh_l0[H : 2 * H].T
        a = a + rnn.bias_ih_l0[H : 2 * H] + rnn.bias_hh_l0[H : 2 * H]
        g = torch.sigmoid(a[:, 1:])
        # Each unit's keep over the n steps, then the best unit's.
        path = g.log().sum(1).exp().mean(0)
        return {"mean": g.mean().item(), "best_path": path.max().item()}

    start, right = keep(), 0.0
    for step in range(1, budget + 1):
        x, y = batch(64)
        loss = torch.nn.functional.cross_entropy(answer(x), y)
        adam.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        adam.step()
        if step % 50 == 0:
            with torch.no_grad():
                x, y = batch(1000)
                right = (answer(x).argmax(1) == y).float().mean().item()
            if right >= 0.99:
                break
    return {"cell": cell, "n": n, "bias": bias, "seed": seed, "budget": budget, "learned": right >= 0.99,
            "updates": step, "right": round(right, 3), "keep_start": start, "keep_end": keep()}


def plan():
    jobs = []
    for seed in range(SEEDS):
        for n in (10, 30, 50, 100):
            jobs += [("lstm", n, b, seed, BUDGET) for b in range(6)]
            jobs += [("rnn", n, b, seed, BUDGET) for b in range(2)]
            # At a bias of 30 the gate is 1 and its gradient 0: no forget gate.
            jobs.append(("lstm", n, 30, seed, BUDGET))
    for seed in range(3):
        for n in (10, 30, 50, 100):
            jobs += [("gru", n, b, seed, BUDGET) for b in range(6)]
    # Do the failures only need longer?
    for seed in range(3):
        jobs += [("lstm", 30, 0, seed, 10000), ("lstm", 50, 1, seed, 10000)]
    jobs += [("rnn", n, 1.5, seed, BUDGET) for n in (10, 30, 50, 100) for seed in range(SEEDS)]
    return jobs


def key(r):
    return (r["cell"], r["n"], r["bias"], r["seed"], r["budget"])


def sweep(path, shard=0, shards=1):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    part = f"{path}.{shard}" if shards > 1 else path
    done = {key(json.loads(line)) for line in open(part)} if os.path.exists(part) else set()
    for i, job in enumerate(plan()):
        if i % shards == shard and job not in done:
            with open(part, "a") as f:
                f.write(json.dumps(run(*job)) + "\n")


def table(path):
    """Seeds that learned, and the updates each run took, for every setting."""
    out = {}
    for r in sorted(map(json.loads, open(path)), key=key):
        name = r["cell"] + ("-long" if r["budget"] > BUDGET else "")
        at = out.setdefault(name, {}).setdefault(str(r["bias"]), {}).setdefault(str(r["n"]), {"learned": 0, "seeds": 0, "updates": [], "right": []})
        at["learned"] += r["learned"]
        at["seeds"] += 1
        at["updates"].append(r["updates"])
        at["right"].append(r["right"])
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    if sys.argv[1] == "one":
        cell, n, bias, seed = sys.argv[2], *map(int, sys.argv[3:6])
        print(json.dumps(run(cell, n, bias, seed, *map(int, sys.argv[6:7]), *map(float, sys.argv[7:8]))))
    elif sys.argv[1] == "table":
        table(sys.argv[2])
    else:
        sweep(sys.argv[2], *map(int, sys.argv[3:5]))
