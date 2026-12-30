"""Hide source letters from the date models and see which part of the date breaks.

Reads the int8 weights in figure/ (seed 1) and runs/ (seeds 0 and 2), so nothing
has to be trained again.

  python cover.py table       # 3,000 unseen dates per seed -> cover.json
  python cover.py subsets     # every way to cover 1, 2 or 3 letters -> subsets.json
  python cover.py controls    # is the table's comparison fair? -> controls.json
  python cover.py examples    # the single dates quoted in the note -> examples.json,
                              # which the page's own model is tested against

"cross" hides letters from cross-attention only: the encoder still reads them
and may have passed something on to their neighbours. "both" hides them from the
encoder's self-attention too, so no trace of them can reach the decoder.
"""

import gzip
import json
import os
import struct
import sys

import numpy as np

import xattn_lab as X

HERE = os.path.dirname(os.path.abspath(__file__))
WEIGHTS = {0: "runs/s0/model.bin.gz", 1: "figure/model.bin.gz", 2: "runs/s2/model.bin.gz"}
SLICES = {"year": (0, 4), "month": (5, 7), "day": (8, 10)}


def load(path):
    b = gzip.open(path).read()
    assert b[:4] == b"XATT"
    V, d, H, ff, enc, dec, _, nv = struct.unpack("<8I", b[4:36])
    vocab = X.SPECIAL + b[36 : 36 + nv].decode().split("\x00")
    o = 36 + nv
    cfg = dict(arch="encdec", d=d, heads=H, ff=ff, enc=enc, dec=dec)
    shapes = X.init_params(cfg, V, np.random.default_rng(0))
    p = {}
    for k in X.export_keys(cfg):
        s = shapes[k].shape
        n = int(np.prod(s))
        if len(s) == 2:
            q = np.frombuffer(b, np.int8, n, o).reshape(s)
            scale = np.frombuffer(b, "<f4", s[1], o + n)
            p[k] = q * scale.astype(float)
            o += n + 4 * s[1]
        else:
            p[k] = np.frombuffer(b, "<f4", n, o).astype(float)
            o += 4 * n
    assert o == len(b)
    return p, cfg, vocab


def write(p, cfg, vocab, src, cross=None, both=None):
    """Greedy decoding of src (B, S). cross and both are (B, S) booleans: letters
    hidden from cross-attention only, or from every attention over the source.
    Returns the (B, 11) tokens, their probabilities and layer-by-layer weights."""
    d, H, E = cfg["d"], cfg["heads"], p["emb"]
    B, S = src.shape
    pad = src == X.PAD
    both = np.zeros_like(pad) if both is None else both
    cross = np.zeros_like(pad) if cross is None else cross
    enc_bias = np.where(pad | both, X.NEG, 0.0)[:, None, None, :]
    dec_bias = np.where(pad | both | cross, X.NEG, 0.0)[:, None, None, :]
    x = E[src] * np.sqrt(d) + X.sinusoid(S, d)
    for l in range(cfg["enc"]):
        y, _ = X.mha(p, f"e{l}.sa", x, x, H, enc_bias)
        x = X.layer_norm(x + y, p[f"e{l}.ln1.g"], p[f"e{l}.ln1.b"])
        x = X.layer_norm(x + X.ffn(p, f"e{l}.ff", x), p[f"e{l}.ln2.g"], p[f"e{l}.ln2.b"])
    out = np.full((B, 1), X.BOS)
    probs = []
    for t in range(X.TGT_LEN):
        T = t + 1
        causal = np.triu(np.full((T, T), X.NEG), 1)[None, None]
        h = E[out] * np.sqrt(d) + X.sinusoid(T, d)
        maps = []
        for l in range(cfg["dec"]):
            y, _ = X.mha(p, f"d{l}.sa", h, h, H, causal)
            h = X.layer_norm(h + y, p[f"d{l}.ln1.g"], p[f"d{l}.ln1.b"])
            y, c = X.mha(p, f"d{l}.ca", h, x, H, dec_bias)
            maps.append(c)
            h = X.layer_norm(h + y, p[f"d{l}.ln2.g"], p[f"d{l}.ln2.b"])
            h = X.layer_norm(h + X.ffn(p, f"d{l}.ff", h), p[f"d{l}.ln3.g"], p[f"d{l}.ln3.b"])
        pr = X.softmax(h[:, -1] @ E.T)
        n = pr.argmax(-1)
        probs.append(pr[np.arange(B), n])
        out = np.concatenate([out, n[:, None]], axis=1)
    # maps: per layer (B, H, 11, S)
    return out[:, 1:], np.stack(probs, 1), np.stack(maps, 1)


