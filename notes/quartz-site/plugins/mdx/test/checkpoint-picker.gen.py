"""Independent reference for the checkpoint picker's test.

Simulates one forward and backward pass of the 16-layer model as a list of
live tensors (each layer's saved activations, alpha bytes, and each kept
segment input, beta bytes), allocating and freeing them in the order PyTorch's
non-reentrant checkpoint does for segments [s_j, s_{j+1}): layers before the
first checkpoint save their activations in the forward pass; a checkpointed
segment keeps only its input; in the backward pass each segment, last first,
is recomputed, its layers' backward passes free their activations, and its
input is freed when the segment is done. Records the peak of live bytes.

Writes checkpoint-picker.fixture.json: random placements with their peaks and
recomputed layer counts, and for every checkpoint count the lowest peak over
all 2^16 placements (brute force). Run from this directory:
python3 -I checkpoint-picker.gen.py
"""
import json, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
seg = json.load(open(os.path.join(HERE, "../../../../content/ml/training-systems/distributed/memory-of-a-training-step/segments.json")))
ALPHA, BETA, L = seg["alpha"], seg["beta"], seg["config"]["L"]


def peak(marks):
    live = {}  # name -> bytes
    hi = 0

    def note():
        nonlocal hi
        hi = max(hi, sum(live.values()))

    starts = [i for i in range(L) if marks[i]]
    first = starts[0] if starts else L
    for l in range(L):
        if l < first:
            live[("act", l)] = ALPHA
        elif marks[l]:
            live[("in", l)] = BETA
        note()
    bounds = starts + [L]
    for j in reversed(range(len(starts))):
        a, b = bounds[j], bounds[j + 1]
        for l in range(a, b):
            live[("act", l)] = ALPHA
            note()
        for l in reversed(range(a, b)):
            del live[("act", l)]
        del live[("in", a)]
        note()
    for l in reversed(range(first)):
        del live[("act", l)]
        note()
    assert not live
    return hi, L - first


rng = random.Random(16)
cases = []
for _ in range(120):
    p = rng.choice([0.1, 0.25, 0.5, 0.8])
    marks = [rng.random() < p for _ in range(L)]
    pk, rec = peak(marks)
    cases.append({"marks": "".join("1" if m else "0" for m in marks), "peak": pk, "recomputed": rec})

lowest = {}
for mask in range(1 << L):
    marks = [(mask >> i) & 1 == 1 for i in range(L)]
    c = sum(marks)
    pk, _ = peak(marks)
    if c not in lowest or pk < lowest[c]:
        lowest[c] = pk
json.dump({"cases": cases, "lowest": [lowest[c] for c in range(L + 1)]}, open(os.path.join(HERE, "checkpoint-picker.fixture.json"), "w"))
print("wrote", len(cases), "cases; lowest", [round(lowest[c] / 2**20, 2) for c in range(L + 1)])
