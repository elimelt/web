"""resolver.py over the recorded replies: python3 test_resolver.py"""
import json
import os

from cache import Cache, Record
from resolver import resolve

HERE = os.path.dirname(os.path.abspath(__file__))
REPLIES, RUNS = (json.load(open(f"{HERE}/{f}.json")) for f in ("replies", "runs"))


def recorded(server, name):
    r = REPLIES[server][name]
    out = []
    for x in map(Record._make, r["answer"] + r["authority"] + r["additional"]):
        soa = x.type == "SOA"
        out.append(Record(name, min(x.ttl, int(x.data.split()[-1])), "NONE", x.name) if soa else x)
    return out


def test_runs():
    for lookups in RUNS.values():
        cache = Cache()
        for l in lookups:
            sent = []

            def ask(server, name):
                sent.append([server, name])
                return recorded(server, name)

            cache.now = l["now"]
            assert resolve(l["name"], cache, ask) == l["address"]
            assert sent == l["sent"]


def test_without_glue():
    """The net server names ns1.example.net and leaves its address out."""
    asked = []

    def ask(server, name):
        asked.append(server)
        return [r for r in recorded(server, name) if (r.name, r.type) != ("ns1.example.net.", "A")]

    try:
        resolve("www.example.com.", Cache(), ask)
    except RecursionError:
        assert len(asked) == 4
    else:
        raise AssertionError("found an address that nobody gave")


if __name__ == "__main__":
    test_runs()
    test_without_glue()
    print("ok")