def text(vocab, row):
    s = ""
    for i in row:
        if i == X.EOS:
            break
        s += vocab[i] if i > 2 else "?"
    return s


def one(model, s, cover=(), both=()):
    p, cfg, vocab = model
    index = {c: i for i, c in enumerate(vocab)}
    src = np.array([[index[c] for c in s]])
    a, b = np.zeros(src.shape, bool), np.zeros(src.shape, bool)
    a[0, list(cover)] = True
    b[0, list(both)] = True
    out, pr, maps = write(p, cfg, vocab, src, a, b)
    return text(vocab, out[0]), pr[0], maps[0]


def table(n=3000):
    import datetime as dt

    res = {}
    for seed in (0, 1, 2):
        model = p, cfg, vocab = load(os.path.join(HERE, WEIGHTS[seed]))
        index = {c: i for i, c in enumerate(vocab)}
        _, test = X.split_dates()
        # The same pairs as xattn_lab.py eval.
        pairs = X.make_pairs(test, X.cldr_locales(), np.random.default_rng(7), n)
        rng = np.random.default_rng(11)
        hits, mass = {}, {}
        for i in range(0, len(pairs), 250):
            chunk = pairs[i : i + 250]
            src, _, dout = X.encode_batch(chunk, index)
            spans = [X.field_spans(s, dt.date.fromisoformat(iso), loc, f) for s, iso, loc, f in chunk]

            def score(name, out, fields=SLICES):
                for f in fields:
                    a, b = SLICES[f]
                    hits.setdefault(f"{name}.{f}", []).extend(np.all(out[:, a:b] == dout[:, a:b], axis=1).tolist())

            base, _, maps = write(p, cfg, vocab, src)
            hits.setdefault("exact", []).extend(np.all(base == dout, axis=1).tolist())
            score("open", base)
            for f, (a, b) in SLICES.items():
                hide = np.zeros(src.shape, bool)
                for r, sp in enumerate(spans):
                    hide[r, sp[f]] = True
                    # share of the weight on the field while its digits are written, mean over heads
                    mass.setdefault(f, []).append(maps[r][:, :, a:b][..., sp[f]].sum(-1).mean((1, 2)))
                out = write(p, cfg, vocab, src, cross=hide)[0]
                score(f"hide {f}", out)
                score(f"hide {f} from both", write(p, cfg, vocab, src, both=hide)[0])
                # Everything except the field hidden from cross-attention.
                score(f"only {f}", write(p, cfg, vocab, src, cross=~hide & (src != 0))[0], [f])
                # The k letters or digits with the most weight while the field is
                # written (second layer, mean of its heads), and k others at random.
                rank = maps[:, 1, :, a:b].mean((1, 2))
                for k in (1, 2, 3):
                    top, other = np.zeros(src.shape, bool), np.zeros(src.shape, bool)
                    for r, (s, *_) in enumerate(chunk):
                        letters = sorted((j for j in range(len(s)) if s[j].isalnum()), key=lambda j: -rank[r, j])
                        top[r, letters[:k]] = True
                        other[r, rng.choice(letters[k:], k, replace=False)] = True
                    score(f"top {k} for {f}", write(p, cfg, vocab, src, cross=top)[0], [f])
                    score(f"random {k} for {f}", write(p, cfg, vocab, src, cross=other)[0], [f])
        res[f"seed {seed}"] = dict(n=len(pairs), right={k: round(100 * float(np.mean(v)), 2) for k, v in hits.items()},
                                   weight_by_layer={k: np.round(100 * np.mean(v, 0), 1).tolist() for k, v in mass.items()})
        print(seed, json.dumps(res[f"seed {seed}"], indent=1), flush=True)
    json.dump(res, open(os.path.join(HERE, "cover.json"), "w"), indent=1)


