"""A small encoder-decoder transformer trained from scratch to rewrite dates.

The source is a date as Unicode CLDR writes it in English, German, French,
Spanish, Italian, Dutch or Portuguese (Babel's full, long and medium patterns,
for example "Tuesday, 8 December 2026" or "8. Dezember 2026"); the target is
the ISO 8601 form "2026-12-08". The model follows Vaswani et al. (2017) at a
small scale: sinusoidal positions added to sqrt(d)-scaled embeddings shared by
encoder, decoder and the output layer, post-norm residual sublayers, ReLU
feed-forward blocks, and Adam with the paper's warmup schedule. Gradients come
from the autograd package; everything else is NumPy.

Commands (run from this directory, with numpy, autograd and babel installed):

  python xattn_lab.py train --seed 0 --out runs/encdec-s0   # about 6 CPU minutes
  python xattn_lab.py eval runs/encdec-s0                   # test-set metrics
  python xattn_lab.py export runs/encdec-s1 figure          # weights for the page
  python xattn_lab.py pack runs/encdec-s0 runs/s0           # int8 weights only

The experiments used seeds 0, 1 and 2 with the default arguments.
"""

import argparse
import datetime as dt
import gzip
import json
import os
import struct
import sys
import time

import autograd.numpy as anp
import numpy as np
from autograd import value_and_grad

LANGS = ("en", "de", "fr", "es", "it", "nl", "pt")
FORMATS = ("full", "long", "medium")
FIRST, LAST = dt.date(1900, 1, 1), dt.date(2099, 12, 31)
MAX_SRC = 40
TGT_LEN = 11  # ten ISO characters, then the end token
PAD, BOS, EOS = 0, 1, 2
SPECIAL = ["<pad>", "<s>", "</s>"]


# ---------------------------------------------------------------- data

def cldr_locales():
    """(locale, format) pairs of LANGS, without script subtags, whose pattern
    names the month; all-numeric patterns (dd.MM.y, MM/dd/y) are left out
    because their field order differs between locales."""
    from babel import Locale, localedata

    out = []
    for ident in sorted(localedata.locale_identifiers()):
        parts = ident.split("_")
        if parts[0] not in LANGS or any(len(p) == 4 for p in parts[1:]):
            continue
        loc = Locale.parse(ident)
        out += [(ident, f) for f in FORMATS if "MMM" in loc.date_formats[f].pattern]
    return out


def by_language(choices):
    groups = {}
    for loc, f in choices:
        groups.setdefault(loc.split("_")[0], []).append((loc, f))
    return [groups[k] for k in sorted(groups)]


def all_dates():
    n = (LAST - FIRST).days + 1
    return [FIRST + dt.timedelta(days=i) for i in range(n)]


def split_dates(seed=1234, n_test=2000):
    """A fixed set of test dates that never appears in training, in any format."""
    rng = np.random.default_rng(seed)
    days = all_dates()
    test = set(rng.choice(len(days), size=n_test, replace=False).tolist())
    train = [d for i, d in enumerate(days) if i not in test]
    return train, [days[i] for i in sorted(test)]


def render(date, locale, fmt):
    from babel import dates

    return dates.format_date(date, format=fmt, locale=locale)


def build_vocab(choices):
    chars = set("0123456789-")
    for loc, f in choices:
        for m in range(1, 13):
            for wd in range(7):
                chars.update(render(dt.date(2024, m, 1 + wd), loc, f))
    return SPECIAL + sorted(chars)


def make_pairs(dates_, choices, rng, n):
    """n random (source, target, locale, format) pairs: a language uniformly,
    then one of its (locale, format) pairs uniformly, then a date."""
    groups = by_language(choices)
    out = []
    for _ in range(n):
        d = dates_[rng.integers(len(dates_))]
        g = groups[rng.integers(len(groups))]
        loc, f = g[rng.integers(len(g))]
        s = render(d, loc, f)
        if len(s) <= MAX_SRC:
            out.append((s, d.isoformat(), loc, f))
    return out


def encode_batch(pairs, index):
    B = len(pairs)
    S = max(len(p[0]) for p in pairs)
    src = np.zeros((B, S), dtype=np.int64)
    for b, p in enumerate(pairs):
        src[b, : len(p[0])] = [index[c] for c in p[0]]
    tgt = np.array([[index[c] for c in p[1]] for p in pairs], dtype=np.int64)
    dec_in = np.concatenate([np.full((B, 1), BOS), tgt], axis=1)
    dec_out = np.concatenate([tgt, np.full((B, 1), EOS)], axis=1)
    return src, dec_in, dec_out


