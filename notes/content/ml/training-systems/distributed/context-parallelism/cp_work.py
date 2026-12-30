"""Attention work per rank under causal and document masks, for each way of
assigning tokens to context-parallel ranks.

    python3 cp_work.py --repo ../../../../../.. --commit dc2da9f --out work.json

Part 1 checks the closed forms for causal masking (contiguous, zigzag,
striped) against direct counts for every N from 2 to 16.

Part 2 packs real documents (the Markdown files under notes/content at a
fixed commit, one byte per token, as in the ZeRO measurement of the
Parallelism note) into sequences of S tokens with a document mask, and
counts, for each layout and N, the score entries each rank computes in total
and on the lockstep critical path of a ring (the sum over ring steps of the
largest per-rank step), and on a ring that may drift apart by one block
(ring_with_spare). No timing is involved.
"""

from __future__ import annotations

import argparse
import json
import subprocess

import numpy as np

# ---------------------------------------------------------------------------
# Layouts as arrays: rank_of[p] is the rank holding position p.


def rank_of(kind: str, S: int, N: int, doc_lens=None) -> np.ndarray:
    p = np.arange(S)
    if kind == "contiguous":
        return p // (S // N)
    if kind == "zigzag":
        j = p // (S // (2 * N))
        return np.where(j < N, j, 2 * N - 1 - j)
    if kind == "striped":
        return p % N
    if kind == "perdoc-zigzag":
        out = np.empty(S, dtype=np.int64)
        start = 0
        for L in doc_lens:
            k = L // (2 * N)
            j = np.arange(L) // k
            out[start : start + L] = np.where(j < N, j, 2 * N - 1 - j)
            start += L
        return out
    raise ValueError(kind)


def pair_entries(S, N, ranks, doc_start, real):
    """E[r, s] = number of (q, k) with rank(q) = r, rank(k) = s, k <= q and
    k in q's document, counting only real (non-padding) tokens."""
    E = np.zeros((N, N), dtype=np.int64)
    for s in range(N):
        ind = ((ranks == s) & real).astype(np.int64)
        P = np.concatenate([[0], np.cumsum(ind)])  # P[i] = keys of rank s in [0, i)
        F = P[np.arange(S) + 1] - P[doc_start]  # keys of rank s in [doc start, q]
        F = np.where(real, F, 0)
        E[:, s] = np.bincount(ranks, weights=F, minlength=N).astype(np.int64)
    return E


def summarize(E):
    N = E.shape[0]
    total = E.sum(axis=1)
    # Ring step i: rank r holds the K/V block of rank (r - i) mod N.
    steps = [max(E[r, (r - i) % N] for r in range(N)) for i in range(N)]
    return total, int(sum(steps))


def ring_with_spare(E):
    """Finish time of a ring in which every GPU holds the block it works on and
    the one arriving, with free transfers. A GPU sends its block while it
    works on it, so its next step waits only until its neighbour before has
    started on the next block and its neighbour after has made room."""
    N = E.shape[0]
    start = [0] * N
    for i in range(N):
        end = [start[r] + int(E[r, (r - i) % N]) for r in range(N)]
        start = [max(end[r], start[r - 1], start[(r + 1) % N]) for r in range(N)]
    return max(end)


# ---------------------------------------------------------------------------
# Part 1: closed forms for causal masking.


