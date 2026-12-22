---
title: Modeling and Scaling Performance with Roofline
aliases:
  - llm-serving-systems/roofline-reference
category: Machine Learning Systems
tags:
  - roofline
  - performance
  - optimization
  - gpu
  - bandwidth
  - compute-bound
  - arithmetic-intensity
  - gqa
  - kv-cache
date: 2025-05-10
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: A compact reference for arithmetic intensity, the roofline bound and the NanoFlow model of memory, compute and network time, for estimating LLM serving throughput.
sources:
  - title: How to Scale Your Model, All About Rooflines
    url: https://jax-ml.github.io/scaling-book/roofline/
    type: book
  - title: "Roofline: An Insightful Visual Performance Model for Multicore Architectures (Williams, Waterman, Patterson, CACM 2009)"
    url: https://dl.acm.org/doi/10.1145/1498765.1498785
    type: paper
  - title: "NanoFlow: Towards Optimal Large Language Model Serving Throughput (Zhu et al., OSDI 2025)"
    url: https://arxiv.org/abs/2408.12757
    type: paper
---

A computation takes at least its FLOPs divided by the hardware's peak FLOP/s, and at least its bytes moved divided by the bandwidth they move over. The roofline model is built on these bounds, together with the hardware's memory capacity. The analysis is developed in [[ml/serving-systems/performance-modeling|Performance Modeling]] and applied in [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]].

