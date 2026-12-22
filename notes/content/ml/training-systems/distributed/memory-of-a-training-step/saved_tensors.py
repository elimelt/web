"""Every tensor autograd saves in one GPT block and one Llama-style block,
attributed to the operation that saved it and compared with a per-operation
formula. Writes saved-tensors.json.

Shapes: b = 2, s = 512, h = 512, a = 8 heads (d = 64); the Llama block has
g = 2 key/value heads and f = 1792 = 3.5h, the ratios of Llama 3 8B
(g/a = 1/4, f/h = 3.5). BF16 parameters and activations unless "autocast".
"""
import json

import torch

import model as M
import savedrec as R

b, s, h, a = 2, 512, 512, 8
g, f = 2, 1792
d = h // a
sbh, sb, as2b = s * b * h, s * b, a * s * s * b


def gpt_formula(attn, p):
    """Bytes per operation, following Korthikanti et al. (2022), Section 4.1,
    plus the LayerNorm statistics they omit (mean and rstd, BF16 on CPU)."""
    drop = p > 0
    rows = {
        "layernorm 1": 2 * sbh + 2 * 2 * sb,
        "QKV projection": 2 * sbh,
    }
    if attn == "eager":
        rows.update({
            "QK^T": 4 * sbh,                      # Q and K (copies made by matmul's reshape)
            "softmax": 2 * as2b,
            "attention dropout": as2b if drop else 0,
            "attention over V": (2 * as2b if drop else 0) + 2 * sbh,  # dropped probabilities, V
            "output projection": 2 * sbh,         # the transposed attention output, copied
        })
    elif attn == "sdpa":
        rows.update({
            "SDPA": 6 * sbh + 2 * sbh + 4 * a * sb,  # Q,K,V (views of the QKV output), O, logsumexp
            "output projection": 0,                  # O is already laid out as (b, s, h)
        })
    else:
        # SDPA's math fallback (taken on CPU when dropout_p > 0) upcasts BF16
        # to FP32: FP32 Q, K, V and three FP32 (b, a, s, s) tensors (softmax
        # output, scaled dropout mask, dropped probabilities).
        rows.update({
            "SDPA": 3 * 4 * sbh + 3 * 4 * as2b,
            "output projection": 2 * sbh,
        })
        drop = False
    rows.update({
        "attention residual dropout": sbh if drop else 0,
        "layernorm 2": 2 * sbh + 2 * 2 * sb,
        "MLP up (fc1)": 2 * sbh,
        "GeLU": 8 * sbh,
        "MLP down (fc2)": 8 * sbh,
        "MLP residual dropout": sbh if drop else 0,
    })
    return rows


def llama_formula(norm, gqa, autocast=False):
    act = 4 if autocast else 2       # residual stream bytes per element
    if norm == "fused":        # the input, in its own dtype (plus rstd below)
        norm_bytes = act * sbh
    elif norm == "hf":         # an FP32 copy of the input (pow) and the BF16 normalized tensor (weight multiply)
        norm_bytes = 4 * sbh + 2 * sbh
    else:                      # composite: an FP32 copy of the input and the FP32 normalized tensor
        norm_bytes = 4 * sbh + 4 * sbh
    kv = 2 * sbh * g // a
    rows = {
        "RMSNorm 1": norm_bytes + 4 * sb,
        "Q projection": 2 * sbh,
        "K projection": 2 * sbh if autocast else 0,   # autocast casts the input once per linear
        "V projection": 2 * sbh if autocast else 0,
        "RoPE": 2 * 2 * s * d,                        # cos and sin tables (shared by all layers)
        "SDPA": 2 * sbh + (2 * kv if gqa == "sdpa" else 4 * sbh) + 2 * sbh + 4 * a * sb,
        "RMSNorm 2": norm_bytes + 4 * sb,
        "gate projection": 2 * sbh,
        "up projection": 2 * sbh if autocast else 0,
        "SiLU": 2 * sb * f,
        "SiLU * up": 4 * sb * f,
        "down projection": 2 * sb * f,
    }
    return rows


