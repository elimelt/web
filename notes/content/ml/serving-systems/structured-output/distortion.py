"""How token masking reshapes a model's distribution, measured on T5 v1.1.

At every place in the Go blog where the next word is one of a set L of Go
type names, give T5 the preceding text and constrain the continuation to
" w" followed by a word boundary, for w in L. Every token path that spells
such a continuation is enumerated (183 tree nodes, prompt independent), the
decoder is run on all of them, and two distributions over L are computed
exactly:

  exact   Q(w) = P(w | continuation is in L), summing every tokenization
  masked  the distribution that per-step masking produces: at each node the
          allowed tokens are renormalized and sampling continues, which is
          what a grammar engine attached to a sampler does

Writes results.json (aggregates) and figure.json (full trees for a few
prompts, so the page can recompute both distributions).

Usage, from notes/:
  python3 content/ml/serving-systems/structured-output/distortion.py CKPT.npz SPM.model TEXT_DIR
"""

import hashlib
import json
import platform
import re
import sys
import time
from pathlib import Path

import numpy as np
import sentencepiece as spm

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "quantization"))
from t5 import Model, rms_norm, softmax  # noqa: E402

L = ["int", "int8", "int16", "int32", "int64", "uint", "uint8", "uint16", "uint32", "uint64",
     "float32", "float64", "string", "bool", "byte", "rune", "error", "any"]
W = [" " + w for w in L]
CONTEXT = 127          # encoder tokens before EOS
WORD = re.compile(r"[A-Za-z0-9_]")
EOS, PAD, UNK = 1, 0, 2
FIGURE_PROMPTS = 4


def build_tree(txt):
    """Nodes are token paths whose text is a prefix of some " w". For each node:
    continue edges (token -> child) and terminal tokens grouped by word."""
    V = len(txt)
    nodes = [{"path": (), "text": ""}]
    i = 0
    while i < len(nodes):
        nd = nodes[i]
        s = nd["text"]
        cont, term = [], {}
        for tid in range(V):
            if tid in (PAD, UNK, EOS):
                continue
            u = txt[tid]
            if not u:
                continue
            t = s + u
            if any(x.startswith(t) for x in W):
                cont.append((tid, len(nodes)))
                nodes.append({"path": nd["path"] + (tid,), "text": t})
                continue
            for k, x in enumerate(W):
                if t.startswith(x) and len(t) > len(x) and not WORD.match(t[len(x)]):
                    term.setdefault(k, []).append(tid)
                    break
        if s in W:
            term.setdefault(W.index(s), []).append(EOS)
        nd["cont"] = cont
        nd["term"] = {k: np.asarray(v) for k, v in term.items()}
        i += 1
    return nodes


