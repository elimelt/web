---
title: GPU Programming
category: Machine Learning Systems
tags:
  - gpu
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Five notes on making GPUs fast, from ten machine instructions to a thousand GPUs: how many threads to run, who gets which element, what to ask of memory, which cost to shorten, and how GPUs add up their results."
authors:
  - elimelt
  - claude-opus-5-5
---

A GPU can spend most of its time waiting for memory, for the next kernel or for another GPU. These five notes look for the wait, from a single loop to a thousand GPUs.

1. **One loop.** [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]] works out how many groups of threads are worth running at once. Start here, since the next three use its terms.
2. **One block of threads.** [[ml/gpu-programming/triton|GPU Kernel Programming with Triton and CUDA]] writes the same addition in both languages and shows which thread gets which element. It also covers launching and timing.
3. **One kernel's memory accesses.** In [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]] you edit a slow matrix transpose and see what 32 threads ask of memory.
4. **Whole kernels, and several in a row.** [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]] counts four costs before anything runs, to tell which change will help. It comes back to the transpose, so read 3 first.
5. **Many GPUs.** [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]] shows which order of GPUs makes a sum fast, and why a ring that suits 500 MB is slow for 8 KB. It can be read by itself.

Beside this path:

- [[ml/serving-systems/performance-modeling|Performance Modeling]] derives the least time a matrix product can take, and the [[ml/serving-systems/roofline-reference|Roofline Reference]] has the formulas alone.
- [[ml/serving-systems/attention-kernels|Attention Kernels]] shows how attention can be computed in pieces and merged exactly, and why it still waits for memory.
- [[hardware/gpu-architecture|GPU Architecture from First Principles]] builds a small GPU in Verilog and simulates it.

Notes 1 to 4 follow lectures of CSE 599K, a University of Washington course on LLM serving systems. The transpose timings come from its demo, on a GPU that wasn't recorded. No GPU was used for the rest: accesses and instructions are counted from compiled code, and H100 times are calculated or quoted.
