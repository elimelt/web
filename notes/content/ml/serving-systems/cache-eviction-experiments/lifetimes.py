"""What two cache lifetimes would cost on the chat and API traces.

  python3 lifetimes.py

Prices are multiples of the price of one input token, from Anthropic's prompt
caching page (read 29 Dec 2026): writing costs 1.25 for five minutes and 2 for
an hour, reading 0.1, and a use starts the time again. Every full block of
every prompt is written; the API's minimum length and its limit on marked
places are left out. Only tokens in full blocks are priced as cached.
"""
import json, os
import numpy as np
from replay import HERE, Trace

READ, LIFETIMES = 0.1, {"5 min": (300, 1.25), "1 hour": (3600, 2.0)}


def main():
    out = {}
    for name in ("bailian-chat", "bailian-api"):
        t = Trace(name)
        now = t.t[t.req]
        # Seconds since each block's last use.
        order = np.lexsort((np.arange(len(t.b)), t.b))
        since = np.full(len(t.b), np.inf)
        same = t.b[order][1:] == t.b[order][:-1]
        since[order[1:][same]] = (now[order[1:]] - now[order[:-1]])[same]
        warm = t.warm[t.req]
        whole = t.tokens
        blocks = int(warm.sum()) * t.size
        res = out[name] = {}
        for label, (seconds, write) in LIFETIMES.items():
            read = float((since[warm] <= seconds).sum() * t.size)
            res[label] = dict(read=read / whole, cost=(whole - blocks + read * READ + (blocks - read) * write) / whole)
        # An hour costs 0.75 more per block stored and spares a second write (1.25 against a read) after a longer pause.
        stored = {k: blocks / whole - res[k]["read"] for k in LIFETIMES}
        res["second writes spared per block stored"] = (stored["5 min"] - stored["1 hour"]) / stored["1 hour"]
        res["needed to break even"] = (2.0 - 1.25) / (1.25 - READ)
    return out


if __name__ == "__main__":
    res = main()
    print(json.dumps(res, indent=1))
    with open(os.path.join(HERE, "results/lifetimes.json"), "w") as f:
        json.dump(res, f, indent=1)
