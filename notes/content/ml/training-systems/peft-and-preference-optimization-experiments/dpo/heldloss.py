"""The loss over whole sets of pairs, trained on and held out. run.py records only the loss of each batch of 16.

  python3 heldloss.py > heldloss.txt

Trains again as run.py does at beta 0.1, with its seeds, and checks that the margins agree with the recorded runs.
"""
import json, os, sys
import torch

here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, "run.py")).read()
sys.argv = ["run.py", "0", "/dev/null"]
exec(src[:src.index("res = dict(")])  # the same openings, pairs and sampling as run.py

BETA, AT, SEEDS = 0.1, (0, 10, 20, 40, 80, 100, 120), 4
table = {s: [] for s in AT}
for seed in range(SEEDS):
    rec = json.load(open(os.path.join(here, f"results/seed{seed}.json")))["arms"]["0.1"]["checks"]
    torch.manual_seed(seed)
    gen = torch.Generator().manual_seed(1000 + seed)
    m = Stories(RANK)
    sets = [make_pairs(m, p, gen) for p in openings]
    with torch.no_grad():
        start = [[m.log_prob(r) for r in pair] for pair in sets]
    opt = torch.optim.Adam((p for p in m.parameters() if p.requires_grad), LR)
    for step in range(max(AT) + 1):
        if step in AT:
            row = []
            for name, pair, s in zip(("train", "held"), sets, start):
                with torch.no_grad():
                    d = [m.log_prob(r) - z for r, z in zip(pair, s)]
                assert max(abs(x.mean().item() - y) for x, y in zip(d, rec[str(step)][name])) < 0.02
                margin = d[0] - d[1]
                row += [-logsigmoid(BETA * margin).mean().item(), 100 * (margin > 0).float().mean().item()]
            table[step].append(row)
        i = torch.randperm(len(sets[0][0][0]), generator=gen)[:BATCH]
        opt.zero_grad()
        dpo_loss(m.log_prob, take(sets[0][0], i), take(sets[0][1], i), BETA).backward()
        opt.step()

print(f"beta {BETA}, {SEEDS} seeds. Mean [lowest, highest]. right: % of pairs whose preferred answer gained more than the rejected one.")
print(" step" + "".join(h.rjust(23) for h in ("loss, trained on", "right, trained on", "loss, held out", "right, held out")))
for s, rows in table.items():
    print(f"{s:5}" + "".join(f"{sum(c) / len(c):.{n}f} [{min(c):.{n}f}, {max(c):.{n}f}]".rjust(23) for c, n in zip(zip(*rows), (3, 1, 3, 1))))
