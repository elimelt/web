from collections import Counter

import torch
from torch.autograd.graph import saved_tensors_hooks

import model


def saved_by_operation(block, *inputs):
    weights = {p.untyped_storage()._cdata
               for p in block.parameters()}
    held, by_operation = {}, Counter()

    def pack(t):
        s = t.untyped_storage()
        # Views share a storage: count it once.
        if s._cdata not in weights | held.keys():
            held[s._cdata] = t
            by_operation[model.LABEL[-1]] += s.nbytes()
        return t

    with saved_tensors_hooks(pack, lambda t: t):
        block(*inputs)
    return by_operation


if __name__ == "__main__":
    b, s, h, a, g, f = 2, 512, 512, 8, 2, 1792
    half = torch.bfloat16
    block = model.LlamaBlock(h, a, g, f).to(half)
    x = torch.randn(b, s, h, dtype=half, requires_grad=True)
    angles = model.rope_tables(s, h // a, half)
    saved = saved_by_operation(block, x, *angles)
    # The rotary tables are shared by all layers.
    del saved["RoPE"]
    for name, size in saved.items():
        n = size / (b * s * h)
        print(f"{name:16}{n:5.2f} {'#' * round(2 * n)}")
    print(f"{'total':16}{saved.total() / (b * s * h):5.2f}")
