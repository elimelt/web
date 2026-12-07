"""Stuffing overhead of each framing scheme over real payloads.

For every frame of the corpus (corpus.py) this counts what each scheme adds
to the payload, not counting the delimiter (one flag or one 0x00 per frame)
or the FCS, which every scheme pays alike:

- ppp0:   PPP byte stuffing escaping only 0x7D and 0x7E (ACCM 0, the
          octet-synchronous case or a negotiated empty map)
- pppdef: PPP byte stuffing with the default asynchronous ACCM 0xFFFFFFFF,
          which also escapes 0x00-0x1F
- hdlc:   HDLC bit stuffing, inserted bits / 8
- cobs:   COBS, counted with the `cobs` package from PyPI

Writes overhead.json: per source the total overhead and the per-frame median,
99th percentile and maximum, all as a percentage of payload bytes; and the
constructed worst cases.

Run: python3 overhead.py   (needs numpy and cobs)
"""

from __future__ import annotations

import json
import platform
import time

import numpy as np
from cobs import cobs

from corpus import MTU, corpus, describe
from schemes import ACCM_DEFAULT, cobs_encode, escape_set, hdlc_stuffed_bits, ppp_stuff

# HDLC bit stuffing as a byte-at-a-time automaton: state = run of 1s so far
# (0-4); STEP[state][byte] = (next state, bits inserted). Checked against
# schemes.hdlc_stuffed_bits below.
STEP = []
for s0 in range(5):
    row = []
    for b in range(256):
        s, n = s0, 0
        for i in range(8):
            if (b >> i) & 1:
                s += 1
                if s == 5:
                    s, n = 0, n + 1
            else:
                s = 0
        row.append((s, n))
    STEP.append(row)


def hdlc_bits(frame: bytes) -> int:
    s, n = 0, 0
    for b in frame:
        s, k = STEP[s][b]
        n += k
    return n


ESC0 = np.zeros(256, bool)
ESC0[list(escape_set(0))] = True
ESCD = np.zeros(256, bool)
ESCD[list(escape_set(ACCM_DEFAULT))] = True


def frame_overheads(frame: bytes) -> dict[str, float]:
    a = np.frombuffer(frame, np.uint8)
    return {
        "ppp0": float(ESC0[a].sum()),
        "pppdef": float(ESCD[a].sum()),
        "hdlc": hdlc_bits(frame) / 8,
        "cobs": float(len(cobs.encode(frame)) - len(frame)),
    }


SCHEMES = ["ppp0", "pppdef", "hdlc", "cobs"]


def summarize(frames: list[bytes]) -> dict:
    per = {k: [] for k in SCHEMES}
    pct = {k: [] for k in SCHEMES}
    total_payload = sum(map(len, frames))
    for f in frames:
        o = frame_overheads(f)
        for k in SCHEMES:
            per[k].append(o[k])
            pct[k].append(100 * o[k] / len(f))
    out = {"frames": len(frames), "payload_bytes": total_payload}
    for k in SCHEMES:
        p = np.array(pct[k])
        out[k] = {
            "total_pct": 100 * sum(per[k]) / total_payload,
            "median_pct": float(np.median(p)),
            "p99_pct": float(np.percentile(p, 99)),
            "max_pct": float(p.max()),
        }
    return out


def worst_cases() -> dict:
    n = MTU
    return {
        "payload_bytes": n,
        "ppp_all_7e_pct": 100 * (len(ppp_stuff(b"\x7e" * n)) - n) / n,
        "ppp_default_all_00_pct": 100 * (len(ppp_stuff(b"\x00" * n, ACCM_DEFAULT)) - n) / n,
        "hdlc_all_ff_pct": 100 * hdlc_stuffed_bits(b"\xff" * n) / (8 * n),
        "cobs_no_zero_bytes": len(cobs_encode(bytes([1]) * n)) - n,
        "cobs_no_zero_pct": 100 * (len(cobs_encode(bytes([1]) * n)) - n) / n,
    }


def random_baseline(seeds=5, frames=2000) -> dict:
    """Uniform random payloads of one MTU, for comparison with theory."""
    res = {k: [] for k in SCHEMES}
    for seed in range(seeds):
        rng = np.random.default_rng(seed)
        fr = [rng.integers(0, 256, MTU, dtype=np.uint8).tobytes() for _ in range(frames)]
        s = summarize(fr)
        for k in SCHEMES:
            res[k].append(s[k]["total_pct"])
    return {k: {"mean_pct": float(np.mean(v)), "min_pct": float(min(v)), "max_pct": float(max(v))} for k, v in res.items()}


def main():
    rng = np.random.default_rng(0)
    for _ in range(200):  # the automaton agrees with the bit-level reference
        f = rng.integers(0, 256, rng.integers(1, 300), dtype=np.uint8).tobytes()
        f = bytes(b | 0xF8 if rng.random() < 0.5 else b for b in f)
        assert hdlc_bits(f) == hdlc_stuffed_bits(f)
    t0 = time.time()
    data = corpus()
    results = {"sources": {}, "classes": {}}
    for cls, sources in data.items():
        allf = []
        for name, frames in sources.items():
            results["sources"][name] = {"class": cls, **summarize(frames)}
            allf += frames
        results["classes"][cls] = summarize(allf)
    results["worst_case"] = worst_cases()
    results["random_payloads"] = random_baseline()
    results["corpus"] = describe()
    results["env"] = {"python": platform.python_version(), "numpy": np.__version__, "seconds": round(time.time() - t0, 1)}
    with open("overhead.json", "w") as fh:
        json.dump(results, fh, indent=1)
    for name, r in results["sources"].items():
        print(f"{r['class']:11s} {name[:34]:34s} " + " ".join(f"{k}={r[k]['total_pct']:.3f}%" for k in SCHEMES))


if __name__ == "__main__":
    main()
