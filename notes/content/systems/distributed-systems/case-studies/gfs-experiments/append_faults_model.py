"""Independent reference for the GFS append and write figure
(plugins/mdx/src/components/gfs-append-faults).

Re-implements the figure's model of one 64 MiB chunk with a primary (P) and
two secondaries (A, B): two clients whose requests reach the primary
alternately, writes at a client-chosen offset, record appends at the
primary's end of chunk with padding when a record does not fit, and failures
placed on a replica at an offset (a failing replica writes the mutation up to
that MiB; a failing primary forwards nothing; the client retries after the
other client's next request, at most three attempts). It runs every single
failure point (replica x MiB) for three operation sets and prints the JSON
fixture used by plugins/mdx/test/gfs-append-faults.test.mjs (cell
contents as the first 16 hex digits of a SHA-256 of their encoding).
"""
import hashlib
import json

CHUNK, MAX_ATTEMPTS = 64, 3
NAMES = "PAB"

OPSETS = {
    "append": [("r1", 0, "append", 16, None), ("r2", 1, "append", 12, None), ("r3", 0, "append", 14, None), ("r4", 1, "append", 16, None)],
    "write": [("w1", 0, "write", 24, 4), ("w2", 1, "write", 24, 16), ("w3", 0, "write", 12, 46)],
    "two-appends": [("r1", 0, "append", 16, None), ("r2", 1, "append", 12, None)],
}


def run(ops, faults):
    chunk = [[None] * CHUNK for _ in range(3)]  # None, "pad" or (op, attempt, part)
    budget = dict(faults)  # (replica, mib) -> failures left
    by_client = [[o for o in ops if o[1] == c] for c in (0, 1)]
    queue = []
    for i in range(max(len(q) for q in by_client)):
        for q in by_client:
            if i < len(q):
                queue.append((q[i], 1))
    end, log, results = 0, [], []

    def apply(lo, hi, value):
        failed = []
        for r in range(3):
            if r and any(f[0] == 0 for f in failed):
                break
            stop = hi
            for i in range(lo, hi):
                if budget.get((r, i), 0) > 0:
                    budget[(r, i)] -= 1
                    stop = i
                    failed.append((r, i))
                    break
            for i in range(lo, stop):
                chunk[r][i] = value(i)
        return failed

    while queue:
        (oid, client, kind, size, offset), attempt = queue.pop(0)
        if kind == "append":
            if end + size > CHUNK:
                if end < CHUNK:
                    failed = apply(end, CHUNK, lambda i: "pad")
                    log.append((oid, attempt, "pad", end, CHUNK, failed))
                    end = CHUNK
                results.append(f"{oid}:next")
                continue
            lo = end
        else:
            lo = offset
        hi = min(CHUNK, lo + size)
        failed = apply(lo, hi, lambda i, lo=lo: (oid, attempt, i - lo))
        end = max(end, hi)
        log.append((oid, attempt, kind, lo, hi, failed))
        if not failed:
            results.append(f"{oid}:ok@{lo}")
        elif attempt >= MAX_ATTEMPTS:
            results.append(f"{oid}:error")
        else:
            j = next((k for k, (o, _) in enumerate(queue) if o[1] != client), None)
            queue.insert(0 if j is None else j + 1, ((oid, client, kind, size, offset), attempt + 1))
    return chunk, log, results


def states(ops, chunk, log):
    size = {o[0]: o[3] for o in ops}
    failed_attempts = {(o, a) for (o, a, k, lo, hi, f) in log if f}
    failed_extent = set()
    for (o, a, k, lo, hi, f) in log:
        if f and k != "pad":
            failed_extent.update(range(lo, hi))
    out = []
    for i in range(CHUNK):
        c = chunk[0][i]
        if any(chunk[r][i] != c for r in range(3)):
            out.append("inconsistent")
        elif c is None:
            out.append("inconsistent" if i in failed_extent else "empty")
        elif c == "pad":
            out.append("padding")
        elif (c[0], c[1]) in failed_attempts:
            out.append("inconsistent")
        else:
            lo = i - c[2]
            whole = lo + size[c[0]] <= CHUNK and all(chunk[r][j] == (c[0], c[1], j - lo) for r in range(3) for j in range(lo, lo + size[c[0]]))
            out.append("defined" if whole else "undefined")
    runs = []
    for i, s in enumerate(out):
        if runs and runs[-1][0] == s:
            runs[-1][2] = i + 1
        else:
            runs.append([s, i, i + 1])
    return " ".join(f"{s}[{a},{b})" for s, a, b in runs)


def reads(ops, cells):
    size = {o[0]: o[3] for o in ops}
    kind = {o[0]: o[2] for o in ops}
    out, seen, i = [], set(), 0
    while i < CHUNK:
        c = cells[i]
        j = i + 1
        if isinstance(c, tuple):
            while j < CHUNK and cells[j] == (c[0], c[1], c[2] + j - i):
                j += 1
            whole = c[2] == 0 and j - i == size[c[0]]
            if kind[c[0]] == "write" or whole:
                out.append(c[0] + ("(dup)" if c[0] in seen else "") + ("" if whole else "(part)"))
                seen.add(c[0])
        else:
            while j < CHUNK and cells[j] == c:
                j += 1
        i = j
    return " ".join(out)


def summary(ops, faults):
    chunk, log, results = run(ops, faults)
    cells = "|".join(",".join("." if c is None else "p" if c == "pad" else f"{c[0]}.{c[1]}.{c[2]}" for c in row) for row in chunk)
    return {
        "results": " ".join(results),
        "regions": states(ops, chunk, log),
        "reads": [reads(ops, row) for row in chunk],
        "cells": hashlib.sha256(cells.encode()).hexdigest()[:16],
    }


def main():
    cases = []
    for name, ops in OPSETS.items():
        for count in ((1, 3) if name == "write" else (1,)):
            for r in range(3):
                for i in range(CHUNK):
                    cases.append({"set": name, "replica": r, "at": i, "count": count, **summary(ops, {(r, i): count})})
    print(json.dumps({"source": "content/systems/distributed-systems/case-studies/gfs-experiments/append_faults_model.py", "cases": cases}))


if __name__ == "__main__":
    main()