# ---------------------------------------------------------------- model

def sinusoid(T, d):
    pos = np.arange(T)[:, None]
    i = np.arange(0, d, 2)[None, :]
    ang = pos / np.power(10000.0, i / d)
    pe = np.zeros((T, d))
    pe[:, 0::2] = np.sin(ang)
    pe[:, 1::2] = np.cos(ang)
    return pe


def init_params(cfg, V, rng):
    d, f = cfg["d"], cfg["ff"]

    def lin(m, n):
        return rng.normal(0, 1, (m, n)) * np.sqrt(2.0 / (m + n))

    def attn(prefix, p):
        for k in "qkvo":
            p[f"{prefix}.w{k}"] = lin(d, d)
            p[f"{prefix}.b{k}"] = np.zeros(d)

    def ln(prefix, p):
        p[f"{prefix}.g"] = np.ones(d)
        p[f"{prefix}.b"] = np.zeros(d)

    def ffn(prefix, p):
        p[f"{prefix}.w1"] = lin(d, f)
        p[f"{prefix}.b1"] = np.zeros(f)
        p[f"{prefix}.w2"] = lin(f, d)
        p[f"{prefix}.b2"] = np.zeros(d)

    p = {"emb": rng.normal(0, d ** -0.5, (V, d))}
    for l in range(cfg["enc"]):
        attn(f"e{l}.sa", p); ln(f"e{l}.ln1", p); ffn(f"e{l}.ff", p); ln(f"e{l}.ln2", p)
    for l in range(cfg["dec"]):
        attn(f"d{l}.sa", p); ln(f"d{l}.ln1", p)
        attn(f"d{l}.ca", p); ln(f"d{l}.ln2", p)
        ffn(f"d{l}.ff", p); ln(f"d{l}.ln3", p)
    return p


def layer_norm(x, g, b, eps=1e-5):
    mu = anp.mean(x, axis=-1, keepdims=True)
    var = anp.mean((x - mu) ** 2, axis=-1, keepdims=True)
    return (x - mu) / anp.sqrt(var + eps) * g + b


def softmax(s):
    s = s - anp.max(s, axis=-1, keepdims=True)
    e = anp.exp(s)
    return e / anp.sum(e, axis=-1, keepdims=True)


def mha(p, prefix, xq, xkv, H, bias):
    """Multi-head attention; bias is added to the (B, 1|H, Tq, Tk) scores."""
    B, Tq, d = xq.shape
    Tk = xkv.shape[1]
    dh = d // H
    q = anp.reshape(xq @ p[prefix + ".wq"] + p[prefix + ".bq"], (B, Tq, H, dh)).transpose((0, 2, 1, 3))
    k = anp.reshape(xkv @ p[prefix + ".wk"] + p[prefix + ".bk"], (B, Tk, H, dh)).transpose((0, 2, 1, 3))
    v = anp.reshape(xkv @ p[prefix + ".wv"] + p[prefix + ".bv"], (B, Tk, H, dh)).transpose((0, 2, 1, 3))
    a = softmax(q @ k.transpose((0, 1, 3, 2)) / np.sqrt(dh) + bias)
    y = anp.reshape((a @ v).transpose((0, 2, 1, 3)), (B, Tq, d))
    return y @ p[prefix + ".wo"] + p[prefix + ".bo"], a


def ffn(p, prefix, x):
    return anp.maximum(0.0, x @ p[prefix + ".w1"] + p[prefix + ".b1"]) @ p[prefix + ".w2"] + p[prefix + ".b2"]


NEG = -1e9