def closed_causal(kind, N, c):
    """Per-rank totals and lockstep critical path in score entries (one head)."""
    if kind == "contiguous":
        tot = [r * c * c + c * (c + 1) // 2 for r in range(N)]
        crit = c * (c + 1) // 2 + (N - 1) * c * c
    elif kind == "zigzag":
        k = c // 2
        tot = [2 * N * k * k + k] * N
        crit = (2 * k * k + k) + (N - 1) * 2 * k * k
    elif kind == "striped":
        tot = [N * c * (c - 1) // 2 + c * (r + 1) for r in range(N)]
        crit = N * c * (c + 1) // 2
    return tot, crit


def part1():
    checked = 0
    for N in range(2, 17):
        for c in (2, 4, 6, 8, 16, 64):
            S = N * c
            pos = np.arange(S)
            for kind in ("contiguous", "zigzag", "striped"):
                if kind == "zigzag" and c % 2:
                    continue
                ranks = rank_of(kind, S, N)
                E = pair_entries(S, N, ranks, np.zeros(S, dtype=np.int64), np.ones(S, dtype=bool))
                total, crit = summarize(E)
                tot_c, crit_c = closed_causal(kind, N, c)
                assert list(total) == tot_c, (kind, N, c, total, tot_c)
                assert crit == crit_c, (kind, N, c, crit, crit_c)
                checked += 1
            del pos
    return checked


# ---------------------------------------------------------------------------
# Part 2: real document lengths.


def doc_lengths(repo, commit):
    out = subprocess.run(["git", "-C", repo, "ls-tree", "-r", "-l", commit, "notes/content"], capture_output=True, text=True, check=True).stdout
    lens = []
    for line in out.splitlines():
        meta, path = line.split("\t")
        if path.endswith((".md", ".mdx")):
            lens.append(int(meta.split()[3]))
    return lens  # in git's path order


def pack(lens, S):
    """Concatenate documents and cut into sequences of exactly S tokens;
    a document cut at a boundary becomes two documents. Drops the remainder."""
    seqs, cur, room = [], [], S
    for L in lens:
        while L > 0:
            take = min(L, room)
            cur.append(take)
            L -= take
            room -= take
            if room == 0:
                seqs.append(cur)
                cur, room = [], S
    return seqs


def part2(lens, S, Ns):
    seqs = pack(lens, S)
    res = {"S": S, "sequences": len(seqs), "documents": len(lens), "tokens": int(sum(lens)), "by_N": {}}
    for N in Ns:
        agg = {}
        for kind in ("contiguous", "zigzag", "striped", "perdoc-zigzag", "ulysses"):
            tot_max = tot_mean = crit_sum = spare_sum = pad = 0.0
            for docs in seqs:
                if kind == "perdoc-zigzag":
                    padded = [L + (-L) % (2 * N) for L in docs]
                    Sp = sum(padded)
                    real = np.zeros(Sp, dtype=bool)
                    start = 0
                    for L, Lp in zip(docs, padded):
                        real[start : start + L] = True
                        start += Lp
                    dl = padded
                    pad += Sp - S
                else:
                    Sp, real, dl = S, np.ones(S, dtype=bool), docs
                bounds = np.cumsum([0] + dl)
                doc_start = np.repeat(bounds[:-1], dl)
                if kind == "ulysses":
                    # Every rank attends the whole sequence for H/N heads: total / N each.
                    ranks = rank_of("contiguous", Sp, N)
                    E = pair_entries(Sp, N, ranks, doc_start, real)
                    t = E.sum() / N
                    tot_max += t
                    tot_mean += t
                    crit_sum += t
                    spare_sum += t
                    continue
                ranks = rank_of(kind, Sp, N, dl)
                E = pair_entries(Sp, N, ranks, doc_start, real)
                total, crit = summarize(E)
                tot_max += total.max()
                tot_mean += total.mean()
                crit_sum += crit
                spare_sum += ring_with_spare(E)
            agg[kind] = {
                "max_over_mean_total": tot_max / tot_mean,
                "ring_critical_over_mean": crit_sum / tot_mean,
                "ring_with_spare_over_mean": spare_sum / tot_mean,
                "padding_fraction": pad / (S * len(seqs)),
            }
        res["by_N"][str(N)] = agg
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--commit", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    n = part1()
    print(f"closed forms match direct counts in {n} cases (N = 2..16)")
    lens = doc_lengths(args.repo, args.commit)
    out = {"closed_form_cases": n, "commit": args.commit}
    for S in (16384, 65536):
        r = part2(lens, S, (4, 8, 16))
        out[f"docs_S{S}"] = r
        print(f"S = {S}: {r['sequences']} sequences from {r['documents']} documents ({r['tokens']} tokens)")
        for N, agg in r["by_N"].items():
            line = "  ".join(f"{k} {v['max_over_mean_total']:.3f}/{v['ring_critical_over_mean']:.3f}" + (f" pad {v['padding_fraction']:.4f}" if v["padding_fraction"] else "") for k, v in agg.items())
            print(f"  N={N:>2}: (max/mean total, ring critical/mean) {line}")
    lens_sorted = sorted(lens)
    out["doc_length_quantiles"] = {q: lens_sorted[int(q * (len(lens) - 1))] for q in (0.1, 0.5, 0.9)}
    out["doc_length_quantiles"]["max"] = lens_sorted[-1]
    print("document length (bytes) quantiles:", out["doc_length_quantiles"])
    with open(args.out, "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
