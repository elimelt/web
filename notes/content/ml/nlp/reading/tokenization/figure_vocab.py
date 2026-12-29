"""Two byte-level BPE vocabularies for the page: one from Moby-Dick, one from Python.

    TOKDATA=<nltk corpora> python3 figure_vocab.py <figure folder>

Same trainer and rule as bpe_compression.py, 4,096 entries each. The Python is as
many bytes of the standard library as the book has, files in a shuffled order.
Writes vocab.json, which the figure loads, fixture.json, Hugging Face's own
encodings for its test, and results/figure_vocab.json. Takes a few seconds.
"""
import glob, hashlib, json, os, random, sys
from tokenizers import Tokenizer, models, pre_tokenizers, trainers

D, OUT, V = os.environ["TOKDATA"], sys.argv[1], 4096
def rd(p):
    b = open(p, "rb").read()
    try: return b.decode("utf-8")
    except UnicodeDecodeError: return b.decode("latin-1")

book = rd(f"{D}/gutenberg/melville-moby_dick.txt")
alice = rd(f"{D}/gutenberg/carroll-alice.txt")
lib = sorted(p for p in glob.glob("/usr/lib/python3.13/**/*.py", recursive=True)
             if "/site-packages/" not in p and "/test" not in p and "/idlelib/" not in p)
random.Random(1).shuffle(lib)
code, n = [], 0
while n < len(book.encode()):
    code.append(rd(lib.pop())); n += len(code[-1].encode())
unread = [rd(p) for p in lib[:20]]

def train(docs):
    tok = Tokenizer(models.BPE())
    tok.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
    tok.train_from_iterator(docs, trainers.BpeTrainer(vocab_size=V, min_frequency=2, show_progress=False,
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(), special_tokens=[]))
    return tok

def shortest(piece, vocab, longest):
    best = [0] + [10**9] * len(piece)
    for i in range(1, len(piece) + 1):
        for j in range(max(0, i - longest), i):
            if piece[j:i] in vocab: best[i] = min(best[i], best[j] + 1)
    return best[-1]

text = {"book": [book], "python": code}
test = {"book": [alice], "python": unread}
LINES = ["The harpooneer beheld the whale", "for key, value in items.items():", "Please send me the email today", "whale", " whale",
         "def __init__(self, *args, **kwargs):", "don't   stop\n  now", "x=1234567", "naïve café", "मानव अधिकारों", "e", "", "   ", "unhappiness", "🙂 ok"]
page, fixture, result = {}, {}, {"python files": len(code)}
for name, docs in text.items():
    n = sum(len(d.encode()) for d in docs); tok = train(docs); m = json.loads(tok.to_str())["model"]
    merges = [tuple(x) if isinstance(x, list) else tuple(x.split(" ")) for x in m["merges"]]
    page[name] = [a + b for a, b in merges]
    rows = LINES + [w for t in test.values() for w in random.Random(3).sample([l for d in t for l in d.split("\n") if l.strip()], 100)]
    fixture[name] = [[l, tok.encode(l).tokens] for l in rows]
    vocab = set(m["vocab"]); longest = max(map(len, vocab)); r = {"train bytes": n, "merges": len(merges)}
    for ev, ds in test.items():
        lines = [l for d in ds for l in d.split("\n")]
        r[f"bytes per token on {ev}"] = round(sum(len(l.encode()) for l in lines) / sum(len(e.ids) for e in tok.encode_batch(lines)), 3)
    pieces = {}
    for d in test[name]:
        for l in d.split("\n"):
            for p, _ in tok.pre_tokenizer.pre_tokenize_str(l): pieces[p] = pieces.get(p, 0) + 1
    used = least = longer = 0; ex = []
    for p, c in pieces.items():
        a = tok.model.tokenize(p); b = shortest(p, vocab, longest)
        used += c * len(a); least += c * b
        if len(a) > b: longer += c; ex.append((c, p, [t.value for t in a], b))
    r["encoding"] = {"tokens": used, "fewest possible": least, "share of pieces longer": longer / sum(pieces.values()), "examples": sorted(ex, reverse=True)[:5]}
    result[name] = r
json.dump(page, open(f"{OUT}/vocab.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(fixture, open(f"{OUT}/fixture.json", "w"), ensure_ascii=False)
json.dump(result, open("results/figure_vocab.json", "w"), ensure_ascii=False)
print(json.dumps(result, ensure_ascii=False))
