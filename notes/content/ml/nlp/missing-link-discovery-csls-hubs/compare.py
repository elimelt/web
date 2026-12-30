"""Cosine against CSLS, with three kinds of vectors.

The vectors are hashed letter groups, words weighted by rarity (tf-idf) and a
small trained encoder. The last two read exactly the same tokens of each note.
For each of the six combinations, gives every note its ten closest notes and
asks two things: how many of the note's existing links are among the ten, and
how many notes' lists the most listed note is in. Index pages, and notes that
are archived and so not on the site, are left out from the start: they are
neither asked about nor offered, and don't count as anybody's neighbour.

  python compare.py CONTENT MODEL
      CONTENT  the site's content folder at commit 8f9993f9
      MODEL    folder with all-MiniLM-L6-v2 as ONNX (model.onnx, tokenizer.json),
               from ../reading/information-retrieval-experiments/fetch.sh

Writes results.json here, and the figure's data beside the figure.
Needs numpy, onnxruntime and tokenizers. Nothing in it is random but the
bootstrap, which has a fixed seed.
"""
import base64
import json
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
FIGURE = HERE.parents[3] / "src/figures/ml/nlp/missing-link-discovery/two-lists/lists.json"
K = 10


def hashed():
    """The pipeline's no-download vectors, as export.py saved their cosines."""
    d = json.loads((HERE / "csls-hubs.json").read_text())
    n = d["n"]
    S = np.zeros((n, n))
    S[np.triu_indices(n, 1)] = np.frombuffer(base64.b64decode(d["upper"]), "<f2")
    return d["ids"], d["titles"], S + S.T


def read(content, name):
    return next(p for p in (content / f"{name}.mdx", content / f"{name}.md") if p.exists()).read_text()


def opening(text, links=True):
    """Title, description, headings and the first 1,500 characters of a note.

    Addresses of links are dropped, and without links the linked words too.
    """
    front = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    body = text[front.end():]
    if not links:
        body = re.sub(r"\[\[[^\]]*\]\]|\[[^\]\n]*\]\(/[^)]*\)", "", body)
    field = lambda k: (re.search(rf"^{k}: (.*)$", front[1], re.M) or ["", ""])[1]
    heads = ". ".join(h for h in re.findall(r"^##+ (.*)$", body, re.M) if h not in ("Related notes", "Sources"))
    body = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", body)
    body = re.sub(r"\]\([^)]*\)", "]", body)
    return f"{field('title')}. {field('description')} {heads[:400]} {body[:1500]}"


def tokenizer(model):
    from tokenizers import Tokenizer

    tok = Tokenizer.from_file(str(model / "tokenizer.json"))
    tok.enable_truncation(256)
    tok.enable_padding(length=256)
    return tok


def cut(texts, model):
    """As much of each text as the encoder gets to read."""
    return [t[: max(b for _, b in e.offsets)] for t, e in zip(texts, tokenizer(model).encode_batch(texts))]


def unit(X):
    return X / np.linalg.norm(X, axis=1, keepdims=True)


def words(texts, rarity=True):
    """Cosines between word vectors: (1 + ln count), times ln(N / notes with the word)."""
    counts = [Counter(re.findall(r"[a-z0-9]+", t.lower())) for t in texts]
    df = Counter(w for c in counts for w in c)
    col = {w: k for k, w in enumerate(df)}
    X = np.zeros((len(texts), len(col)))
    for i, c in enumerate(counts):
        for w, n in c.items():
            X[i, col[w]] = (1 + np.log(n)) * (np.log(len(texts) / df[w]) if rarity else 1)
    X = unit(X)
    return X @ X.T


def encoded(texts, model):
    """Cosines between mean-pooled all-MiniLM-L6-v2 vectors, 256 tokens at most."""
    import onnxruntime as ort

    tok = tokenizer(model)
    run = ort.InferenceSession(str(model / "model.onnx"), providers=["CPUExecutionProvider"])
    out = []
    for i in range(0, len(texts), 32):
        enc = tok.encode_batch(texts[i : i + 32])
        ids = np.array([e.ids for e in enc], dtype=np.int64)
        mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
        h = run.run(None, {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)})[0]
        out.append((h * mask[..., None]).sum(1) / mask.sum(1, keepdims=True))
    E = unit(np.concatenate(out))
    return E @ E.T


def centred(S):
    """The cosines after the mean vector is taken from every (unit) vector.

    All of it follows from the cosines: (a - m)(b - m) = ab - am - bm + mm.
    """
    G = S.copy()
    np.fill_diagonal(G, 1)
    m = G.mean(1)
    G = G - m[:, None] - m[None, :] + m.mean()
    d = np.sqrt(G.diagonal())
    return G / d[:, None] / d[None, :]


def order(M):
    """Every note's other notes, closest first; ties go to the earlier note."""
    M = M.copy()
    np.fill_diagonal(M, -np.inf)
    return np.argsort(-M, axis=1, kind="stable")[:, :-1]


def density(S):
    S = S.copy()
    np.fill_diagonal(S, -np.inf)
    return np.sort(S, axis=1)[:, -K:].mean(1)


def csls(S):
    r = density(S)
    return 2 * S - r[:, None] - r[None, :]