def forward(p, cfg, src, dec_in, keep=False):
    """Logits (B, T, V) and, with keep, every attention map.

    The encoder reads src, with source padding hidden from every query; the
    decoder reads dec_in with a causal mask and attends to the encoder output
    through cross-attention, whose bias also hides source padding.
    """
    d, H = cfg["d"], cfg["heads"]
    E = p["emb"]
    maps = {}
    if cfg["arch"] == "encdec":
        S, T = src.shape[1], dec_in.shape[1]
        pad = np.where(src == PAD, NEG, 0.0)[:, None, None, :]
        x = E[src] * np.sqrt(d) + sinusoid(S, d)
        for l in range(cfg["enc"]):
            y, a = mha(p, f"e{l}.sa", x, x, H, pad)
            x = layer_norm(x + y, p[f"e{l}.ln1.g"], p[f"e{l}.ln1.b"])
            x = layer_norm(x + ffn(p, f"e{l}.ff", x), p[f"e{l}.ln2.g"], p[f"e{l}.ln2.b"])
            if keep:
                maps[f"e{l}.sa"] = a
        mem = x
        causal = np.triu(np.full((T, T), NEG), 1)[None, None]
        h = E[dec_in] * np.sqrt(d) + sinusoid(T, d)
        for l in range(cfg["dec"]):
            y, a = mha(p, f"d{l}.sa", h, h, H, causal)
            h = layer_norm(h + y, p[f"d{l}.ln1.g"], p[f"d{l}.ln1.b"])
            y, c = mha(p, f"d{l}.ca", h, mem, H, pad)
            h = layer_norm(h + y, p[f"d{l}.ln2.g"], p[f"d{l}.ln2.b"])
            h = layer_norm(h + ffn(p, f"d{l}.ff", h), p[f"d{l}.ln3.g"], p[f"d{l}.ln3.b"])
            if keep:
                maps[f"d{l}.sa"] = a
                maps[f"d{l}.ca"] = c
        return h @ E.T, maps
    raise ValueError(cfg["arch"])


def xent(p, cfg, src, dec_in, dec_out):
    logits, _ = forward(p, cfg, src, dec_in)
    logits = logits - anp.max(logits, axis=-1, keepdims=True)
    logp = logits - anp.log(anp.sum(anp.exp(logits), axis=-1, keepdims=True))
    B, T, V = logits.shape
    onehot = np.zeros((B, T, V))
    onehot[np.arange(B)[:, None], np.arange(T)[None, :], dec_out] = 1.0
    return -anp.sum(logp * onehot) / (B * T)


def greedy(p, cfg, src):
    """Greedy decoding of every row of src (B, S); returns the (B, 11) tokens."""
    B = src.shape[0]
    dec = np.full((B, 1), BOS)
    for _ in range(TGT_LEN):
        logits, _ = forward(p, cfg, src, dec)
        dec = np.concatenate([dec, logits[:, -1].argmax(-1)[:, None]], axis=1)
    return dec[:, 1:]


def n_params(p):
    return int(sum(v.size for v in p.values()))


# ---------------------------------------------------------------- training

def train(args):
    rng = np.random.default_rng(args.seed)
    locales = cldr_locales()
    vocab = build_vocab(locales)
    index = {c: i for i, c in enumerate(vocab)}
    train_dates, test_dates = split_dates()
    cfg = dict(arch=args.arch, d=args.d, heads=args.heads, ff=args.ff,
               enc=args.enc, dec=args.dec)
    p = init_params(cfg, len(vocab), rng)
    m = {k: np.zeros_like(v) for k, v in p.items()}
    v2 = {k: np.zeros_like(v) for k, v in p.items()}
    b1, b2, eps = 0.9, 0.98, 1e-9
    vg = value_and_grad(xent)
    val = make_pairs(test_dates, locales, np.random.default_rng(99), 512)
    vsrc, vin, vout = encode_batch(val, index)
    log = []
    t0 = time.process_time()
    os.makedirs(args.out, exist_ok=True)
    print(f"{cfg} params={n_params(p)} vocab={len(vocab)} locales={len(locales)}", flush=True)
    for step in range(1, args.steps + 1):
        batch = make_pairs(train_dates, locales, rng, args.batch)
        src, din, dout = encode_batch(batch, index)
        loss, g = vg(p, cfg, src, din, dout)
        lr = args.lr_scale * args.d ** -0.5 * min(step ** -0.5, step * args.warmup ** -1.5)
        for k in p:
            m[k] = b1 * m[k] + (1 - b1) * g[k]
            v2[k] = b2 * v2[k] + (1 - b2) * g[k] ** 2
            mh = m[k] / (1 - b1 ** step)
            vh = v2[k] / (1 - b2 ** step)
            p[k] = p[k] - lr * mh / (np.sqrt(vh) + eps)
        if step % 500 == 0 or step == args.steps:
            vl = float(xent(p, cfg, vsrc, vin, vout))
            pred = greedy(p, cfg, vsrc)
            acc = float(np.mean(np.all(pred == vout, axis=1)))
            rec = dict(step=step, loss=float(loss), val_loss=vl, val_exact=acc,
                       lr=lr, cpu_s=round(time.process_time() - t0, 1))
            log.append(rec)
            print(json.dumps(rec), flush=True)
    np.savez_compressed(os.path.join(args.out, "params.npz"), **p)
    meta = dict(cfg=cfg, vocab=vocab, seed=args.seed, steps=args.steps, batch=args.batch,
                warmup=args.warmup, lr_scale=args.lr_scale, params=n_params(p), locales=locales,
                cpu_s=round(time.process_time() - t0, 1), log=log,
                versions=dict(python=sys.version.split()[0], numpy=np.__version__,
                              babel=__import__("babel").__version__,
                              autograd=__import__("importlib.metadata").metadata.version("autograd")))
    with open(os.path.join(args.out, "meta.json"), "w") as fh:
        json.dump(meta, fh, indent=1, ensure_ascii=False)


