---
title: Distributed Training
category: Machine Learning Systems
tags:
  - distributed-training
  - parallelism
  - pytorch
  - machine-learning
date: 2026-12-15
updated: 2026-12-15
authors:
  - elimelt
status: evergreen
description: "A series on training one model across many GPUs: where memory goes in a step, then data parallelism, ZeRO and FSDP, tensor and sequence parallelism, context parallelism, pipeline schedules, and how Llama 3 and DeepSeek-V3 compose them, each part derived from source code and papers and measured on four PyTorch processes."
sources:
  - title: "The Ultra-Scale Playbook: Training LLMs on GPU Clusters"
    url: https://huggingface.co/spaces/nanotron/ultrascale-playbook
    type: docs
  - title: "ZeRO: Memory Optimizations Toward Training Trillion Parameter Models"
    url: https://arxiv.org/abs/1910.02054
    type: paper
  - title: "Efficient Large-Scale Language Model Training on GPU Clusters Using Megatron-LM"
    url: https://arxiv.org/abs/2104.04473
    type: paper
  - title: Reducing Activation Recomputation in Large Transformer Models
    url: https://arxiv.org/abs/2205.05198
    type: paper
  - title: The Llama 3 Herd of Models
    url: https://arxiv.org/abs/2407.21783
    type: paper
  - title: DeepSeek-V3 Technical Report
    url: https://arxiv.org/abs/2412.19437
    type: paper
  - title: "TorchTitan: One-stop PyTorch native solution for production ready LLM pre-training"
    url: https://arxiv.org/abs/2410.06511
    type: paper
---

Distributed training executes the synchronous gradient-descent step of one model on many accelerators at once, by partitioning the step's state (parameters, gradients, optimizer state, activations) and its computation along one or more axes: the batch (data parallelism), the training state of a data-parallel group (ZeRO and FSDP), the matrices inside a layer (tensor parallelism), the tokens of a sequence (sequence and context parallelism), the layer stack (pipeline parallelism), and the experts of a mixture-of-experts layer (expert parallelism). Each axis removes one obstacle to scaling and adds a pattern of communication with its own cost and its own place in the network.

The series begins with the single-device problem and moves one axis at a time, each part following its mechanism down to the implementation in PyTorch, Megatron-LM or DeepSpeed and to measured numbers. The shorter [[ml/training-systems/distributed-training|Distributed training]] overview and the [[ml/training-systems/parallelism|parallelism]] note cover the first layer of each topic (the four collectives, ring AllReduce, GPipe and 1F1B bubbles, the ZeRO stage table, the activation formula of Korthikanti et al.), and the parts below link to them instead of repeating them. Link bandwidths and the α–β model of collectives are in [[ml/gpu-programming/gpu-interconnects|GPU interconnects]].

## The obstacles, one axis each

A training step on one GPU fails for one of three reasons, and each axis of parallelism addresses one of them.

The model state does not fit. Mixed-precision Adam keeps about 16 bytes per parameter before any activation is stored, so an 8B-parameter model needs 128 GB and a 405B model 6.5 TB, against 80 GB on an H100. Data parallelism alone cannot help, because every replica holds all of it. ZeRO and FSDP shard the state across the data-parallel group and gather each layer's parameters only while that layer computes; tensor parallelism splits each weight matrix; pipeline parallelism splits the layer stack.

The activations do not fit. Activation memory grows with the tokens in a microbatch, and at 8,192 tokens one layer of Llama 3 8B saves 1.38 GB, so 32 layers need 44 GB before the optimizer is counted. Recomputation trades it for extra forward work; sequence parallelism shards the parts of each layer that tensor parallelism leaves replicated; context parallelism shards the sequence itself, and it is the axis that keeps dividing activation memory per GPU once tensor parallelism has filled the NVLink domain, which Llama 3 needed for 131,072-token sequences.

The step is too slow. Once a configuration fits, data parallelism multiplies throughput by replicating it, until the global batch passes the critical batch size, beyond which a larger batch reduces the number of steps to a given loss by much less than proportionally, or until the gradient AllReduce can no longer hide behind the backward pass.

