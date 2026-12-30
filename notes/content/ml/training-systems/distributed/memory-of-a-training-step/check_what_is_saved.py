"""The printed listing against the closed forms of saved_tensors.py, for one
block of each kind.    python3 check_what_is_saved.py"""
import torch

import model
import saved_tensors as S
from what_is_saved import saved_by_operation

half = torch.bfloat16
cos, sin = model.rope_tables(S.s, S.d, half)
x = torch.randn(S.b, S.s, S.h, dtype=half, requires_grad=True)
got = saved_by_operation(model.LlamaBlock(S.h, S.a, S.g, S.f).to(half), x, cos, sin)
want = {k: v for k, v in S.llama_formula("fused", "sdpa").items() if v}
assert dict(got) | {"RoPE": 0} == want | {"RoPE": 0}, (got, want)

mask = torch.ones(S.s, S.s, dtype=torch.bool).tril()
got = saved_by_operation(model.GPTBlock(S.h, S.a, "eager", 0.1).to(half), x, mask)
del got["causal mask"]
want = {k: v for k, v in S.gpt_formula("eager", 0.1).items() if v}
assert dict(got) == want, (got, want)
print("ok")
