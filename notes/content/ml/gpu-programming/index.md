---
title: GPU Programming
category: Machine Learning Systems
tags:
  - gpu
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on GPU programming: thread scheduling, kernels in CUDA and Triton, memory access patterns, the costs that limit a kernel, and communication between GPUs."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover how GPUs execute kernels, how to write and optimize kernels in CUDA and Triton, and how GPUs communicate. Notes 2 to 4 use terms from the first, and the fifth can be read by itself.

1. [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]: how a GPU schedules threads, how many of them keep it busy, and the latency of memory, arithmetic and launches.
2. [[ml/gpu-programming/triton|GPU Kernel Programming with Triton and CUDA]]: one vector addition in both languages, how elements are assigned to threads, and how to launch and time a kernel.
3. [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]: memory access patterns in a matrix transpose, with tiling in shared memory and bank conflicts.
4. [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]: how to find the cost that limits a kernel, and the effect of tile size, kernel fusion and branch divergence. It uses the transpose from the third note.
5. [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]]: AllReduce algorithms, how message size and the order of GPUs affect them, and how NCCL chooses one.

## Related notes

- [[ml/serving-systems/performance-modeling|Performance Modeling]]: the minimum time of a kernel or a serving step, with the formulas alone in the [[ml/serving-systems/roofline-reference|Roofline Reference]].
- [[ml/serving-systems/attention-kernels|Attention Kernels]]: how attention can be computed in pieces and merged exactly, and why memory still limits it.
- [[hardware/gpu-architecture|GPU Architecture from First Principles]]: a small GPU written in Verilog and simulated.

## Sources of the measurements

Notes 1 to 4 follow lectures of CSE 599K, a University of Washington course on LLM serving systems. The transpose timings come from its demo, on a GPU that wasn't recorded. No GPU was used for the rest: accesses and instructions are counted from compiled code, and H100 times are calculated or quoted.
