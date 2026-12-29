"""Tests merge.py on the two recorded rows, and counts what the note quotes.

    python3 check_merge.py      # writes merge-check.json; NumPy only, under a second
"""
import base64
import json
from functools import reduce
from pathlib import Path

import numpy as np

from merge import merge, part

HERE = Path(__file__).parent
ROWS = json.loads((HERE / "figure.json").read_text())
rng = np.random.default_rng(0)
out = {}


def load(r):
    v = np.frombuffer(base64.b64decode(r["v_f16_b64"]), "<f2").astype(float)
    return np.array(r["logits"]), v.reshape(r["keys"], r["dh"]), np.array(r["ref"])


for name, r in ROWS.items():
    s, v, ref = load(r)
    n = len(s)
    off = lambda o: float(np.linalg.norm(o - ref) / np.linalg.norm(ref))
    worst = off(part(s, v)[0])
    plain = {}
    # 1 to 16 pieces: cut at random places, or keys thrown into random pieces,
    # merged in a random order.
    for k in range(1, 17):
        for _ in range(25):
            cuts = np.sort(rng.choice(np.arange(1, n), k - 1, replace=False))
            runs = np.split(np.arange(n), cuts)
            piles = [p for p in np.array_split(rng.permutation(n), k)]
            for pieces in (runs, piles):
                states = [part(s[p], v[p]) for p in pieces]
                rng.shuffle(order := list(range(k)))
                worst = max(worst, off(reduce(merge, [states[i] for i in order])[0]))
    # Grouping doesn't matter either: (a b)(c d) against ((a b) c) d.
    a, b, c, d = [part(s[i::4], v[i::4]) for i in range(4)]
    worst = max(worst, off(merge(merge(a, b), merge(c, d))[0]))
    assert worst < 2e-14, worst
    for cuts in ([1], [128], [64, 128, 192], [32, 64, 96, 128, 160, 192, 224]):
        plain[",".join(map(str, cuts))] = off(np.mean([part(s[p], v[p])[0] for p in np.split(np.arange(n), cuts)], 0))
    plain["dealt 4"] = off(np.mean([part(s[i::4], v[i::4])[0] for i in range(4)], 0))
    one = [off((part(s[:c], v[:c])[0] + part(s[c:], v[c:])[0]) / 2) for c in range(1, n)]
    w = np.exp(s - s.max())
    out[name] = {
        "worst_merge_error": worst,
        "plain_mean_error": plain,
        "best_single_cut": [int(np.argmin(one)) + 1, min(one)],
        "worst_single_cut": [int(np.argmax(one)) + 1, max(one)],
        "largest_key_share": float(w.max() / w.sum()),
    }

# What the note works out by hand.
gb = 1e9
cfg = dict(vocab=128256, dim=4096, ffn=14336, layers=32, heads=32, kv_heads=8, head_dim=128)
read = cfg["layers"] * (2 * cfg["dim"] ** 2 + 2 * cfg["dim"] * cfg["kv_heads"] * cfg["head_dim"] + 3 * cfg["dim"] * cfg["ffn"] + 2 * cfg["dim"])
read += cfg["dim"] + cfg["vocab"] * cfg["dim"]  # final norm and output layer; the input table is only looked up
kv = cfg["layers"] * 2 * cfg["kv_heads"] * cfg["head_dim"] * 2
bytes_per_token = {}
for n in (1, 4, 8, 16, 32, 64, 128):
    w, shared, own = 2 * read / n, 8192 * kv, 1024 * kv
    bytes_per_token[n] = {"weights": w / gb, "shared": shared / gb, "own": own / gb, "total": (w + shared + own) / gb, "shared_read_once": (w + shared / n + own) / gb}
res = json.loads((HERE / "results.json").read_text())
r = res["rescale_all_rows"]
out["arithmetic"] = {
    "h100_flop_per_byte": 989 / 3.35,
    "mla_flop": 128 * (2 * 576 + 2 * 512), "mla_bytes": 576 * 2,
    "mla_flop_per_byte": 128 * (2 * 576 + 2 * 512) / 1152, "mla_flop_per_byte_8_gpus": 16 * (2 * 576 + 2 * 512) / 1152,
    "h100_flop_per_byte_at_55_percent": 0.55 * 989 / 3.35,
    "matmul_share_if_in_turn": 1 / (1 + (1 / 3.9) / (4 * 128 / 989)),
    "exp_over_matmul_time_h100_d128": (1 / 3.9) / (4 * 128 / 989),
    "llama3_8b_weight_gb_read_per_step": 2 * read / gb, "llama3_8b_kv_bytes_per_token": kv,
    "gb_read_per_generated_token": bytes_per_token,
    "t5_tiles_that_raise_max": r["max_rises"] / r["block_steps"],
    "t5_tiles_that_raise_it_256x": r["rises_over_tau"] / r["block_steps"],
    "t5_rescales_skipped": 1 - r["rises_over_tau"] / r["max_rises"],
}
# What a 16-bit total costs. Weights and values are rounded to the format, each
# piece's output too, and the logarithm of its total either is or isn't. Random
# cuts of the row in the figure; median error of 200 tries.
def bf16(x):
    b = np.ascontiguousarray(x, dtype=np.float32).view(np.uint32)
    return ((b + 0x7FFF + ((b >> 16) & 1)) & 0xFFFF0000).astype(np.uint32).view(np.float32)


def fp16(x):
    return np.asarray(x, np.float16).astype(np.float32)


s, v, ref = load(ROWS["typical"])
s, v = s.astype(np.float32), v.astype(np.float32)
rounded = {}
for name, cast in (("fp16", fp16), ("bf16", bf16)):
    for total in ("32-bit total", "16-bit total"):
        for k in (1, 4, 16):
            errors = []
            for _ in range(200):
                cuts = np.sort(rng.choice(np.arange(1, len(s)), k - 1, replace=False))
                outs, logs = [], []
                for p in np.split(np.arange(len(s)), cuts):
                    w = np.exp(s[p] - s[p].max())
                    outs.append(cast(cast(w) @ cast(v[p]) / w.sum()))
                    logs.append(s[p].max() + np.log(w.sum()))
                logs = np.array(logs, np.float32)
                if total == "16-bit total":
                    logs = cast(logs)
                share = np.exp(logs - logs.max())
                o = share @ np.array(outs) / share.sum()
                errors.append(np.linalg.norm(o - ref) / np.linalg.norm(ref))
            rounded[f"{name}, {total}, {k} pieces"] = float(np.median(errors))
out["rounded_totals"] = rounded
(HERE / "merge-check.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
