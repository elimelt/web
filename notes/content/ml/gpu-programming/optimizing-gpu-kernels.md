---
title: Optimizing GPU Kernels
aliases:
  - llm-serving-systems/optimizing-gpu-kernels
  - ml/serving-systems/optimizing-gpu-kernels
category: Machine Learning Systems
tags:
  - gpu
  - kernel
  - optimization
  - cuda
  - triton
date: 2025-05-25
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: Four GPU kernel optimizations (memory coalescing, shared-memory staging, bank-conflict avoidance and divergence control) applied in case studies of matrix transpose, parallel reduction and tiled GEMM, followed by a Tensor Core GEMM case study, Hopper TMA and asynchronous-barrier patterns, Blackwell tuning notes, the tradeoffs between fused and separate kernels, a comparison of Triton, CUDA and CUTLASS, and a benchmark protocol.
sources:
  - title: CSE 599K, LLM Serving Systems, University of Washington, Spring 2025 (lecture notes)
    type: lecture
  - title: CUDA C++ Programming Guide
    url: https://docs.nvidia.com/cuda/cuda-c-programming-guide/
    type: docs
  - title: Optimizing Parallel Reduction in CUDA (Mark Harris, NVIDIA)
    url: https://developer.download.nvidia.com/compute/cuda/1.1-Beta/x86_website/projects/reduction/doc/reduction.pdf
    type: docs
  - title: NVIDIA Hopper Tuning Guide
    url: https://docs.nvidia.com/cuda/hopper-tuning-guide/index.html
    type: docs
  - title: NVIDIA Blackwell Tuning Guide
    url: https://docs.nvidia.com/cuda/archive/12.8.1/blackwell-tuning-guide/index.html
    type: docs
  - title: "FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness"
    url: https://arxiv.org/abs/2205.14135
    type: paper
---

GPU kernel optimization restructures a kernel's memory accesses and control flow so that its achieved throughput approaches the peak of the resource that bounds it, either memory bandwidth or arithmetic throughput.

The four techniques treated here are coalesced global access, shared-memory staging, bank-conflict avoidance and divergence control. They are applied to matrix transpose, parallel reduction and GEMM. The hardware model is described in [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]], and [[ml/serving-systems/performance-modeling|Performance Modeling]] and the compact [[ml/serving-systems/roofline-reference|Roofline reference]] determine which resource limits a given kernel.

The material began as notes for CSE 599K "LLM Serving Systems" at the University of Washington, Spring 2025, taught by Prof. Baris Kasikci with TA Kan Zhu. The transpose timings come from the course demo (an 8192x8192 FP32 transpose). The slides do not record the GPU or driver, so the absolute numbers are indicative and the relative improvements are the meaningful comparison.

## The memory hierarchy

A memory-bound kernel's performance is set largely by which level of the hierarchy it accesses and by its access pattern. The H100-class figures given in lecture are:

- Global memory (HBM): 80 GB at ~3 TB/s
- L2 cache: 50 MB at ~10 TB/s
- L1 / shared memory: 256 KB per SM, of which up to 228 KB can be shared memory, at ~20 TB/s
- Registers: 64K x 32-bit (256 KB) per SM at ~600 TB/s

Bandwidth rises by about 200x from global memory to registers. Coalescing, shared-memory staging and bank-conflict avoidance move accesses to a faster level or let a level deliver its rated bandwidth; divergence control keeps all 32 threads of a warp doing useful work.

> [!tip] Identify the bound before optimizing
> Placing the kernel on the roofline (the arithmetic intensity check in [[ml/serving-systems/performance-modeling|Performance Modeling]]) identifies its bound. The first three techniques reduce memory traffic or raise achieved bandwidth, so they improve only memory-bound kernels. A transpose performs no arithmetic, so its runtime is determined entirely by memory bandwidth, which makes it a convenient case study for these techniques.

## Case study 1: matrix transpose