def main(content, model):
    ids, titles, S = hashed()
    text = {name: read(Path(content), name) for name in ids}
    hidden = lambda name: name.split("/")[-1] == "index" or re.search(r"^archive: true$", text[name], re.M)
    keep = [i for i, name in enumerate(ids) if not hidden(name)]
    n, total = len(keep), len(ids)
    ids, titles, S = [ids[i] for i in keep], [titles[i] for i in keep], S[np.ix_(keep, keep)]
    A = np.zeros((total, total), bool)
    for a, b in json.loads((HERE / "links.json").read_text()):
        A[a, b] = A[b, a] = True  # a link in either direction joins the pair
    A = A[np.ix_(keep, keep)]
    P = np.zeros((total, total), bool)
    for a, b in json.loads((HERE / "proposed.json").read_text()):
        P[a, b] = P[b, a] = True  # first linked on the program's word
    P = P[np.ix_(keep, keep)] & A
    has = np.flatnonzero(A.any(1))
    everyone = np.argsort(-(S.sum(1) - S.diagonal()), kind="stable")[:5]
    texts, bare = ([opening(text[name], links) for name in ids] for links in (True, False))
    same, same_bare = cut(texts, Path(model)), cut(bare, Path(model))
    T, W = encoded(texts, Path(model)), words(same)

    results = {"notes": n, "notes_with_links": len(has), "linked_pairs": int(A.sum() // 2), "k": K, "chance": round(K / (n - 1), 3)}
    # Pairs that stay two clicks apart, through a third note, without their own link.
    results["linked_pairs_sharing_a_neighbour"] = int((A & (A.astype(int) @ A.astype(int) > 0)).sum() // 2)
    results["closest_to_all_hashed"] = [[ids[i], round(S[i].sum() / (n - 1), 3)] for i in everyone]

    def share(M):
        """Of each linked note's links, the share among its ten; and how many lists every note is in."""
        ten = order(M)[:, :K]
        return np.array([A[i, ten[i]].sum() / A[i].sum() for i in has]), np.bincount(ten.ravel(), minlength=n)

    def gain(new, old):
        d = new - old
        rng = np.random.default_rng(0)
        means = d[rng.integers(0, len(d), (10000, len(d)))].mean(1)
        return {
            "points": round(100 * d.mean(), 1),
            "interval_95": [round(100 * x, 1) for x in np.percentile(means, [2.5, 97.5])],
            "better": int((d > 0).sum()),
            "worse": int((d < 0).sum()),
        }

    lists, found = {}, {}
    for vectors, sim in (("hashed", S), ("words", W), ("encoder", T)):
        for score, M in (("cosine", sim), ("csls", csls(sim))):
            top = order(M)
            place = np.argsort(np.column_stack([np.arange(n), top]), axis=1)  # place[j, i]: where i stands in j's order
            ten = top[:, :K]
            f, N = share(M)
            found[vectors, score] = f
            busiest = np.argsort(-N, kind="stable")[:5]
            results[f"{vectors} {score}"] = {
                "recall_at_10": round(f.mean(), 3),
                "busiest": [[ids[i], int(N[i]), int(sum(A[j, i] for j in range(n) if i in ten[j]))] for i in busiest],
                "in_no_list": int((N == 0).sum()),
            }
            lists[f"{vectors} {score}"] = [[[int(j), int(place[j, i])] for j in ten[i]] for i in range(n)]
        results[f"{vectors} gain"] = gain(found[vectors, "csls"], found[vectors, "cosine"])

    # What explains the differences: each of these is one change to a row above.
    others = {
        "hashed, mean vector taken away": centred(S),
        "words, not weighted by rarity": words(same, rarity=False),
        "words, all of the opening": words(texts),
        "words, linked words removed": words(same_bare),
        "encoder, linked words removed": encoded(bare, Path(model)),
    }
    for name, M in others.items():
        f, N = share(M)
        found[name] = f
        results[name] = {"recall_at_10": round(f.mean(), 3), "busiest": int(N.max())}
    results["differences"] = {
        name: gain(found[a], found[b])
        for name, a, b in (
            ("words over encoder", ("words", "cosine"), ("encoder", "cosine")),
            ("words over encoder with csls", ("words", "cosine"), ("encoder", "csls")),
            ("words over encoder, linked words removed", "words, linked words removed", "encoder, linked words removed"),
            ("rarity over plain words", ("words", "cosine"), "words, not weighted by rarity"),
            ("mean taken away over csls, hashed", "hashed, mean vector taken away", ("hashed", "csls")),
        )
    }
    # The table again without the pairs that the program is known to have proposed.
    own = A & ~P
    some = np.flatnonzero(own.any(1))
    mine = {k: np.array([own[i, [j for j, _ in lists[" ".join(k)][i]]].sum() / own[i].sum() for i in some]) for k in list(found)[:6]}
    results["without the program's pairs"] = {
        "pairs_left_out": int(P.sum() // 2),
        "recall_at_10": {" ".join(k): round(f.mean(), 3) for k, f in mine.items()},
        "words over encoder": gain(mine["words", "cosine"], mine["encoder", "cosine"]),
        "words over encoder with csls": gain(mine["words", "cosine"], mine["encoder", "csls"]),
    }
    (HERE / "results.json").write_text(json.dumps(results, indent=1) + "\n")
    linked = [[int(j) for j in np.flatnonzero(A[i])] for i in range(n)]
    data = {"ids": ids, "titles": titles, "linked": linked, "lists": lists}
    FIGURE.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n")
    return ids, S, W, T, A


if __name__ == "__main__":
    main(*sys.argv[1:])
