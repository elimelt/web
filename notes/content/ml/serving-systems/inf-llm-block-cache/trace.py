"""Block-retrieval trace for the BlockCache figure in inf-llm.mdx.

A stand-in for InfLLM's lookup, computed without a language model: the
InfLLM paper's own text (papers/inf-llm.pdf, through pdftotext) is split into
words; the first BLOCKS blocks of BLOCK words form the context memory, and
each decoding step takes the next STEP words as its current tokens. A block's
relevance is the cosine similarity between TF-IDF vectors of the block and of
the current tokens plus the local window before them, and the TOP_K most
relevant blocks are retrieved. Each retrieved block's share of the summed
relevance stands in for the attention it receives, a_b.

Usage: python3 -I trace.py   (from this directory; needs pdftotext)
"""
import json, math, re, subprocess
from collections import Counter
from pathlib import Path

BLOCK, BLOCKS, STEP, WINDOW, STEPS, TOP_K = 128, 24, 24, 96, 40, 3
here = Path(__file__).parent
text = subprocess.run(["pdftotext", str(here.parent / "papers/inf-llm.pdf"), "-"], capture_output=True, text=True, check=True).stdout
words = re.findall(r"[a-z]+", text.lower())
stop = set("""a an the of and or to in on for with by is are was were be been it its this that these those as at from
which we our their they them can not no than then there such into also each all any more most other some only
both but if when where while so do does did has have had via per i e g et al use used using one two""".split())
words = [w for w in words if w not in stop and len(w) > 2]
memory = [words[b * BLOCK:(b + 1) * BLOCK] for b in range(BLOCKS)]
df = Counter()
for blk in memory:
    df.update(set(blk))
idf = {w: math.log((1 + BLOCKS) / (1 + n)) + 1 for w, n in df.items()}


def vec(ws):
    tf = Counter(w for w in ws if w in idf)
    v = {w: c * idf[w] for w, c in tf.items()}
    norm = math.sqrt(sum(x * x for x in v.values())) or 1.0
    return {w: x / norm for w, x in v.items()}


keys = [vec(b) for b in memory]
start = BLOCKS * BLOCK
steps = []
for t in range(STEPS):
    lo = start + t * STEP
    q = vec(words[lo - WINDOW:lo + STEP])
    rel = [sum(q.get(w, 0.0) * x for w, x in k.items()) for k in keys]
    top = sorted(range(BLOCKS), key=lambda b: (-rel[b], b))[:TOP_K]
    total = sum(rel[b] for b in top) or 1.0
    steps.append({"blocks": sorted(top), "attn": [round(rel[b] / total, 4) for b in sorted(top)]})
out = {
    "source": "InfLLM paper text (arXiv 2402.04617v2), TF-IDF lookup stand-in",
    "block_words": BLOCK, "step_words": STEP, "window_words": WINDOW, "top_k": TOP_K,
    "blocks": BLOCKS, "steps": steps,
    "first_words": [" ".join(b[:6]) for b in memory],
}
(here / "trace.json").write_text(json.dumps(out) + "\n")
print(len(words), "words;", len(steps), "steps")
