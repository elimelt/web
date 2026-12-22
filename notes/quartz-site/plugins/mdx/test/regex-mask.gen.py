"""Independent reference for the regex-mask figure.

The figure compiles a regex to a minimal DFA (Thompson, subset construction,
partition refinement) in TypeScript. This script never builds an automaton:
it parses each pattern with Python's own regex parser (re._parser, with
re.ASCII so \\d, \\w and \\s are ASCII as in the figure) and decides
membership with Brzozowski derivatives. A token t is allowed after the
output p exactly when the derivative of the pattern by p + t denotes a
nonempty language, which for regexes without intersection or complement is
read off the normalized term. Full-match answers on random strings come
from re.fullmatch itself.

Run from notes/quartz-site/plugins/mdx (reads the GPT-2 vocabulary that the
figure loads):

  python3 -I test/regex-mask.gen.py > test/regex-mask.fixture.json
"""

import hashlib
import json
import random
import re
import re._constants as C
import re._parser as P
from pathlib import Path

VOCAB = Path(__file__).resolve().parents[4] / "content/ml/serving-systems/structured-output-regex-mask/gpt2-vocab.json"
MAXCP = 0x10FFFF

# ---- Terms, interned so equal terms share an id.
terms = {}
table = []


def mk(*t):
    if t not in terms:
        terms[t] = len(table)
        table.append(t)
    return terms[t]


EMPTY = mk("empty")
EPS = mk("eps")


def cset(ranges):
    rs = sorted((a, b) for a, b in ranges if a <= b)
    out = []
    for a, b in rs:
        if out and a <= out[-1][1] + 1:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return mk("set", tuple(out)) if out else EMPTY


def cat(a, b):
    if a == EMPTY or b == EMPTY:
        return EMPTY
    if a == EPS:
        return b
    if b == EPS:
        return a
    ta = table[a]
    if ta[0] == "cat":  # right-associate
        return cat(ta[1], cat(ta[2], b))
    return mk("cat", a, b)


def alt(*xs):
    flat = set()
    for x in xs:
        t = table[x]
        if t[0] == "alt":
            flat.update(t[1])
        elif x != EMPTY:
            flat.add(x)
    if not flat:
        return EMPTY
    if len(flat) == 1:
        return next(iter(flat))
    return mk("alt", frozenset(flat))


def star(a):
    if a in (EMPTY, EPS):
        return EPS
    if table[a][0] == "star":
        return a
    return mk("star", a)


def nullable(x, memo={}):
    if x in memo:
        return memo[x]
    t = table[x]
    k = t[0]
    r = (k in ("eps", "star")) or (k == "cat" and nullable(t[1]) and nullable(t[2])) or (k == "alt" and any(nullable(y) for y in t[1]))
    memo[x] = r
    return r


dmemo = {}


def deriv(x, c):
    key = (x, c)
    if key in dmemo:
        return dmemo[key]
    t = table[x]
    k = t[0]
    if k in ("empty", "eps"):
        r = EMPTY
    elif k == "set":
        r = EPS if any(a <= c <= b for a, b in t[1]) else EMPTY
    elif k == "cat":
        r = cat(deriv(t[1], c), t[2])
        if nullable(t[1]):
            r = alt(r, deriv(t[2], c))
    elif k == "alt":
        r = alt(*(deriv(y, c) for y in t[1]))
    else:  # star
        r = cat(deriv(t[1], c), x)
    dmemo[key] = r
    return r


# ---- From Python's parse tree to terms.

DIGIT = [(48, 57)]
WORD = [(48, 57), (65, 90), (95, 95), (97, 122)]
SPACE = [(9, 13), (32, 32)]


def comp(rs):
    out, nxt = [], 0
    for a, b in sorted(rs):
        if a > nxt:
            out.append((nxt, a - 1))
        nxt = max(nxt, b + 1)
    if nxt <= MAXCP:
        out.append((nxt, MAXCP))
    return out


CATEGORY = {
    C.CATEGORY_DIGIT: DIGIT, C.CATEGORY_NOT_DIGIT: comp(DIGIT),
    C.CATEGORY_WORD: WORD, C.CATEGORY_NOT_WORD: comp(WORD),
    C.CATEGORY_SPACE: SPACE, C.CATEGORY_NOT_SPACE: comp(SPACE),
}