def subsets(s="8. Dezember 2026", most=3):
    """Every way to cover up to `most` letters of s, and which ways change the month or the day's 0."""
    import itertools

    p, cfg, vocab = load(os.path.join(HERE, WEIGHTS[1]))
    index = {c: i for i, c in enumerate(vocab)}
    want = text(vocab, write(p, cfg, vocab, np.array([[index[c] for c in s]]))[0][0])
    res = {}
    for k in range(1, most + 1):
        sets = list(itertools.combinations(range(len(s)), k))
        hide = np.zeros((len(sets), len(s)), bool)
        for r, c in enumerate(sets):
            hide[r, list(c)] = True
        got = [text(vocab, o) for o in write(p, cfg, vocab, np.array([[index[c] for c in s]] * len(sets)), hide)[0]]
        month = [dict(covered="".join(s[i] for i in c), at=c, output=g) for c, g in zip(sets, got) if g[5:7] != want[5:7]]
        res[k] = dict(sets=len(sets), output_changes=sum(g != want for g in got), month_changes=month)
        print(k, res[k])
    # Which one or two letters cost the day its 0, for each of the three models.
    lost = {}
    for seed, path in WEIGHTS.items():
        model = load(os.path.join(HERE, path))
        sets = [c for k in (1, 2) for c in itertools.combinations(range(len(s)), k)]
        got = [one(model, s, c)[0] for c in sets]
        lost[f"seed {seed}"] = [dict(at=c, output=g) for c, g in zip(sets, got) if g[8] != "0"]
    print(lost)
    json.dump(dict(source=s, output=want, covers=res, zero_lost=lost), open(os.path.join(HERE, "subsets.json"), "w"), indent=1)