def load_run(path):
    meta = json.load(open(os.path.join(path, "meta.json")))
    p = dict(np.load(os.path.join(path, "params.npz")))
    return meta, p


# ---------------------------------------------------------------- evaluation

def field_spans(src, date, locale, fmt):
    """Source character positions of the year, month, day and weekday fields.

    Babel's own tokenizer splits the locale's pattern into literal text and
    fields, and each field is formatted alone, which locates it even where a
    digit string repeats (8 August 2008)."""
    from babel import Locale
    from babel.dates import format_date, tokenize_pattern

    pattern = Locale.parse(locale).date_formats[fmt].pattern
    names = {"y": "year", "M": "month", "L": "month", "d": "day", "E": "weekday", "c": "weekday"}
    spans = {"year": [], "month": [], "day": [], "weekday": []}
    pos = 0
    pieces = []
    for kind, val in tokenize_pattern(pattern):
        if kind == "chars":
            piece, field = val, None
        else:
            ch, n = val
            piece, field = format_date(date, format=ch * n, locale=locale), names.get(ch)
        pieces.append(piece)
        if field:
            spans[field].extend(range(pos, pos + len(piece)))
        pos += len(piece)
    assert "".join(pieces) == src, ("".join(pieces), src)
    return spans


# Which source field each target position reads: YYYY-MM-DD then </s>.
TARGET_FIELD = ["year"] * 4 + [None] + ["month"] * 2 + [None] + ["day"] * 2 + [None]


def evaluate(path, n=3000):
    meta, p = load_run(path)
    cfg, vocab = meta["cfg"], meta["vocab"]
    index = {c: i for i, c in enumerate(vocab)}
    locales = meta["locales"]
    _, test_dates = split_dates()
    rng = np.random.default_rng(7)
    pairs = make_pairs(test_dates, locales, rng, n)
    by_fmt, by_lang = {}, {}
    exact = 0
    align = {}  # (layer, head, field) -> mass on that field when emitting its digits
    chance = {}  # field -> its share of the source characters (uniform attention)
    weekday = {}  # layer -> mass on the weekday name, in full formats
    chunks = [pairs[i : i + 250] for i in range(0, len(pairs), 250)]
    wrong = []
    field_err = {}  # field -> number of wrong outputs in which that field is wrong
    for chunk in chunks:
        src, din, dout = encode_batch(chunk, index)
        pred = greedy(p, cfg, src)
        ok = np.all(pred == dout, axis=1)
        exact += int(ok.sum())
        for (s, iso, loc, f), o, pr in zip(chunk, ok, pred):
            lang = loc.split("_")[0]
            by_fmt.setdefault(f, []).append(bool(o))
            by_lang.setdefault(lang, []).append(bool(o))
            if not o:
                got = "".join(vocab[i] for i in pr if i > 2)
                wrong.append(dict(src=s, want=iso, got=got, locale=loc, format=f))
                for name, sl in (("year", slice(0, 4)), ("month", slice(5, 7)), ("day", slice(8, 10))):
                    if got[sl] != iso[sl]:
                        field_err[name] = field_err.get(name, 0) + 1
        _, maps = forward(p, cfg, src, din, keep=True)
        for b, (s, iso, loc, f) in enumerate(chunk):
            spans = field_spans(s, dt.date.fromisoformat(iso), loc, f)
            for fld in ("year", "month", "day"):
                chance.setdefault(fld, []).append(len(spans[fld]) / len(s))
            if spans["weekday"]:
                chance.setdefault("weekday", []).append(len(spans["weekday"]) / len(s))
            for l in range(cfg["dec"]):
                c = maps[f"d{l}.ca"][b]  # (H, T, S)
                if spans["weekday"]:
                    # Mass on the weekday over the ten ISO positions and every head.
                    weekday.setdefault(l, []).append(float(c[:, :10, spans["weekday"]].sum(-1).mean()))
                for h in range(cfg["heads"]):
                    for t, fld in enumerate(TARGET_FIELD):
                        if fld is None:
                            continue
                        align.setdefault((l, h, fld), []).append(float(c[h, t, spans[fld]].sum()))
    res = dict(n=len(pairs), exact=exact / len(pairs),
               by_format={k: float(np.mean(v)) for k, v in by_fmt.items()},
               by_lang={k: float(np.mean(v)) for k, v in by_lang.items()},
               field_errors=field_err, wrong=wrong)
    if align:
        res["field_mass"] = {f"L{l + 1}H{h + 1}.{fld}": float(np.mean(v)) for (l, h, fld), v in sorted(align.items())}
        res["chance_mass"] = {k: float(np.mean(v)) for k, v in chance.items()}
        res["weekday_mass"] = {f"L{l + 1}": float(np.mean(v)) for l, v in sorted(weekday.items())}
    return res


