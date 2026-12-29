"""Record append on three copies of a file, after section 3.3 of the GFS paper.

A second implementation of the figure's model (src/figures/systems/
distributed-systems/case-studies/google-file-system/read-back/model.ts), and
the place where the note's claims about readers are checked.

    python3 append_model.py            checks the claims, prints the counts
    python3 append_model.py --fixture  prints append_runs.json for the figure's test

A chunk is 56 bytes instead of 64 MB. The primary takes requests one at a time.
A record that doesn't fit makes every copy fill the chunk up, and goes to the
next one. A disk that fails has written the bytes before the failure. If it is
the primary's, nothing is forwarded (section 3.1, step 7). The offset is used up either way. The
writer tries again after the next request of the other writer. Bytes that a copy
never wrote read as zero, as a hole in a Linux file does.
"""
import hashlib
import inspect
import itertools
import json
import random
import sys

import append_faults_model as old
from read_back import checksum, pack, read

CHUNK = 56
RECORDS = [("a1", "rainbow"), ("b1", "sunspot"), ("a2", "owl"), ("b2", "comet"), ("a3", "tides")]
START = [(2, 22)]


def append_all(records, faults, retry=True, chunk=CHUNK):
    """faults: (copy, offset in the file). Returns the copies and a log."""
    faults = set(faults)
    copies = [bytearray() for _ in range(3)]
    queue = [(r, 1) for r in records]
    end, log = 0, []
    while queue:
        (rid, word), attempt = queue.pop(0)
        data = pack(rid, word)
        left = chunk - end % chunk
        if len(data) > left:
            log.append(("pad", 0, end, end + left, []))
            end += left
            for c in copies:
                c.extend(bytes(end - len(c)))
        start, end = end, end + len(data)
        failed = []
        for r in range(3):
            if r and failed and failed[0] == 0:
                break
            bad = [o for o in range(start, end) if (r, o) in faults]
            stop = bad[0] if bad else end
            if bad:
                faults.discard((r, stop))
                failed.append(r)
            if stop > start:
                copies[r].extend(bytes(start - len(copies[r])))
                copies[r].extend(data[: stop - start])
        log.append((rid, attempt, start, end, failed))
        if failed and retry:
            other = bool(queue) and queue[0][0][0][0] != rid[0]
            queue.insert(int(other), ((rid, word), attempt + 1))
    return [bytes(c) for c in copies], log


# --- the same reader with lines left out -----------------------------------

LINES = {
    "check": ["        if checksum(body) != crc:", "            i += 1", "            continue"],
    "id": ["        key = body[-2:]"],
    "last": ["        found.pop(key, None)"],
}


def reader(*on):
    """read() from read_back.py without the lines that aren't switched on."""
    text = inspect.getsource(read)
    for name, lines in LINES.items():
        block = "\n".join(lines) + "\n"
        assert text.count(block) == 1, name
        if name not in on:
            text = text.replace(block, "")
    scope = {"checksum": checksum}
    exec(text, scope)
    return scope["read"]


ALL = ("check", "id", "last")
SETS = [tuple(n for n, b in zip(ALL, bits) if b) for bits in itertools.product((0, 1), repeat=3)]


def show(data):
    return data.decode("latin1").replace("\0", ".")


def fixture():
    """Each run as the start of a SHA-256 of its log, bytes and readings."""
    rng = random.Random(1)
    faultsets = [[], START] + [[(r, o)] for r in range(3) for o in range(2 * CHUNK)]
    faultsets += [[(rng.randrange(3), rng.randrange(3 * CHUNK)) for _ in range(rng.randint(2, 7))] for _ in range(200)]
    out = []
    for faults in faultsets:
        for retry in (True, False):
            copies, log = append_all(RECORDS, faults, retry)
            reads = [[[show(w) for w in reader(*s)(c)] for c in copies] for s in SETS]
            run = json.dumps([log, [show(c) for c in copies], reads], separators=(",", ":"))
            out.append([faults, int(retry), hashlib.sha256(run.encode()).hexdigest()[:12]])
    return {"sets": ["+".join(s) for s in SETS], "runs": out}


