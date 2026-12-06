---
title: GPU Architecture and Programming
aliases:
  - llm-serving-systems/gpu-basics
  - ml/serving-systems/gpu-basics
category: Machine Learning Systems
tags:
  - gpu
  - architecture
  - gpu programming
  - cuda
  - nvidia
  - pytorch
  - triton
date: 2025-05-25
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: The GPU hardware model and the PyTorch, Triton and CUDA interfaces, as background for LLM serving, covering the memory hierarchy, warps and latency hiding, execution units, numeric formats, Hopper and Blackwell differences, launch overhead and arithmetic intensity.
sources:
  - title: CSE 599K, LLM Serving Systems, University of Washington, Spring 2025 (lecture notes)
    type: lecture
  - title: CUDA C++ Programming Guide
    url: https://docs.nvidia.com/cuda/cuda-c-programming-guide/
    type: docs
  - title: CUDA Runtime API synchronization behavior
    url: https://docs.nvidia.com/cuda/archive/12.2.1/cuda-runtime-api/api-sync-behavior.html
    type: docs
  - title: NVIDIA Hopper Tuning Guide
    url: https://docs.nvidia.com/cuda/archive/12.2.1/hopper-tuning-guide/index.html
    type: docs
  - title: NVIDIA Blackwell Tuning Guide
    url: https://docs.nvidia.com/cuda/archive/12.8.1/blackwell-tuning-guide/index.html
    type: docs
  - title: Blackwell Compatibility Guide for CUDA Applications
    url: https://docs.nvidia.com/cuda/inline-ptx-assembly/blackwell-compatibility-guide/index.html
    type: docs
  - title: NVIDIA Hopper Architecture
    url: https://www.nvidia.com/en-us/data-center/technologies/hopper-architecture/
    type: docs
  - title: NVIDIA Blackwell Architecture
    url: https://www.nvidia.com/en-gb/data-center/technologies/blackwell-architecture/
    type: docs
  - title: Luo et al., Benchmarking and Dissecting the Nvidia Hopper GPU Architecture
    url: https://arxiv.org/abs/2402.13499
    type: paper
  - title: Volkov, Understanding Latency Hiding on GPUs
    url: https://www2.eecs.berkeley.edu/Pubs/TechRpts/2016/EECS-2016-143.pdf
    type: paper
  - title: FlashAttention-3
    url: https://arxiv.org/abs/2407.08608
    type: paper
  - title: Getting Started with CUDA Graphs
    url: https://developer.nvidia.com/blog/cuda-graphs
    type: blog
---

A GPU is a throughput-oriented processor built from many streaming multiprocessors (SMs), each of which executes groups of 32 threads (warps) in lockstep, backed by high-bandwidth memory and a partly software-managed on-chip memory hierarchy. NVIDIA GPUs are programmed directly in CUDA, through block-level compilers such as Triton, or through tensor libraries such as PyTorch that dispatch prebuilt kernels.

The hardware model and these interfaces underlie [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]], [[ml/gpu-programming/triton|Triton]], and the bottleneck analysis in [[ml/serving-systems/performance-modeling|Performance Modeling]].

The material began as notes for CSE 599K "LLM Serving Systems" at the University of Washington, Spring 2025, taught by Prof. Baris Kasikci with TA Kan Zhu. Hardware figures are from lecture slides and vendor spec sheets. The market and cost figures are third-party estimates repeated in lecture, and I have not verified them independently.

## Why GPUs matter for serving

Training learns from existing data; inference applies the model to new data. Serving is the systems problem around inference, the design of a system that performs inference with high throughput and low latency while meeting diverse service level objectives. Demand is large (ChatGPT went from roughly 500M monthly visits in December 2022 to roughly 2000M in January 2024, per lecture slides), and the hardware is expensive: an NVIDIA H200 HGX server was quoted around $250,000, with power draw up to about 10 kW. At that cost high utilization is an economic requirement, and serving systems obtain it mainly by batching user requests to raise throughput.

