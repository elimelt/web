"""What each way of cutting a model sends, and how long a GPU waits for it.

  python3 content/ml/training-systems/parallelism/cuts.py

Prints the numbers of the note and writes cuts-fixtures.json, which the
figures' TypeScript model is tested against. Nothing here is measured. The
waits come from stepping through one training step layer by layer (or stage
by stage), not from the closed forms the figures use.

Assumptions: parameter counts of Llama 3 (Table 3 of its paper), 16-bit
weights, gradients and activations, 6 FLOPs per parameter and token (2 of
them forward), attention scores not counted, an H100 at 0.55 of its 989
TFLOP/s, 450 GB/s of NVLink or 50 GB/s of network per GPU and direction. The
fixed delay of a message is left out. A pipeline gets 8,192 tokens per
microbatch and its messages take no time.
"""

import json
import pathlib

F = 0.55 * 989e12  # FLOP/s of one GPU
NVLINK, NETWORK = 450e9, 50e9  # bytes/s, one direction
MICROBATCH = 8192

# layers, hidden size, MLP width, heads, key/value heads, vocabulary
MODELS = {
    "8b": (32, 4096, 14336, 32, 8, 128000),
    "70b": (80, 8192, 28672, 64, 8, 128000),
    "405b": (126, 16384, 53248, 128, 8, 128000),
}


def params(name):
    layers, h, ffn, heads, kv, vocab = MODELS[name]
    attention = h * h * 2 + 2 * h * (h // heads) * kv
    return layers * (attention + 3 * h * ffn + 2 * h) + 2 * vocab * h + h


def sent(name, tokens, t=8):
    """Bytes one GPU sends in a step."""
    layers, h = MODELS[name][:2]
    psi = params(name)
    all_reduce = 2 * (t - 1) / t * tokens * h * 2
    return {
        "data": 2 * psi * 2,
        "zero3": 3 * psi * 2,
        "tensor": 4 * layers * all_reduce,
        "sequence": 4 * layers * all_reduce * 10 / 8,
        "pipeline": 2 * tokens * h * 2,
    }


def wait_data(name, tokens, link):
    """Backward pass and gradient messages side by side, layer by layer."""
    layers, psi = MODELS[name][0], params(name)
    compute = 2 * psi * tokens / F
    wire = 0.0
    for _ in range(layers):
        compute += 4 * psi / layers * tokens / F
        wire = max(wire, compute) + 2 * psi / layers * 2 / link
    return wire - compute, compute


def wait_tensor(name, tokens, link, t=8):
    """Every message stops the GPU until it is done."""
    layers, psi = MODELS[name][0], params(name)
    one = sent(name, tokens, t)["tensor"] / (4 * layers) / link
    waiting = compute = 0.0
    for work in (2, 4):  # forward, backward
        for _ in range(layers):
            compute += work * psi / layers / t * tokens / F
            waiting += one + one
    return waiting, compute


def wait_pipeline(name, tokens, p=8):
    """GPipe order: a stage starts when it is free and its input is there."""
    m = max(1, tokens // MICROBATCH)
    size = tokens / m
    psi = params(name)
    tf, tb = 2 * psi / p * size / F, 4 * psi / p * size / F
    free = [0.0] * p
    for work, stages in ((tf, range(p)), (tb, range(p - 1, -1, -1))):
        for _ in range(m):
            ready = 0.0
            for i in stages:
                ready = free[i] = max(free[i], ready) + work
    return max(free) - m * (tf + tb), m * (tf + tb)


share = lambda w: w[0] / (w[0] + w[1])
STOPS = [2**k for k in range(10, 21)]


def main():
    out = {"params": {k: params(k) for k in MODELS}, "rows": []}
    for name in MODELS:
        layers, h = MODELS[name][:2]
        print(f"{name}: {params(name) / 1e9:.2f}B parameters, tensor parallelism passes data parallelism at "
              f"{2 * params(name) / (8 * 7 / 8 * h * layers):,.0f} tokens")
        for tokens in STOPS:
            row = {
                "model": name, "tokens": tokens, "sent": sent(name, tokens),
                "waiting": {
                    "data": share(wait_data(name, tokens, NETWORK)),
                    "tensorFast": share(wait_tensor(name, tokens, NVLINK)),
                    "tensorSlow": share(wait_tensor(name, tokens, NETWORK)),
                    "pipeline": share(wait_pipeline(name, tokens)),
                },
            }
            out["rows"].append(row)
            if name == "70b":
                print(f"{tokens:>9,}", *(f"{k} {v / 1e9:.4g}" for k, v in row["sent"].items()), "| waits",
                      *(f"{k} {v:.1%}" for k, v in row["waiting"].items()))
    print("tokens that hide 16-bit gradients behind the backward pass:", round(F / NETWORK), round(F / NVLINK))
    psi, gb = params("70b"), 1e9
    print("70B state on 64 GPUs, GB:", [round(x * psi / gb, 1) for x in (16, 4 + 12 / 64, 2 + 14 / 64, 16 / 64)])
    layers, h = MODELS["70b"][:2]
    unit = 4096 * h * layers
    print("activations of 4,096 tokens, GB:", [round(u * unit / gb, 1) for u in (34, 10 + 24 / 8, 34 / 8, 2, 2 / 8)])
    print("pipeline message of 8,192 tokens:", 2 * 8192 * h / NETWORK * 1e3, "ms")
    (pathlib.Path(__file__).parent / "cuts-fixtures.json").write_text(json.dumps(out) + "\n")


if __name__ == "__main__":
    main()
