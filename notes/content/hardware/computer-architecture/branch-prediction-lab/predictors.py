"""The two predictors the note prints, in one function.

    python3 predictors.py TRACE.bin RESULT.json

history = 0 gives a plain table of 2-bit counters, history = log2(size) gives
gshare. Run as a script it replays a btrace trace and compares its miss counts
with predsim's, for tables of 64 to 65,536 counters.
"""
import json
import struct
import sys


def misses(trace, size, history):
    table = [1] * size  # 2 and 3 say taken
    recent = wrong = 0
    for pc, taken in trace:
        i = (pc ^ recent) % size
        wrong += (table[i] >= 2) != taken
        if taken:
            table[i] = min(table[i] + 1, 3)
        else:
            table[i] = max(table[i] - 1, 0)
        recent = (2 * recent + taken) % 2**history
    return wrong


def main():
    raw = open(sys.argv[1], "rb").read()
    trace = [(x >> 2, x & 1) for x in struct.unpack(f"<{len(raw) // 8}Q", raw)]
    want = {(r["predictor"], r["entries"]): r["misses"] for r in json.load(open(sys.argv[2]))["results"]}
    bad = 0
    for bits in range(6, 17):
        for name, history in (("bimodal", 0), ("gshare", bits)):
            got = misses(trace, 2**bits, history)
            bad += got != want[name, 2**bits]
            print(f"{name:>8} {2**bits:>6} {got:>8} {want[name, 2**bits]:>8}", "ok" if got == want[name, 2**bits] else "MISMATCH")
    sys.exit(bad > 0)


if __name__ == "__main__":
    main()
