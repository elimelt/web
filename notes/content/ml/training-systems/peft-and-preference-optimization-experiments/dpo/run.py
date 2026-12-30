"""Train stories260K to prefer happy endings, with DPO on a LoRA adapter, and watch both answers of each pair.

  python3 run.py SEED OUT.json [--steps 120] [--arms 0.1,1,0.1+floor]

A story opening is a name and an event. The model itself writes 32 continuations of 48 tokens for each. A continuation
is good if it contains "happy" or "smil", else bad; up to 3 good and 3 bad ones per opening become pairs. Openings with
8 names and 12 events train, and 4 other names with 12 other events are held out. Pairs are fixed before training.

At each checkpoint, over all held-out pairs and all training pairs: mean change in log-probability (nats, whole
answer) of the good and of the bad answer since step 0. And from 768 fresh samples on held-out openings: the share with
a happy ending, and their mean log-probability per token under the starting model, which falls as the model drifts.

"0.1+floor" also subtracts FLOOR * max(0, start - now) of the good answer from the margin, a penalty of the kind that
Pal et al. (arXiv 2402.13228) add: the margin no longer grows if it is bought by making the good answer less likely.
"""
import argparse, json, time
import torch
from torch.nn.functional import logsigmoid
from adapter import Adapted, dpo_loss
from story_model import Stories

NAMES = ["Lily", "Tom", "Sue", "Ben", "Mia", "Tim", "Anna", "Max"], ["Sam", "Lucy", "Jack", "Sara"]
EVENTS = (["went to the park", "found a ball", "saw a big dog", "lost a toy", "wanted a cake", "was in the garden", "had a red car", "heard a noise", "met a bird", "was sad", "played with a friend", "found a box"],
          ["went to the beach", "saw a cat", "broke a cup", "wanted to help", "was in the kitchen", "made a big tower", "lost a hat", "had a new book", "was scared", "ran in the rain", "found a flower", "saw a frog"])
ANSWER, RANK, LR, BATCH, FLOOR = 48, 4, 3e-3, 16, 5.0
CHECK = [0, 1, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 60, 80, 100, 120]

ap = argparse.ArgumentParser()
ap.add_argument("seed", type=int)
ap.add_argument("out")
ap.add_argument("--steps", type=int, default=120)
ap.add_argument("--arms", default="0.1,1,0.1+floor")
args = ap.parse_args()
torch.set_num_threads(1)
clock = time.process_time()

happy = lambda s: "happy" in s or "smil" in s
openings = [[f"One day, {n} {e}." for n in NAMES[i] for e in EVENTS[i]] for i in (0, 1)]


def write(m, prompts, n, gen):
    """[(opening index, tokens, where the answer starts)], n per opening."""
    ids, out = [m.encode(p) for p in prompts], []
    for size in sorted({len(x) for x in ids}):
        which = [i for i, x in enumerate(ids) if len(x) == size]
        t = m.sample([ids[i] for i in which], n, ANSWER, gen)
        out += [(which[j // n], row, size) for j, row in enumerate(t)]
    return out


def pad(rows):
    n = max(len(t) for _, t, _ in rows)
    t = torch.stack([torch.cat([t, torch.zeros(n - len(t), dtype=t.dtype)]) for _, t, _ in rows])
    return t, torch.tensor([a for _, _, a in rows]), torch.tensor([len(t) for _, t, _ in rows])


def make_pairs(m, prompts, gen):
    good, bad = [], []
    text, by = lambda r: m.decode(r[1][r[2]:].tolist()), {}
    for r in write(m, prompts, 32, gen):
        by.setdefault(r[0], ([], []))[0 if happy(text(r)) else 1].append(r)
    for g, b in by.values():
        k = min(3, len(g), len(b))
        good, bad = good + g[:k], bad + b[:k]
    return pad(good), pad(bad)


take = lambda rows, i: tuple(x[i] for x in rows)
start_model = Stories(RANK)


def look(m, sets, start, gen):
    with torch.no_grad():
        d = [[(m.log_prob(r) - s).mean().item() for r, s in zip(pair, st)] for pair, st in zip(sets, start)]
        wins = [((m.log_prob(p[0]) - s[0]) > (m.log_prob(p[1]) - s[1])).float().mean().item() for p, s in zip(sets, start)]
        new = write(m, openings[1], 16, gen)
        share = sum(happy(m.decode(t[a:].tolist())) for _, t, a in new) / len(new)
        Adapted.on = False
        fit = start_model.log_prob(pad(new)).mean().item() / ANSWER
        Adapted.on = True
    return dict(train=d[0], held=d[1], wins=wins, happy=share, fit=fit)


res = dict(seed=args.seed, arms={}, rank=RANK, lr=LR, batch=BATCH, floor=FLOOR)
for arm in args.arms.split(","):
    beta, floor = float(arm.split("+")[0]), FLOOR if "+" in arm else 0
    torch.manual_seed(args.seed)
    gen = torch.Generator().manual_seed(1000 + args.seed)
    m = Stories(RANK)
    sets = [make_pairs(m, p, gen) for p in openings]
    with torch.no_grad():
        start = [[m.log_prob(r) for r in pair] for pair in sets]
    opt = torch.optim.Adam((p for p in m.parameters() if p.requires_grad), LR)
    log, losses = {}, []
    for step in range(args.steps + 1):
        if step in CHECK:
            log[step] = look(m, sets, start, torch.Generator().manual_seed(7 * args.seed + 1))
        if step in (0, 15, 120):
            t = m.sample(m.encode("One day, Jack lost a hat."), 3, ANSWER, torch.Generator().manual_seed(args.seed))
            log[step]["text"] = [m.decode(r.tolist()) for r in t]
        i = torch.randperm(len(sets[0][0][0]), generator=gen)[:BATCH]
        good, bad = take(sets[0][0], i), take(sets[0][1], i)
        if floor:
            a, b = m.log_prob(good) - start[0][0][i], m.log_prob(bad) - start[0][1][i]
            loss = -logsigmoid(beta * (a - b - floor * (-a).clamp(min=0))).mean()
        else:
            loss = dpo_loss(m.log_prob, good, bad, beta)
        opt.zero_grad()
        loss.backward()
        opt.step()
        losses.append(round(loss.item(), 5))
    res["pairs"] = [len(s[0][0]) for s in sets]
    res["arms"][arm] = dict(checks=log, loss=losses)
    for s, c in log.items():
        print(arm, s, f"loss {losses[s]:.3f} train {c['train'][0]:.1f} {c['train'][1]:.1f} held {c['held'][0]:.1f} {c['held'][1]:.1f} wins {c['wins'][1]:.2f} happy {c['happy']:.3f} fit {c['fit']:.2f}", flush=True)
res["cpu_minutes"] = round((time.process_time() - clock) / 60, 2)
print(res["pairs"], res["cpu_minutes"], "CPU minutes")
json.dump(res, open(args.out, "w"), indent=0)
