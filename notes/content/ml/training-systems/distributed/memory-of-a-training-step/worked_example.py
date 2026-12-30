"""Per-GPU memory of Llama 3 8B training, from the formulas derived and
checked in saved_tensors.py and timeline.py (no measurement). Prints the
table used in the note and returns it for results.json.

Model: Llama 3 8B (Grattafiori et al. 2024, Table 3): L = 32, h = 4096,
f = 14336, a = 32, g = 8, untied embedding and output layer, vocabulary
128,256 (128,000 base tokens plus 256 reserved special tokens in
meta-llama/llama3's tokenizer.py). Precision as Megatron-LM with --bf16:
BF16 parameters and activations, FP32 main gradients, FP32 master weights
and Adam moments (18 bytes per parameter). FlashAttention, fused RMSNorm,
grouped-query attention inside the attention kernel, no dropout, b = 1.
"""
L, h, f, a, g, V = 32, 4096, 14336, 32, 8, 128256
GB = 1e9


def params():
    d = h // a
    per_layer = h * a * d + 2 * h * g * d + a * d * h + 3 * h * f + 2 * h
    return per_layer, L * per_layer + 2 * V * h + h


def layer_act(s, b=1, mode="none"):
    sbh, sb = s * b * h, s * b
    if mode == "none":
        return sbh * (12 + 4 * g / a) + 8 * sb * f + 4 * a * sb + 8 * sb
    if mode == "selective":   # save every matmul output and the attention output
        return sbh * (2 + 2 + 4 * g / a + 2 + 2 + 2) + 4 * sb * f + 4 * a * sb
    return 2 * sbh            # full: the layer's input


def head(s, b=1):
    sbh, sb = s * b * h, s * b
    saved = 2 * sbh + 4 * sb + 2 * sbh + 4 * sb * V   # final norm input, rstd, output layer input, FP32 log-softmax
    transient = 8 * sb * V                             # two FP32 (s, b, V) gradients at the start of backward
    return saved, transient


def main():
    P_l, P = params()
    out = dict(params=P, params_per_layer=P_l, rows=[])
    print(f"parameters {P:,} ({P_l:,} per layer)")
    states = {
        "replicated (18 B/param)": 18 * P,
        "distributed optimizer, d = 8 (6 + 12/8 B/param)": (6 + 12 / 8) * P,
        "FSDP full shard, d = 8 (18/8 B/param)": 18 * P / 8,
    }
    for name, v in states.items():
        print(f"  model state {name}: {v/GB:.1f} GB")
    out["states_GB"] = {k: v / GB for k, v in states.items()}
    for s in (4096, 8192):
        saved_head, trans_head = head(s)
        for mode in ("none", "selective", "full"):
            acts = L * layer_act(s, mode=mode)
            # The start of the backward pass holds the head's FP32 gradients; later,
            # recomputing one layer adds what that layer did not keep.
            recompute = layer_act(s) - layer_act(s, mode=mode)
            peak_act = acts + saved_head + max(trans_head, recompute)
            out["rows"].append(dict(s=s, mode=mode, layer_GB=layer_act(s, mode=mode) / GB, blocks_GB=acts / GB,
                                    head_saved_GB=saved_head / GB, head_transient_GB=trans_head / GB, act_peak_GB=peak_act / GB))
            print(f"s={s} {mode:9s} per layer {layer_act(s, mode=mode)/GB:6.3f} GB, blocks {acts/GB:6.2f} GB, "
                  f"head saved {saved_head/GB:5.2f} + transient {trans_head/GB:5.2f} GB, activation peak {peak_act/GB:6.2f} GB")
    alpha = layer_act(8192) / (8192 * h)
    out["alpha_bytes_per_sbh"] = alpha
    for gamma, name in ((4, "FP32 main gradients"), (2, "BF16 gradients")):
        sbstar = gamma * P_l / (alpha * h)
        out[f"crossover_tokens_{gamma}"] = sbstar
        # Not where the peak moves: see crossover.py.
        print(f"the backward pass shrinks memory layer by layer from s*b = {sbstar:,.0f} tokens with {name} (alpha = {alpha:.2f} bytes per sbh)")
    return out


if __name__ == "__main__":
    main()