def controls(n=3000):
    """The month again, with the comparison kept inside its name, where other letters
    can stand in; what the marks behind a day are worth; and the wrong days."""
    import datetime as dt

    res = {}
    for seed in (0, 1, 2):
        p, cfg, vocab = load(os.path.join(HERE, WEIGHTS[seed]))
        index = {c: i for i, c in enumerate(vocab)}
        _, test = X.split_dates()
        pairs = X.make_pairs(test, X.cldr_locales(), np.random.default_rng(7), n)
        rng = np.random.default_rng(5)
        hits, wrong = {}, []

        def add(name, ok, keep):
            hits.setdefault(name, []).extend(np.asarray(ok)[keep].tolist())

        for i in range(0, len(pairs), 250):
            chunk = pairs[i : i + 250]
            src, _, dout = X.encode_batch(chunk, index)
            spans = [X.field_spans(s, dt.date.fromisoformat(iso), loc, f) for s, iso, loc, f in chunk]
            none = np.zeros(src.shape, bool)
            base, _, maps = write(p, cfg, vocab, src)
            for (s, iso, *_), o in zip(chunk, base):
                got = text(vocab, o)
                if got[8:10] != iso[8:10]:
                    wrong.append([s, iso, got])

            rank = maps[:, 1, :, 5:7].mean((1, 2))
            masks = {k: none.copy() for k in ("most", "random", "least", "name", "name and neighbours", "marks", "day")}
            size = []
            for r, ((s, *_), sp) in enumerate(zip(chunk, spans)):
                name = [j for j in sp["month"] if s[j].isalpha()]
                size.append(len(name))
                name.sort(key=lambda j: -rank[r, j])
                masks["most"][r, name[:3]] = True
                masks["least"][r, name[-3:]] = True
                masks["random"][r, rng.choice(name, 3, replace=False)] = True
                masks["name"][r, sp["month"]] = True
                a, b = sp["month"][0] - 1, sp["month"][-1] + 1
                masks["name and neighbours"][r, [j for j in range(a, b + 1) if 0 <= j < len(s)]] = True
                masks["day"][r, sp["day"]] = True
                j = sp["day"][-1] + 1
                while j < len(s) and not s[j].isalnum():
                    masks["marks"][r, j] = True
                    j += 1
            size = np.array(size)
            for k in ("most", "random", "least", "name", "name and neighbours"):
                out = write(p, cfg, vocab, src, cross=masks[k])[0]
                ok = np.all(out[:, 5:7] == dout[:, 5:7], axis=1)
                add(f"month right, {k}, all names", ok, size > 0)
                add(f"month right, {k}, names of 6 or more letters", ok, size >= 6)
            out = write(p, cfg, vocab, src, both=masks["name"])[0]
            add("month right, name from the encoder too, names of 6 or more letters", np.all(out[:, 5:7] == dout[:, 5:7], axis=1), size >= 6)
            add("month right, nothing, names of 6 or more letters", np.all(base[:, 5:7] == dout[:, 5:7], axis=1), size >= 6)
            one = np.array([len(sp["day"]) == 1 for sp in spans])
            two = np.array([len(sp["day"]) == 2 and iso[8] != "0" for sp, (_, iso, *_) in zip(spans, chunk)])
            for k in ("marks", "day"):
                zero = write(p, cfg, vocab, src, cross=masks[k])[0][:, 8] == index["0"]
                add(f"one-digit day starts with 0, {k} covered", zero, one)
                add(f"two-digit day starts with 0, {k} covered", zero, two)
        kinds = {"digit lost": 0, "digits swapped": 0, "other": 0}
        for s, iso, got in wrong:
            a, b = iso[8:10], got[8:10]
            lost = a[0] != "0" and b[0] == "0" and b[1] in a
            kinds["digit lost" if lost else "digits swapped" if b == a[::-1] else "other"] += 1
        res[f"seed {seed}"] = dict(share={k: [round(100 * float(np.mean(v)), 2), len(v)] for k, v in hits.items()}, wrong_days=kinds, wrong=wrong)
        print(seed, json.dumps(res[f"seed {seed}"], indent=1, ensure_ascii=False), flush=True)
    json.dump(res, open(os.path.join(HERE, "controls.json"), "w"), indent=1, ensure_ascii=False)


EXAMPLES = [
    ("8. Dezember 2026", ()), ("8. Dezember 2026", range(3, 11)), ("8. Dezember 2026", range(12, 16)),
    ("8. Dezember 2026", [0]), ("8. Dezember 2026", [0, 2]), ("8. Dezember 2026", [2, 13]), ("8. Dezember 2026", [12]), ("8. Dezember 2026", [14]),
    ("8. Dezember 2026", [3, 5, 7]), ("8. Dezember 2026", [3, 5, 8]), ("8. Dezember 2026", range(3, 8)), ("December 2026 8", ()), ("31 Feb 2026", ()), ("July 13, 2017", ()),
    ("Thursday, July 13, 2017", ()), ("8 December 2026", ()), ("2026 December 8", ()),
]


def examples():
    model = load(os.path.join(HERE, WEIGHTS[1]))
    out = []
    for s, hide in EXAMPLES:
        iso, pr, maps = one(model, s, hide)
        look = np.round(maps[1].mean(0)[: len(iso)], 6).tolist()
        out.append(dict(source=s, hide=list(hide), covered="".join(s[i] for i in hide), output=iso, p=np.round(pr, 3).tolist(), look=look))
        print(f"{s!r:28} cover {out[-1]['covered']!r:12} {iso}  p = {np.round(pr[:10], 2)}")
    json.dump(out, open(os.path.join(HERE, "examples.json"), "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    {"table": table, "examples": examples, "subsets": subsets, "controls": controls}[sys.argv[1]]()
