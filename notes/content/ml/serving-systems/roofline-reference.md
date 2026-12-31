---
title: Roofline Reference
aliases:
  - llm-serving-systems/roofline-reference
category: Machine Learning Systems
tags:
  - performance-modeling
  - cheatsheet
  - llm-inference
date: 2025-05-10
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Formulas for the least time of a kernel or a serving step, with intensities, GPU ridge points, the conditions each one needs and a worked example.
sources:
  - title: "NanoFlow: Towards Optimal Large Language Model Serving Throughput (Zhu et al., OSDI 2025)"
    url: https://www.usenix.org/conference/osdi25/presentation/zhu-kan
    type: paper
  - title: "Roofline: An Insightful Visual Performance Model for Multicore Architectures (Williams, Waterman, Patterson, CACM 2009)"
    url: https://dl.acm.org/doi/10.1145/1498765.1498785
    type: paper
  - title: NVIDIA A100 Tensor Core GPU
    url: https://www.nvidia.com/en-us/data-center/a100/
    type: docs
  - title: NVIDIA H100 Tensor Core GPU
    url: https://www.nvidia.com/en-us/data-center/h100/
    type: docs
---

Arithmetic, memory traffic and network traffic each set a lower bound on running time. [Performance modeling](/ml/serving-systems/performance-modeling) derives these bounds and compares them with measurements.

## Bounds

| Quantity | Value |
| --- | --- |
| Time | at least the larger of FLOPs / peak and bytes / bandwidth |
| Time if the two never overlap | their sum, an estimate and at most twice the bound |
| Rate, FLOP/s | at most the smaller of peak and $I$ × bandwidth |
| Intensity $I$, FLOP/byte | FLOPs / bytes moved to or from memory |
| Ridge point, FLOP/byte | peak / bandwidth |

Below the ridge point, memory sets the bound. Above it, arithmetic does. The bounds hold if peak and bandwidth are the highest that this data type, instruction and mix of reads and writes can reach. Code reaches them only if memory and arithmetic work at the same time.

## Intensity

$S$ is the bytes per number, 2 for [[math/floating-point#Formats|BF16]] (16-bit) and 4 for FP32. Each operand is moved once, and nothing is in a cache beforehand.

| Kernel | FLOP/byte | In BF16 |
| --- | --- | --- |
| Elementwise ${a + b}$ with the result stored | ${1 / (3S)}$ | 0.17 |
| Dot product | ${1 / S}$ | 0.5 |
| One row (one token) times a large matrix | ${2 / S}$ | 1 |
| $M$ rows (tokens) times a $K \times N$ matrix, exact, with ${q = 1 + M/K + M/N}$ | ${2M / (qS)}$ | ${M / q}$ |
| $M$ rows, short form for $K$ and $N$ much larger than $M$ | ${2M / S}$ | $M$ |
| Decode attention, one new token per request, $g$ query heads per key head | ${2g / S}$ | $g$ |

- On a CPU with ordinary stores, elementwise is ${1/(4S)}$, because [[systems/performance/microbenchmarks/bandwidth#Write-allocate and streaming stores|the line that is written gets read first]].
- The exact form divides $2MKN$ operations by the bytes of all three matrices, $S(MK + KN + MN)$.
- For a square matrix the short form is 25% too high at ${M = K/8}$.
- Decode attention doesn't gain from a batch, because each request reads its own keys and values. The exception is a shared prefix that the [kernel reads once for all](/ml/serving-systems/attention-kernels#hydragen-a-shared-prefix-read-once).

## Ridge points

BF16, from NVIDIA's peaks for dense matrices. The larger figures on its pages assume that half the numbers are zero. SXM marks the modules on NVIDIA's server boards. PCIe cards with the same name can differ: the 80 GB A100 card reads 1.935 TB/s. The last column is the $M$ that solves the exact formula for an 8192 × 8192 matrix, a projection of Llama 2 70B.

| GPU | Peak, TFLOP/s | Memory, TB/s | Ridge, FLOP/byte | Tokens to reach it |
| --- | --- | --- | --- | --- |
| [A100 SXM, 80 GB](https://www.nvidia.com/en-us/data-center/a100/) | 312 | 2.039 | 153 | 159 |
| [H100 SXM](https://www.nvidia.com/en-us/data-center/h100/) | 989 | 3.35 | 295 | 318 |

## One serving step

One pass of a model split over $N$ GPUs, with [NanoFlow's](https://www.usenix.org/conference/osdi25/presentation/zhu-kan) symbols. The step takes at least the largest of the three times.<Side>In a ring AllReduce each GPU sends $2(N-1)/N$ of the message, so all of them together send $2(N-1)$ times its $BDS$ bytes. [Tensor parallelism](/ml/gpu-programming/gpu-interconnects#allreduce-in-tensor-parallel-inference) needs two per layer, one after attention and one after the feed-forward block.</Side>

- $B$: tokens in the batch, prefill and decode together.
- $P$: parameters each token is multiplied with. In a dense model that is all of them, in a mixture of experts only the active ones ([37 of DeepSeek-V3's 671 billion](https://arxiv.org/abs/2412.19437)).
- $D$: hidden size. $L$: layers. $S$: bytes per number.
- MemSize, MemBW, Compute, NetBW: sums over all $N$ GPUs. NetBW counts one direction. NVIDIA's NVLink figures count both, so halve them: 300 GB/s for an A100, 450 for an H100.

| Quantity and its condition | Formula |
| --- | --- |
| **Memory time**, if weights and KV cache fill memory and each byte is read once. Otherwise use the bytes actually read. | ${\text{MemSize} / \text{MemBW}}$ |
| **Compute time**, if attention's own arithmetic is small beside that of the weight matrices | ${2BP / \text{Compute}}$ |
| **Network time**, for two [ring AllReduces](/ml/gpu-programming/gpu-interconnects#the-αβ-cost-model) per layer over all $N$ GPUs, bandwidth only | ${4(N - 1)BDSL / \text{NetBW}}$ |
| **Highest rate**, tokens/s of all GPUs together. Divide by $N$ for one GPU. Reached only if compute time is the largest. | ${\text{Compute} / (2P)}$ |
| **Batch at which memory and compute time are equal**, in tokens, if memory time doesn't change with the batch | highest rate × memory time |

For requests with $p$ prompt tokens and $d$ output tokens on average, at a rate of $R$ tokens/s, bound or measured:

| Quantity | Formula |
| --- | --- |
| Requests/s | ${R / (p + d)}$ |
| Output tokens/s | ${R\,d / (p + d)}$ |

With a [[ml/serving-systems/prefix-caching|prefix cache]], $p$ counts only the prompt tokens that still have to be computed.

## Example: Llama 2 70B on eight A100s

$P$ is 70 billion, $D$ 8192, $L$ 80 and $S$ 2. NanoFlow's figures per GPU are 80 GB, 2 TB/s, 300 GB/s and a measured 280 TFLOP/s.

| | $B = 256$ | $B = 2048$ |
| --- | --- | --- |
| Memory | 40 ms | 40 ms |
| Compute | 16 ms | 128 ms |
| Network | 4 ms | 31 ms |
| Limited by | memory | compute |
| Most tokens/s, per GPU | 800 | 2,000 |

Memory and compute are equal at 640 tokens. With the datasheet's 312 TFLOP/s they are equal at 713.

## What the formulas leave out

The formulas ignore the time in which one resource waits for another, caches, the time between kernels, attention's arithmetic, the fixed delay of each network exchange, and the latency of any one request.
