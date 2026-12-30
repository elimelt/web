"""The token count at which the fullest moment moves from the optimizer's
update to the start of the backward pass, from sizes alone, checked against
the recordings in batches.json.    python3 crossover.py

The peak is P + O + max(A + H, G + U): weights and optimizer state, then what
the forward pass saved plus the loss head's temporaries, or the gradients plus
the update's temporaries. A + H grows by a fixed number of bytes per token.
"""
import json

import worked_example as W

MiB = 2**20


def small():
    d = json.load(open("batches.json"))
    c, P = d["config"], d["params"]
    h, a, g, f, L, V = (c[k] for k in "h a g f L V".split())
    # Per token: FP32 residual stream and BF16 casts under autocast (see
    # timeline.analytic_act), then the head's saved and temporary FP32 logits.
    layer = h * (22 + 4 * g / a) + 8 * f + 4 * a + 8
    token = L * layer + 16 + 6 * h + 4 + 4 * V + 8 * V
    copies = 2 * (P - V * h - (2 * L + 1) * h)
    rotary, scalars = 4 * d["seq"] * h // a, 8
    fixed = copies + rotary + scalars
    top = {(p["kind"], p["batch"]): p for p in d["peaks"]}
    out = {}
    for kind, update in (("loop", 2 * 4 * V * h), ("foreach", 4 * P)):
        out[kind] = (4 * P + update - fixed) / token
        print(f"small model, Adam {kind:8s} {out[kind]:7.0f} tokens")
        for r in d["batches"]:
            n, p = r["tokens"], top[kind, r["batch"]]
            want = "backward" if n > out[kind] else "optimizer"
            assert p["phase"] == want, (kind, n, p["phase"])
    for r in d["batches"]:
        n = r["tokens"]
        at = 12 * P + fixed + n * token
        # The recording is the larger of this and the end of the backward pass.
        assert at <= r["before"]["backward"] + 4096 and (n < 384 or abs(at - r["before"]["backward"]) < 4096), (n, at, r["before"])
    print(f"  each token adds {token / MiB:.4f} MiB, each sequence of {d['seq']} adds {token * d['seq'] / MiB:.2f} MiB")
    return out


def llama():
    P = W.params()[1]
    saved, temp = W.head(1)
    token = W.L * W.layer_act(1) + saved + temp
    n = 4 * P / token
    print(f"Llama 3 8B, FP32 gradients freed between steps, update in place: {n:.0f} tokens")
    return n


if __name__ == "__main__":
    small()
    llama()
