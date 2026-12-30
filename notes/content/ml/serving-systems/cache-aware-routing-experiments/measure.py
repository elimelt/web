"""Every number the note prints. Writes results.json. About a minute."""
import json
import os

import numpy as np

from routing import BLOCK, Server
from replay import HERE, HOME, PRICE, RULES, faster, load_of, pooled, run, trace

NAMES = ("mooncake-conversation", "mooncake-toolagent")
short = lambda r: dict(reuse=round(r["reuse"], 4), mean_wait=round(r["mean"], 3), median_wait=round(r["p50"], 3), p99_wait=round(r["p99"], 2),
                       busiest_over_mean=round(r["busiest"], 3), different_blocks_kept=r["kept"], copies_per_block=round(r["copies"], 3),
                       hours_of_reading=[round(x / 5000 / 3600, 3) for x in r["work"]], prompts=r["sent"].tolist())


def per_minute(tr, r, n=8):
    """Busiest server over the mean, by the minute, weighted by work."""
    k = (tr["t"] // 60).astype(int)
    m = np.zeros((k.max() + 1, n))
    np.add.at(m, (k, r["where"]), tr["inp"] - r["hit"])
    return round(float(np.average(m.max(1) / m.mean(1), weights=m.sum(1))), 3)


def held_somewhere(tr, turns=8):
    """Taking turns: the share of tokens that the best server for each prompt holds as it arrives."""
    servers, found = [Server() for _ in range(turns)], 0
    names, start = tr["blocks"].tolist(), tr["start"].tolist()
    for i, tokens in enumerate(tr["inp"].astype(int).tolist()):
        prompt = names[start[i]:start[i + 1]]
        found += max(min(s.matched(prompt), (tokens - 1) // BLOCK) for s in servers) * BLOCK
        servers[i % turns].read(prompt, tokens, tr["t"][i])
    return round(float(found / tr["inp"].sum()), 4)


out = {}
for name in NAMES:
    tr = trace(name)
    b, s = tr["blocks"], tr["start"]
    e = out[name] = dict(prompts=len(tr["inp"]), tokens=int(tr["inp"].sum()), seconds=round(float(tr["t"][-1])), load=round(load_of(tr), 3))
    e["first blocks"] = np.sort(np.bincount(np.unique(b[s[:-1]], return_inverse=True)[1]))[::-1].tolist()
    e["prompts with one full block"] = int((np.diff(s) == 1).sum())
    second = np.array([b[min(s[i] + 2, s[i + 1]) - 1] for i in range(len(s) - 1)])
    ids, count = np.unique(second, return_counts=True)
    top = ids[count.argmax()]
    e["branches after 2 blocks"], e["largest branch, share of prompts"] = len(ids), round(count.max() / count.sum(), 4)
    # how long until the next prompt that goes on from this one
    seen, gaps = {}, []
    for i in range(len(s) - 1):
        d = 0
        while s[i] + d < s[i + 1] and b[s[i] + d] in seen:
            d += 1
        if d >= 2:
            gaps.append(tr["t"][i] - seen[b[s[i] + d - 1]])
        for x in b[s[i]:s[i + 1]]:
            seen[x] = tr["t"][i]
    e["seconds since the deepest match was last used (10, 50, 90%)"] = [round(float(x), 1) for x in np.percentile(gaps, [10, 50, 90])]
    e["pooled 40,000 blocks"] = round(pooled(tr)["reuse"], 4)
    e["pooled, unlimited"] = round(pooled(tr, 10**9)["reuse"], 4)
    e["unlimited cache per server"] = {k: round(run(tr, cap=10**9, **v)["reuse"], 4) for k, v in RULES.items()}
    e["in turn: held by some server on arrival"] = held_somewhere(tr)
    e["rules"] = {}
    for k, v in RULES.items():
        r = run(tr, **v)
        e["rules"][k] = dict(short(r), busiest_over_mean_by_minute=per_minute(tr, r))
        if k.startswith("home"):
            work = tr["inp"] - r["hit"]
            e["largest branch, share of work"] = round(float(work[second == top].sum() / work.sum()), 4)
    e["home after n blocks"] = {d: short(run(tr, rule=HOME, depth=d)) for d in (1, 2, 4, 8, 16, 32)}
    e["price"] = {p: short(run(tr, price=p)) for p in (0.003, 0.01, 0.03, 0.1, 0.3, 1.0, 3.0, 10.0, 30.0)}
    e["ten ways to spread arrivals"] = {k: dict(zip(("lowest", "mean", "highest"), (round(float(f(w)), 2) for f in (min, np.mean, max))))
                                        for k, v in RULES.items() for w in [[run(trace(name, i), **v)["mean"] for i in range(1, 11)]]}
    e["times as published, in steps of 3 s"] = {k: round(run(trace(name, None), **v)["mean"], 2) for k, v in RULES.items()}
    e["n servers, same total memory and speed: mean wait"] = {
        n: {k: round(run(tr, n=n, cap=40_000 // n, rate=40_000 / n, **v)["mean"], 2) for k, v in {**RULES, "match - 0.01 queue": dict(price=0.01)}.items()} for n in (2, 4, 8, 16, 32)}
    e["blocks per server: reuse, mean wait"] = {
        c: {k: (round(r["reuse"], 3), round(r["mean"], 2)) for k, v in RULES.items() for r in [run(tr, cap=c, **v)]} for c in (500, 1000, 2000, 5000, 10_000)}
    e["load: mean wait"] = {x: {k: round(run(faster(tr, x / load_of(tr)), **v)["mean"], 2) for k, v in RULES.items()} for x in (0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6)}
    spread = [trace(name, i) for i in range(1, 11)]
    e["load: mean wait over ten ways to spread arrivals, by price"] = {
        x: {k: round(float(np.mean([run(faster(q, x / load_of(q)), **v)["mean"] for q in spread])), 2)
            for k, v in {**{p: dict(price=p) for p in (0.01, 0.03, 0.1, 0.3, 1.0, 3.0)}, "home": RULES["home after 2 blocks"]}.items()} for x in (0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6)}
    e["seconds between reports: mean wait at a price of 0.3"] = {
        d: {"blocks held": round(run(tr, price=0.3, cache_every=d)["mean"], 2), "queue": round(run(tr, price=0.3, queue_every=d)["mean"], 2),
            "queue, plus own sends": round(run(tr, price=0.3, queue_every=d, add_own=True)["mean"], 2),
            "both late, plus own sends": round(run(tr, price=0.3, queue_every=d, cache_every=d, add_own=True)["mean"], 2)}
        for d in (0.0, 1.0, 10.0, 60.0)}
    # with nothing ever dropped: how long before a match its block was first read
    first, age = {}, []
    for i in range(len(s) - 1):
        for x in b[s[i]:s[i + 1]].tolist():
            if x in first:
                age.append(tr["t"][i] - first[x])
            else:
                first[x] = tr["t"][i]
    age = np.array(age)
    e["matched blocks first read more than 1, 10, 60 s before"] = [round(float((age > d).mean()), 3) for d in (1, 10, 60)]
    # the largest branch under the last rule
    r = run(tr, **RULES["match - 0.3 queue"])
    e["largest branch at a price of 0.3: prompts by server"] = np.bincount(r["where"][second == top], minlength=8).tolist()
json.dump(out, open(os.path.join(HERE, "results.json"), "w"), indent=1)