# ---------------------------------------------------------------- export for the page

KEYS_ATTN = ["wq", "bq", "wk", "bk", "wv", "bv", "wo", "bo"]


def export_keys(cfg):
    keys = ["emb"]
    for l in range(cfg["enc"]):
        keys += [f"e{l}.sa.{k}" for k in KEYS_ATTN] + [f"e{l}.ln1.g", f"e{l}.ln1.b"]
        keys += [f"e{l}.ff.w1", f"e{l}.ff.b1", f"e{l}.ff.w2", f"e{l}.ff.b2", f"e{l}.ln2.g", f"e{l}.ln2.b"]
    for l in range(cfg["dec"]):
        keys += [f"d{l}.sa.{k}" for k in KEYS_ATTN] + [f"d{l}.ln1.g", f"d{l}.ln1.b"]
        keys += [f"d{l}.ca.{k}" for k in KEYS_ATTN] + [f"d{l}.ln2.g", f"d{l}.ln2.b"]
        keys += [f"d{l}.ff.w1", f"d{l}.ff.b1", f"d{l}.ff.w2", f"d{l}.ff.b2", f"d{l}.ln3.g", f"d{l}.ln3.b"]
    return keys


def quantize(p, cfg):
    """int8 weights with one float32 scale per column for every matrix; vectors as float32."""
    q, blobs = {}, []
    for k in export_keys(cfg):
        w = p[k]
        if w.ndim == 2:
            scale = np.maximum(np.abs(w).max(axis=0), 1e-12) / 127.0
            ints = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
            q[k] = ints.astype(np.float64) * scale.astype(np.float32).astype(np.float64)
            blobs.append(ints.tobytes() + scale.astype("<f4").tobytes())
        else:
            q[k] = w.astype(np.float32).astype(np.float64)
            blobs.append(w.astype("<f4").tobytes())
    return q, b"".join(blobs)


