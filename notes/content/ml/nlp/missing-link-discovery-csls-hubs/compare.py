"""Cosine against CSLS, hashed vectors against a trained encoder.

For each of the four combinations, gives every note its ten closest notes and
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


def opening(text):
    """Title, description, headings and the first 1,500 characters of a note."""
    front = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    body = text[front.end():]
    field = lambda k: (re.search(rf"^{k}: (.*)$", front[1], re.M) or ["", ""])[1]
    heads = ". ".join(h for h in re.findall(r"^##+ (.*)$", body, re.M) if h not in ("Related notes", "Sources"))
    body = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", body)
    body = re.sub(r"\]\([^)]*\)", "]", body)
    return f"{field('title')}. {field('description')} {heads[:400]} {body[:1500]}"


def encoded(texts, model):
    """Cosines between mean-pooled all-MiniLM-L6-v2 vectors, 256 tokens at most."""
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tok = Tokenizer.from_file(str(model / "tokenizer.json"))
    tok.enable_truncation(256)
    tok.enable_padding(length=256)
    run = ort.InferenceSession(str(model / "model.onnx"), providers=["CPUExecutionProvider"])
    out = []
    for i in range(0, len(texts), 32):
        enc = tok.encode_batch(texts[i : i + 32])
        ids = np.array([e.ids for e in enc], dtype=np.int64)
        mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
        h = run.run(None, {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)})[0]
        out.append((h * mask[..., None]).sum(1) / mask.sum(1, keepdims=True))
    E = np.concatenate(out)
    E /= np.linalg.norm(E, axis=1, keepdims=True)
    return E @ E.T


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
    has = np.flatnonzero(A.any(1))
    everyone = np.argsort(-(S.sum(1) - S.diagonal()), kind="stable")[:5]
    T = encoded([opening(text[name]) for name in ids], Path(model))

    results = {"notes": n, "notes_with_links": len(has), "linked_pairs": int(A.sum() // 2), "k": K, "chance": round(K / (n - 1), 3)}
    results["closest_to_all_hashed"] = [[ids[i], round(S[i].sum() / (n - 1), 3)] for i in everyone]
    lists, found = {}, {}
    for vectors, sim in (("hashed", S), ("encoder", T)):
        for score, M in (("cosine", sim), ("csls", csls(sim))):
            top = order(M)
            place = np.argsort(np.column_stack([np.arange(n), top]), axis=1)  # place[j, i]: where i stands in j's order
            ten = top[:, :K]
            N = np.bincount(ten.ravel(), minlength=n)
            f = found[vectors, score] = np.array([A[i, ten[i]].sum() / A[i].sum() for i in has])
            busiest = np.argsort(-N, kind="stable")[:5]
            results[f"{vectors} {score}"] = {
                "recall_at_10": round(f.mean(), 3),
                "busiest": [[ids[i], int(N[i]), int(sum(A[j, i] for j in range(n) if i in ten[j]))] for i in busiest],
                "in_no_list": int((N == 0).sum()),
            }
            lists[f"{vectors} {score}"] = [[[int(j), int(place[j, i])] for j in ten[i]] for i in range(n)]
        d = found[vectors, "csls"] - found[vectors, "cosine"]
        rng = np.random.default_rng(0)
        means = d[rng.integers(0, len(d), (10000, len(d)))].mean(1)
        results[f"{vectors} gain"] = {
            "points": round(100 * d.mean(), 1),
            "interval_95": [round(100 * x, 1) for x in np.percentile(means, [2.5, 97.5])],
            "better": int((d > 0).sum()),
            "worse": int((d < 0).sum()),
        }
    (HERE / "results.json").write_text(json.dumps(results, indent=1) + "\n")
    linked = [[int(j) for j in np.flatnonzero(A[i])] for i in range(n)]
    data = {"ids": ids, "titles": titles, "linked": linked, "lists": lists}
    FIGURE.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n")
    return ids, S, T, A


if __name__ == "__main__":
    main(*sys.argv[1:])
