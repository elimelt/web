---
title: GPU Programming
category: Machine Learning Systems
tags:
  - gpu
  - cuda
  - triton
  - kernels
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on GPU hardware and kernel programming for machine learning, from the GPU execution model and its programming interfaces to kernel optimization and the interconnects between GPUs."
authors:
  - elimelt
  - claude-opus-5-5
---

The forward and backward passes of a neural network reach a GPU as a sequence of kernels. A job spread across several GPUs also exchanges tensors through collective operations over the interconnect. The running time of a kernel depends largely on how its memory accesses map onto the GPU memory hierarchy, and that of a collective on how its traffic maps onto the topology of links between GPUs.

[[ml/gpu-programming/gpu-basics|GPU architecture and programming]] is the prerequisite for the rest. [[ml/gpu-programming/triton|Triton and CUDA]] introduces the two programming models on one small kernel. [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]] takes one kernel through successive optimizations, and [[ml/gpu-programming/optimizing-gpu-kernels|optimizing GPU kernels]] applies the same optimizations to reduction and matrix multiplication. [[ml/gpu-programming/gpu-interconnects|GPU interconnects]] moves from one GPU to many.

All of these except the interconnects page follow lectures from a course on LLM serving systems, and the transpose timings come from a course demo whose GPU was not recorded. [[hardware/gpu-architecture|GPU architecture]] gives the hardware view of SIMT execution.

## Model and programming

- [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]: the memory hierarchy, warps and latency hiding, execution units, numeric formats, Hopper and Blackwell differences, launch overhead and arithmetic intensity, with the PyTorch, Triton and CUDA interfaces.
- [[ml/gpu-programming/triton|GPU Kernel Programming with Triton and CUDA]]: one vector addition kernel in each model, with launch, timing and synchronization mechanics and the tuning parameters.

## Kernel optimization

- [[ml/gpu-programming/how-to-write-a-fast-kernel|How to write a fast kernel]]: a CUDA matrix transpose from a PyTorch baseline through a naive kernel and coalesced reads to a shared-memory tiled kernel whose reads and writes both coalesce.
- [[ml/gpu-programming/optimizing-gpu-kernels|Optimizing GPU Kernels]]: coalescing, shared-memory staging, bank-conflict avoidance and divergence control in transpose, reduction and tiled GEMM, then Tensor Core GEMM, Hopper TMA, fused versus separate kernels, Triton, CUDA and CUTLASS compared, and a benchmark protocol.

## Communication between GPUs

- [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]]: the path from HBM to a remote GPU over PCIe, NVLink and NVSwitch, and RDMA, NCCL collectives on that topology, ring AllReduce bandwidth, and the network demands of tensor-parallel AllReduce and MoE All-to-All.
