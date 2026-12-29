"""Why the preferred answer falls with the rejected one: does a step that lowers the rejected answer lower the preferred one too?

  python3 overlap.py > overlap.txt

Trains as run.py does (seed 0, beta 0.1). At a few steps, for each of 60 held-out pairs, takes the gradient of the
log-probability of either answer with respect to the adapter, and prints how often moving against the rejected
answer's gradient also lowers the preferred answer (their dot product is positive), and the mean cosine.
"""
import sys
import torch

src = open(__file__.replace("overlap.py", "run.py")).read()
sys.argv = ["run.py", "0", "/dev/null"]
exec(src[:src.index("res = dict(")])  # the same openings, pairs and sampling as run.py

torch.manual_seed(0)
gen = torch.Generator().manual_seed(1000)
m = Stories(RANK)
train, held = (make_pairs(m, p, gen) for p in openings)
par = [p for p in m.parameters() if p.requires_grad]
opt = torch.optim.Adam(par, LR)


def grad(rows, i):
    g = torch.autograd.grad(m.log_prob(take(rows, slice(i, i + 1))).sum(), par)
    return torch.cat([x.flatten() for x in g])


for step in range(41):
    if step in (0, 5, 10, 20, 40):
        c = []
        for i in range(60):
            a, b = grad(held[0], i), grad(held[1], i)
            c.append((a @ b / a.norm() / b.norm()).item())
        print(f"step {step:3}: positive in {sum(x > 0 for x in c)} of {len(c)} pairs, mean cosine {sum(c) / len(c):.2f}", flush=True)
    i = torch.randperm(len(train[0][0]), generator=gen)[:BATCH]
    opt.zero_grad()
    dpo_loss(m.log_prob, take(train[0], i), take(train[1], i), 0.1).backward()
    opt.step()
