---
title: How to write a fast kernel
aliases:
  - llm-serving-systems/how-to-write-a-fast-kernel
category: Machine Learning Systems
tags:
  - cuda
  - gpu
  - pytorch
  - kernel
date: 2025-04-02
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: Hand-writing a matrix transpose kernel in CUDA, from a PyTorch baseline through a naive kernel and coalesced reads to a shared-memory tiled kernel whose reads and writes both coalesce.
sources:
  - title: CSE 599K, LLM Serving Systems, University of Washington, Spring 2025 (lecture notes)
    type: lecture
  - title: CUDA C++ Best Practices Guide, Coalesced Access to Global Memory
    url: https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html
    type: docs
  - title: An Efficient Matrix Transpose in CUDA C/C++ (Mark Harris, NVIDIA Developer Blog)
    url: https://developer.nvidia.com/blog/efficient-matrix-transpose-cuda-cc/
    type: article
---

A CUDA kernel is a function executed on the GPU by a grid of thread blocks, in which each thread uses its block and thread indices to compute its part of the output. Matrix transpose performs no arithmetic, so its runtime depends almost entirely on the pattern of its global memory accesses, which makes it a suitable first example.

The kernel applies the architecture concepts from [[ml/serving-systems/gpu-basics|GPU Architecture and Programming]]. The same sequence of kernels, with the profiler finding behind each step, appears as a case study in [[ml/serving-systems/optimizing-gpu-kernels|Optimizing GPU Kernels]]. The timings quoted below are from the CSE 599K course demo on an 8192x8192 FP32 matrix. The slides do not record the GPU, so only the ratios between timings are meaningful. Each pass reads and writes $8192^2 \times 4$ bytes, about 537 MB in total, which converts a time into an achieved bandwidth.

## Baseline: transpose in PyTorch

`a.t()` changes only the tensor's stride metadata, and the data is moved by `.contiguous()`. Timing needs CUDA events because kernel launches are asynchronous, and the tensor has to be allocated on the GPU for the events to time anything.

```python
import torch

num_rows = num_cols = 8192
a = torch.randn(num_rows, num_cols, device="cuda")

res = a.t().contiguous()  # warmup

start = torch.cuda.Event(enable_timing=True)
end = torch.cuda.Event(enable_timing=True)

start.record()

for i in range(100):
    res = a.t().contiguous()

end.record()
torch.cuda.synchronize()

elapsed_time = start.elapsed_time(end)  # milliseconds
time_per_iter = elapsed_time / 100

print(f"Elapsed time: {elapsed_time} ms")
print(f"Time per iteration: {time_per_iter} ms")
```

The course demo measured 0.561 ms per iteration, about 956 GB/s.

## A first CUDA attempt

A straightforward partitioning assigns one block to each row. A row of 8192 floats has more elements than a block can have threads (at most 1024), so each thread takes a contiguous slice of columns:

```cpp
#include <torch/extension.h>
#include <stdio.h>

__global__ void transpose(float* input, float* output, int num_rows, int num_cols) {
    int row = blockIdx.x;
    int col_start = threadIdx.x * (num_cols / blockDim.x);
    int col_end = col_start + (num_cols / blockDim.x);

    for (int col = col_start; col < col_end; ++col) {
        if (col < num_cols) {
            output[col * num_rows + row] = input[row * num_cols + col];
        }
    }
}

// transpose<<<num_rows, 1024>>>(input, output, num_rows, num_cols);
```

The kernel is correct only when `num_cols` is a multiple of `blockDim.x`. Otherwise the integer division drops the trailing columns, and the `col < num_cols` check never fails. It is also slow: 3.65 ms in the course demo, 6.5 times slower than PyTorch. With 1024 threads each slice is 8 columns, so on any loop iteration adjacent threads read addresses 8 floats apart and write addresses 8 output rows ($8 \times 8192$ floats) apart. Neither the loads nor the stores coalesce.

## Coalesced memory access

Global memory is accessed in 32-byte sectors. When a warp executes a load or store, the hardware merges the 32 threads' accesses into as many 32-byte transactions as are needed to cover the addresses they touch ([CUDA Best Practices Guide](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html#coalesced-access-to-global-memory)). If the 32 threads read 32 consecutive floats, those 128 bytes fill exactly 4 sectors. In the naive kernel the warp's addresses are 32 bytes apart, so the same 32 loads touch 32 sectors and use 4 of every 32 bytes transferred. Global memory approaches its rated bandwidth only when consecutive threads access consecutive addresses:

