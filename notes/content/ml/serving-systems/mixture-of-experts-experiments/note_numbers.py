"""Every number the note prints from the recorded picks. Writes numbers.json. usage: python note_numbers.py"""
import json
import numpy as np
from scipy.stats import binom
from routes import *

out = {}
r3 = lambda x: round(float(x), 3)
over = lambda x: r3(x.max() / x.mean())
PROMPTS, STEP = 8 * 16384, 8 * 256  # tokens in the figure's two batches, on eight GPUs

# 1. Eight experts to a GPU: seated for the first half of the blog posts, scored on second halves.
for form in ("gapped", "plain"):
    for b in BLOCK:
        a, z = halves(b, form)
        s, _ = seat(a["prose"], 8)
        o = {}
        for name, n in (("prompts", PROMPTS), ("one step", STEP)):
            o[name] = {"in order, first half of blog posts": over(times(a["prose"], IN_ORDER, n)),
                       "in order": {t: over(times(z[t], IN_ORDER, n)) for t in TEXTS},
                       "balanced for blog posts, same tokens": over(times(a["prose"], s, n)),
                       "balanced for blog posts": {t: over(times(z[t], s, n)) for t in TEXTS},
                       "balanced for the same text": {t: over(times(z[t], seat(a[t], 8)[0], n)) for t in TEXTS}}
        # One layout is one draw. Resample the 16 windows of blog posts it is fitted to, and
        # compare with experts dealt out at random.
        rng = np.random.default_rng(0)
        v = np.frombuffer(base64.b64decode(PICKS[form]["prose"][str(b)]), np.uint8)[:PICKS["first half"][form]["prose"]]
        w = np.array_split(v, 16)
        fit = [seat(np.bincount(np.concatenate([w[i] for i in rng.integers(0, 16, 16)]), minlength=N), 8)[0] for _ in range(2000)]
        deal = [rng.permutation(N).reshape(8, 8).tolist() for _ in range(2000)]
        q = lambda v: [r3(x) for x in np.quantile(v, [0.1, 0.5, 0.9])]
        o["2000 refitted layouts, 10/50/90%"] = {t: q([over(times(z[t], s, PROMPTS)) for s in fit]) for t in TEXTS}
        o["2000 random layouts, 10/50/90%"] = {t: q([over(times(z[t], s, PROMPTS)) for s in deal]) for t in TEXTS}
        out[f"{form}, block {b}, 8 per GPU"] = o

a, z = halves(12)
s, _ = seat(a["prose"], 8)
big, small = times(a["prose"], s, PROMPTS), times(a["prose"], s, STEP)
out["block 12, in the figure"] = {
    "busiest expert of the Go code, times an even share": r3(z["code"].max() * N / z["code"].sum()),
    "its time over the average GPU's": r3(time(z["code"].max() / z["code"].sum() * PROMPTS) / times(z["code"], s, PROMPTS).mean()),
    "expert 14, times an even share": {"blog posts": r3(a["prose"][14] * N / a["prose"].sum()), "Go code": r3(z["code"][14] * N / z["code"].sum())},
    "balanced layer, ms": {"prompts": r3(big.max() / 1e3), "one step": r3(small.max() / 1e3)},
    "time per token in one step, times that in prompts": r3((small.max() / STEP) / (big.max() / PROMPTS))}

# Seats balanced for blog posts, one step of answers: reading and arithmetic against the network,
# if every token's vector comes from another server over 50 GB/s, one byte a number, and goes back at two.
WIRE = 3 * 7168 / 50e9 * 1e6  # microseconds, one token at one expert
out["block 12, one step, microseconds per GPU"] = {t: {
    "reading and arithmetic, mean": r3(times(z[t], s, STEP).mean()), "reading and arithmetic, busiest": r3(times(z[t], s, STEP).max()),
    "network, mean": r3(STEP / 8 * WIRE), "network, busiest": r3(max(z[t][q].sum() for q in s) / z[t].sum() * STEP * WIRE)} for t in TEXTS}

# 2. One expert to a GPU, with more GPUs that hold copies: tokens at the busiest, over an even split among 64.
for form in ("gapped", "plain"):
    for b in BLOCK:
        a, z = halves(b, form)
        out[f"{form}, block {b}, 1 per GPU"] = {
            f"copies for {p}, {t}": {g: r3(per_gpu(z[t], *seat(a[p], g, g)).max() * N / z[t].sum()) for g in (64, 72, 80, 96)}
            for p in TEXTS for t in TEXTS}
