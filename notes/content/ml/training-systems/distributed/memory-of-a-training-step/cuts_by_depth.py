"""The least activation memory that cuts can reach in a model of L Llama 3 8B
layers, in bytes per token and hidden unit, against saving every layer's
input. Arithmetic only.    python3 cuts_by_depth.py

A layer saves 41.03 and an input is 2. With k cuts, run j holds j inputs and
its own layers. When the backward pass starts, the k inputs, the layers after
the last cut and the loss are held together. The loss takes 4 + 12 V / h, or
nothing if it is computed in small slices.
"""
from functools import lru_cache

LAYER, INPUT = 41.03, 2.0
LOSS = 4 + 12 * 128256 / 4096


def least(L, loss=0.0):
    """The lowest peak, and the runs that reach it; the last one is kept."""
    @lru_cache(None)
    def rest(j, left):
        best = ((j - 1) * INPUT + left * LAYER + loss, (left,))
        for n in range(1, left + 1):
            here = j * INPUT + n * LAYER
            if here >= best[0]:
                break
            peak, runs = rest(j + 1, left - n)
            best = min(best, (max(here, peak), (n, *runs)), key=lambda b: b[0])
        return best
    return rest(1, L)


def every_input(L, loss=0.0):
    return L * INPUT + max(LAYER, loss)


if __name__ == "__main__":
    for loss in (0.0, LOSS):
        for L in (16, 32, 80):
            peak, runs = least(L, loss)
            print(f"loss {loss:3.0f}, {L:2d} layers: every input {every_input(L, loss):5.1f}, best cuts {peak:5.1f}, runs {runs[:-1]}, kept {runs[-1]}")
