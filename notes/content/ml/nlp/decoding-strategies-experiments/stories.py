"""Summary of stories.ts.

    python3 stories.py stories.jsonl NLTK_CORPORA > stories.json

said_before: share of tokens in a run of four that came earlier in the story.
loops: stories whose end is a phrase said three times running, as Holtzman et
al. define it. no_word: words in small letters, per 100, that stand nowhere in
NLTK's Brown, Gutenberg, movie review, Reuters, ABC, state of the union and web
text corpora. Brackets: 95% bootstrap over the 200 openings (1,000 resamples).
"""
import glob, json, re, sys
from collections import defaultdict
import numpy as np

known = set()
for f in glob.glob(sys.argv[2] + "/x_*/**/*", recursive=True):
    if any(c in f for c in ("udhr", "europarl")):
        continue
    try:
        t = open(f, encoding="utf-8", errors="ignore").read()
    except IsADirectoryError:
        continue
    if "x_brown" in f:
        t = re.sub(r"/\S+", " ", t)
    known.update(re.findall(r"[a-z]+", t.lower()))

rows, again, tail = defaultdict(dict), {}, {}
for l in open(sys.argv[1], encoding="utf-8"):
    r = json.loads(l)
    if r["name"] == "said again":
        again[r["i"]] = r["p"]
    elif r["name"] == "tail":
        tail = r
    else:
        rows[r["name"]][r["i"]] = r


def words(r):
    # The last word may be cut off by the limit of 200 tokens.
    text = r["text"] if r["n"] < 200 else re.sub(r"\w+$", "", r["text"])
    small = [w for w in re.findall(r"(?<![A-Za-z'])[a-z]+(?![A-Za-z'])", text)]
    return sum(w not in known for w in small), len(small)


rng = np.random.default_rng(0)
out = {"words_known": len(known)}
for name, by in rows.items():
    a = np.array([[r["repeated"], r["n"], r["loops"], *words(r), r["logp"]] for _, r in sorted(by.items())], float)
    a = a[a[:, 1] > 0]
    pick = rng.integers(0, len(a), (1000, len(a)))

    def share(i, j, scale):
        s = scale * a[pick, i].sum(1) / a[pick, j].sum(1)
        return [round(scale * a[:, i].sum() / a[:, j].sum(), 1), *np.round(np.percentile(s, [2.5, 97.5]), 1).tolist()]

    out[name] = {"stories": len(a), "tokens": int(a[:, 1].sum()), "said_before": share(0, 1, 100), "loops": round(100 * a[:, 2].mean(), 1),
                 "said_before_without_loops": round(100 * a[a[:, 2] == 0, 0].sum() / a[a[:, 2] == 0, 1].sum(), 2),
                 "no_word": share(3, 4, 100), "logp": round(float(a[:, 5].mean()), 2)}
if again:
    p = np.array(list(again.values()))
    out["said again"] = {"mean": np.round(p.mean(0), 3).tolist(), "higher the 2nd time": round(float((p[:, 1] > p[:, 0]).mean()), 3), "higher the 8th than the 2nd": round(float((p[:, 7] > p[:, 1]).mean()), 3)}
out["tail"] = tail
json.dump(out, sys.stdout, indent=1)
