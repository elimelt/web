"""A row built to cancel SONET's scrambler, with and without x^43 + 1 in front.

One row of an STS-3c payload is 2,080 bits. It is filled with the scrambler's
own 127-bit sequence. The sender can't choose where in the sequence a row
starts, so each alignment is tried. Prints one JSON object; needs nothing beyond the standard library.
"""
import json
import random


def sonet(n, state=127):
    """1 + x^6 + x^7 from seven ones, as in every SONET frame."""
    s = [state >> i & 1 for i in range(7)]
    out = []
    for _ in range(n):
        out.append(s[6])
        s = [s[5] ^ s[6]] + s[:6]
    return out


def flat(bits):
    """Length of the longest run of equal bits."""
    best = run = 1
    for a, b in zip(bits, bits[1:]):
        run = run + 1 if a == b else 1
        best = max(best, run)
    return best


def x43(data, state):
    """Self-synchronising scrambler of RFC 2615; state is the last 43 bits sent."""
    line = list(state)
    for bit in data:
        line.append(bit ^ line[-43])
    return line[43:]


def main():
    n = 2080
    seq = sonet(n + 127)
    row = seq[:n]
    bare = [flat([p ^ s for p, s in zip(row, seq[k:])]) for k in range(127)]
    rng = random.Random(2615)
    guarded = []
    for i in range(127 * 80):
        state = [rng.getrandbits(1) for _ in range(43)]
        k = i % 127
        guarded.append(flat([p ^ s for p, s in zip(x43(row, state), seq[k:])]))
    print(json.dumps({
        "row_bits": n,
        "alignments": 127,
        "bare_flat_whole_row": sum(b == n for b in bare),
        "bare_longest_otherwise": max(b for b in bare if b != n),
        "guarded_rows": len(guarded),
        "guarded_longest": max(guarded),
        "guarded_median": sorted(guarded)[len(guarded) // 2],
    }, indent=1))


if __name__ == "__main__":
    main()