def node_probs(model, enc, nodes):
    """Next-token distribution at every node (float64). Each node adds one token
    to its parent's sequence, so the decoder runs one position per node and
    reuses the parent's self-attention keys and values (a KV cache over the
    tree). Checked against model.decode on full sequences by check_tree()."""
    p = model.p
    H = model.heads
    n = len(nodes)
    parent = [-1] * n
    for i, nd in enumerate(nodes):
        for _, c in nd["cont"]:
            parent[c] = i
    depth = [len(nd["path"]) for nd in nodes]
    tok = [nd["path"][-1] if nd["path"] else PAD for nd in nodes]
    maxd = max(depth)
    bias_full = model._pos_bias("dec", maxd + 1, maxd + 1)[0]  # [H, T, T]
    Tk = enc.shape[1]
    ck = [model.linear(f"dec.{i}.cross.k", enc)[0].reshape(Tk, H, -1).transpose(1, 0, 2) for i in range(model.n_dec)]
    cv = [model.linear(f"dec.{i}.cross.v", enc)[0].reshape(Tk, H, -1).transpose(1, 0, 2) for i in range(model.n_dec)]
    K = [[None] * n for _ in range(model.n_dec)]  # per layer, per node: [H, d+1, dh]
    Vc = [[None] * n for _ in range(model.n_dec)]
    out = [None] * n
    for d in range(maxd + 1):
        idx = [i for i in range(n) if depth[i] == d]
        x = p["shared/embedding"][[tok[i] for i in idx]][:, None, :]  # [B, 1, D]
        B = len(idx)
        for li in range(model.n_dec):
            b = f"decoder/block_{li:03d}"
            h = rms_norm(x, p[f"{b}/layer_000/layer_norm/scale"])
            q = model.linear(f"dec.{li}.attn.q", h).reshape(B, H, -1)
            k = model.linear(f"dec.{li}.attn.k", h).reshape(B, H, 1, -1)
            v = model.linear(f"dec.{li}.attn.v", h).reshape(B, H, 1, -1)
            if d > 0:
                k = np.concatenate([np.stack([K[li][parent[i]] for i in idx]), k], axis=2)
                v = np.concatenate([np.stack([Vc[li][parent[i]] for i in idx]), v], axis=2)
            for j, i in enumerate(idx):
                K[li][i] = k[j]
                Vc[li][i] = v[j]
            s_ = np.einsum("bhd,bhtd->bht", q, k) + bias_full[:, d, :d + 1][None]
            a = np.einsum("bht,bhtd->bhd", softmax(s_), v).reshape(B, 1, -1)
            x = x + model.linear(f"dec.{li}.attn.o", a)
            h = rms_norm(x, p[f"{b}/layer_001/layer_norm/scale"])
            q = model.linear(f"dec.{li}.cross.q", h).reshape(B, H, -1)
            s_ = np.einsum("bhd,htd->bht", q, ck[li])
            a = np.einsum("bht,htd->bhd", softmax(s_), cv[li]).reshape(B, 1, -1)
            x = x + model.linear(f"dec.{li}.cross.o", a)
            x = x + model._ffn(f"dec.{li}.ffn", rms_norm(x, p[f"{b}/layer_002/layer_norm/scale"]))
        x = rms_norm(x, p["decoder/final_layer_norm/scale"])
        logits = (x[:, 0] @ p["decoder/logits/kernel"]).astype(np.float64)
        logits -= logits.max(-1, keepdims=True)
        pr = np.exp(logits)
        pr /= pr.sum(-1, keepdims=True)
        for j, i in enumerate(idx):
            out[i] = pr[j]
    return out


