"""Picks the run of each change with the median outage, for the second figure of the note.

    python3 pick_runs.py <the figure's folder>/runs.json
"""

import json
import sys

ORDER = {"plug s1-s3": "plug", "cut s1-s2": "cut12", "cut s1-s3": "cut13", "cut s2-s3": "cut23"}


def longest(run):
    return max((b - a for a, b in filter(None, run["outage"].values())), default=0)


def main():
    runs = [json.loads(x) for x in open("stp.jsonl")]
    out = {}
    for what, key in ORDER.items():
        same = sorted((r for r in runs if r["what"] == what), key=longest)
        r = same[len(same) // 2]
        cut = {}
        for pair in ("AB", "AC", "BC"):  # either direction
            both = [x for x in (r["outage"][pair], r["outage"][pair[::-1]]) if x]
            cut[pair] = [max(0, min(a for a, _ in both)), max(b for _, b in both)] if both else None
        out[key] = {
            "cut": cut,
            "least": round(longest(same[0]), 1),
            "most": round(longest(same[-1]), 1),
            "before": {k: v for k, v in r["before"].items() if not k.startswith("root")},
            "log": [[max(0, t), f"{k} {p}", v] for t, k, p, v in r["log"] if k != "root"],
        }
    with open(sys.argv[1], "w") as f:
        json.dump(out, f, indent=1)
    print({k: (v["least"], v["most"]) for k, v in out.items()})


if __name__ == "__main__":
    main()
