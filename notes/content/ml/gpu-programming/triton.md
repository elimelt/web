---
title: GPU Kernel Programming with Triton and CUDA
aliases:
  - llm-serving-systems/triton
  - ml/serving-systems/triton
category: Machine Learning Systems
tags:
  - gpu
  - parallel-programming
date: 2025-04-02
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: One vector addition kernel written in Triton and in CUDA, with the launch, timing and synchronization mechanics of each and the parameters to tune first.
sources:
  - title: CSE 599K, LLM Serving Systems, University of Washington, Spring 2025 (lecture notes)
    type: lecture
  - title: Triton documentation
    url: https://triton-lang.org
    type: docs
  - title: CUDA C++ Programming Guide
    url: https://docs.nvidia.com/cuda/cuda-c-programming-guide/
    type: docs
  - title: Triton tutorial, Vector Addition
    url: https://triton-lang.org/main/getting-started/tutorials/01-vector-add.html
    type: docs
  - title: PyTorch documentation, CUDA semantics
    url: https://docs.pytorch.org/docs/stable/notes/cuda.html
    type: docs
---

A Triton kernel describes what one program instance does to one block of data, and the compiler decides how the block is spread over threads. The language is embedded in Python and exposes the kernel concepts from [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]] at this block level. CUDA C++ exposes individual threads instead, along with explicit memory management and launch configuration.

The same kernel, vector addition, is written in both. Tuning such programs is the subject of [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]. The code follows the lecture, with several transcription errors in the original capture corrected.

## Triton

Each Triton program instance computes the slice of the data assigned to it. It loads that slice with a mask, operates on it and stores the result.

By default one instance runs as 4 warps (128 threads), so a 1024-element block gives each thread 8 elements. Intermediate block values such as `a_seg` are held in registers.

```python
import torch
import triton
import triton.language as tl

@triton.jit
def add_kernel(a_ptr, b_ptr, output_ptr, n_elements, BLOCK_SIZE: tl.constexpr):
    block_id = tl.program_id(axis=0)
    start = block_id * BLOCK_SIZE

    offsets = start + tl.arange(0, BLOCK_SIZE)
    mask = offsets < n_elements

    a_seg = tl.load(a_ptr + offsets, mask=mask)
    b_seg = tl.load(b_ptr + offsets, mask=mask)

    tl.store(output_ptr + offsets, a_seg + b_seg, mask=mask)


def add(a, b, BLOCK_SIZE=1024):
    output = torch.empty_like(a)
    n = output.numel()
    grid = (triton.cdiv(n, BLOCK_SIZE),)
    add_kernel[grid](a, b, output, n, BLOCK_SIZE=BLOCK_SIZE)
    return output


num = 100_000_000
a = torch.rand(num, device='cuda')
b = torch.rand(num, device='cuda')

assert torch.allclose(a + b, add(a, b))  # also compiles the kernel

start = torch.cuda.Event(enable_timing=True)
end = torch.cuda.Event(enable_timing=True)
start.record()
for i in range(100):
    output_triton = add(a, b)
end.record()

torch.cuda.synchronize()
time_total = start.elapsed_time(end) / 1000  # seconds
bandwidth_gbs = num * 4 * 3 * 100 / time_total / 1e9  # 2 reads + 1 write, 4 B each
print(f'bandwidth: {bandwidth_gbs:.1f} GB/s')
print(f'total time: {time_total} s')
```

`BLOCK_SIZE` is a `tl.constexpr`, a compile-time constant, because `tl.arange` needs a static shape.

With $n = 10^8$ and a block of 1024, the grid has $\lceil 10^8 / 1024 \rceil = 97{,}657$ program instances. The first 97,656 cover 99,999,744 elements. The last instance computes offsets 99,999,744 to 100,000,767, and only the first 256 of them are below `n_elements`. The mask disables the other 768 loads and stores, so `n_elements` need not be a multiple of `BLOCK_SIZE`.

