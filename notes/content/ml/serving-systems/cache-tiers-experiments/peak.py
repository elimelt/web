"""How fast a GPU at its peak could make K,V, counting the weights' work and then attention's too.  python peak.py

For each token: two operations per parameter; and in each layer, for every
token before it, a multiply and an add per number of the query with a key, and
again with a value: 4 x width. The mean token of n has n / 2 before it.
"""
import json
import os


def work(params, layers, width, tokens):
    """Operations per token: on the weights, and in attention."""
    return 2 * params, 4 * width * layers * tokens / 2


def equal_at(params, layers, width):
    """Prompt length at which attention costs as much as the weights."""
    return 2 * params / (2 * width * layers)


LLAMA32_3B = dict(params=3.21e9, layers=28, width=3072)
LLAMA3_8B = dict(params=8.03e9, layers=32, width=4096)
H100, A100 = 989e12, 312e12  # operations a second in 16 bits, NVIDIA data sheets
KV_3B, KV_8B = 114_688, 131_072  # bytes of K,V per token

weights, attention = work(**LLAMA32_3B, tokens=80_000)
by_weights = H100 / weights * KV_3B / 1e9
by_both = H100 / (weights + attention) * KV_3B / 1e9
print(f"H100, Llama 3.2 3B, 80,000 tokens: {by_weights:.1f} GB/s by the weights, {by_both:.1f} with attention")
print(f"PCIe 5 against that: {64 / by_weights:.1f} and {64 / by_both:.1f} times; measured, over {54 / 3.5:.1f}")
print(f"at 1,000 tokens attention adds {work(**LLAMA32_3B, tokens=1000)[1] / weights:.0%}")
print(f"attention equals the weights at {equal_at(**LLAMA32_3B):,.0f} tokens (3B), {equal_at(**LLAMA3_8B):,.0f} (8B)")
w8, a8 = work(**LLAMA3_8B, tokens=8000)
print(f"A100, Llama-3-8B: {32e9 / (A100 / w8 * KV_8B):.1f} times by the weights; at 8,000 tokens attention adds {a8 / w8:.0%}")
print(f"1,000 tokens at 23.2 GB/s: {1000 * KV_3B / 1e6:.0f} MB in {1000 * KV_3B / 23.2e6:.1f} ms")

assert (round(by_weights), round(by_both, 1)) == (18, 5.6)
assert [round(64 / by_weights, 1), round(64 / by_both)] == [3.6, 11] and 54 / 3.5 > 15
assert round(equal_at(**LLAMA32_3B), -3) == 37_000 and round(equal_at(**LLAMA3_8B), -3) == 61_000
assert round(32e9 / (A100 / w8 * KV_8B), 1) == 12.6

moved = 1000 * KV_3B / 1e6  # MB
assert [round(moved / gb_s, 1) for gb_s in (23.2, 13.5, 55)] == [4.9, 8.5, 2.1]
# The parts of a hit that aren't transfer come on top of both times, so this is the most that host memory can win by.
assert round(4.9 / 2.1, 1) < 64 / by_weights

# How long a 7.68 TB drive rated for one full write a day for five years lasts, from the replay of the chat trace.
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ssd_writes.json")) as f:
    writes = json.load(f)
for name, uses, kv in [("chat", 1, KV_8B), ("chat", 2, KV_8B), ("api", 2, KV_8B), ("chat", 2, 147_456)]:  # the last is Qwen3-8B
    a_day = writes[f"bailian-{name} 64 GiB, used {uses}+ times"]["tb_per_day"] * kv / KV_8B / 7.68
    print(f"{name}, used {uses}+ times, {kv // 1024} KiB a token: {a_day:.1f} full writes a day, worn out in {60 / a_day:.0f} months")