```mermaid
flowchart TB
    subgraph Sliced["Naive: thread i reads from offset 8i"]
        t0["thread 0"] --> a0["addr 0"]
        t1["thread 1"] --> a8["addr 8"]
        t2["thread 2"] --> a16["addr 16"]
        t31["thread 31"] --> a248["addr 248"]
    end
    subgraph Contig["Coalesced: consecutive threads, consecutive addresses"]
        u0["thread 0"] --> b0["addr 0"]
        u1["thread 1"] --> b1["addr 1"]
        u2["thread 2"] --> b2["addr 2"]
        u31["thread 31"] --> b31["addr 31"]
    end
```

> [!tip] Spotting uncoalesced access
> Coalescing depends on the addresses one warp accesses in a single instruction, not on the addresses one thread accesses over its whole loop. Each thread in the naive kernel reads contiguous columns over time, and the access pattern is still uncoalesced, because at any instant the warp's addresses are strided. The cost grows with the stride: a stride of 2 floats touches 8 sectors instead of 4 and uses half of each, and from a stride of 8 floats (32 bytes) upward every thread needs a sector of its own.

## Coalescing the reads

Assigning one element per thread, with `threadIdx.x` running along a row of the input, makes each warp read 32 consecutive floats. A 2D grid of 32x8 blocks covers the matrix:

```cpp
__global__ void transpose_rows(const float* input, float* output, int num_rows, int num_cols) {
    int col = blockIdx.x * blockDim.x + threadIdx.x;
    int row = blockIdx.y * blockDim.y + threadIdx.y;
    if (row < num_rows && col < num_cols) {
        output[col * num_rows + row] = input[row * num_cols + col];
    }
}

// dim3 block(32, 8);
// dim3 grid((num_cols + 31) / 32, (num_rows + 7) / 8);
```

The reads now take 4 sectors per warp, and the course demo time falls to 1.40 ms. The writes do not improve: consecutive threads write consecutive output rows, `num_rows` floats apart, so each store still touches 32 sectors. In a transpose, whichever matrix is traversed along its rows, the other is traversed down its columns.

## Coalescing both sides with shared-memory tiles

A strided access to on-chip shared memory transfers no extra DRAM sectors, so the strided half of the transpose can be moved there. Each block reads a 32x32 tile with coalesced row accesses, stores it in shared memory, and writes it out row by row at the transposed position. This is the kernel from [Harris's transpose article](https://developer.nvidia.com/blog/efficient-matrix-transpose-cuda-cc/), with bounds checks added for sizes that are not multiples of 32:

```cpp
#define TILE 32

__global__ void transpose_tiled(const float* input, float* output, int num_rows, int num_cols) {
    __shared__ float tile[TILE][TILE + 1];  // +1 column of padding, see below

    int x = blockIdx.x * TILE + threadIdx.x;  // input column
    int y = blockIdx.y * TILE + threadIdx.y;  // input row
    for (int j = 0; j < TILE; j += blockDim.y)
        if (x < num_cols && y + j < num_rows)
            tile[threadIdx.y + j][threadIdx.x] = input[(y + j) * num_cols + x];

    __syncthreads();

    x = blockIdx.y * TILE + threadIdx.x;  // output column (an input row)
    y = blockIdx.x * TILE + threadIdx.y;  // output row (an input column)
    for (int j = 0; j < TILE; j += blockDim.y)
        if (x < num_rows && y + j < num_cols)
            output[(y + j) * num_rows + x] = tile[threadIdx.x][threadIdx.y + j];
}

// dim3 block(32, 8);  each thread moves 4 elements of its block's tile
// dim3 grid((num_cols + 31) / 32, (num_rows + 31) / 32);
```

`__syncthreads()` is required because each thread writes out elements that other threads of its block loaded. The padding column accounts for shared memory's 32 banks. Consecutive 4-byte words sit in consecutive banks, so with a row width of 32 every element of a tile column lies in the same bank, and the warp's read of `tile[threadIdx.x][...]` serializes 32 ways. A width of 33 shifts each row by one bank and spreads the column across all 32 banks. In the course demo the unpadded tiled kernel ran in 312 µs and the padded one in 280 µs, about 1.9 TB/s, 13 times faster than the first attempt and twice as fast as the PyTorch baseline.

## Related notes

- [[ml/serving-systems/optimizing-gpu-kernels|Optimizing GPU Kernels]]
- [[ml/serving-systems/gpu-basics|GPU Architecture and Programming]]
