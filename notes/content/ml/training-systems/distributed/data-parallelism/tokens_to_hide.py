"""How many tokens per GPU make the backward pass as long as the AllReduce, and
the other computed numbers of the note's last sections.

  backward pass   4 P T / (u F)            4 FLOPs per parameter and token
  AllReduce       2 (N-1)/N g P / beta     g bytes per parameter; N = 8 inside
                                           one machine, many everywhere else
  equal when      T = (N-1)/N g u F / (2 beta)   the parameters P cancel
"""

F, U = 989e12, 0.55

print("tokens per GPU            16-bit   32-bit gradients")
for name, beta, part in (
    ("8 GPUs, NVLink 450 GB/s  ", 450e9, 7 / 8),
    ("8 adapters per 8 GPUs    ", 8 * 50e9, 1),
    ("1 adapter per copy       ", 50e9, 1),
):
    print(name, *(f"{part * g * U * F / (2 * beta):9,.0f}" for g in (2, 4)))
print("at 366 GB/s, as measured on 64 H100s:", round(2 * U * F / (2 * 366e9)))
print("with recomputation in the backward pass, 6 FLOPs: a factor of", round(4 / 6, 2))


def step(T, k, P=8.03e9, g=2, beta=400e9):
    """Compute time and waiting of one optimizer step of k microbatches of T tokens."""
    forward, backward = 2 * P * T / (U * F), 4 * P * T / (U * F)
    return k * (forward + backward), max(0.0, 2 * g * P / beta - backward)


half = 2 * U * F / (2 * 400e9) / 2
for k in (1, 4):
    c, w = step(half, k)
    print(f"half the tokens, {k} microbatch(es): waiting is {w / (c + w):.1%} of the step")

# Llama 3 8B: 128,256 x 4,096 embedding, 32 layers, 8.03 B parameters.
emb, total = 128256 * 4096, 8.03e9
T = 2 * U * F / (2 * 400e9)
print(f"embedding {emb / 1e6:.0f} M parameters, {emb / total:.1%}; 16-bit {2 * emb / 1e9:.2f} GB, {2 * emb / 2**20:.0f} MiB")
print(f"its AllReduce {2 * 2 * emb / 400e9 * 1e3:.1f} ms; backward at {T:,.0f} tokens {4 * total * T / (U * F) * 1e3:.0f} ms")

crit = {"Zhang 1.2 B": 2**11.31 * 512, "Merrill plateau": 4096 * 4096}
for name, b in crit.items():
    print(f"{name}: {b / 1e6:.2f} M tokens; over {T:,.0f} and {2 * T:,.0f} tokens per GPU: {b / T:,.0f} and {b / 2 / T:,.0f} GPUs")
