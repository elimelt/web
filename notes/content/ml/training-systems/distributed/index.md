---
title: Distributed Training
category: Machine Learning Systems
tags:
  - distributed-training
  - parallelism
  - pytorch
  - machine-learning
date: 2026-12-15
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "A series on training one model across many GPUs, from where memory goes in a single step through data parallelism, ZeRO and FSDP, and tensor, sequence, context and pipeline parallelism to how Llama 3 and DeepSeek-V3 combine them. Each part is derived from source code and papers and measured on four PyTorch processes."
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

Distributed training runs the synchronous gradient-descent step of one model on many accelerators at once. It partitions the step's state (parameters, gradients, optimizer state, activations) and its computation along one or more axes. Data parallelism splits the batch, and ZeRO and FSDP split the training state of a data-parallel group. Tensor parallelism splits the matrices inside a layer, sequence and context parallelism split the tokens of a sequence, pipeline parallelism splits the layer stack, and expert parallelism splits the experts of a mixture-of-experts layer. Each axis removes one obstacle to scaling and adds a pattern of communication with its own cost and its own place in the network.

The first layer of each topic (the four collectives, ring AllReduce, GPipe and 1F1B bubbles, the ZeRO stage table, the activation formula of Korthikanti et al.) is in the shorter [[ml/training-systems/distributed-training|Distributed training]] overview and the [[ml/training-systems/parallelism|parallelism]] note, and the parts link to them instead of repeating it. Link bandwidths and the α–β model of collectives are in [[ml/gpu-programming/gpu-interconnects|GPU interconnects]].

## The obstacles, one axis each

Each axis of parallelism answers one way in which a training step on a single GPU fails.

Mixed-precision Adam keeps about 16 bytes of model state per parameter before any activation is stored, so an 8B-parameter model needs 128 GB and a 405B model 6.5 TB, compared with 80 GB on an H100. Data parallelism alone cannot help, because every replica holds all of it. ZeRO and FSDP shard the state across the data-parallel group and gather each layer's parameters only while that layer computes. Tensor parallelism splits each weight matrix, and pipeline parallelism splits the layer stack.

Activation memory, which grows with the tokens in a microbatch, may not fit either. At 8,192 tokens one layer of Llama 3 8B saves 1.38 GB, so 32 layers need 44 GB before the optimizer is counted. Recomputation reduces that memory at the cost of extra forward work. Sequence parallelism shards the parts of each layer that tensor parallelism leaves replicated, and context parallelism shards the sequence itself. Once tensor parallelism has filled the NVLink domain, context parallelism is the axis that keeps dividing activation memory per GPU, and Llama 3 needed it for 131,072-token sequences.

A configuration that fits may still be too slow, and data parallelism multiplies its throughput by replicating it. This holds until the global batch passes the critical batch size, beyond which a larger batch reduces the number of steps to a given loss by much less than proportionally. It also ends when the gradient AllReduce can no longer hide behind the backward pass.

| Axis | Shards | Communicates | Volume per GPU per step | Placed on |
| --- | --- | --- | --- | --- |
| Data (DDP) | the batch | AllReduce of gradients | $2\Psi$ elements, overlapped with backward | any link |
| ZeRO-3 / FSDP | parameters, gradients, optimizer state | AllGather twice, ReduceScatter once, per unit | $3\Psi$ elements | within or across nodes |
| Tensor + sequence | weight matrices, and activations between them | AllGather and ReduceScatter inside every layer | proportional to $bsh$ per layer, on the critical path | NVLink domain |
| Context | the tokens of a sequence | K and V blocks of every attention layer | $\frac{N-1}{N}$ of the sequence's K and V per attention layer (ring) | within or across nodes |
| Pipeline | the layer stack | activations at stage boundaries, point to point | one $bsh$ tensor per microbatch per boundary | across nodes |
| Expert | the experts of MoE layers | two all-to-alls per MoE layer | the routed tokens | across nodes, limited by routing |