def enough(faults):
    """For each choice of lines: every word once from every copy, and one order."""
    words = sorted(w.encode() for _, w in RECORDS)
    copies, _ = append_all(RECORDS, faults)
    out = {}
    for s in SETS:
        got = [reader(*s)(c) for c in copies]
        out["+".join(s)] = (all(sorted(g) == words for g in got), len({tuple(g) for g in got}) == 1)
    return out


def check():
    # the page's puzzle: which lines return every word once from every copy
    result = enough(START)
    assert [s for s, (once, _) in result.items() if once] == ["check+id", "check+id+last"]
    assert not result["check+id"][1] and result["check+id+last"][1]
    print("the file on the page, by the lines switched on:")
    for s, (once, order) in result.items():
        print(f"  {s or 'none':14} every word once: {'yes' if once else 'no':3}  one order: {'yes' if order else 'no'}")

    skip = inspect.getsource(read).replace("            i += 1\n            continue\n        key", "            i += 5 + n\n            continue\n        key")
    assert skip != inspect.getsource(read)
    scope = {"checksum": checksum}
    exec(skip, scope)
    skip = scope["read"]

    words = sorted(w.encode() for _, w in RECORDS)
    one, two = [], []
    spots = [(r, o) for r in range(3) for o in range(2 * CHUNK)]
    orders_differ = same = pairs = fail = same_skip = 0
    first, last = reader("check", "id"), reader(*ALL)
    for faults in itertools.chain(([s] for s in spots), itertools.combinations(spots, 2)):
        copies, log = append_all(RECORDS, faults)
        pairs += 1
        if not any(e[4] for e in log):
            continue  # the byte is padding or was never written
        fail += 1
        same_skip += all(skip(c) == last(c) for c in copies)
        got = [first(c) for c in copies]
        assert all(sorted(g) == words for g in got), faults
        orders_differ += len({tuple(g) for g in got}) > 1
        got = [last(c) for c in copies]
        assert all(sorted(g) == words for g in got), faults
        assert len({tuple(g) for g in got}) == 1, faults
        same += 1
        done = [e for e in log if e[0] != "pad" and not e[4]]
        assert sorted(e[0] for e in done) == sorted(r for r, _ in RECORDS)
        for rid, _, a, b, _ in done:  # acknowledged: whole, same offset, all copies
            assert len({c[a:b] for c in copies}) == 1
            assert copies[0][a:b] == pack(rid, dict(RECORDS)[rid])
    print(f"{pairs} choices of one or two bytes; a write fails in {fail}")
    print(f"  every word once from every copy, first copy of a record kept: {fail}; copies in different orders: {orders_differ}")
    print(f"  every word once, last copy kept, same order everywhere: {same}")
    print(f"  same words when the reader skips a bad record by its length: {same_skip}")

    ghosts = 0
    for s in spots:  # writers that don't try again
        copies, log = append_all(RECORDS, [s], retry=False)
        failed = [e for e in log if e[4]]
        if failed:
            ghosts += len({tuple(last(c)) for c in copies}) > 1
    print(f"  one failure, no second try: copies differ for good in {ghosts} of {sum(bool([e for e in append_all(RECORDS, [s], False)[1] if e[4]]) for s in spots)}")

    # against the older model of one chunk (append_faults_model.py)
    n = 0
    ops = [(r, "ab".index(r[0]), "append", len(pack(r, w)), None) for r, w in RECORDS]
    old.CHUNK = CHUNK
    for r in range(3):
        for o in range(CHUNK):
            _, log = append_all(RECORDS, [(r, o)])
            if any(e[0] == "pad" and e[2] <= o < e[3] for e in log):
                continue
            chunk, _, _ = old.run(ops, {(r, o): 1})
            copies, _ = append_all(RECORDS, [(r, o)])
            packed = {i: pack(i, w) for i, w in RECORDS}
            for c, cells in zip(copies, chunk):
                want = bytes(packed[x[0]][x[2]] if isinstance(x, tuple) else 0 for x in cells)
                assert c[:CHUNK].ljust(CHUNK, b"\0") == want, (r, o)
            n += 1
    print(f"  first chunk equal to append_faults_model.py: {n} single failures")


if __name__ == "__main__":
    if "--fixture" in sys.argv:
        json.dump(fixture(), sys.stdout, separators=(",", ":"))
    else:
        check()
