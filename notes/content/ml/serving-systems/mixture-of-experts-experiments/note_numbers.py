"""Every number the note prints from the recorded routes. Writes numbers.json and,
for the plot, batch.json. usage: python note_numbers.py"""
import json
import numpy as np
from scipy.stats import binom
from routes import *

out = {}
r3 = lambda x: round(float(x), 3)

# 1. Eight experts to a GPU: seated for the first half of the blog posts, scored on second halves.
for b in BLOCK:
    a, z = halves(b)
    s, c = seat(a["prose"], 8)
    o = {"fitted to blog posts, on the same tokens": r3(busiest(a["prose"], s, c)),
         "fitted to blog posts": {t: r3(busiest(z[t], s, c)) for t in TEXTS},
         "original order, first half of blog posts": r3(busiest(a["prose"], IN_ORDER, ONCE)),
         "original order": {t: r3(busiest(z[t], IN_ORDER, ONCE)) for t in TEXTS},
         "fitted to the first half of the same text": {t: r3(busiest(z[t], *seat(a[t], 8))) for t in TEXTS}}
    # One layout is one draw. Resample the 16 windows of blog posts it is fitted to, and compare
    # with experts dealt out at random.
    rng = np.random.default_rng(0)
    w = routes(b)["prose"][:4096].reshape(16, 256)
    fit = [seat(np.bincount(w[rng.integers(0, 16, 16)].ravel(), minlength=N), 8) for _ in range(2000)]
    deal = [rng.permutation(N).reshape(8, 8).tolist() for _ in range(2000)]
    q = lambda v: [r3(x) for x in np.quantile(v, [0.1, 0.5, 0.9])]
    o["2000 refitted layouts, 10/50/90%"] = {t: q([busiest(z[t], s, c) for s, c in fit]) for t in TEXTS}
    o["2000 random layouts, 10/50/90%"] = {t: q([busiest(z[t], s, ONCE) for s in deal]) for t in TEXTS}
    out[f"block {b}, 8 per GPU"] = o

# 2. One expert to a GPU, with more GPUs that hold copies. Tokens at the busiest GPU, of 4,096.
for b in BLOCK:
    a, z = halves(b)
    t = {}
    for plan in ("prose", "shakespeare"):
        for text in TEXTS:
            t[f"copies chosen on {plan}, {text}"] = {
                g: round(float(per_gpu(z[text], *seat(a[plan], g, g)).max())) for g in (64, 72, 80, 96)}
    t["busiest over mean, 64 GPUs"] = {x: r3(z[x].max() * N / 4096) for x in TEXTS}
    out[f"block {b}, 1 per GPU"] = t

# 3. Batch size. Independent tokens from the second halves of all four texts, mixed.
sizes = [2 ** k for k in range(4, 15)]
for b in BLOCK:
    a, z = halves(b)
    p = sum(z.values()) / sum(z.values()).sum()
    s, c = seat(sum(a.values()), 8)
    rng = np.random.default_rng(0)
    m = np.zeros((8, N))
    for g, e in enumerate(s):
        m[g, e] = 1
    rows = []
    for n in sizes:
        x = rng.multinomial(n, p, 1000)
        u = rng.multinomial(n, np.full(N, 1 / N), 1000)
        rows.append({"tokens": n, "one": r3((x.max(1) * N / n).mean()), "one even": r3((u.max(1) * N / n).mean()),
                     "eight": r3(((x @ m.T).max(1) * 8 / n).mean()), "eight even": r3(((u @ m.T).max(1) * 8 / n).mean())})
    out[f"block {b}, batch size"] = rows

# 4. A buffer of fixed size: share of tokens dropped, exact for independent tokens, all texts mixed.
def dropped(p, n, factor):
    cap = int(np.ceil(factor * n / N))
    k = np.arange(cap + 1, n + 1)
    return sum(((k - cap) * binom.pmf(k, n, q)).sum() for q in p) / n
for b in BLOCK:
    a, z = halves(b)
    p = sum(a.values()) + sum(z.values())
    p = p / p.sum()
    out[f"block {b}, dropped of 4096"] = {str(f): {"routes": r3(dropped(p, 4096, f)), "even": r3(dropped(np.full(N, 1 / N), 4096, f))}
                                          for f in (1, 1.25, 1.5, 2, 3, 4, 5)}

# 5. Reading weights. A token through an expert is one multiply and one add per weight.
flops, bw = 1979e12, 3.35e12  # H100 SXM, 8-bit arithmetic without sparsity; bytes per second
expert = 3 * 7168 * 2048
out["DeepSeek-V3 expert"] = {"weights": expert, "read, microseconds": r3(expert / bw * 1e6),
                             "one token, microseconds": r3(2 * expert / flops * 1e6), "tokens to break even": r3(flops / (2 * bw))}
out["experts touched, 8 of 256, even"] = {n: r3(1 - (1 - 8 / 256) ** n) for n in (1, 16, 32, 64, 128, 256)}
mix = 3 * 4096 * 14336
rest = 32000 * 4096 * 2 + 32 * (4096 * 4096 * 2 + 4096 * 1024 * 2 + 4096 * 8 + 2 * 4096) + 4096
out["Mixtral 8x7B"] = {"one expert": mix, "one expert, MB at 16 bits": r3(mix * 2 / 1e6), "all weights": mix * 256 + rest, "in experts": r3(mix * 256 / (mix * 256 + rest)),
                       "bytes of one token between layers": 4096 * 2}
(HERE / "numbers.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