Data parallelism and ZeRO move a volume set by the parameter count $\Psi$. Their cost per GPU stays constant as the cluster grows, while compute per GPU shrinks at a fixed global batch. Tensor, sequence, context, pipeline and expert parallelism move activations or tokens instead. Their volume grows with the tokens per step and the hidden size and does not depend on $\Psi$.

## Reading order

Each part follows a mechanism down to its implementation in PyTorch, Megatron-LM or DeepSpeed and to measured numbers.

1. [[ml/training-systems/distributed/memory-of-a-training-step|Memory in a training step]]. Every tensor alive during forward, backward and the optimizer update, and when it is freed. Derives the token count at which the peak moves from the optimizer update to the start of the backward pass (5,191 tokens per microbatch for Llama 3 8B with FP32 gradients), bytes per parameter under each precision scheme, the saved activations of GPT and Llama blocks operation by operation (74.016 $sbh$ bytes measured for an eager GPT block, compared with Korthikanti's 74), and the cost of full and selective recomputation.
2. [[ml/training-systems/distributed/data-parallelism|Data parallelism and DDP]]. When the averaged gradient equals the large-batch gradient and when it does not (token-count normalization, BatchNorm, dropout seeds), how DDP's reducer assigns gradients to buckets and launches AllReduces during the backward pass, the bucket size that minimizes the exposed communication, gradient compression with PowerSGD, and the critical batch size that bounds the useful data-parallel degree.
3. [[ml/training-systems/distributed/zero-and-fsdp|ZeRO and FSDP internals]]. FSDP2's per-parameter `Shard(0)` DTensors, the copy-in, AllGather and copy-out path, the ReduceScatter path, streams, prefetching and the peak memory of each resharding policy (recorded byte for byte on four processes), HSDP, ZeRO-Offload, ZeRO++, and the tokens per GPU below which sharded communication cannot hide (about 19,800 for ZeRO-3 over 50 GB/s per GPU).
4. [[ml/training-systems/distributed/tensor-and-sequence-parallelism|Tensor and sequence parallelism]]. Why the MLP is split column then row, Megatron's conjugate operators, attention with grouped-query heads, the vocabulary-parallel cross entropy, the RNG streams that dropout needs, sequence parallelism's extra backward AllGather, overlapping the collectives with the GEMMs, and the TP degree at which communication exceeds compute (about 15 for Llama 3 70B on H100s).
5. [[ml/training-systems/distributed/context-parallelism|Context parallelism for long sequences]]. The online-softmax merge that makes attention over a split sequence exact, ring attention and its overlap condition, the load imbalance of causal masks (1.75 between the busiest rank and the mean on four contiguous chunks, 1.00 with zigzag chunks), DeepSpeed-Ulysses, and Llama 3's all-gather of keys and values.
6. [[ml/training-systems/distributed/pipeline-schedules|Pipeline schedules beyond 1F1B]]. Splitting the backward pass into input and weight gradients, the Zero Bubble schedules ZB-H1, ZB-H2 and ZB-V, DeepSeek-V3's DualPipe, the stage imbalance from the embedding and the LM head, and eight schedules of `torch.distributed.pipelining` recorded on four ranks.
7. [[ml/training-systems/distributed/composing-parallelism|Composing parallelism]]. Device meshes and rank order, expert parallelism in training, a per-GPU memory and step-time model checked against real tensors and collectives, the Llama 3 405B and DeepSeek-V3 configurations worked through it, and a decision procedure for choosing the degrees.

## How the measurements were made

None of the parts uses a GPU. Each runs real PyTorch 2.15 code on four CPU processes connected by the gloo backend over loopback TCP. It measures what that setup reproduces faithfully: the bytes each rank sends per collective, the order of collectives and computation, the storage bytes of every tensor, and the numerical agreement of a parallel run with a single-process run.

Timings on the shared four-core VM are reported with their spread and compared only within a part. Numbers for H100 clusters come from the cited papers, datasheets and source code, never from extrapolating a CPU run.

Each part ends with a collapsed section giving its method, commands and environment. Its scripts and raw outputs sit in a folder beside the note.
