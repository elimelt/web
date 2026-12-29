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

Least times and what follows from them. [Performance modeling](/ml/serving-systems/performance-modeling) says where they come from and how close code gets.

## Bounds

| Quantity | Formula |
| --- | --- |
| Time | $\ge \max(\text{FLOPs} / \text{peak},\ \text{bytes} / \text{bandwidth})$ |
| Rate, FLOP/s | $\le \min(\text{peak},\ I \times \text{bandwidth})$ |
| Intensity $I$, FLOP/byte | FLOPs / bytes moved to or from memory |
| Ridge point, FLOP/byte | peak / bandwidth |

Below the ridge point, memory sets the bound. Above it, arithmetic does. The bounds hold if memory and arithmetic can work at the same time, and for the peak and bandwidth that this data type, instruction and mix of reads and writes can reach.

## Intensity

$S$ is the bytes per number, 2 for BF16 and 4 for FP32. Each operand is moved once, and nothing is in a cache beforehand.

| Kernel | FLOP/byte | In BF16 |
| --- | --- | --- |
| Elementwise $a + b$, result stored | $1 / (3S)$ | 0.17 |
| Dot product | $1 / S$ | 0.5 |
| One row times a large matrix | $2 / S$ | 1 |
| $M$ rows times a $K \times N$ matrix | $\dfrac{2MKN}{S(MK + KN + MN)}$ | |
| the same, $K$ and $N$ much larger than $M$ | $2M / S$ | $M$ |
| Decode attention, $g$ query heads per key head | $2g / S$ | $g$ |

For a square matrix the exact value is the short form divided by $1 + 2M/K$, so the short form is 25% too high at $M = K/8$.

Decode attention doesn't gain from a batch, because each request reads its own keys and values ([attention kernels](/ml/serving-systems/attention-kernels)).

## Ridge points

Dense BF16, from NVIDIA's peaks. The last column solves the exact formula for an 8192 × 8192 matrix, a projection of Llama 2 70B.

| GPU | Peak, TFLOP/s | Memory, TB/s | Ridge, FLOP/byte | Tokens to reach it |
| --- | --- | --- | --- | --- |
| [A100 SXM, 80 GB](https://www.nvidia.com/en-us/data-center/a100/) | 312 | 2.039 | 153 | 159 |
| [H100 SXM](https://www.nvidia.com/en-us/data-center/h100/) | 989 | 3.35 | 295 | 318 |

## One serving step

Seconds for one pass, each resource taken alone. The step takes at least the largest of the three. The symbols are [NanoFlow's](https://www.usenix.org/conference/osdi25/presentation/zhu-kan).

| Quantity | Formula | Holds if |
| --- | --- | --- |
| Memory | $\text{MemSize} / \text{MemBW}$ | weights and KV cache fill memory, and each byte is read once |
| Compute | $2 B P / \text{Compute}$ | attention's arithmetic is small beside the matrices' |
| Network | $4 (N - 1) B D S L / \text{NetBW}$ | tensor parallelism over all $N$ GPUs, with ring collectives |
| Highest rate, tokens/s | $\text{Compute} / (2P)$ | compute is the largest of the three |
| Batch where memory and compute are equal | $\dfrac{\text{Compute}}{2P} \cdot \dfrac{\text{MemSize}}{\text{MemBW}}$ | |
| Requests/s | rate$\,/ (p + d)$ | |
| Output tokens/s | $d\,\cdot\,$rate$\,/ (p + d)$ | |

- $B$: tokens in the batch, prefill and decode together. $p$, $d$: prompt and output tokens of an average request.
- $P$: parameters. $D$: hidden size. $L$: layers. $S$: bytes per number.
- $N$: GPUs. MemSize, MemBW, Compute and NetBW are sums over all $N$.
- NetBW counts one direction. NVIDIA's NVLink figures count both, so halve them: 300 GB/s for an A100, 450 for an H100.

## Example: Llama 2 70B on eight A100s

$P = 70 \times 10^9$, $D = 8192$, $L = 80$, $S = 2$. Per GPU: 80 GB, 2 TB/s, 280 TFLOP/s as NanoFlow measured it, 300 GB/s.

| | $B = 256$ | $B = 2048$ |
| --- | --- | --- |
| Memory | 40 ms | 40 ms |
| Compute | 16 ms | 128 ms |
| Network | 4 ms | 31 ms |
| Limited by | memory | compute |
| Most tokens/s, per GPU | 800 | 2,000 |

Memory and compute are equal at 640 tokens. With the datasheet's 312 TFLOP/s instead of 280, compute takes 115 ms at 2,048 tokens, the ceiling is 2,230 tokens/s and the two are equal at 713.

## Left out

Time in which one resource waits for another, caches, the time between kernels, attention's arithmetic, memory that isn't full, and the latency of any one request.
