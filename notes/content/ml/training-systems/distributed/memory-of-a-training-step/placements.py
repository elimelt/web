"""Peak activation memory of the 16-layer model of segments.py for uneven
checkpoint placements. Counts only, no timing. Writes placements.json.

    OMP_NUM_THREADS=1 python3 placements.py

A placement is a list of run lengths that add up to 16 layers. Every run but
the last keeps only its input and is recomputed as a whole during the backward
pass. The last run, which may be empty, stores its activations as usual, as
torch.utils.checkpoint.checkpoint_sequential does with its last segment.
"""
import json
import random

import torch
import torch.nn.functional as F
from torch.utils.checkpoint import checkpoint

import memtrack
import model as M
from segments import B, CFG, S

L = CFG["L"]


def predicted(runs, alpha, beta):
    """Bytes held at the fullest moment, by the rule in the note."""
    *redo, last = runs
    rebuilt = [(j + 1) * beta + n * alpha for j, n in enumerate(redo)]
    return max([len(redo) * beta + last * alpha] + rebuilt)


def forward(m, ids, tgt, runs):
    # A function of its own: a local variable that still held the logits
    # during the backward pass would add to the peak.
    cos, sin = M.rope_tables(S, m.h // m.a, torch.bfloat16)
    x = m.embed(ids)
    at = 0
    for i, n in enumerate(runs):
        def run(x, cos, sin, part=m.blocks[at:at + n]):
            for blk in part:
                x = blk(x, cos, sin)
            return x
        last = i == len(runs) - 1
        x = run(x, cos, sin) if last else checkpoint(run, x, cos, sin, use_reentrant=False)
        at += n
    logits = m.head(m.norm(x))
    return F.cross_entropy(logits.float().view(-1, logits.shape[-1]), tgt.view(-1))


def measure(runs):
    torch.manual_seed(0)
    m = M.LlamaModel(**CFG).to(torch.bfloat16)
    x = torch.randint(0, CFG["V"], (B, S + 1))
    ids, tgt = x[:, :-1].clone(), x[:, 1:].clone()
    tl = memtrack.Timeline(m, torch.optim.SGD(m.parameters(), lr=0.0))
    tl.install(m.blocks)
    with tl:
        tl.phase = "forward"
        loss = forward(m, ids, tgt, runs)
        tl.phase = "backward"
        loss.backward()
    return max(x[5]["act"] + x[5]["recomp"] + x[5]["temp"] for x in tl.samples), loss.item()


def main():
    seg = json.load(open("segments.json"))
    alpha, beta = seg["alpha"], seg["beta"]
    cases = [[16], [4, 4, 4, 4, 0], [4, 3, 3, 3, 3], [3, 3, 3, 3, 4], [3, 3, 3, 4, 3], [4, 4, 4, 4], [1] * 16 + [0], [1] * 16]
    rng = random.Random(0)
    while len(cases) < 40:
        cuts = sorted(rng.sample(range(1, L + 1), 4))
        runs = [b - a for a, b in zip([0] + cuts, cuts + [L])]
        if runs not in cases:
            cases.append(runs)
    rows = []
    for runs in cases:
        peak, loss = measure(runs)
        rows.append(dict(runs=runs, peak=peak, rule=predicted(runs, alpha, beta), loss=loss))
        print(f"{str(runs):52s} measured {peak / 2**20:7.2f} MiB  rule {rows[-1]['rule'] / 2**20:7.2f}  difference {(peak - rows[-1]['rule']) / 2**20:5.2f}", flush=True)
    assert len({r["loss"] for r in rows}) == 1, "the loss depends on the placement"
    json.dump(dict(torch=torch.__version__, alpha=alpha, beta=beta, rows=rows), open("placements.json", "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