## CPU vs GPU

A GPU is a processor originally built for graphics rendering that now handles scientific computing and machine learning, shipped with a vendor software stack (CUDA for NVIDIA, ROCm for AMD). Its design differs from a CPU's as follows.

| Aspect       | CPU                                 | GPU                   |
| ------------ | ----------------------------------- | --------------------- |
| Design focus | Control logic (good with branching) | Computation/loading   |
| Performance  | Single thread performance           | Parallel processing   |
| Cores        | Few powerful cores                  | Many simpler cores    |
| Memory       | Large cache hierarchy               | High bandwidth memory |

Figures from lecture for one CPU and one GPU:

| Specification    | AMD EPYC 9555 (CPU)    | NVIDIA H200 (GPU)  |
| ---------------- | ---------------------- | ------------------ |
| Cores/Threads    | 64 cores / 128 threads | 16,896 CUDA cores  |
| Frequency        | 4.4 GHz                | 1.98 GHz           |
| TFLOPs           | ~10-20                 | 989 (dense FP16)   |
| Memory size      | Up to 6 TB             | 141 GB             |
| Memory bandwidth | 576 GB/s               | 4800 GB/s          |
| Memory latency   | ~70 ns                 | ~240 ns            |

The GPU latency is ~480 cycles at 1.98 GHz, measured on a Hopper H800 ([Luo et al.](https://arxiv.org/abs/2402.13499)); lecture gave ~110 ns. GPU HBM provides about 8x the bandwidth of CPU DRAM at about 3x the latency, and reaches it only with structured, batched access.

## Hardware architecture

GPUs are deployed in clusters. On H100, NVLink connects the GPUs of a node at 900 GB/s per GPU (bidirectional), while each GPU's link to the data center network runs at 200-400 Gb/s, or 25-50 GB/s. These gaps (HBM about 100x the network bandwidth, NVLink 20-40x) shape the parallelism strategies in [[ml/training-systems/parallelism|Parallelism]].

The on-device memory hierarchy (H100-class figures from lecture):

- Global memory (HBM): 80 GB at ~3 TB/s
- L2 cache: 50 MB at ~10 TB/s
- Shared memory ("smem"): 228 KB per SM at ~20 TB/s
- Registers: 64K x 32-bit per SM at ~600 TB/s

```mermaid
flowchart TD
    HBM["Global memory (HBM)<br/>80 GB, ~3 TB/s"] --> L2["L2 cache<br/>50 MB, ~10 TB/s"]
    L2 --> SMEM["Shared memory<br/>228 KB per SM, ~20 TB/s"]
    SMEM --> REG["Registers<br/>64K x 32-bit per SM, ~600 TB/s"]
```

> [!tip] Reading the hierarchy
> Each level down the diagram provides up to an order of magnitude more bandwidth and far less capacity. The kernel techniques in [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]] move data reuse toward the small, fast levels of the hierarchy.

Computation takes place in the SMs. Each SM contains CUDA cores for scalar work, tensor cores for small dense matrix multiplies, and the shared memory that serves as a program-managed scratchpad.

## Programming model

The execution hierarchy maps software concepts onto that hardware.

| Concept       | Definition                             | Runs on        | Communication via | Limits                            |
| ------------- | -------------------------------------- | -------------- | ----------------- | --------------------------------- |
| Thread        | Minimal unit that executes instructions | Function units | Local registers   | Up to 255 registers               |
| Warp          | Group of threads                       | SM partition   | Register file     | 32 threads                        |
| Thread block  | Group of warps                         | SM             | Shared memory     | Up to 32 warps (1024 threads)     |
| Kernel        | Function on GPU                        | GPU            | L2/global memory  | Up to $2^{31}-1$ blocks along x   |

Thirty-two threads form a warp, and the threads of a warp execute the same instruction at the same pace on different data. An SM has four warp schedulers, which switch among resident warps to hide memory latency. Blocks are scheduled independently and in no guaranteed order, so they communicate only through L2 and global memory (or, within a thread block cluster on Hopper and later, through distributed shared memory), and an ordinary kernel launch provides no barrier across all blocks.

## Three ways to program a GPU

### PyTorch

PyTorch is the highest-level interface. A program is written as tensor operations, and PyTorch dispatches prebuilt kernels for them.

```python
import torch

def add_tensors(a, b):
    return a + b

if __name__ == "__main__":
    num_elements = 10**9

    tensor1 = torch.rand(num_elements, device='cpu')
    tensor2 = torch.rand(num_elements, device='cpu')

    tensor1 = tensor1.to('cuda')
    tensor2 = tensor2.to('cuda')

    for i in range(10):
        result = add_tensors(tensor1, tensor2)

    result = result.cpu()
    print("Result of addition:", result)
```

### Triton

Triton is a compiler framework from OpenAI with a Python interface. Programs are written at the block level, and Triton manages threads within the block. It is used for fused or otherwise custom kernels that a composition of PyTorch ops cannot express efficiently. See [[ml/gpu-programming/triton|Triton]] for a longer treatment.

```python
@triton.jit
def add_kernel(x_ptr, y_ptr, output_ptr, n_elements, BLOCK_SIZE: tl.constexpr):
    pid = tl.program_id(axis=0)
    block_start = pid * BLOCK_SIZE
    offsets = block_start + tl.arange(0, BLOCK_SIZE)
    mask = offsets < n_elements

    x = tl.load(x_ptr + offsets, mask=mask)
    y = tl.load(y_ptr + offsets, mask=mask)
    output = x + y

    tl.store(output_ptr + offsets, output, mask=mask)
```

### CUDA

CUDA programs the hardware directly. Its concepts map one-to-one onto the hardware, and it has the highest performance ceiling and the largest implementation burden of the three interfaces.

Memory management:

```cpp
// Memory allocation
cudaMalloc          // device memory allocation
cudaMallocHost      // pinned host memory allocation
cudaFree            // free memory

// Memory operations
cudaMemcpy          // copy; blocks the host for most host-device copies
cudaMemcpyAsync     // copy queued on a stream
cudaMemset          // set; asynchronous w.r.t. the host for device memory
cudaMemsetAsync     // set queued on a stream
```

Kernel structure:

```cpp
// Kernel declaration
__global__ void kernel_name(args...)

// Device helper function
__device__ T helper_name(args...)

// Example addition kernel
__global__ void add(int *a, int *b, int *c, size_t num) {
    size_t block_start = (size_t)blockIdx.x * blockDim.x;
    size_t thread_id = threadIdx.x;
    size_t index = block_start + thread_id;
    if (index < num) {
        c[index] = a[index] + b[index];
    }
}
```

Launch:

```cpp
// Grid dimensions (blocks per grid) and block dimensions (threads per block)
dim3 grid(gx, gy, gz);
dim3 block(bx, by, bz);
kernel_name<<<grid, block>>>(args);

// One thread per element, 256 threads per block
add<<<(num + 255) / 256, 256>>>(a, b, c, num);
```

Synchronization and errors:

```cpp
__syncthreads()           // Thread synchronization (device function)
cudaDeviceSynchronize()   // Device synchronization (host function)

// Error checking
cudaGetLastError()        // Get last error
cudaGetErrorString()      // Get error description
```

## Timing and profiling

PyTorch dispatches kernels asynchronously, so the CPU runs ahead of the GPU and wall-clock timing around a Python call measures dispatch, not execution. CUDA events give accurate GPU timing. For profiling, torch.profiler records CPU-side operators and GPU kernels together but processes large traces slowly, Nsight Systems (nsys) records system-level traces, and Nsight Compute (ncu) profiles individual kernels in detail.

CUDA streams let independent kernels overlap when the scheduler allows. Events act as flags between kernels; `cudaStreamWaitEvent` synchronizes one stream on another's event.

## From host to HBM: the full datapath

Host code allocates pinned or pageable memory and copies it across PCIe (or NVLink-C2C on Grace-Hopper/Grace-Blackwell superchips) into device HBM, after which the GPU's internal hierarchy moves it to the execution units.

```mermaid
flowchart LR
    Host["Host DRAM"] -->|PCIe Gen5 / NVLink-C2C| HBM["Device HBM"]
    HBM --> L2["L2 cache"]
    L2 --> SM["SM: shared memory / L1"]
    SM --> RF["Register file"]
    RF --> Exec["CUDA cores / Tensor cores / SFUs"]
```

PCIe Gen5 x16 tops out around 64 GB/s per direction, about 50-75x below the 3-4.8 TB/s of HBM bandwidth quoted above. Host-device transfers are therefore overlapped with compute (via `cudaMemcpyAsync` and streams; see [[ml/serving-systems/memory-management|Memory Management]] for KV-cache staging) rather than issued synchronously inside the hot path. [[hardware/gpu-architecture|GPU Architecture from First Principles]] derives the whole hierarchy from RTL primitives.

## Warp scheduling and why occupancy isn't the goal

Each warp scheduler issues one instruction per cycle from a ready warp, one not stalled on a memory request, a data dependency, or a `__syncthreads()` barrier. While some warps wait on HBM, the scheduler issues from others; this is latency hiding.

The number of warps required follows from Little's law: instructions in flight equal latency times issue rate ([Volkov](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2016/EECS-2016-143.pdf)). If a global load takes 480 cycles and each warp issues 10 independent instructions before it needs the loaded value, a scheduler issuing one instruction per cycle needs about 48 warps, but it holds at most 16 (64 per SM on H100, over four schedulers). Kernels cover the rest with several independent loads in flight per warp (instruction-level parallelism).

Occupancy is the ratio of resident warps to the SM's maximum. It measures whether the scheduler has warps to choose from, not whether those warps do useful work; a kernel at 100% occupancy can have every warp waiting on memory. Theoretical occupancy is fixed at launch by block size and by the registers and shared memory each block uses, while achieved bandwidth and FLOPs depend on the instruction mix and access pattern at run time. A kernel with lower occupancy but larger per-thread tiles (more registers, more reuse from shared memory) often outperforms a high-occupancy kernel with poor data reuse; [[hardware/gpu-architecture|GPU Architecture from First Principles]] works out this tradeoff quantitatively.

## CUDA cores, Tensor Cores, copy engines, and SFUs

An SM contains several distinct types of execution unit, and the GPU has DMA copy engines outside the SMs. Work mapped to the wrong unit runs below the throughput the hardware could deliver.

- **CUDA cores**: the FP32 lanes (128 per SM on H100), each completing one operation such as a fused multiply-add per cycle, alongside separate INT32 and FP64 units. They run work other than dense matrix multiplies.
- **Tensor Cores**: fixed-function units that compute small matrix-multiply-accumulate tiles (e.g., a warp operating on 16x8x16-shaped fragments) per instruction rather than per thread. In LLM serving, GEMMs and attention run on these; see [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]] for the GEMM case study.
- **Load/store units and copy engines**: the load/store units in each SM issue global and shared memory transactions. The copy engines execute `cudaMemcpyAsync` transfers concurrently with kernels, which makes compute/copy overlap across streams possible.
- **Special function units (SFUs)**: hardware approximations of transcendentals (`exp2`, `rsqrt`, `sin`), used by softmax, layer norm, and activation functions. One SFU instruction replaces a multi-instruction software routine at reduced accuracy, but an SM produces 16 SFU results per cycle against 128 FP32 results (compute capability 9.0).

