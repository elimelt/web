"""Cuts the piece of the SciFact index that the note's figures search in the browser.

  python excerpt.py DATA_DIR FIGURE_DIR

Writes FIGURE_DIR/index/excerpt.json  lengths of all 5,183 abstracts, the postings of about 140
                                      terms, the word forms that map to them, titles of abstracts
                                      that edits of the claim bring to the top
       FIGURE_DIR/index/expected.json ranks and scores by ir_bench.BM25, for the figures' tests
       FIGURE_DIR/long-abstracts/strips.json  where claim 1100's words stand in the abstracts shown

A posting is a varint of gap * 4 + min(tf, 4) - 1, and for tf >= 4 a second varint, tf - 4. Any
query made of these terms is ranked exactly, over the whole collection.
"""
import base64
import itertools
import json
import random
import sys
from collections import Counter

import numpy as np

sys.path.insert(0, ".")
from ir_bench import BM25, STOP, TOKEN, analyze, load  # noqa: E402

LIKELY = """
blocking inhibition inhibiting knockdown knocking down out deletion loss lack absence reduction
suppression suppressing depletion blockade downregulation eliminating removing silenced
bcl2 bcl-2 bcl-xl mcl-1 bh3 b-cell lymphoma lymphoid leukaemia leukemia cancer tumour tumor
neoplasm malignancy carcinoma oncogene growth survival apoptosis apoptotic antiapoptotic cell death
necessary needed essential critical crucial key vital role promotes prevents sustains development
spread metastasis proliferation protein gene expression mice mouse human therapy treatment target
drug slows stops increases decreases lowers raises reduces c-myc p53 hematopoietic
cholesterol statins ldl lipid plasma serum blood patients levels
"""


def varint(n, out):
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)


def top(s, k):
    return np.argsort(-s, kind="stable")[:k].tolist()


def short(title, n=100):
    title = title.rstrip(".")
    return title if len(title) <= n else title[: n - 1].rsplit(" ", 1)[0] + "…"


def main(data, figures):
    docs, titles, queries, qrels = load(data)
    bm = BM25(docs)
    pos = {d: i for i, d in enumerate(bm.ids)}
    silencing, statins = queries["1088"], queries["1100"]
    right = {q: pos[next(iter(qrels[q]))] for q in ("1088", "1100")}

    terms = set(analyze(silencing + " " + statins + " " + LIKELY)) | set(analyze(docs[bm.ids[right["1088"]]]))
    terms = sorted(terms)
    lengths, postings, df = bytearray(), bytearray(), []
    for n in bm.len.astype(int).tolist():
        varint(n, lengths)
    for t in terms:
        before = -1
        listed = bm.postings.get(t, [])
        df.append(len(listed))
        for i, tf in listed:
            varint((i - before - 1) * 4 + min(tf, 4) - 1, postings)
            if tf >= 4:
                varint(tf - 4, postings)
            before = i

    # every written form in the collection, or in the list above, that the analyzer maps to a term
    forms = {t: set() for t in terms}
    seen = {w for d in docs.values() for w in TOKEN.findall(d.lower())} | set(TOKEN.findall(LIKELY + silencing.lower()))
    for w in sorted(seen - STOP):
        t = analyze(w)[0]
        if t in forms:
            forms[t].add(w)

    # titles: what one or two swapped words can bring into the top three
    weight = {t: bm.scores(next(iter(sorted(forms[t]))), 0.9, 0.4) for t in terms}
    claim = analyze(silencing)
    shown = set(top(sum(weight[t] for t in claim), 6)) | set(right.values())
    for out in range(4):
        for keep in itertools.combinations(claim, 6 - out):
            for t in terms:
                shown.update(top(sum(weight[k] for k in keep) + weight[t], 3))
    rng = random.Random(0)
    often = Counter()
    for _ in range(20000):
        words = rng.sample(claim, rng.randint(2, 5)) + rng.sample(terms, 2)
        often.update(top(sum(weight[t] for t in words), 3))
    shown |= {i for i, n in often.items() if n > 4}

    # claim 1100: the abstracts that reach the top six at any setting, and where its words stand
    strips = set(right.values()) - {right["1088"]}
    for k1 in range(31):
        for b in range(21):
            strips.update(top(bm.scores(statins, k1 / 10, b / 20), 6))
    want = analyze(statins)
    marks = {}
    for i in sorted(strips):
        toks = analyze(docs[bm.ids[i]])
        marks[i] = [[p for p, t in enumerate(toks) if t == w] for w in want]
    shown |= strips

    json.dump({
        "terms": terms, "df": df,
        "forms": [" ".join(sorted(forms[t])) for t in terms],
        "lengths": base64.b64encode(lengths).decode(), "postings": base64.b64encode(postings).decode(),
        "right": right, "titles": {i: short(titles[bm.ids[i]]) for i in sorted(shown)},
    }, open(f"{figures}/index/excerpt.json", "w"), separators=(",", ":"), ensure_ascii=False)
    json.dump({"terms": want, "marks": marks}, open(f"{figures}/long-abstracts/strips.json", "w"), separators=(",", ":"))

    # reference results
    cases = [silencing, statins, silencing.replace("Bcl2", "BCL-2"), silencing.replace("tumors", "leukemia"),
             silencing.replace("Bcl2", "BCL-2").replace("tumors", "leukemia"), "cholesterol cholesterol LDL",
             "BCL-2 bcl-2 leukaemia"]
    written = [f for t in terms for f in sorted(forms[t])]
    cases += [" ".join(rng.sample(written, rng.randint(1, 9))) for _ in range(60)]
    expected = []
    for q in cases:
        for k1, b in [(0.9, 0.4), (rng.randint(0, 30) / 10, rng.randint(0, 20) / 20)]:
            s = bm.scores(q, k1, b)
            row = {"q": q, "k1": k1, "b": b, "top": [[i, float(s[i])] for i in top(s, 8)]}
            row["ranks"] = {c: int((s > s[i]).sum()) + 1 for c, i in right.items()}
            expected.append(row)
    json.dump({"N": bm.N, "mean": float(bm.avgdl), "cases": expected}, open(f"{figures}/index/expected.json", "w"), separators=(",", ":"))
    print(len(terms), "terms,", sum(df), "postings in", len(postings), "bytes,", len(shown), "titles,",
          sum(len(f) for f in forms.values()), "forms,", len(marks), "strips")
    for q in ("1088", "1100"):
        print(q, sum(len(bm.postings[t]) for t in analyze(queries[q])), "postings,",
              len({i for t in analyze(queries[q]) for i, _ in bm.postings[t]}), "abstracts")


main(*sys.argv[1:])
