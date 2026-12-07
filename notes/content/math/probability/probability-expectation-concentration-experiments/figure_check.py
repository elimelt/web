"""Independent reference values for the TailBounds figure (quartz-site/plugins/
mdx/src/components/tail-bounds). Exact binomial tails come from scipy's
binom.logsf; exact dice tails from exact integer counts of the n-dice sum;
Chernoff from a bounded scalar minimization; normal tails from scipy.

Run:  python figure_check.py > figure-check.json
"""
import json, math
import numpy as np
from scipy.optimize import minimize_scalar
from scipy.stats import binom, norm

DISTS = {
    "coin": ([0, 1], [0.5, 0.5]),
    "rare": ([0, 1], [0.95, 0.05]),
    "die": ([1, 2, 3, 4, 5, 6], [1 / 6] * 6),
}
CASES = {
    "coin": ([10, 100, 1000], [0.01, 0.05, 0.1, 0.2, 0.3, 0.45]),
    "rare": ([10, 100, 1000], [0.01, 0.03, 0.05, 0.1, 0.2, 0.4]),
    "die": ([10, 50, 200], [0.1, 0.3, 0.6, 1.0, 1.5, 2.4]),
}


def dice_log_tails(n):
    """ln P(S >= s) for s = n..6n, from exact integer counts."""
    counts = [1]
    for _ in range(n):
        nxt = [0] * (len(counts) + 5)
        for i, c in enumerate(counts):
            for v in range(6):
                nxt[i + v] += c
        counts = nxt
    total = 6 ** n
    out, acc = [], 0
    for c in reversed(counts):
        acc += c
        out.append(math.log(acc) - math.log(total))
    return list(reversed(out))  # index j -> P(S >= n + j)


def chernoff(values, probs, n, x):
    def f(s):
        return n * (np.logaddexp.reduce(np.log(probs) + s * np.array(values))) - s * n * x
    r = minimize_scalar(f, bounds=(0, 60), method="bounded", options={"xatol": 1e-12})
    return min(0.0, float(r.fun))


out = []
for name, (ns, epss) in CASES.items():
    values, probs = DISTS[name]
    mu = float(np.dot(values, probs))
    var = float(np.dot((np.array(values) - mu) ** 2, probs))
    for n in ns:
        tails = dice_log_tails(n) if name == "die" else None
        for eps in epss:
            c = math.ceil(n * (mu + eps) - 1e-9)
            if name == "die":
                if c > 6 * n:
                    continue
                exact = tails[c - n]
            else:
                exact = float(binom.logsf(c - 1, n, probs[1]))
            if exact < math.log(1e-280):
                continue
            out.append(dict(dist=name, n=n, eps=eps, exact=exact,
                            chernoff=chernoff(values, probs, n, mu + eps),
                            hoeffding=min(0.0, -2 * n * eps ** 2 / (max(values) - min(values)) ** 2),
                            chebyshev=min(0.0, math.log(var / (n * eps ** 2))),
                            markov=min(0.0, math.log(mu / (mu + eps))),
                            normal=float(norm.logsf(eps * math.sqrt(n) / math.sqrt(var)))))
json.dump(out, open(1, "w"), indent=1)