The unit in which a kernel spends its time determines its bottleneck. The H100 SXM delivers 989 TFLOPS of dense FP16 matrix multiply but 3.9 TFLOPS of special functions, 256x less ([FlashAttention-3](https://arxiv.org/abs/2407.08608)), so once the matmuls of attention run on Tensor Cores, the exponentials of softmax can limit throughput. A kernel bound on load/store units is bandwidth bound regardless of how idle the CUDA cores and Tensor Cores are.

## Numeric format throughput tradeoffs

A data type determines storage size and also the Tensor Core path (or its configuration) that executes the arithmetic, and the paths differ in peak throughput. H100 SXM dense peaks from the NVIDIA datasheet:

| Format | Peak dense TFLOPS (H100 SXM) | Typical use |
| --- | --- | --- |
| FP32 | ~67 (non-tensor) | Accumulation and reference |
| TF32 | ~495 (tensor) | FP32 range at Tensor Core speed |
| FP16 / BF16 | ~989 (tensor) | Default training and inference type |
| FP8 | ~1979 (tensor) | Inference, some training |
| INT8 | ~1979 (tensor, TOPS) | Quantized inference |

Halving the bit width roughly doubles peak Tensor Core throughput, because more low-precision MACs fit in the same silicon and power budget. Quantization from BF16 to FP8 or INT8 therefore raises compute throughput in addition to reducing memory footprint. The [[ml/serving-systems/performance-modeling|roofline model]] decides which gain a kernel sees: a kernel that is memory bound at FP16, such as a decode-phase linear layer, speeds up because it moves half as many bytes, and the doubled Tensor Core peak goes unused.

## Hopper vs. Blackwell: what changes for the programmer

Both target the same CUDA programming model; the [Blackwell Tuning Guide](https://docs.nvidia.com/cuda/archive/12.8.1/blackwell-tuning-guide/index.html) states that "applications that follow the best practices for [Ampere and Hopper] should typically see speedups on the Blackwell GPUs without any code changes."

| Aspect | Hopper (compute capability 9.0) | Blackwell (compute capability 10.0 / 12.0) |
| --- | --- | --- |
| Max resident warps/SM | 64 | 64 (cc 10.0), 48 (cc 12.0) |
| Register file | 64K x 32-bit per SM | 64K x 32-bit per SM |
| Max registers/thread | 255 | 255 |
| Shared memory/SM | Up to 228 KB | Up to 228 KB (cc 10.0), 128 KB (cc 12.0) |
| Thread block clusters | Introduced; portable size 8, nonportable 16 via opt-in (H100, per the [Hopper Tuning Guide](https://docs.nvidia.com/cuda/archive/12.2.1/hopper-tuning-guide/index.html)) | Same limits (B200) |
| Tensor Core MMA | `wgmma`, issued by a warpgroup of 4 warps, accumulator in registers (`sm_90a`) | `tcgen05.mma`, issued by one thread, accumulator in a 256 KB per-SM Tensor Memory (`sm_100a`, cc 10.0) |
| L2 cache | 50 MB (H100) | Up to 126 MB (GB200) |
| HBM | HBM3, 80 GB at 3.35 TB/s (H100 SXM) | HBM3/HBM3e, up to 180 GB (B200) |
| Low-precision formats | FP8 | Adds FP6 and FP4 |
| NVLink | 4th generation, 900 GB/s per GPU; SHARP in-network reduction in NVSwitch | 5th generation, 1.8 TB/s per GPU (130 TB/s across 72 GPUs) |

A cubin compiled for compute capability X.y runs only on devices of capability X.z with z ≥ y, so an `sm_90` cubin does not run on Blackwell. PTX is JIT-compiled by the driver for newer architectures, so an application that embeds PTX runs on Blackwell without a rebuild; one that embeds only `sm_90` cubin must be recompiled for `sm_100` ([Blackwell Compatibility Guide](https://docs.nvidia.com/cuda/inline-ptx-assembly/blackwell-compatibility-guide/index.html)). Setting `CUDA_FORCE_PTX_JIT=1` tests which case applies. Architecture-specific targets such as `sm_90a`, which [`wgmma`](https://docs.nvidia.com/cuda/parallel-thread-execution/index.html) requires, are not forward-compatible, so Hopper kernels built on `wgmma` are rewritten around `tcgen05` for datacenter Blackwell.

The Tensor Memory Accelerator (TMA), async transaction barriers, thread block clusters and distributed shared memory from Hopper (see [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]) work the same way on Blackwell.

## Launch overhead

Threads, warps and blocks are scheduled by hardware; the launch overheads that matter for serving are per kernel and per process. A kernel launch costs a few microseconds of CPU-side dispatch and device-side setup regardless of grid size: on a V100, a kernel that executed in 2.9 µs took 3.8 µs per kernel when launched back to back, and 3.4 µs when replayed as a CUDA graph ([NVIDIA](https://developer.nvidia.com/blog/cuda-graphs)). Creating a CUDA context is a one-time cost per process, far larger than a launch.

Decode-phase kernels are short (small batches, memory bound), so launch overhead is a large fraction of their run time, while prefill-phase kernels amortize it. Kernel fusion therefore matters more for decode, and serving engines such as vLLM capture the decode step as a CUDA graph so that its kernels launch as one unit. See [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]] for fused-kernel patterns and [[ml/serving-systems/batching|Batching]] for how batch size moves a kernel across this boundary.

## Peak FLOPs vs. bandwidth vs. arithmetic intensity

Advertised peak FLOPs are an upper bound on achieved throughput. A kernel falls short of peak for three independent reasons.

1. **Arithmetic intensity below the ridge point**: the [[ml/serving-systems/performance-modeling|roofline model]] puts the H100 SXM FP16 ridge at 989 TFLOPS / 3.35 TB/s ≈ 295 FLOPs/byte; a kernel below that is memory bound and cannot reach compute peak regardless of how well it is tuned.
2. **Occupancy or launch configuration**: too few warps to hide memory latency, or a grid too small to fill all SMs, leaves compute units idle even for compute-bound work.
3. **Non-ideal instruction mix**: register spills, bank conflicts, uncoalesced accesses, and warp divergence all reduce achieved throughput below the ideal-case peak the vendor spec sheet assumes.

A linear layer in decode multiplies $B$ token vectors by a $K \times N$ FP16 weight matrix, with $B$ much smaller than $K$ and $N$. It performs $2BKN$ FLOPs and reads $2KN$ bytes of weights, an intensity of about $B$ FLOPs/byte, so it reaches the ridge only at a batch of roughly 300 tokens. A square FP16 GEMM of side $n$ has intensity $2n^3 / 6n^2 = n/3$, about 1365 FLOPs/byte at $n = 4096$.

| Workload | Arithmetic intensity (FP16) | Roofline region on H100 |
| --- | --- | --- |
| Elementwise ops (add, activation) | ~0.1-1 FLOPs/byte | Deeply memory bound |
| Decode-phase attention | Low, set by KV-cache reads | Memory bound |
| Linear layer on $B$ tokens | ≈ $B$ | Memory bound below $B \approx 300$; prefill of thousands of tokens is compute bound |
| Square GEMM of side $n$ | $n/3$ | Compute bound for $n \gtrsim 900$ |

## Related notes

- [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]
- [[ml/gpu-programming/triton|Triton]]
- [[ml/serving-systems/performance-modeling|Performance Modeling]]
- [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]
- [[hardware/gpu-architecture|GPU Architecture from First Principles]]
- [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]]
- [[hardware/computer-architecture/simd-vectors-gpus-accelerators|From SIMD to SIMT: Vectors, GPUs, and Accelerators]]