def ref_decode(p, cfg, vocab, text):
    """An independent incremental greedy decoder for one source string: the
    encoder runs once, each decoder layer computes its cross-attention keys and
    values once, and each step computes one new self-attention key and value per
    layer. Returns the tokens, top-3 probabilities and every attention row."""
    index = {c: i for i, c in enumerate(vocab)}
    ids = [index[c] for c in text if c in index]
    d, H = cfg["d"], cfg["heads"]
    dh = d // H
    E = p["emb"]

    def ln(x, k):
        mu = x.mean(-1, keepdims=True)
        return (x - mu) / np.sqrt(((x - mu) ** 2).mean(-1, keepdims=True) + 1e-5) * p[k + ".g"] + p[k + ".b"]

    def sm(s):
        e = np.exp(s - s.max(-1, keepdims=True))
        return e / e.sum(-1, keepdims=True)

    def heads(x):
        return x.reshape(x.shape[0], H, dh).transpose(1, 0, 2)

    S = len(ids)
    x = E[ids] * np.sqrt(d) + sinusoid(S, d)
    enc_maps = []
    for l in range(cfg["enc"]):
        a = f"e{l}.sa"
        q, k, v = (heads(x @ p[f"{a}.w{c}"] + p[f"{a}.b{c}"]) for c in "qkv")
        A = sm(q @ k.transpose(0, 2, 1) / np.sqrt(dh))
        enc_maps.append(A)
        y = (A @ v).transpose(1, 0, 2).reshape(S, d) @ p[f"{a}.wo"] + p[f"{a}.bo"]
        x = ln(x + y, f"e{l}.ln1")
        x = ln(x + np.maximum(0, x @ p[f"e{l}.ff.w1"] + p[f"e{l}.ff.b1"]) @ p[f"e{l}.ff.w2"] + p[f"e{l}.ff.b2"], f"e{l}.ln2")
    ck = [heads(x @ p[f"d{l}.ca.wk"] + p[f"d{l}.ca.bk"]) for l in range(cfg["dec"])]
    cv = [heads(x @ p[f"d{l}.ca.wv"] + p[f"d{l}.ca.bv"]) for l in range(cfg["dec"])]
    sk = [np.zeros((H, 0, dh)) for _ in range(cfg["dec"])]
    sv = [np.zeros((H, 0, dh)) for _ in range(cfg["dec"])]
    pe = sinusoid(TGT_LEN, d)
    tok, out, top = BOS, [], []
    self_rows = [[[] for _ in range(H)] for _ in range(cfg["dec"])]
    cross_rows = [[[] for _ in range(H)] for _ in range(cfg["dec"])]
    for t in range(TGT_LEN):
        h = (E[tok] * np.sqrt(d) + pe[t])[None]
        for l in range(cfg["dec"]):
            a = f"d{l}.sa"
            q, k, v = (heads(h @ p[f"{a}.w{c}"] + p[f"{a}.b{c}"]) for c in "qkv")
            sk[l] = np.concatenate([sk[l], k], axis=1)
            sv[l] = np.concatenate([sv[l], v], axis=1)
            A = sm(q @ sk[l].transpose(0, 2, 1) / np.sqrt(dh))
            y = (A @ sv[l]).transpose(1, 0, 2).reshape(1, d) @ p[f"{a}.wo"] + p[f"{a}.bo"]
            h = ln(h + y, f"d{l}.ln1")
            c = f"d{l}.ca"
            q = heads(h @ p[f"{c}.wq"] + p[f"{c}.bq"])
            C = sm(q @ ck[l].transpose(0, 2, 1) / np.sqrt(dh))
            y = (C @ cv[l]).transpose(1, 0, 2).reshape(1, d) @ p[f"{c}.wo"] + p[f"{c}.bo"]
            h = ln(h + y, f"d{l}.ln2")
            h = ln(h + np.maximum(0, h @ p[f"d{l}.ff.w1"] + p[f"d{l}.ff.b1"]) @ p[f"d{l}.ff.w2"] + p[f"d{l}.ff.b2"], f"d{l}.ln3")
            for hh in range(H):
                self_rows[l][hh].append(A[hh, 0].tolist())
                cross_rows[l][hh].append(C[hh, 0].tolist())
        logits = (h @ E.T)[0]
        pr = sm(logits)
        order = np.argsort(-pr)[:3]
        top.append([[int(i), float(pr[i])] for i in order])
        tok = int(order[0])
        out.append(tok)
        if tok == EOS:
            break
    return dict(text=text, ids=ids, out=out, top=top, self=self_rows, cross=cross_rows)


FIGURE_SOURCES = ["Tuesday, December 8, 2026", "8. Dezember 2026", "mercredi 30 septembre 1987",
                  "14 de julio de 1969", "3 Sept 2001", "1 de maio de 1900"]


