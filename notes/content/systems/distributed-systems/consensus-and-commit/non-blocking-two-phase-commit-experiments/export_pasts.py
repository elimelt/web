"""Writes pasts.json, which the tests of the first figure compare with their
own model: for each protocol and each set of records of A, B and C (A may be
silent), the pasts that fit and what the survivors may decide.

Run:  python3 export_pasts.py > pasts.json
"""

import itertools
import json

from survivors import THREE_PHASE, TWO_PHASE, may_decide, pasts

RECORDS = ("new", "yes", "ready", "commit", "abort")

out = {}
for name, rules in (("2pc", TWO_PHASE), ("3pc", THREE_PHASE)):
    for a, b, c in itertools.product((None,) + RECORDS, RECORDS, RECORDS):
        known = {i: r for i, r in ((1, a), (2, b), (3, c)) if r}
        fits = sorted("-".join(s[:2]) for s in pasts(rules, known)
                      if all(s[i] == r for i, r in known.items()))
        if fits:
            out[f"{name}:{a or 'silent'},{b},{c}"] = [fits, sorted(may_decide(rules, known))]
print(json.dumps(out, separators=(",", ":")))
