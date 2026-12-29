"""Max load when real keys are hash-partitioned into k bins, against the
union-bound predictions of Markov, Chebyshev, Chernoff and Hoeffding.

Keys: every regular file path under /usr on the measuring machine (sorted).
Run:  find /usr -type f | LC_ALL=C sort > keys.txt
      python max_load.py keys.txt > max-load-raw.json
"""
import binascii, hashlib, json, math, os, subprocess, sys
import numpy as np
import xxhash, mmh3
from scipy.stats import binom

KS = [16, 64, 256, 1024, 4096, 16384]
SEEDS = list(range(1, 21))
DELTA = 0.05
SIM = 2000  # fully random reference draws per k


def loads(hashes, k):
    return np.bincount(np.asarray(hashes, dtype=np.uint64) % np.uint64(k), minlength=k)


def java_hashcode(b):
    h = 0
    for c in b.decode("utf-8", "surrogateescape"):
        h = (31 * h + ord(c)) & 0xFFFFFFFF
    return h


def fnv1a32(b):
    h = 0x811C9DC5
    for c in b:
        h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF
    return h


def python_hash(path, seed):
    # CPython's str hash is SipHash-1-3 keyed by PYTHONHASHSEED; one process per seed.
    # As run for the note: -I makes Python ignore PYTHONHASHSEED, so every process drew
    # its own random key. Drop -I to get runs that can be repeated.
    code = (
        "import sys;ks=[l.rstrip('\\n') for l in open(sys.argv[1],encoding='utf-8',errors='surrogateescape')];"
        "print(' '.join(str(hash(x)&0xFFFFFFFFFFFFFFFF) for x in ks))"
    )
    out = subprocess.run([sys.executable, "-I", "-c", code, path], env={"PYTHONHASHSEED": str(seed)},
                         capture_output=True, text=True, check=True).stdout
    return [int(x) for x in out.split()]


def predictions(m, k):
    p = 1 / k
    mu = m * p
    var = m * p * (1 - p)

    def first(pred):
        lo, hi = math.ceil(mu), m
        while lo < hi:
            mid = (lo + hi) // 2
            if pred(mid):
                hi = mid
            else:
                lo = mid + 1
        return lo

    def kl(a, b):
        return a * math.log(a / b) + (1 - a) * math.log((1 - a) / (1 - b)) if a < 1 else -math.log(b)

    exact = first(lambda x: k * binom.sf(x - 1, m, p) <= DELTA)
    chern = first(lambda x: x > mu and k * math.exp(-m * kl(x / m, p)) <= DELTA)
    hoeff = mu + math.sqrt(m * math.log(k / DELTA) / 2)
    cheb = mu + math.sqrt(k * var / DELTA)
    markov = k * mu / DELTA
    rs = mu + math.sqrt(2 * mu * math.log(k))
    return dict(mean=mu, exact_union=exact, chernoff_union=chern, hoeffding_union=hoeff,
                chebyshev_union=cheb, markov_union=markov, raab_steger=rs)


def main():
    path = sys.argv[1]
    keys = [l.rstrip("\n").encode("utf-8", "surrogateescape")
            for l in open(path, encoding="utf-8", errors="surrogateescape")]
    m = len(keys)
    out = {"m": m, "ks": KS, "seeds": SEEDS, "delta": DELTA,
           "keys_sha256": hashlib.sha256(b"\n".join(keys)).hexdigest(),
           "predictions": {}, "seeded": {}, "unseeded": {}, "random": {}}
    for k in KS:
        out["predictions"][k] = predictions(m, k)
    seeded = {
        "xxh3_64": lambda s: [xxhash.xxh3_64_intdigest(x, seed=s) for x in keys],
        "murmur3_32": lambda s: [mmh3.hash(x, s, signed=False) for x in keys],
        "blake2b_keyed": lambda s: [int.from_bytes(hashlib.blake2b(x, digest_size=8, key=s.to_bytes(8, "little")).digest(), "little") for x in keys],
        "python_siphash13": lambda s: python_hash(path, s),
    }
    for name, f in seeded.items():
        out["seeded"][name] = {k: [] for k in KS}
        for s in SEEDS:
            h = f(s)
            for k in KS:
                out["seeded"][name][k].append(int(loads(h, k).max()))
    unseeded = {
        "crc16_xmodem": [binascii.crc_hqx(x, 0) for x in keys],  # Redis Cluster's slot hash
        "java_hashcode": [java_hashcode(x) for x in keys],
        "fnv1a_32": [fnv1a32(x) for x in keys],
    }
    for name, h in unseeded.items():
        out["unseeded"][name] = {k: int(loads(h, k).max()) for k in KS}
    rng = np.random.default_rng(12345)
    for k in KS:
        mx = np.array([rng.multinomial(m, np.full(k, 1 / k)).max() for _ in range(SIM)])
        out["random"][k] = {"draws": SIM, "mean": float(mx.mean()),
                            "q05": float(np.quantile(mx, 0.05)), "median": float(np.median(mx)),
                            "q95": float(np.quantile(mx, 0.95)), "max": int(mx.max()),
                            "hist": {int(v): int(c) for v, c in zip(*np.unique(mx, return_counts=True))}}
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
