"""What costs the books their tokens: the books given up, or the code let in?

    TOKDATA=<nltk corpora> python3 half_the_books.py > results/half_the_books.json

The page's mixtures with one change: no King James Bible, which is about half of
the 8 MB in bpe_compression.py. Three tokenizers learn from 5.6 MB of books, from
2.8 MB of the same books, and from those 2.8 MB with 2.8 MB of Python. Prints UTF-8
bytes per token on the held-out books, for three orders of the training books.
"""
import glob, hashlib, json, os, random, statistics, sys
from tokenizers import Tokenizer, models, pre_tokenizers, trainers

D = os.environ["TOKDATA"]
HELD = {"austen-persuasion.txt", "carroll-alice.txt", "chesterton-thursday.txt", "whitman-leaves.txt"}
SIZES, MB = [1024, 4096, 16384, 65536], 1_000_000

def rd(p):
    b = open(p, "rb").read()
    try: return b.decode("utf-8")
    except UnicodeDecodeError: return b.decode("latin-1")

def take(docs, budget):
    out, n = [], 0
    for d in docs:
        b = d.encode()[: budget - n].decode("utf-8", "ignore"); out.append(b); n += len(b.encode())
        if n >= budget - 4: break
    return out

books = {os.path.basename(p): rd(p) for p in sorted(glob.glob(f"{D}/gutenberg/*.txt"))}
held = [l for k in sorted(HELD) for l in books[k].split("\n")]
train = [t for k, t in books.items() if k not in HELD | {"bible-kjv.txt"}]
lib = [rd(p) for p in sorted(glob.glob("/usr/lib/python3.13/**/*.py", recursive=True))
       if "/site-packages/" not in p and "/test" not in p and "/idlelib/" not in p
       and int(hashlib.md5(p.encode()).hexdigest(), 16) % 5 != 0]

def learn(docs, size):
    tok = Tokenizer(models.BPE())
    tok.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
    tok.train_from_iterator(docs, trainers.BpeTrainer(vocab_size=size, min_frequency=2, show_progress=False,
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(), special_tokens=[]))
    return tok

total = sum(len(l.encode()) for l in held)
runs = {}
for seed in (1, 2, 3):
    rng = random.Random(seed); b, c = train[:], lib[:]; rng.shuffle(b); rng.shuffle(c)
    half = take(b, int(2.8 * MB))
    mixes = {"5.6 MB of books": take(b, int(5.6 * MB)), "2.8 MB of books": half,
             "2.8 MB of books, 2.8 MB of Python": half + take(c, int(2.8 * MB))}
    for name, docs in mixes.items():
        for size in SIZES:
            tok = learn(docs, size)
            n = sum(len(e.ids) for e in tok.encode_batch(held))
            runs.setdefault(name, {}).setdefault(size, []).append((total / n, tok.get_vocab_size()))
        print(seed, name, file=sys.stderr, flush=True)
print(json.dumps({name: {size: {"bytes per token": round(statistics.mean(x for x, _ in r), 3), "sd": round(statistics.stdev(x for x, _ in r), 3),
                                "entries": [v for _, v in r]} for size, r in rows.items()} for name, rows in runs.items()}, indent=1))
