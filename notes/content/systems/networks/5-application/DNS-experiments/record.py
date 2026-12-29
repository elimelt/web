"""Asks every server for every name, and runs the resolver through a day of
lookups. Writes replies.json, which the figures replay, and runs.json, which
their tests compare against. Run inside the namespace of lab.py.

  python3 record.py            replies.json and runs.json
  python3 record.py liar       liar.json: every way to keep or drop the
                               liar's five records, and what follows
"""
import itertools
import json
import os
import sys

import dns.flags
import dns.rcode

from cache import Cache
from dnslib import ask, section, send
from lab import SERVERS
from resolver import inside, resolve

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = [
    "www.example.com.", "mail.example.com.", "shop.example.com.", "example.com.",
    "wwww.example.com.", "www.example.org.", "stores.example.org.", "ns1.example.net.",
]
# (seconds since the start, name)
RUNS = {
    "a morning": [
        (0, "www.example.com."), (0, "mail.example.com."), (0, "www.example.com."),
        (600, "www.example.com."), (600, "shop.example.com."), (600, "wwww.example.com."),
        (700, "wwww.example.com."), (700, "www.example.org."), (7900, "shop.example.com."),
        (7900, "example.com."), (180700, "www.example.com."),
    ],
    "org first": [(0, "www.example.org."), (0, "shop.example.com."), (600, "shop.example.com."), (173400, "example.com.")],
    "a typo first": [(0, "wwww.example.com."), (0, "example.com."), (900, "wwww.example.com."), (900, "www.example.com.")],
}


def save(name, data):
    with open(f"{HERE}/{name}", "w") as f:
        json.dump(data, f, indent=1)
        f.write("\n")


def replies():
    out = {}
    for server in SERVERS:
        for name in NAMES:
            r = send(server, name)
            out.setdefault(server, {})[name] = {
                "rcode": dns.rcode.to_text(r.rcode()),
                "aa": bool(r.flags & dns.flags.AA),
                **{s: section(getattr(r, s)) for s in ("answer", "authority", "additional")},
            }
    return out


def runs():
    out = {}
    for key, lookups in RUNS.items():
        cache, trace = Cache(), []
        for now, name in lookups:
            cache.now, sent = now, []

            def asking(server, question):
                sent.append([server, question])
                return ask(server, question)

            trace.append({"now": now, "name": name, "address": resolve(name, cache, asking), "sent": sent})
        out[key] = trace
    return out


def liar():
    """Which later lookups go wrong, for each set of the liar's records kept."""
    given = ask("198.51.100.77", "www.example.org.")
    out = []
    for keep in itertools.product([True, False], repeat=len(given)):
        cache = Cache()
        # The way to example.org, as the org server gave it.
        for r in ask("198.41.0.4", "www.example.org.") + ask("192.0.2.30", "www.example.org."):
            cache.put(r)
        for r, k in zip(given, keep):
            if k:
                cache.put(r)
        later = {}
        for name in ("www.example.org.", "www.example.com.", "mail.example.com."):
            c, sent = Cache(), []
            c.kept = dict(cache.kept)

            def asking(server, question):
                sent.append([server, question])
                # From here on the resolver takes only what a server may say.
                return ask(server, question)

            later[name] = {"address": resolve(name, c, asking), "queries": len(sent)}
        out.append({"keep": keep, "later": later})
    return {"reply": given, "inside": [inside(r.name, "example.org.") for r in given], "outcomes": out}


if __name__ == "__main__":
    if "liar" in sys.argv:
        save("liar.json", liar())
    else:
        save("replies.json", replies())
        save("runs.json", runs())
