"""The least activation memory that cuts can reach in a model of L Llama 3 8B
layers, in bytes per token and hidden unit, against saving every layer's
input. Arithmetic only.    python3 cuts_by_depth.py

A layer saves 41.03 and an input is 2. With k cuts, run j holds j inputs and
its own layers, and the layers after the last cut hold k inputs and themselves.
"""
from functools import lru_cache

LAYER, INPUT = 41.03, 2.0


def least(L):
    @lru_cache(None)
    def rest(j, left):
        """Lowest peak over runs j, j+1, ... and the kept layers, for `left` layers."""
        best = (j - 1) * INPUT + left * LAYER  # no more cuts: keep them all
        for n in range(1, left + 1):
            here = j * INPUT + n * LAYER
            if here >= best:
                break
            best = min(best, max(here, rest(j + 1, left - n)))
        return best
    return rest(1, L)


if __name__ == "__main__":
    for L in (16, 32, 80):
        print(f"{L:3d} layers: every input {L * INPUT + LAYER:6.1f}, best cuts {least(L):6.1f}")