def pack(p, cfg, vocab, outdir):
    """Writes outdir/model.bin.gz and returns the parameters as rounded."""
    q, blob = quantize(p, cfg)
    vb = "\x00".join(vocab[3:]).encode("utf-8")
    header = b"XATT" + struct.pack("<8I", len(vocab), cfg["d"], cfg["heads"], cfg["ff"], cfg["enc"], cfg["dec"], MAX_SRC, len(vb))
    os.makedirs(outdir, exist_ok=True)
    with gzip.GzipFile(os.path.join(outdir, "model.bin.gz"), "wb", mtime=0) as fh:
        fh.write(header + vb + blob)
    return q


def export(path, outdir, layer=1, head=2):
    """Writes the int8 model, the reference decodes the tests compare with, and
    the build-time run of the first source; layer and head (0-based) are the
    map the page opens on."""
    meta, p = load_run(path)
    cfg, vocab = meta["cfg"], meta["vocab"]
    q = pack(p, cfg, vocab, outdir)
    checks = [ref_decode(q, cfg, vocab, s) for s in FIGURE_SOURCES]
    r6 = lambda rows: [[[[round(w, 6) for w in r] for r in hd] for hd in ly] for ly in rows]
    r7 = lambda rows: [[[[round(w, 7) for w in r] for r in hd] for hd in ly] for ly in rows]
    small = [dict(c, self=r7(c["self"]), cross=r7(c["cross"]), top=[[[i, round(pr, 9)] for i, pr in t] for t in c["top"]]) for c in checks]
    with gzip.GzipFile(os.path.join(outdir, "figure-check.json.gz"), "wb", mtime=0) as fh:
        fh.write(json.dumps(dict(vocab=vocab, checks=small), ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    first = checks[0]
    initial = dict(prompt=first["text"], vocab=vocab, ids=first["ids"], out=first["out"],
                   top=[[[i, round(pr, 6)] for i, pr in t] for t in first["top"]],
                   self=r6(first["self"]), cross=r6(first["cross"]), layer=layer, head=head,
                   d=cfg["d"], heads=cfg["heads"], dec=cfg["dec"], params=meta["params"])
    with open(os.path.join(outdir, "initial.json"), "w") as fh:
        json.dump(initial, fh, ensure_ascii=False, separators=(",", ":"))
    full = evaluate_quantized(q, meta)
    for c in checks:
        print(c["text"], "->", "".join(vocab[i] for i in c["out"] if i > 2))
    print(json.dumps(dict(bytes=os.path.getsize(os.path.join(outdir, "model.bin.gz")), quantized=full)))


def evaluate_quantized(q, meta):
    tmp = dict(meta)
    import tempfile

    with tempfile.TemporaryDirectory() as d:
        np.savez(os.path.join(d, "params.npz"), **q)
        json.dump(tmp, open(os.path.join(d, "meta.json"), "w"))
        r = evaluate(d, n=1000)
    return dict(exact=r["exact"], n=r["n"])


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("train")
    t.add_argument("--seed", type=int, default=0)
    t.add_argument("--arch", choices=["encdec"], default="encdec")
    t.add_argument("--d", type=int, default=32)
    t.add_argument("--heads", type=int, default=4)
    t.add_argument("--ff", type=int, default=128)
    t.add_argument("--enc", type=int, default=2)
    t.add_argument("--dec", type=int, default=2)
    t.add_argument("--steps", type=int, default=3000)
    t.add_argument("--batch", type=int, default=64)
    t.add_argument("--warmup", type=int, default=200)
    t.add_argument("--lr-scale", type=float, default=0.4)
    t.add_argument("--out", required=True)
    e = sub.add_parser("eval")
    e.add_argument("run")
    x = sub.add_parser("export")
    x.add_argument("run")
    x.add_argument("outdir")
    x.add_argument("--layer", type=int, default=1)
    x.add_argument("--head", type=int, default=2)
    k = sub.add_parser("pack")
    k.add_argument("run")
    k.add_argument("outdir")
    a = ap.parse_args()
    if a.cmd == "train":
        train(a)
    elif a.cmd == "eval":
        r = evaluate(a.run)
        json.dump(r, open(os.path.join(a.run, "eval.json"), "w"), indent=1, ensure_ascii=False)
        print(json.dumps({k: v for k, v in r.items() if k != "wrong"}, ensure_ascii=False))
    elif a.cmd == "pack":
        meta, p = load_run(a.run)
        pack(p, meta["cfg"], meta["vocab"], a.outdir)
    else:
        export(a.run, a.outdir, a.layer, a.head)


if __name__ == "__main__":
    main()