# Which expert keeps the busiest GPU busy although the copies were chosen for the same kind of text.
a, z = halves(12)
out["block 12, busiest after 32 copies for the same text"] = {}
for t in TEXTS:
    copies = replicate(a[t], 96)
    e = int(np.argmax(z[t] / copies))
    out["block 12, busiest after 32 copies for the same text"][t] = {"expert": e, "copies": int(copies[e]),
        "times an even share, first half": r3(a[t][e] * N / a[t].sum()), "second half": r3(z[t][e] * N / z[t].sum())}

# 3. Batch size, one expert per GPU, all four texts mixed: the layer's time over that of an even split.
mix = lambda *d: sum(x[t] / x[t].sum() for x in d for t in TEXTS) / (4 * len(d))
for b in BLOCK:
    a, z = halves(b)
    p, rng, rows = mix(z), np.random.default_rng(0), []
    for n in sorted({round(2 ** (k / 4)) for k in range(8, 57)} | {round(float(EVEN))}):
        lay = lambda q: r3(time(rng.multinomial(n * N, q, 1000).max(1)).mean() / time(np.array(n)))
        rows.append({"tokens": n, "picks": lay(p), "even": lay(np.full(N, 1 / N))})
    out[f"gapped, block {b}, batch size"] = rows

# 4. A buffer of fixed size: share of 4,096 tokens dropped, exact for independent tokens.
def dropped(p, factor, n=4096):
    cap = int(np.ceil(factor * n / N))
    k = np.arange(cap + 1, n + 1)
    return r3(sum(((k - cap) * binom.pmf(k, n, q)).sum() for q in p) / n)
for form in ("gapped", "plain"):
    for b in BLOCK:
        a, z = halves(b, form)
        kinds = {"mixed": mix(a, z), **{t: (a[t] / a[t].sum() + z[t] / z[t].sum()) / 2 for t in TEXTS}}
        out[f"{form}, block {b}, dropped"] = {f: {k: dropped(p, f) for k, p in kinds.items()} for f in (1.25, 2)}
out["dropped if tokens chose evenly"] = {f: dropped(np.full(N, 1 / N), f) for f in (1.25, 2)}

# 5. Small sums on DeepSeek-V3 and Mixtral.
out["DeepSeek-V3 expert"] = {"weights": WEIGHTS, "read, microseconds": r3(READ), "one token, microseconds": r3(TOKEN), "tokens at which they are equal": r3(EVEN)}
there, back = 7168, 2 * 7168  # bytes for one expert: sent at one byte a number, returned at two
wire = WIRE
out["DeepSeek-V3 exchange"] = {"out, KB": 8 * there / 1e3, "back, KB": 8 * back / 1e3, "58 layers, MB": r3(58 * 8 * (there + back) / 1e6),
                               "one token at one expert over 50 GB/s, microseconds": r3(wire), "tokens at which it equals the read": r3(READ / wire),
                               "times the arithmetic": r3(wire / TOKEN)}
out["DeepSeek-V3 batches, tokens per expert"] = {"prompts, 32 GPUs with 16,384 tokens": 32 * 16384 * 8 / 256, "one step, 128 GPUs with 128 requests": 128 * 128 * 8 / 256,
                                                 "requests for 295 tokens each": r3(EVEN * 256 / 8),
                                                 "requests for as many tokens as make the network equal the read": r3(READ / wire * 256 / 8)}
out["experts touched, 8 of 256, even"] = {n: r3(1 - (1 - 8 / 256) ** n) for n in (1, 16, 32, 64, 128, 256)}
mixtral = 3 * 4096 * 14336
rest = 32000 * 4096 * 2 + 32 * (4096 * 4096 * 2 + 4096 * 1024 * 2 + 4096 * 8 + 2 * 4096) + 4096
out["Mixtral 8x7B"] = {"one expert": mixtral, "one expert, MB at 16 bits": r3(mixtral * 2 / 1e6), "all weights": mixtral * 256 + rest,
                       "in experts": r3(mixtral * 256 / (mixtral * 256 + rest)), "bytes of one token between layers": 4096 * 2}
(HERE / "numbers.json").write_text(json.dumps(out, indent=1) + "\n")