> "When we run algorithms on hardware, we're bounded by three things: how fast it can do math (OPs/second), the bandwidth available for moving data around (bytes/second), and the total memory available to store data (bytes). These "roofline" constraints let us upper and lower bound the time of a given computation." - [How to Scale Your Model - All About Rooflines](https://jax-ml.github.io/scaling-book/roofline/)

## Arithmetic intensity

> Definition: the arithmetic intensity of an algorithm is given by the ratio of the total FLOPs it performs to the number of bytes it needs to communicate, either within a chip or between chips.

$$
\text{Arithmetic Intensity} = \frac{\text{Computation FLOPs}}{\text{Communication Bytes}}
$$

[Williams, Waterman and Patterson](https://dl.acm.org/doi/10.1145/1498765.1498785) call the same ratio operational intensity (OI). The hardware's critical intensity is its peak FLOP/s divided by its bandwidth. For an [H100 SXM](https://www.nvidia.com/en-us/data-center/h100/) (989 TFLOP/s dense BF16, 3.35 TB/s HBM3),

$$
\text{OI}(\text{H100}) = \frac{989 \times 10^{12}}{3.35 \times 10^{12}} \approx 295\ \text{FLOP/byte}.
$$

A workload is compute bound when $\text{OI}(\text{algorithm}) > \text{OI}(\text{accelerator})$ and memory bound when the inequality flips, leaving compute idle while data arrives.

### Example: dot product

For $\sum_{i=1}^{n} a_i b_i$ with $a, b \in \mathbb{R}^n$ in a 2-byte dtype (float16), we load $2n$ elements ($4n$ bytes), write one ($2$ bytes), and perform $n$ multiplications plus $n-1$ additions:

$$
\text{Intensity (dot product)} = \frac{2n - 1}{4n + 2} \to \frac{1}{2} \text{ as } n \to \infty
$$

That is about 600 times below the H100's critical intensity, so the time of the loads sets its running time.

## Roofline plot

![Roofline plot: realized FLOP/s against arithmetic intensity for two memory bandwidths](./assets/roofline-plot.png)

*Figure from [How to Scale Your Model](https://jax-ml.github.io/scaling-book/roofline/).*

With peak compute $\pi$ (FLOP/s) and bandwidth $\beta$ (bytes/s), a computation of intensity $I$ attains at most

$$
P(I) = \min(\pi,\ \beta I).
$$

On log-log axes the bandwidth limit $\beta I$ is a diagonal of slope 1 and the compute limit $\pi$ a horizontal line. They meet at the critical intensity $\pi / \beta$. In the figure, raising bandwidth from BW1 to BW2 lifts the diagonal and moves the critical intensity left. Algo 1 runs faster as a result, while Algo 2 is compute bound at both.

A memory-bound computation speeds up by moving bytes faster (coalesced access, prefetching, NUMA-local placement), which raises the diagonal. It also speeds up by moving fewer bytes for the same FLOPs (tiling, kernel fusion, lower-precision storage), which moves the computation right. A compute-bound one needs faster arithmetic (tensor cores, lower precision) or fewer FLOPs.

## Matrix multiplication with FP16

For $A \in \mathbb{R}^{M \times N}$, $B \in \mathbb{R}^{N \times K}$, and $C = AB$: reads are $2MN + 2NK$ bytes, writes $2MK$ bytes, compute $2MNK$ FLOPs.

$$
\text{OI}(\text{matmul}) = \frac{2MNK}{2MN + 2NK + 2MK} \approx M \text{ if } N, K \gg M
$$

In serving, $B$ is a weight matrix read once per batch of $M$ tokens, so intensity grows with batch size. For one $8192 \times 8192$ projection of Llama 2 70B, the exact intensity $8192M / (2M + 8192)$ is about 1 for a single decode token and reaches the H100's 295 at $M \approx 318$.

## Notation for serving throughput

The symbols follow [NanoFlow](https://arxiv.org/abs/2408.12757) (Zhu et al., OSDI 2025). Hardware quantities are totals over all GPUs.

- $N_{\text{GPU}}$: number of GPUs
- $\text{MemSize}$: memory capacity (GB)
- $\text{MemBW}$: memory bandwidth (GB/s)
- $\text{NetBW}$: GPU interconnect bandwidth (GB/s)
- $\text{Compute}$: peak dense FP16 or BF16 throughput (TFLOP/s)

Model:

- $D_\text{model}$: hidden dimension
- $L$: number of layers
- $P_\text{model}$: number of parameters
- $R_\text{GQA}$: [grouped-query attention](https://arxiv.org/abs/2305.13245) group size (query heads per key-value head); the KV cache shrinks by this factor, leaving room for a larger batch
- $S_\text{type}$: bytes per element (2 for FP16 and BF16, 1 for INT8)

Workload:

- $B_\text{dense}$: tokens per iteration in the dense, weight-multiplying operations (decodes from many requests plus a few prefills)
- $p$, $d$: average prompt tokens prefilled and output tokens decoded per request

At $\text{Throughput}_\text{total}$ tokens/s, requests complete at $\frac{\text{Throughput}_\text{total}}{p + d}$ per second and decode throughput is $d\frac{\text{Throughput}_\text{total}}{p + d}$.

## Execution time model

The model assumes the largest batch whose KV caches fit beside the weights, kept full by demand. Each iteration then reads nearly all of GPU memory once:

$$
T_\text{mem} = \frac{\text{MemSize}}{\text{MemBW}}
$$

Dense operations cost 2 FLOPs per parameter per token (attention is left out):

$$
T_\text{compute} = \frac{2 B_\text{dense} P_\text{model}}{\text{Compute}}
$$

Tensor parallelism needs two all-gathers and one all-reduce (or two all-reduces) per layer on the $B_\text{dense} \times D_\text{model}$ activations. An all-reduce moves twice the data of an all-gather, so a layer costs about four all-gathers. A ring all-gather sends $N_\text{GPU} - 1$ copies of the tensor in total, rounded to $N_\text{GPU}$:

$$
T_\text{net} \approx \frac{4 N_\text{GPU} B_\text{dense} D_\text{model} S_\text{type} L}{\text{NetBW}}
$$

With perfect overlap an iteration takes at least $\max(T_\text{mem}, T_\text{compute}, T_\text{net})$. When compute is the largest term, throughput is at most

$$
\frac{B_\text{dense}}{T_\text{compute}} = \frac{\text{Compute}}{2 P_\text{model}}\ \text{tokens/s}.
$$

### Example: Llama 2 70B on eight A100s

Eight A100 80 GB GPUs give $\text{MemSize} = 640$ GB, $\text{MemBW} \approx 16$ TB/s, $\text{Compute} = 2{,}496$ TFLOP/s and $\text{NetBW} = 4.8$ TB/s over NVLink. [Llama 2 70B](https://arxiv.org/abs/2307.09288) has $D_\text{model} = 8192$, $L = 80$, $P_\text{model} \approx 70 \times 10^9$ and $S_\text{type} = 2$ in BF16. With $B_\text{dense} = 2048$:

- $T_\text{mem} = 640\ \text{GB} / 16\ \text{TB/s} = 40$ ms
- $T_\text{compute} = 2 \cdot 2048 \cdot 70 \times 10^9 / (2.496 \times 10^{15}) \approx 115$ ms
- $T_\text{net} \approx 8.6 \times 10^{10}\ \text{bytes} / 4.8\ \text{TB/s} \approx 18$ ms

Compute is the bottleneck, and throughput is at most $2.496 \times 10^{15} / (1.4 \times 10^{11}) \approx 17{,}800$ tokens/s, about 2,230 per GPU. Setting $T_\text{mem} = T_\text{compute}$ shows that batches below about 710 tokens would be memory bound. [[ml/serving-systems/performance-modeling|Performance Modeling]] derives these ratios and compares the bound with measured serving systems.

## Related notes

- [[ml/serving-systems/performance-modeling|Performance Modeling]]
- [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]
- [[ml/serving-systems/batching|Batching]]
- [[hardware/computer-architecture/simd-vectors-gpus-accelerators|From SIMD to SIMT: Vectors, GPUs, and Accelerators]]