def in_ranges(items):
    rs, neg = [], False
    for op, av in items:
        if op == C.NEGATE:
            neg = True
        elif op == C.LITERAL:
            rs.append((av, av))
        elif op == C.RANGE:
            rs.append(av)
        elif op == C.CATEGORY:
            rs.extend(CATEGORY[av])
        else:
            raise ValueError(op)
    return comp(rs) if neg else rs


def conv(seq):
    out = EPS
    for op, av in seq:
        out = cat(out, conv1(op, av))
    return out


def conv1(op, av):
    if op == C.LITERAL:
        return cset([(av, av)])
    if op == C.NOT_LITERAL:
        return cset(comp([(av, av)]))
    if op == C.ANY:
        return cset(comp([(10, 10)]))
    if op == C.IN:
        return cset(in_ranges(av))
    if op == C.SUBPATTERN:
        return conv(av[-1])
    if op == C.BRANCH:
        return alt(*(conv(b) for b in av[1]))
    if op in (C.MAX_REPEAT, C.MIN_REPEAT):
        lo, hi, body = av
        b = conv(body)
        r = EPS
        for _ in range(lo):
            r = cat(r, b)
        if hi == C.MAXREPEAT:
            return cat(r, star(b))
        for _ in range(hi - lo):
            r = cat(r, alt(EPS, b))
        return r
    if op == C.AT:
        return EPS
    raise ValueError(f"unsupported {op}")


def term(pattern):
    return conv(P.parse(pattern, re.ASCII))


def after(x, text):
    for ch in text:
        if x == EMPTY:
            return EMPTY
        x = deriv(x, ord(ch))
    return x


CASES = [
    (r'\{"name": "[A-Za-z ]*", "age": [0-9]+\}', ['', '{', '{"name": "', '{"name": "Ada', '{"name": "Ada Lovelace", "age": 3', '{"name": "Ada", "age": 36}', '{"nam3']),
    (r"-?(0|[1-9][0-9]*)(\.[0-9]+)?", ["", "-", "0", "12", "3.", "3.14"]),
    (r"[0-9]{4}-[0-9]{2}-[0-9]{2}", ["", "2026", "2026-1", "2026-12-2"]),
    (r"(yes|no|maybe)", ["", "m", "ye"]),
    (r'"([^"\\]|\\.)*"', ['', '"', '"a\\', '"x"']),
    (r"\w+@\w+\.(com|org)", ["", "ada@", "ada@site.c"]),
    (r"(ab|a)*b?c{2,3}", ["", "aba", "abcc"]),
    (r"[^\n]*\n", ["", "line"]),
]

vocab = json.loads(VOCAB.read_text(encoding="utf-8"))
rng = random.Random(20261222)
out = []
for pattern, prefixes in CASES:
    x0 = term(pattern)
    rx = re.compile(pattern, re.ASCII)
    entry = {"regex": pattern, "masks": [], "full": []}
    for p in prefixes:
        xp = after(x0, p)
        ids = []
        if xp != EMPTY:
            for i, tok in enumerate(vocab):
                if tok and after(xp, tok) != EMPTY:
                    ids.append(i)
        h = hashlib.sha256(",".join(map(str, ids)).encode()).hexdigest()
        entry["masks"].append({"prefix": p, "live": xp != EMPTY, "count": len(ids), "sha256": h, "first": ids[:20]})
    alphabet = sorted(set("".join(prefixes) + pattern + "ab019 -.\n\"\\{}:,@"))
    for _ in range(400):
        n = rng.randint(0, 12)
        s = "".join(rng.choice(alphabet) for _ in range(n))
        if rng.random() < 0.3 and prefixes[-1]:
            s = prefixes[rng.randrange(len(prefixes))] + s[: rng.randint(0, 3)]
        entry["full"].append([s, rx.fullmatch(s) is not None, after(x0, s) != EMPTY])
    out.append(entry)
print(json.dumps(out, ensure_ascii=False))
