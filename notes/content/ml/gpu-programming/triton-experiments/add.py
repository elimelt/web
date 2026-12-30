import torch
import triton
import triton.language as tl


@triton.jit
def add_kernel(a, b, c, n, BLOCK_SIZE: tl.constexpr):
    block = tl.program_id(axis=0)
    i = block * BLOCK_SIZE + tl.arange(0, BLOCK_SIZE)
    mask = i < n
    x = tl.load(a + i, mask=mask)
    y = tl.load(b + i, mask=mask)
    tl.store(c + i, x + y, mask=mask)


def add(a, b, BLOCK_SIZE=1024):
    c = torch.empty_like(a)
    n = c.numel()
    grid = (triton.cdiv(n, BLOCK_SIZE),)
    add_kernel[grid](a, b, c, n, BLOCK_SIZE=BLOCK_SIZE)
    return c


def bandwidth(n=100_000_000, calls=100):
    a = torch.rand(n, device="cuda")
    b = torch.rand(n, device="cuda")
    # The first call compiles the kernel, so don't time it.
    assert torch.allclose(add(a, b), a + b)

    start = torch.cuda.Event(enable_timing=True)
    end = torch.cuda.Event(enable_timing=True)
    start.record()
    for _ in range(calls):
        add(a, b)
    end.record()
    torch.cuda.synchronize()
    seconds = start.elapsed_time(end) / 1000
    # Two reads and one write of 4 bytes per element.
    return calls * n * 12 / seconds


if __name__ == "__main__":
    print(f"{bandwidth() / 1e9:.0f} GB/s")