Kernel launches are asynchronous: `add` returns once the launch is queued, before the GPU finishes, and a host timer around the loop would measure mostly launch overhead. The code therefore records CUDA events on the stream and synchronizes before reading them ([PyTorch CUDA semantics](https://docs.pytorch.org/docs/stable/notes/cuda.html#asynchronous-execution)).

The first call to a `@triton.jit` function compiles it, and the correctness check runs before the timed loop for that reason. `torch.empty_like` inside `add` does not call `cudaMalloc` each iteration, because PyTorch's caching allocator reuses freed device blocks.

The kernel performs one addition per 12 bytes of memory traffic, so it is memory-bound. Each call moves $10^8 \times 12\ \text{B} = 1.2\ \text{GB}$. The figure of merit is achieved bandwidth compared with the GPU's peak DRAM bandwidth ([[ml/serving-systems/roofline-reference|roofline]]).

## CUDA

The CUDA version specifies thread mapping, memory management and launch configuration in the source.

Device memory is allocated with `cudaMalloc` and released with `cudaFree`, and `cudaMallocHost` allocates pinned host memory. `cudaMemcpy` and `cudaMemcpyAsync` move data, and `cudaMemset` and `cudaMemsetAsync` set it.

Kernels and helpers are declared with qualifiers.

- Declare a kernel: `__global__ void kernel_name(args...)`. It is called from the host and runs on the device.
- Declare a device helper: `__device__ void helper_name(args...)`, callable only from device code.
- Kernel arguments are passed by value from the host at launch. A device pointer is an ordinary value on the host that only the kernel dereferences.

A launch takes a grid shape and a block shape.

- Grid shape, the number of blocks: `dim3 grid(blocks_x, blocks_y, blocks_z)`
- Block shape, the number of threads per block: `dim3 block(threads_x, threads_y, threads_z)`, at most 1024 threads in total on current GPUs
- Launch: `kernel_name<<<grid, block>>>(args...)`

Synchronization and error handling have their own calls.

- Thread synchronization within a block: `__syncthreads()` (device function)
- Block-to-block synchronization: not available inside an ordinary kernel launch; a cooperative launch allows a grid-wide barrier
- Device synchronization: `cudaDeviceSynchronize()` (host function)
- Error handling: `cudaGetLastError()`, `cudaGetErrorString()`

The full addition program follows.

```cpp
#include <cuda_runtime.h>
#include <stdio.h>
#include <stdlib.h>

#define BLOCK_SIZE 256

__global__ void addition(int *a, int *b, int *c, int num) {
    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx < num) {
        c[idx] = a[idx] + b[idx];
    }
}

int main() {
    int num = 100000000;
    int *a, *b, *c;
    int *d_a, *d_b, *d_c;

    size_t size = (size_t)num * sizeof(int);

    a = (int *)malloc(size);
    b = (int *)malloc(size);
    c = (int *)malloc(size);

    cudaMalloc(&d_a, size);
    cudaMalloc(&d_b, size);
    cudaMalloc(&d_c, size);

    for (int i = 0; i < num; i++) {
        a[i] = i;
        b[i] = i;
    }

    cudaMemcpy(d_a, a, size, cudaMemcpyHostToDevice);
    cudaMemcpy(d_b, b, size, cudaMemcpyHostToDevice);

    // Launch kernel
    dim3 grid((num + BLOCK_SIZE - 1) / BLOCK_SIZE);
    dim3 block(BLOCK_SIZE);
    addition<<<grid, block>>>(d_a, d_b, d_c, num);
    cudaDeviceSynchronize();

    // check for errors
    cudaError_t error = cudaGetLastError();
    if (error != cudaSuccess) {
        fprintf(stderr, "ERROR: %s\n", cudaGetErrorString(error));
        return 1;
    }

    // Copy output
    cudaMemcpy(c, d_c, size, cudaMemcpyDeviceToHost);

    // validate output
    for (int i = 0; i < num; i++) {
        if (c[i] != a[i] + b[i]) {
            printf("Error at %d\n", i);
            break;
        }
    }

    cudaFree(d_a); cudaFree(d_b); cudaFree(d_c);
    free(a); free(b); free(c);
    return 0;
}
```

Each thread handles one element, so the grid has $\lfloor (10^8 + 255) / 256 \rfloor = 390{,}625$ blocks of 256 threads. Since $10^8$ is a multiple of 256, every thread passes the `idx < num` test. For other sizes that test plays the role of the Triton mask.

`size` is a `size_t` because `num * sizeof(int)` overflows a 32-bit `int` once `num` exceeds about $5.4 \times 10^8$.

Compile and run with `nvcc`:

```sh
nvcc addition.cu -o addition
./addition
```

## Correspondence

| Triton | CUDA |
| --- | --- |
| program instance, `tl.program_id(0)` | thread block, `blockIdx.x` |
| `tl.arange(0, BLOCK_SIZE)` over the block | `threadIdx.x`, one element per thread |
| `mask` on `tl.load`/`tl.store` | `if (idx < num)` |
| `num_warps` launch option | `blockDim` in `<<<grid, block>>>` |
| PyTorch tensors already on the device | `cudaMalloc` and `cudaMemcpy` |

## Tuning knobs

When the naive version is slow, the first parameters to vary are the block size, the number of blocks and the number of elements per thread. In Triton the number of elements per thread follows from `BLOCK_SIZE` and `num_warps`. Coalescing, shared memory, bank conflicts and occupancy are treated systematically in [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]].

## Newer CUDA features

Pascal (P100+) added hardware page faulting and on-demand migration for Unified Memory, and NVLink. Hopper (H100+) added thread block clusters, the Tensor Memory Accelerator (TMA) and NVLink SHARP in-switch reductions. Blackwell (B100+) added FP4 and FP6 tensor core formats.

## Related notes

- [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]
- [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]
- [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]
- [[ml/serving-systems/roofline-reference|Roofline reference]]
