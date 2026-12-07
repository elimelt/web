"""Build one tokenized corpus file from seven nltk_data corpora.

Usage: python -I prep.py <data_dir> <out.txt>
<data_dir> holds x_<corpus>/ directories unzipped from
https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/<corpus>.zip
Output: one sentence per line, lowercase, tokens matching [a-z]+(?:['-][a-z]+)*.
"""
import os, re, sys

data, out = sys.argv[1], sys.argv[2]
TOK = re.compile(r"[a-z]+(?:['-][a-z]+)*")
SENT = re.compile(r"(?<=[.!?])\s+|\n\s*\n")
SKIP = {"README", "cats.txt", "CONTENTS", "categories.pickle"}

def files(corpus):
    root = os.path.join(data, "x_" + corpus)
    for d, _, fs in sorted(os.walk(root)):
        if "stopwords" in d:
            continue
        for f in sorted(fs):
            if f in SKIP or f.startswith("."):
                continue
            yield os.path.join(d, f)

def brown_text(path):
    # word/tag tokens; one sentence per line
    for line in open(path, encoding="latin-1"):
        words = [t.rsplit("/", 1)[0] for t in line.split()]
        if words:
            yield " ".join(words)

def plain_text(path):
    text = open(path, encoding="latin-1").read()
    yield from SENT.split(text)

counts = {}
with open(out, "w") as fo:
    for corpus in ["brown", "gutenberg", "reuters", "abc", "movie_reviews", "webtext", "state_union"]:
        n = 0
        for p in files(corpus):
            gen = brown_text(p) if corpus == "brown" else plain_text(p)
            for s in gen:
                toks = TOK.findall(s.lower())
                if len(toks) >= 2:
                    fo.write(" ".join(toks) + "\n")
                    n += len(toks)
        counts[corpus] = n
for k, v in counts.items():
    print(f"{k}\t{v}")
print(f"total\t{sum(counts.values())}")