The transpose is a pure data-movement kernel, so it isolates the effect of the memory techniques. It reads in row-major order and writes in column-major order, so unless the access pattern is restructured, one of the two sides is uncoalesced. Total traffic for 8192x8192 FP32 is $8192^2 \times 4 \times 2 \approx 537$ MB per pass, which converts each timing into an achieved bandwidth.

### V0: PyTorch baseline

`x.t()` only swaps the strides, and `.contiguous()` performs the data movement. The measured time is 0.561 ms, about 956 GB/s, roughly a third of peak global-memory bandwidth.

### V1: row-wise partitioning

The kernel assigns one block per row, and each thread handles a slice of columns (the naive kernel written out in [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]). The measured time is 3.65 ms, slower than the PyTorch baseline. The profiler attributes the time to uncoalesced global accesses, with 117,440,512 excess sectors, 88% of total traffic.

Global memory is accessed in 32-byte sectors, so a coalesced pass over one 268 MB matrix touches $8192^2 \times 4 / 32 = 8{,}388{,}608$ sectors. When every 4-byte access lands in its own sector, each side moves 8 times that, and the excess on both sides is $2 \times 7 \times 8{,}388{,}608 = 117{,}440{,}512$ sectors, $7/8 \approx 88\%$ of the total.

### V2: coalesced reads

Inside one warp, accesses to contiguous addresses coalesce into one or a few memory transactions. Reassigning threads so consecutive threads read consecutive addresses brings the time to 1.40 ms. The writes to the output are still strided by a full column, so the write side alone still wastes $7 \times 8{,}388{,}608 = 58{,}720{,}256$ sectors (78% of total).

### V3: tiles through shared memory

Both sides of a transpose cannot be coalesced against global memory at once, so the kernel stages tiles in shared memory. It reads a tile row-wise (coalesced), transposes it inside shared memory, and writes it out row-wise in the transposed layout (also coalesced). Strided access costs far less in shared memory. The measured time is 312 us. The profiler now reports an average 33-way bank conflict across all 524,288 shared load requests.

Shared memory can be allocated statically or dynamically:

```cpp
// static, up to 48 KB per block
__shared__ float f_array[10];

// dynamic, up to 227 KB per block on H100
// (above 48 KB, opt in with cudaFuncSetAttribute(my_kernel,
//  cudaFuncAttributeMaxDynamicSharedMemorySize, bytes))
extern __shared__ int shared_mem[];
my_kernel<<<grid, block, shared_mem_size_in_bytes>>>(...);
```

### V4: padding away bank conflicts

Shared memory is divided into 32 banks, with consecutive 4-byte words striped across banks round-robin. When multiple threads in a warp access different addresses in the same bank, the accesses serialize. In a 32x32 FP32 tile, element $(r, c)$ lies in bank $(32r + c) \bmod 32 = c$, so the 32 threads reading one column all hit the same bank: a 32-way conflict, which accounts for the conflicts reported in V3. Padding each row to 33 elements puts $(r, c)$ in bank $(33r + c) \bmod 32 = (r + c) \bmod 32$, so a column spreads across all 32 banks. The measured time is 280 us, about 1.9 TB/s, a 13x improvement over V1.

The full progression, with the change made at each step:

```mermaid
flowchart LR
    V0["V0 PyTorch<br/>0.561 ms"]
    V1["V1 row-wise<br/>3.65 ms<br/>88% traffic wasted"]
    V2["V2 coalesced reads<br/>1.40 ms<br/>strided writes remain"]
    V3["V3 smem tiles<br/>312 us<br/>bank conflicts on column reads"]
    V4["V4 padded tiles<br/>280 us<br/>~1.9 TB/s"]
    V1 -->|"coalesce reads"| V2 -->|"stage tiles in smem"| V3 -->|"pad rows by one"| V4
```

## Branch divergence

Threads in a warp execute the same instruction stream. When a warp hits a branch where some threads take the `if` side and others the `else` side, the hardware runs both paths and masks out the inactive threads, so a divergent warp executes every path that any of its threads takes. Algorithms are therefore structured so that all threads of a warp take the same branch where possible.

## Case study 2: parallel reduction

A reduction combines the elements of an array with an associative operation (sum, max, min). The sequential form is