def check_tree(model, enc, nodes, probs, count=12):
    """The tree decoder must agree with full-sequence decoding."""
    worst = 0.0
    for i in range(0, len(nodes), max(1, len(nodes) // count)):
        dec = np.asarray([[PAD] + list(nodes[i]["path"])], dtype=np.int64)
        lg = model.decode(enc, dec)[0, -1].astype(np.float64)
        lg -= lg.max()
        ref = np.exp(lg) / np.exp(lg).sum()
        worst = max(worst, float(np.abs(ref - probs[i]).max()))
    return worst


def compress(nodes, probs, canon):
    """Per node: continue edges with prob, terminal mass per word, and how much of
    each is canonical. This is all the page needs to recompute both distributions."""
    rows = []
    for i, nd in enumerate(nodes):
        p = probs[i]
        rows.append({
            "cont": [(tid, child, float(p[tid])) for tid, child in nd["cont"]],
            "term": {k: float(p[v].sum()) for k, v in nd["term"].items()},
            "term_canon": {k: float(p[v].sum()) if canon[i] == k else 0.0 for k, v in nd["term"].items()},
            "term_max": {k: float(p[v].max()) for k, v in nd["term"].items()},
        })
    return rows


def canonical_nodes(nodes, sp):
    """canon[i] = word index k if node i's path is exactly sp.encode(w_k); terminal
    tokens there that start with the boundary are canonical. Tokens that fold the
    word's last letters into the boundary count as non-canonical."""
    want = {tuple(sp.encode(w)): k for k, w in enumerate(L)}
    return [want.get(nd["path"], -1) for nd in nodes]


def solve(rows, txt=None):
    """Exact Q and masked distribution over L from compressed rows."""
    n = len(rows)
    K = len(L)
    # exact: forward path probabilities from the root
    reach = np.zeros(n)
    reach[0] = 1.0
    exact = np.zeros(K)
    exact_canon = np.zeros(K)
    masked = np.zeros(K)
    masked_canon = np.zeros(K)
    mreach = np.zeros(n)
    mreach[0] = 1.0
    for i in range(n):  # nodes are in BFS order, children after parents
        r = rows[i]
        z = sum(pp for _, _, pp in r["cont"]) + sum(r["term"].values())
        for tid, child, pp in r["cont"]:
            reach[child] += reach[i] * pp
            if z > 0:
                mreach[child] += mreach[i] * pp / z
        for k, pp in r["term"].items():
            exact[int(k)] += reach[i] * pp
            exact_canon[int(k)] += reach[i] * r["term_canon"][k]
            if z > 0:
                masked[int(k)] += mreach[i] * pp / z
                masked_canon[int(k)] += mreach[i] * r["term_canon"][k] / z
    PL = exact.sum()
    return {
        "PL": PL,
        "exact": exact / PL,
        "exact_canon_share": exact_canon.sum() / PL,
        "masked": masked / masked.sum(),
        "masked_canon_share": masked_canon.sum() / masked.sum(),
        "canon_only": exact_canon / exact_canon.sum() if exact_canon.sum() > 0 else exact_canon,
    }


def greedy(rows):
    """Masked greedy decoding: take the single most likely allowed token at each
    node. A terminal token ends the word it completes."""
    i = 0
    while True:
        r = rows[i]
        best_c = max(r["cont"], key=lambda e: e[2], default=None)
        best_t = max(r["term_max"].items(), key=lambda e: e[1], default=None)
        if best_t is not None and (best_c is None or best_t[1] >= best_c[2]):
            return int(best_t[0])
        i = best_c[1]


def write_figure(model, occ, per, nodes, canon, sp, txt):
    """figure.json: full trees for the three most distorted of the first 200
    prompts in hash order, plus the least distorted one."""
    fig_pick = sorted(range(len(occ)), key=lambda i: hashlib.sha256(
        f"{occ[i]['post']}:{i}".encode()).hexdigest())
    trees = []
    sig = lambda x: float(f"{x:.6g}")
    pool = fig_pick[:200]
    pool.sort(key=lambda i: -per[i]["tv"])
    chosen = pool[:FIGURE_PROMPTS - 1] + [min(fig_pick[:200], key=lambda i: per[i]["tv"])]
    for i in chosen:
        o = occ[i]
        enc = model.encode(np.asarray([o["ids"]], dtype=np.int64))
        rows = compress(nodes, node_probs(model, enc, nodes), canon)
        # round first, then solve, so the page recomputes from identical inputs
        rows = [{"cont": [(t, c, sig(p)) for t, c, p in r["cont"]],
                 "term": {k: sig(v) for k, v in r["term"].items()},
                 "term_canon": {k: sig(v) for k, v in r["term_canon"].items()}} for r in rows]
        res = solve(rows)
        trees.append({
            "word": o["word"], "ctx": o["ctx_tail"], "post": o["post"],
            "rows": [{"cont": [[c[1], sig(c[2])] for c in r["cont"]],
                      "term": {str(k): sig(v) for k, v in r["term"].items()},
                      "canon": {str(k): sig(v) for k, v in r["term_canon"].items() if v > 0}}
                     for r in rows],
            "exact": [float(f"{x:.9g}") for x in res["exact"]],
            "masked": [float(f"{x:.9g}") for x in res["masked"]],
        })
    fig = {"words": L, "text": [nd["text"] for nd in nodes],
           "pieces": [sp.id_to_piece(nd["path"][-1]) if nd["path"] else "" for nd in nodes],
           "parent": [next((j for j, m in enumerate(nodes) if any(c == i for _, c in m["cont"])), -1) for i in range(len(nodes))],
           "prompts": trees}
    (HERE / "figure.json").write_text(json.dumps(fig, separators=(",", ":")))


def occurrences(sp, text_dir):
    go = json.load(open(Path(text_dir) / "goblog.json"))
    go.sort(key=lambda d: d["name"])
    pat = re.compile(r"(?<= )(" + "|".join(sorted(L, key=len, reverse=True)) + r")(?=[^A-Za-z0-9_])")
    out = []
    for d in go:
        t = d["text"].replace("\n", " ")
        for m in pat.finditer(t):
            ctx = t[:m.start() - 1]
            ids = sp.encode(ctx)[-CONTEXT:]
            if len(ids) < 32:
                continue
            out.append({"post": d["name"], "word": m.group(1), "ids": ids + [EOS],
                        "ctx_tail": ctx[-80:]})
    return out


def main(ckpt, spm_path, text_dir):
    t0 = time.time()
    sp = spm.SentencePieceProcessor(model_file=spm_path)
    txt = [sp.id_to_piece(i).replace("▁", " ") for i in range(sp.get_piece_size())]
    nodes = build_tree(txt)
    canon = canonical_nodes(nodes, sp)
    model = Model(ckpt)
    occ = occurrences(sp, text_dir)
    per = []
    for n, o in enumerate(occ):
        enc = model.encode(np.asarray([o["ids"]], dtype=np.int64))
        probs = node_probs(model, enc, nodes)
        if n == 0:
            tree_check = check_tree(model, enc, nodes, probs)
            print("tree decoder max abs diff vs full decode:", tree_check, flush=True)
        rows = compress(nodes, probs, canon)
        res = solve(rows)
        k_true = L.index(o["word"])
        g = greedy(rows)
        per.append({
            "word": o["word"],
            "PL": float(res["PL"]),
            "q_true": float(res["exact"][k_true]),
            "m_true": float(res["masked"][k_true]),
            "exact_argmax": L[int(np.argmax(res["exact"]))],
            "masked_argmax": L[int(np.argmax(res["masked"]))],
            "greedy": L[g],
            "tv": float(0.5 * np.abs(res["exact"] - res["masked"]).sum()),
            "tv_canon": float(0.5 * np.abs(res["exact"] - res["canon_only"]).sum()),
            "exact_canon_share": float(res["exact_canon_share"]),
            "masked_canon_share": float(res["masked_canon_share"]),
        })
        if n % 100 == 0:
            print(n, len(occ), f"{time.time() - t0:.0f}s", flush=True)
    write_figure(model, occ, per, nodes, canon, sp, txt)

    def agg(sel):
        sel = list(sel)
        a = lambda key: float(np.mean([p[key] for p in sel]))
        return {
            "n": len(sel),
            "exact_argmax_acc": float(np.mean([p["exact_argmax"] == p["word"] for p in sel])),
            "masked_argmax_acc": float(np.mean([p["masked_argmax"] == p["word"] for p in sel])),
            "greedy_acc": float(np.mean([p["greedy"] == p["word"] for p in sel])),
            "mean_q_true": a("q_true"), "mean_m_true": a("m_true"),
            "tv_mean": a("tv"), "tv_median": float(np.median([p["tv"] for p in sel])),
            "tv_p90": float(np.percentile([p["tv"] for p in sel], 90)),
            "tv_canon_mean": a("tv_canon"),
            "PL_median": float(np.median([p["PL"] for p in sel])),
            "exact_canon_share_mean": a("exact_canon_share"),
            "masked_canon_share_mean": a("masked_canon_share"),
            "masked_canon_share_min": float(min(p["masked_canon_share"] for p in sel)),
        }

    words = sorted({p["word"] for p in per})
    results = {
        "L": L, "tree_check_max_abs": tree_check, "tree_nodes": len(nodes), "max_depth": max(len(nd["path"]) for nd in nodes),
        "all": agg(per),
        "by_word": {w: agg(p for p in per if p["word"] == w) for w in words},
        "not_any": agg(p for p in per if p["word"] != "any"),
        "by_PL": {f"{lo:g}-{hi:g}": agg(p for p in per if lo <= p["PL"] < hi)
                  for lo, hi in ((0, 0.01), (0.01, 0.1), (0.1, 0.5), (0.5, 1.01))
                  if any(lo <= p["PL"] < hi for p in per)},
        "env": {"python": platform.python_version(), "numpy": np.__version__, "machine": platform.machine(),
                "seconds": round(time.time() - t0)},
    }
    (HERE / "distortion.json").write_text(json.dumps(results, indent=1))
    (HERE / "distortion-prompts.json").write_text(json.dumps(per, separators=(",", ":")))
    print(json.dumps(results["all"], indent=1))
    print(json.dumps(results["not_any"], indent=1))


def figure_only(ckpt, spm_path, text_dir):
    """Rewrite figure.json from distortion-prompts.json without rerunning every prompt."""
    sp = spm.SentencePieceProcessor(model_file=spm_path)
    txt = [sp.id_to_piece(i).replace("\u2581", " ") for i in range(sp.get_piece_size())]
    nodes = build_tree(txt)
    per = json.loads((HERE / "distortion-prompts.json").read_text())
    occ = occurrences(sp, text_dir)
    assert len(occ) == len(per) and all(o["word"] == p["word"] for o, p in zip(occ, per))
    write_figure(Model(ckpt), occ, per, nodes, canonical_nodes(nodes, sp), sp, txt)


if __name__ == "__main__":
    if sys.argv[1] == "--figure-only":
        figure_only(*sys.argv[2:5])
    else:
        main(*sys.argv[1:4])
