"""Counts GPT-2's parameters and the multiply-adds of one cached step.

  python gpt2_size.py
"""

VOCAB, CONTEXT = 50257, 1024
for d, layers in [(768, 12), (1024, 24), (1280, 36), (1600, 48)]:
    linear = lambda a, b: a * b + b
    block = linear(d, 3 * d) + linear(d, d) + linear(d, 4 * d) + linear(4 * d, d) + 2 * 2 * d
    total = VOCAB * d + CONTEXT * d + layers * block + 2 * d
    weights = layers * 12 * d * d + VOCAB * d
    attention = layers * 2 * CONTEXT * d
    print(f"{layers} layers, d = {d}: tokens {VOCAB * d / 1e6:.1f}M, positions {CONTEXT * d / 1e6:.1f}M, "
          f"a block {block / 1e6:.1f}M, blocks {layers * block / 1e6:.1f}M, total {total / 1e6:.1f}M; "
          f"a step at {CONTEXT}: weights {weights / 1e6:.0f}M, attention {attention / 1e6:.0f}M, "
          f"equal at {weights / (layers * 2 * d):,.0f} tokens")