```text
for element in array:
    temp = op(temp, element)
```

The parallel version is a tree that reduces 8 elements to 4 partial results, then to 2 and to 1, in $\log_2 n$ steps, with each block reducing its slice in shared memory. In [Harris's reduction sequence](https://developer.download.nvidia.com/compute/cuda/1.1-Beta/x86_website/projects/reduction/doc/reduction.pdf), each kernel removes one inefficiency of the previous one:

1. Interleaved addressing, divergent branch: in step $N$, thread $i$ works when $i \bmod 2^N = 0$ and adds the element $2^{N-1}$ away. Active and idle threads alternate within every warp.
2. Interleaved addressing, strided index: thread $i$ handles element $2^N i$, so the active threads are the lowest-numbered and whole warps work or skip together. Divergence is gone, but the stride puts several threads of a warp on one shared-memory bank.
3. Sequential addressing: start with a stride of half the block and halve it each step (for 16 elements: 8, 4, 2, 1). Active threads read consecutive words, so bank conflicts disappear, but half the threads idle from the first step.
4. First add during load: each thread adds two elements as it loads them, halving the block count.
5. Many elements per thread: each thread first sums many elements in a coalesced grid-stride loop. Brent's theorem suggests $O(\log n)$ elements per thread; the practical limit is keeping enough blocks for every SM to hide memory latency.

Harris also unrolls the last warp and the whole loop to cut instruction overhead. The same operation on a CPU, where add latency and per-core load bandwidth set the limits, is measured in [[systems/performance/microbenchmarks/reductions|Parallel Reductions Benchmarks]].

## Case study 3: GEMM

For $C = AB$ with $A$ of size $M \times K$ and $B$ of size $K \times N$, each output element consumes a row and a column, $2K$ elements. A naive computation performs $2MNK$ element loads, while the unique data is only $MK + NK$ elements. The difference is the reuse available to caching.

Tiling loads blocks of $A$ ($T_M \times K$ strips) and $B$ ($K \times T_N$ strips) through shared memory and reuses them across a $T_M \times T_N$ output tile. There are $MN / (T_M T_N)$ output tiles, each loading $K(T_M + T_N)$ elements, so total loads become

$$L = \frac{T_M + T_N}{T_M \cdot T_N} \cdot MNK$$

For square tiles $T_M = T_N = T$ this is $2MNK/T$: a 128x128 tile cuts loads by 128x relative to the naive kernel, and doubling $T$ halves the traffic again, until shared memory and register capacity cap the tile size.

GEMM implementations on current GPUs apply this tiling hierarchically. A thread block owns a large output tile, each warp owns a medium tile, and Tensor Cores execute the innermost small GEMMs (shapes like 16x8x16). A Tensor Core is a matrix-multiply-accumulate unit that a whole warp drives with one instruction. On H100 SXM, [NVIDIA lists](https://www.nvidia.com/en-us/data-center/h100/) 67 TFLOPS for FP32 on CUDA cores against about 989 TFLOPS for dense BF16 on Tensor Cores (the listed 1,979 assumes 2:4 sparsity), about 15x, and twice that for FP8. Whether a matmul can saturate them depends on its position on the roofline ([[ml/serving-systems/performance-modeling|Performance Modeling]]).

## Libraries to reach for first

A hand-written kernel is needed only for an operation or fusion that existing libraries do not provide. The main libraries are:

- cuBLAS: NVIDIA's closed-source GEMM library, the default choice for dense matmul.
- CUTLASS: open-source template GEMM library, used when a custom epilogue or data type is required.
- FlashInfer: attention kernels for serving, including attention over paged KV caches, and sampling kernels.
- CUB: warp-, block-, and device-level primitives (reductions, scans, sorts).
- RAFT: vector search, clustering, top-k.

## Calling a custom kernel from Python

The PyTorch C++ extension API, built on pybind11, exposes a CUDA kernel to Python:

```cpp
#include <torch/extension.h>
#include <ATen/cuda/CUDAContext.h>
#include <c10/cuda/CUDAException.h>

__global__ void add_kernel(const int *a, const int *b, int *c, int64_t num) {
    int64_t index = (int64_t)blockIdx.x * blockDim.x + threadIdx.x;
    if (index < num) {
        c[index] = a[index] + b[index];
    }
}

torch::Tensor add(torch::Tensor a, torch::Tensor b) {
    TORCH_CHECK(a.is_cuda() && b.is_cuda(), "inputs must be CUDA tensors");
    TORCH_CHECK(a.scalar_type() == torch::kInt32 && b.scalar_type() == torch::kInt32,
                "inputs must be int32");
    TORCH_CHECK(a.is_contiguous() && b.is_contiguous() && a.numel() == b.numel(),
                "inputs must be contiguous and the same size");
    auto num = a.numel();
    auto c = torch::empty_like(a);
    if (num == 0) return c;

    int threads_per_block = 256;
    int blocks_per_grid = (num + threads_per_block - 1) / threads_per_block;

    // launch on PyTorch's current stream; no cudaDeviceSynchronize
    auto stream = at::cuda::getCurrentCUDAStream();
    add_kernel<<<blocks_per_grid, threads_per_block, 0, stream>>>(
        a.data_ptr<int>(), b.data_ptr<int>(), c.data_ptr<int>(), num);
    C10_CUDA_KERNEL_LAUNCH_CHECK();
    return c;
}

PYBIND11_MODULE(TORCH_EXTENSION_NAME, m) {
    m.def("add", &add, "Add two int32 tensors");
}
```

`torch.utils.cpp_extension.load(name="my_addition", sources=["add.cu"])` compiles the file with nvcc and returns the module. Launching on the current stream orders the kernel with surrounding PyTorch ops, so no device-wide synchronization is needed.

## Case study 4: Tensor Core GEMM

A Tensor Core instruction computes a small, fixed-shape matrix-multiply-accumulate (for example `mma.m16n8k16`, issued by one warp) instead of one scalar FMA per thread, which adds a level below the warp tile of case study 3:

- **Thread-block tile**: the output region one block computes, sized to fit its share of shared memory (see the resource tradeoff in [[hardware/gpu-architecture|GPU Architecture from First Principles]]).
- **Warp tile**: a sub-region of the block tile that one warp accumulates, iterating over Tensor Core instructions.
- **Instruction tile**: the fixed shape a single Tensor Core instruction consumes. For `mma` both operands are in registers; for Hopper `wgmma`, $B$ is read directly from shared memory and $A$ from registers or shared memory.

**Layouts**: Tensor Core instructions expect operands in fixed fragment layouts (a specific mapping of matrix elements to the threads of the warp, or for `wgmma` a specific, usually swizzled, shared-memory layout). GEMM kernels therefore write tiles into shared memory in a layout from which fragments can be loaded without bank conflicts (`ldmatrix` on Ampere) or read directly by `wgmma`.

**Accumulation precision**: with FP16, BF16 or FP8 inputs, Tensor Cores accumulate into a wider type, usually FP32, so an "FP8 GEMM" has FP8 inputs (and possibly outputs) but a wider accumulator. On Hopper the FP8 accumulator is narrower than full FP32. [DeepSeek-V3](https://arxiv.org/abs/2412.19437) reports that FP8 GEMM on H800 retains around 14 bits, and its kernels periodically promote partial sums to FP32 registers on CUDA cores.

**Epilogue fusion**: the accumulated tile sits in registers after the last Tensor Core instruction. Applying bias-add, an activation, or a scale or dequantize step there, before writeback, avoids a second kernel launch and a second HBM round trip for the same tile. CUTLASS is designed around this form of fusion.

**CUDA cores and Tensor Cores in one kernel**: index arithmetic, predication and the epilogue's elementwise math still run on CUDA cores, so a profile reads Tensor Core utilization separately from SM instruction throughput. A heavy epilogue can make a GEMM kernel CUDA-core-bound.

## FlashAttention as a memory-hierarchy problem

[[ml/serving-systems/memory-management|Memory Management in LLM Serving Systems]] covers the FlashAttention algorithm itself (online softmax, tiling Q/K/V into shared memory, never materializing the full score matrix). As a kernel, FlashAttention is a tiling strategy chosen to minimize traffic between HBM and the on-chip tiers ([[hardware/gpu-architecture|registers and shared memory]]); its backward pass recomputes attention scores and so performs more FLOPs than standard attention. The [FlashAttention paper](https://arxiv.org/abs/2205.14135) gives its HBM access count as $O(N^2 d^2 M^{-1})$ against standard attention's $O(Nd + N^2)$, where $N$ is sequence length, $d$ head dimension and $M$ SRAM size. The saving is of the same kind as in the staged transpose and tiled GEMM, applied to an operator whose naive form is memory bound because it materializes an $N \times N$ intermediate.

## Hopper-specific patterns: TMA, async barriers, warp-group MMA

Hopper (compute capability 9.0) supports in hardware the producer/consumer pipeline that earlier kernels built in software with double buffering:

- **Tensor Memory Accelerator (TMA)**: an asynchronous copy engine that moves a whole tile between global and shared memory on one instruction from a single thread, replacing the per-thread `cp.async` copy loops of Ampere kernels.
- **Asynchronous transaction barriers**: a shared-memory barrier (`mbarrier`) that is told how many bytes an in-flight TMA transfer will deliver and completes when they have arrived, so consumer warps wait on data readiness without polling or a block-wide `__syncthreads()`.
- **Warpgroup matrix multiply-accumulate (`wgmma`)**: an asynchronous instruction executed jointly by a warpgroup of four warps (128 threads) on a larger tile than one warp's `mma`, with operand $B$ read straight from shared memory, which saves the register traffic of loading it.
- **Producer/consumer (warp-specialized) pipelines**: some warps only issue TMA loads (producers) while others consume tiles with `wgmma` (consumers), so the next tile's load overlaps the current tile's compute by construction.

Each pipeline stage holds a tile in shared memory, so depth trades against tile size and occupancy within the per-SM budget worked out in [[hardware/gpu-architecture|GPU Architecture from First Principles]].

## Blackwell-specific notes

The [Blackwell Tuning Guide](https://docs.nvidia.com/cuda/archive/12.8.1/blackwell-tuning-guide/index.html) expects code that follows earlier best practices to speed up on Blackwell without changes. The tuning points are:

- **Thread block clusters**: the portable maximum cluster size is 8; B200, like H100, allows a nonportable size of 16 after setting `cudaFuncAttributeNonPortableClusterSizeAllowed`. Larger clusters may reduce the maximum number of active blocks across the GPU, and for cluster kernels the guide recommends computing occupancy with `cudaOccupancyMaxActiveClusters`.
- **L2 capacity**: 126 MB on GB200 against 50 MB on H100, so a larger working set stays in L2 between kernels. L2 persistence is set as on Ampere, with a stream access policy window (`cudaStreamAttributeAccessPolicyWindow`).
- **Shared memory**: compute capability 10.0 (B200) keeps Hopper's 228 KB per SM and 227 KB per block. Compute capability 12.0 (RTX-class Blackwell) has 128 KB per SM and 99 KB per block, so tiles sized for H100 or B200 do not fit.

## Separate vs. fused kernels

Fusion removes launch overhead and intermediate HBM traffic at the cost of flexibility. The fusions that recur in LLM serving are:

| Pattern | Separate kernels | Fused kernel |
| --- | --- | --- |
| Residual add + RMSNorm | Add kernel writes the sum to HBM, norm kernel reads it back | Add and normalize the same row in registers, one HBM round trip |
| Projection + activation | GEMM writes output, activation kernel reads it back | GEMM epilogue applies activation before writeback (the epilogue fusion above) |
| Attention ($QK^\top$, softmax, multiply by $V$) | Multiple kernels, full score matrix touches HBM | FlashAttention-style single kernel, no materialized score matrix |
| Quantization + GEMM | Quantize kernel writes low-precision tensor, GEMM reads it | Fused quantize-and-matmul, or GEMM epilogue that quantizes on the way out |

The benefit grows with the degree to which the individual ops are memory bound. Two elementwise kernels run back to back make four passes over the data (read, write the intermediate, read it, write) against two for the fused kernel. Fusing a memory-bound op into the epilogue of a compute-bound GEMM adds little cost, since the GEMM is Tensor-Core-bound and the epilogue uses otherwise idle CUDA-core cycles. Fusing two compute-bound kernels yields little, since neither was limited by HBM traffic, as the [[ml/serving-systems/performance-modeling|roofline]] analysis predicts.

Launch overhead makes the benefit depend on the serving phase. Decode issues many small kernels per token (one attention step and a few small GEMMs per layer, at batch sizes far below the compute-bound threshold worked out in [[ml/serving-systems/performance-modeling|Performance Modeling]]), so the microsecond-scale launch cost (the launch-cost hierarchy in [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]) is a large fraction of each kernel's runtime, and fusion and CUDA graphs are most valuable there. Prefill's large kernels amortize the same cost over far more work, so fusion there matters mainly for the HBM traffic it removes.

## Triton vs. CUDA vs. CUTLASS on the same target

All three can express the tiled GEMM of case study 3. They differ in what they automate:

- **CUDA**: full control over shared memory layout, TMA and barriers, warp specialization and register use, with inline PTX for any instruction. It has the highest performance ceiling and the largest implementation and maintenance cost.
- **CUTLASS**: a C++ template library built on CUDA that provides parameterized tile shapes, layouts and epilogues (including the Hopper `wgmma` and TMA pipelines above), so a custom epilogue or dtype is built by composing templates.
- **Triton**: a Python-embedded compiler in which the programmer writes block-level logic (see the Triton example in [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]) and the compiler handles shared memory allocation, some scheduling, and lowering to Tensor Core instructions. Iteration is faster and performance is often close for GEMM- and attention-shaped kernels, with less control over pipeline structure.

A practical order of preference is cuBLAS, CUTLASS or FlashInfer first ([Libraries to reach for first](#libraries-to-reach-for-first)), Triton when the fusion is custom but the access pattern is standard (tiled GEMM-like or attention-like), and raw CUDA only when a specific hardware feature or pipeline structure is not reachable through the higher-level tools.

## Benchmark protocol

The case-study timings are quoted from the course demo and were not re-measured. A kernel benchmark follows a protocol such as the following in place of a single wall-clock measurement:

1. **Warm up**: run the kernel several times before timing so clocks, caches and JIT compilation (Triton's autotuner, CUDA's lazy module loading) settle.
2. **Control the cache state**: a working set smaller than L2 (50 MB on H100) is served from L2 on repeated runs, which overstates HBM-bound performance. Flushing L2 between iterations, as `triton.testing.do_bench` does, measures the cold-cache case.
3. **Time on the GPU**: use CUDA events (`cudaEventRecord`/`cudaEventElapsedTime`) around just the kernel launches being measured, not host wall-clock time around asynchronous dispatch (see the timing pitfall in [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]).
4. **Repeat and report variance**: report a median and spread over many iterations, since clocks, thermal state and scheduling vary between runs.
5. **Profile as well as time**: Nsight Compute (`ncu`) reports achieved memory and compute throughput as a percentage of peak, which shows whether a kernel is near its roofline ceiling, and measures excess sectors, bank conflicts, divergence and Tensor Core utilization directly.
6. **Measure end-to-end impact as well as kernel time.** A kernel speedup off the critical path, or a fusion that only moves launch overhead elsewhere, leaves serving throughput and latency unchanged, so results are validated against the request-level metrics from [[ml/serving-systems/performance-modeling|Performance Modeling]].

## Related notes

- [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]
- [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]
- [[ml/gpu-programming/triton|Triton]]
- [[ml/serving-systems/performance-modeling|Performance Modeling]]
- [[ml/serving-systems/memory-management|Memory Management in LLM Serving Systems]]
- [[hardware/gpu-architecture|GPU Architecture from First Principles]]
- [[systems/performance/microbenchmarks/reductions|Parallel Reductions Benchmarks]]