| Axis | Shards | Communicates | Volume per GPU per step | Placed on |
| --- | --- | --- | --- | --- |
| Data (DDP) | the batch | AllReduce of gradients | $2\Psi$ elements, overlapped with backward | any link |
| ZeRO-3 / FSDP | parameters, gradients, optimizer state | AllGather twice, ReduceScatter once, per unit | $3\Psi$ elements | within or across nodes |
| Tensor + sequence | weight matrices, and activations between them | AllGather and ReduceScatter inside every layer | proportional to $bsh$ per layer, on the critical path | NVLink domain |
| Context | the tokens of a sequence | K and V blocks of every attention layer | $\frac{N-1}{N}$ of the sequence's K and V per attention layer (ring) | within or across nodes |
| Pipeline | the layer stack | activations at stage boundaries, point to point | one $bsh$ tensor per microbatch per boundary | across nodes |
| Expert | the experts of MoE layers | two all-to-alls per MoE layer | the routed tokens | across nodes, limited by routing |

The volume column separates two families. Data parallelism and ZeRO move a volume set by the parameter count $\Psi$, so their cost per GPU stays constant as the cluster grows while compute per GPU shrinks at a fixed global batch. Tensor, sequence, context, pipeline and expert parallelism move activations or tokens, so their volume grows with the tokens per step and the hidden size and is independent of $\Psi$.

## Reading order

1. [[ml/training-systems/distributed/memory-of-a-training-step|Memory in a training step]]. Every tensor alive during forward, backward and the optimizer update, and when it is freed. Derives the token count at which the peak moves from the optimizer update to the start of the backward pass (5,191 tokens per microbatch for Llama 3 8B with FP32 gradients), bytes per parameter under each precision scheme, the saved activations of GPT and Llama blocks operation by operation (74.016 $sbh$ bytes measured for an eager GPT block against Korthikanti's 74), and the cost of full and selective recomputation.
2. [[ml/training-systems/distributed/data-parallelism|Data parallelism and DDP]]. When the averaged gradient equals the large-batch gradient and when it does not (token-count normalization, BatchNorm, dropout seeds), how DDP's reducer assigns gradients to buckets and launches AllReduces during the backward pass, the bucket size that minimizes the exposed communication, gradient compression with PowerSGD, and the critical batch size that bounds the useful data-parallel degree.
3. [[ml/training-systems/distributed/zero-and-fsdp|ZeRO and FSDP internals]]. FSDP2's per-parameter `Shard(0)` DTensors, the copy-in, AllGather and copy-out path, the ReduceScatter path, streams, prefetching and the peak memory of each resharding policy (recorded byte for byte on four processes), HSDP, ZeRO-Offload, ZeRO++, and the tokens per GPU below which sharded communication cannot hide (about 19,800 for ZeRO-3 over 50 GB/s per GPU).
4. [[ml/training-systems/distributed/tensor-and-sequence-parallelism|Tensor and sequence parallelism]]. Why the MLP is split column then row, Megatron's conjugate operators, attention with grouped-query heads, the vocabulary-parallel cross entropy, the RNG streams that dropout needs, sequence parallelism's extra backward AllGather, overlapping the collectives with the GEMMs, and the TP degree at which communication exceeds compute (about 15 for Llama 3 70B on H100s).
5. [[ml/training-systems/distributed/context-parallelism|Context parallelism for long sequences]]. The online-softmax merge that makes attention over a split sequence exact, ring attention and its overlap condition, the load imbalance of causal masks (1.75 between the busiest rank and the mean on four contiguous chunks, 1.00 with zigzag chunks), DeepSpeed-Ulysses, and Llama 3's all-gather of keys and values.
6. [[ml/training-systems/distributed/pipeline-schedules|Pipeline schedules beyond 1F1B]]. Splitting the backward pass into input and weight gradients, the Zero Bubble schedules ZB-H1, ZB-H2 and ZB-V, DeepSeek-V3's DualPipe, the stage imbalance from the embedding and the LM head, and eight schedules of `torch.distributed.pipelining` recorded on four ranks.
7. [[ml/training-systems/distributed/composing-parallelism|Composing parallelism]]. Device meshes and rank order, expert parallelism in training, a per-GPU memory and step-time model checked against real tensors and collectives, the Llama 3 405B and DeepSeek-V3 configurations worked through it, and a decision procedure for choosing the degrees.

## How the measurements were made

None of the parts uses a GPU. Each runs real PyTorch 2.15 code on four CPU processes connected by the gloo backend over loopback TCP, and measures what that setup reproduces faithfully: the bytes each rank sends per collective, the order of collectives and computation, the storage bytes of every tensor, and the numerical agreement of a parallel run with a single-process run. Timings on the shared four-core VM are reported with their spread and compared only within a part. Numbers for H100 clusters come from the cited papers, datasheets and source code, never from extrapolating a CPU run. Each part ends with a collapsed section giving its method, commands and environment, and its scripts and raw outputs sit in a folder beside the note.