def measure(blk, x, *args, autocast=False):
    with R.SavedRecorder(blk) as r:
        if autocast:
            with torch.autocast("cpu", torch.bfloat16):
                blk(x, *args)
        else:
            blk(x, *args)
    return r


def main():
    torch.manual_seed(0)
    out = {"shape": dict(b=b, s=s, h=h, a=a, g=g, f=f), "variants": {}}
    mask = torch.ones(s, s, dtype=torch.bool).tril()
    cases = [
        ("GPT, eager attention, dropout 0.1", "gpt", dict(attn="eager", p=0.1)),
        ("GPT, eager attention, no dropout", "gpt", dict(attn="eager", p=0.0)),
        ("GPT, SDPA (flash), no dropout", "gpt", dict(attn="sdpa", p=0.0)),
        ("GPT, SDPA with attention dropout (math fallback)", "gpt", dict(attn="sdpa-dropout", p=0.1)),
        ("Llama, fused RMSNorm, SDPA GQA", "llama", dict(norm="fused", gqa="sdpa")),
        ("Llama, fused RMSNorm, repeat_kv", "llama", dict(norm="fused", gqa="repeat")),
        ("Llama, transformers' LlamaRMSNorm", "llama", dict(norm="hf", gqa="sdpa")),
        ("Llama, torch.rms_norm composite", "llama", dict(norm="composite", gqa="sdpa")),
        ("Llama, autocast, FP32 parameters", "llama-ac", dict(norm="fused", gqa="sdpa")),
    ]
    for name, kind, kw in cases:
        if kind == "gpt":
            blk = M.GPTBlock(h, a, **kw).to(torch.bfloat16)
            x = torch.randn(b, s, h, dtype=torch.bfloat16, requires_grad=True)
            r = measure(blk, x, mask)
            form = gpt_formula(kw["attn"], kw["p"])
            kort = 34 * sbh + 5 * as2b if kw["attn"] == "eager" and kw["p"] > 0 else None
        else:
            ac = kind == "llama-ac"
            blk = M.LlamaBlock(h, a, g, f, **kw)
            if not ac:
                blk = blk.to(torch.bfloat16)
            cos, sin = M.rope_tables(s, d, torch.bfloat16)
            x = torch.randn(b, s, h, dtype=torch.float32 if ac else torch.bfloat16, requires_grad=True)
            r = measure(blk, x, cos, sin, autocast=ac)
            form = llama_formula(kw["norm"], kw["gqa"], ac)
            kort = None
        meas = r.by_label("activation")
        buffers = r.total("buffer") + (mask.untyped_storage().nbytes() if "causal mask" in meas else 0)
        meas.pop("causal mask", None)  # the (s, s) causal mask: one tensor shared by every layer
        labels = list(dict.fromkeys(list(form) + list(meas)))
        rows = [dict(op=l, measured=meas.get(l, 0), formula=form.get(l, 0)) for l in labels if meas.get(l, 0) or form.get(l, 0)]
        tot_m, tot_f = sum(x["measured"] for x in rows), sum(x["formula"] for x in rows)
        out["variants"][name] = dict(rows=rows, measured=tot_m, formula=tot_f, measured_over_sbh=tot_m / sbh,
                                     korthikanti=kort, weight_copies=r.total("weight copy"),
                                     shared_constants=buffers, detail=r.rows())
        flag = "OK" if tot_m == tot_f else "MISMATCH"
        print(f"{name:42s} measured {tot_m/sbh:7.3f} sbh  formula {tot_f/sbh:7.3f} sbh  {flag}"
              + (f"  Korthikanti 34sbh+5as^2b = {kort/sbh:.3f} sbh" if kort else "")
              + (f"  weight copies {r.total('weight copy')} B" if r.total('weight copy') else ""))
        for x in rows:
            if x["measured"] != x["formula"]:
                print("    ", x)
    json.dump(out, open("saved-tensors.json", "w"), indent=1)


if __name__ == "__main__":
    main()
