"""Chen et al. (2016) segment checkpointing on a 16-layer Llama-style model in
BF16: the layers are split into k segments of L/k layers, each segment's
input is kept, and a segment is recomputed whole during the backward pass.
Records the peak of activation memory (forward-created, recomputed and
backward temporaries) over one forward and backward. Writes segments.json.
"""
import json

import torch
import torch.nn.functional as F
from torch.utils.checkpoint import checkpoint

import memtrack
import model as M

CFG = dict(V=256, h=256, a=4, g=1, f=896, L=16)
B, S = 4, 512


def forward(m, ids, tgt, k):
    b, s = ids.shape
    cos, sin = M.rope_tables(s, m.h // m.a, torch.bfloat16)
    x = m.embed(ids)
    L = len(m.blocks)
    if k == 0:
        for blk in m.blocks:
            x = blk(x, cos, sin)
    else:
        n = L // k
        for j in range(k):
            seg = m.blocks[j * n:(j + 1) * n]

            def run(x, cos, sin, seg=seg):
                for blk in seg:
                    x = blk(x, cos, sin)
                return x

            x = checkpoint(run, x, cos, sin, use_reentrant=False)
    x = m.norm(x)
    logits = m.head(x)
    return F.cross_entropy(logits.float().view(-1, logits.shape[-1]), tgt.view(-1))


def measure(k):
    torch.manual_seed(0)
    m = M.LlamaModel(**CFG).to(torch.bfloat16)
    x = torch.randint(0, CFG["V"], (B, S + 1))
    ids, tgt = x[:, :-1].clone(), x[:, 1:].clone()
    opt = torch.optim.SGD(m.parameters(), lr=0.0)
    tl = memtrack.Timeline(m, opt)
    tl.install(m.blocks)
    with tl:
        tl.phase = "forward"
        loss = forward(m, ids, tgt, k)
        tl.phase = "backward"
        loss.backward()
    act = [x[5]["act"] + x[5]["recomp"] + x[5]["temp"] for x in tl.samples]
    return max(act), loss.item()


def main():
    h, a, g, f, L = CFG["h"], CFG["a"], CFG["g"], CFG["f"], CFG["L"]
    sbh, sb = S * B * h, S * B
    alpha = 12 * sbh + 4 * sbh * g // a + 8 * sb * f + 4 * a * sb + 8 * sb   # one layer's saved tensors
    beta = 2 * sbh                                                          # one segment input
    out = dict(config=dict(CFG, b=B, s=S), alpha=alpha, beta=beta, rows=[])
    for k in [0, 1, 2, 4, 8, 16]:
        peak, loss = measure(k)
        model_bytes = L * alpha if k == 0 else k * beta + (L // k) * alpha
        out["rows"].append(dict(k=k, peak=peak, model=model_bytes, loss=loss))
        print(f"k={k:2d} peak activation bytes {peak/2**20:8.2f} MiB   k*beta + (L/k)*alpha = {model_bytes/2**20:8.2f} MiB   loss {loss:.6f}")
    json.dump(out, open("segments.json", "w"), indent=1)


if __name__ == "__main__":
    main()
