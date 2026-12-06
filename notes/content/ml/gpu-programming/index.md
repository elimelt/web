---
title: GPU Programming
category: Machine Learning Systems
tags:
  - gpu
  - cuda
  - triton
  - kernels
date: 2026-12-06
status: evergreen
description: "Index of the notes on GPU hardware and kernel programming for machine learning: the GPU model, Triton and CUDA, kernel optimization and interconnects."
---

Most of the cost of training and serving a neural network is spent in GPU kernels and in moving data between GPUs. These notes cover the GPU memory hierarchy and execution model, writing kernels in Triton and CUDA, the optimizations that make a kernel fast, and the links and collectives that connect GPUs. The hardware view of SIMT execution is in [[hardware/gpu-architecture|GPU architecture]].

## Reading order

1. [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]
2. [[ml/gpu-programming/triton|GPU Kernel Programming with Triton and CUDA]]
3. [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]
4. [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]
5. [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]]
