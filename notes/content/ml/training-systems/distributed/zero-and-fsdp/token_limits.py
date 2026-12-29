"""The arithmetic behind the note: token limits, ring delays, Llama 3 8B sizes."""

FLOPS = 0.55 * 989e12  # H100, dense BF16, at an assumed 55% of peak
NET, NVLINK = 50e9, 450e9  # bytes per second, one direction


def tokens(fwd, bwd, link=NET, bwd_flops=4):
    """Tokens per GPU at which both passes hide their bytes per weight.
    The forward pass takes 2 FLOP per weight and token, the backward pass 4,
    or 6 if it recomputes the forward pass."""
    return max(fwd / 2, bwd / bwd_flops) * FLOPS / link


for name, fwd, bwd in [
    ("DDP, 16-bit gradients", 0, 4),
    ("sharded, 16-bit gradients", 2, 4),
    ("DDP, 32-bit gradients", 0, 8),
    ("sharded, 32-bit gradients", 2, 6),
]:
    # Whole 8-GPU machines send everything once, over eight adapters.
    print(f"{name:27} {tokens(fwd, bwd):7.0f}   whole machines {tokens(fwd, bwd, 8 * NET):6.0f}   "
          f"recomputing {tokens(fwd, bwd, bwd_flops=6):7.0f}")

for g in (2, 4):
    print(f"bytes per weight and adapter, {8 * g}-bit gradients: sharded {(2 + 2 + g) / 8}, hybrid {2 * g / 8}")

d, ffn, kv, vocab = 4096, 14336, 1024, 128256
block = 2 * d * d + 2 * d * kv + 3 * d * ffn + 2 * d
rest = 2 * vocab * d + d
table = 2 * vocab * d  # the embedding, or the output matrix, in 16 bits
print(f"Llama 3 8B, 16 bits: block {2 * block / 1e9:.3f} GB, rest {2 * rest / 1e9:.3f} GB")
# Tensors and buffers have separate memory on a GPU (summarize.py, on_a_gpu).
print(f"set aside: {(2 * 2 * rest + 2 * 2 * block) / 1e9:.2f} GB in the root unit, {(2 * table + 2 * block) / 1e9:.2f} GB split")


def delay_us(gpus, nodes):
    """NCCL v2.28.9-1, src/graph/tuning.cc: ring AllGather, LL128 protocol, on for
    H100s by default. (Simple: 8.4 + 3.4 per hop inside, 14 between machines.)
    The factor of 1.4 in ncclTopoGetAlgoTime is for AllReduce under Simple only."""
    return 14 + (gpus - nodes) * 1.9 + (nodes - 1) * 4.0


# What LL128 gets through eight 48 GB/s channels, one per adapter: 92% of them, but at
# most 36.7 GB/s each on Hopper (perChMaxRingLL128Bws in the same file).
LL128 = 8 * min(0.92 * 48e9, 36.7e9)


for gpus in (128, 2048):
    print(f"{gpus} GPUs: delay {delay_us(gpus, gpus // 8) / 1e3:.2f} ms, "
          f"bytes {2 * block * (gpus - 1) / gpus / LL128 * 1e3:.2f} ms")
