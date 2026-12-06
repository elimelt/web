---
title: Distributed Training of Large Language Models
aliases:
  - llm-serving-systems/distributed-training
  - ml/serving-systems/distributed-training
category: Machine Learning Systems
tags:
  - distributed-training
  - parallelism
  - gpu-clusters
  - fault-tolerance
  - machine-learning
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Training LLMs across GPU clusters, from one synchronous training step through memory budgeting, the designs of GPipe, Megatron-LM, ZeRO/DeepSpeed and FSDP, communication overlap, throughput metrics and fault tolerance.
sources:
  - title: "GPipe: Efficient Training of Giant Neural Networks using Pipeline Parallelism"
    url: https://arxiv.org/abs/1811.06965
    type: paper
  - title: "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism"
    url: https://arxiv.org/abs/1909.08053
    type: paper
  - title: "ZeRO: Memory Optimizations Toward Training Trillion Parameter Models"
    url: https://arxiv.org/abs/1910.02054
    type: paper
  - title: "Efficient Large-Scale Language Model Training on GPU Clusters Using Megatron-LM"
    url: https://arxiv.org/abs/2104.04473
    type: paper
  - title: "PyTorch FSDP: Experiences on Scaling Fully Sharded Data Parallel"
    url: https://arxiv.org/abs/2304.11277
    type: paper
  - title: "PaLM: Scaling Language Modeling with Pathways"
    url: https://arxiv.org/abs/2204.02311
    type: paper
  - title: "The Llama 3 Herd of Models"
    url: https://arxiv.org/abs/2407.21783
    type: paper
  - title: "A first order approximation to the optimum checkpoint interval for restart dumps"
    url: https://doi.org/10.1145/361147.361115
    type: paper
  - title: FullyShardedDataParallel, PyTorch documentation
    url: https://docs.pytorch.org/docs/stable/fsdp.html
    type: docs
---

Distributed training of a large language model partitions the computation and state of synchronous stochastic gradient descent across the GPUs of a cluster, by combining data, tensor, pipeline, sequence and expert parallelism with sharding of parameters, gradients and optimizer state.

Each training step is a forward and backward pass followed by a gradient collective and an optimizer update. A training system determines which part of the model state each GPU holds and which collectives keep that state consistent. The mechanisms of the individual parallelism strategies are derived in [[ml/training-systems/parallelism|Parallelism]], and the older runtime abstractions from which these systems developed are described in [[ml/training-systems/distributed-ml-runtimes|Distributed ML Runtimes]].

## One synchronous training step

A step consists, in order, of a forward pass on a local microbatch, a backward pass producing local gradients, a gradient-synchronizing collective across replicas (AllReduce, or ReduceScatter when gradients and optimizer state are sharded), an optimizer update, and periodic checkpointing of parameters and optimizer state. If the model does not fit on one device, tensor and pipeline parallelism subdivide the forward and backward pass itself. The gradient collective then runs only across the data-parallel dimension; tensor and pipeline ranks exchange activations and activation gradients instead.

```mermaid
sequenceDiagram
    participant D as Data loader
    participant F as Forward (TP+PP)
    participant B as Backward (TP+PP)
    participant C as Gradient sync (DP AllReduce/RS)
    participant O as Optimizer step
    participant S as Checkpoint storage
    D->>F: microbatch
    F->>B: activations
    B->>C: local gradients
    C->>O: reduced gradients
    O->>O: update params, optimizer state
    O-->>S: (periodic) write checkpoint
```

## Choosing a parallelism strategy

The first question is whether one GPU holds the parameters, gradients and optimizer state. If it does not, either ZeRO-3/FSDP shards all three across the data-parallel ranks, leaving the model code unchanged, or tensor parallelism splits each layer across the GPUs of a node and pipeline parallelism splits the layer stack across nodes. [Narayanan et al. (2021)](https://arxiv.org/abs/2104.04473) recommend tensor parallelism up to the number of GPUs per server and pipeline parallelism beyond it, with the model-parallel size $t \cdot p$ chosen just large enough that the model fits, because tensor parallelism communicates inside every layer and pipeline parallelism only at stage boundaries. If sequence length drives activation memory past the budget even with activation checkpointing, sequence parallelism is added. An MoE model adds expert parallelism, covered in [[ml/serving-systems/mixture-of-experts|Mixture of Experts]]. Once the model fits, throughput is scaled with data parallelism, which requires no change to the model's internal structure.

## Memory budget: a 13B model worked example

For a dense transformer with $\Psi$ parameters trained with mixed-precision Adam, each GPU needs $2\Psi$ bytes of FP16 parameters, $2\Psi$ bytes of FP16 gradients and $12\Psi$ bytes of FP32 optimizer state (master weights, momentum, variance), for $16\Psi$ bytes before any sharding ([[ml/training-systems/parallelism|Parallelism]] gives the derivation).

For $\Psi = 13 \times 10^9$ this is $16 \times 13 \times 10^9 \approx 208$ GB, more than two 80 GB H100s hold before a single activation is stored. ZeRO stage 3 (or FSDP `FULL_SHARD`) across $N_d$ data-parallel workers reduces it to $208/N_d$ GB: at $N_d = 8$, about 26 GB per GPU. The remainder of an 80 GB GPU holds activations and the temporarily unsharded parameters that FSDP all-gathers before each unit's forward and backward computation. Activation memory follows the per-layer formula in [[ml/training-systems/parallelism|Parallelism]]; at long sequence lengths it can exceed the sharded state, and it is a common reason to add tensor or sequence parallelism even when the parameters alone would fit.

## System designs compared

The following systems differ in what state is replicated, what is communicated and what the programming model is.

**GPipe** ([Huang et al. 2018](https://arxiv.org/abs/1811.06965)) is model-agnostic pipeline parallelism. It partitions any sequential-layer network across accelerators, splits each batch into $m$ microbatches and pipelines them through the stages. It makes no assumption about layer internals, and for the same reason it provides no intra-layer parallelism, so a single layer must still fit on one device.

**Megatron-LM** ([Shoeybi et al. 2019](https://arxiv.org/abs/1909.08053)) instead parallelizes inside each transformer layer (tensor parallelism), implemented as a few inserted communication operations in PyTorch with no compiler changes. Each layer needs two AllReduces in the forward pass and two in the backward pass. The original paper trained an 8.3B-parameter model on 512 GPUs at 76% scaling efficiency against a single-GPU baseline. Follow-up work ([Narayanan et al. 2021](https://arxiv.org/abs/2104.04473)) composed tensor, pipeline and data parallelism (3D parallelism) and introduced the interleaved pipeline schedule, reaching 502 petaFLOP/s on a 1-trillion-parameter model across 3072 A100s, 52% of theoretical peak per GPU.

**ZeRO / DeepSpeed** ([Rajbhandari et al. 2019](https://arxiv.org/abs/1910.02054)) removes the redundancy in data-parallel *state* instead of splitting computation. Every data-parallel replica ordinarily holds identical parameters, gradients and optimizer state. ZeRO shards the optimizer state (stage 1), then also the gradients (stage 2), then also the parameters (stage 3) across the data-parallel group, and gathers what each layer needs just in time. Stages 1 and 2 move the same $2\Psi$ elements per GPU per step as a plain data-parallel AllReduce; stage 3 adds a parameter AllGather in the backward pass and moves $3\Psi$, 1.5 times as much. The paper's implementation of stages 1 and 2 trained models of over 100B parameters on 400 GPUs at 15 petaFLOP/s and was used to train Turing-NLG (17B).

**PyTorch FSDP** ([Zhao et al. 2023](https://arxiv.org/abs/2304.11277)) implements ZeRO stage 3 as a native PyTorch module wrapper. An FSDP unit all-gathers its full parameters immediately before the forward computation, runs it, then frees (reshards) them; the backward pass repeats the all-gather, computes gradients, then reduce-scatters them so each rank keeps only its shard of the reduced gradient. `ShardingStrategy` selects how much state stays sharded ([FSDP docs](https://docs.pytorch.org/docs/stable/fsdp.html)). `FULL_SHARD` shards parameters, gradients and optimizer state (ZeRO-3). `SHARD_GRAD_OP` shards gradients and optimizer state and keeps parameters unsharded from the forward pass through the end of the backward pass (ZeRO-2). `NO_SHARD` replicates everything, as plain data parallelism does. `HYBRID_SHARD` applies `FULL_SHARD` within a node and replicates across nodes, giving up some memory savings so that the all-gathers and reduce-scatters stay on NVLink. The paper reports throughput comparable to DistributedDataParallel and near-linear TFLOPS scaling. The newer FSDP2 API, [`fully_shard`](https://github.com/pytorch/pytorch/blob/main/torch/distributed/fsdp/_fully_shard/_fully_shard.py), expresses the choice between the first two strategies as a `reshard_after_forward` flag.

| System | What it shards | Programming model | Communication pattern |
| --- | --- | --- | --- |
| GPipe | model layers (pipeline stages) | library wraps a sequential model | point-to-point activations between stages |
| Megatron-LM (TP) | weight matrices within a layer | inserted collective ops, no compiler | 2 AllReduces per layer forward, 2 backward, intra-node |
| ZeRO / DeepSpeed | optimizer state, gradients, params (by stage) | training-loop library | ReduceScatter/AllGather over DP group |
| FSDP | same as ZeRO-3, native module wrapper | `nn.Module` wrapper, PyTorch-integrated | per-unit AllGather (fwd/bwd), ReduceScatter (bwd) |

## Communication cost and overlap

Pipeline bubbles, the four collectives (AllReduce, Broadcast, AllGather, ReduceScatter) and their per-strategy cost formulas are derived in [[ml/training-systems/parallelism|Parallelism]]. The systems above reduce the exposed cost of communication by overlap, issuing a collective while independent computation runs so that compute units and links are busy at the same time. FSDP's `backward_prefetch` (default `BACKWARD_PRE`) issues the next unit's all-gather before the current unit's gradient computation, at the cost of holding two units' parameters. ZeRO stage 2 reduces gradient buckets of later layers while the backward pass is still computing earlier ones. Megatron's tensor-parallel AllReduces cannot be overlapped this way in the original design, because the next operation in the same layer consumes their result; Megatron confines them to NVLink for that reason. FSDP's `limit_all_gathers` (default on) is a rate limiter in the opposite direction: it blocks the CPU thread so that at most two consecutive units have their parameters gathered, bounding peak memory at the cost of some overlap.

## Throughput metrics

- **Step time**: wall-clock seconds for one optimizer step across the whole cluster.
- **Tokens per second**: (global batch size × sequence length) / step time, the figure commonly reported as training speed.
- **Model FLOPs Utilization (MFU)**: observed tokens/s times FLOPs per token (forward and backward, excluding recomputation), divided by the hardware's peak FLOP/s ([Chowdhery et al. 2022](https://arxiv.org/abs/2204.02311)). The numerator depends only on model shape and the denominator only on the datasheet, so MFU is comparable across frameworks and clusters. Hardware FLOPs utilization (HFU) also counts recomputed activations, and is higher for the same run.
- **Scaling efficiency**: throughput at $N$ GPUs divided by $N$ times single-GPU throughput. It falls below 100% when communication or pipeline bubbles add time; Megatron-LM's 8.3B run reached 76%.
- **Goodput**: the fraction of wall-clock time spent making training progress that survives to a checkpoint, as opposed to time lost to startup, stalls, failures and restarts.

As a worked example, take a 13B model with about $6 \times 13 \times 10^9 = 7.8 \times 10^{10}$ FLOPs per token (the $6N$ approximation from [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]], which omits attention FLOPs) on 64 H100s at 989 TFLOP/s dense BF16 each ([[ml/serving-systems/performance-modeling|Performance Modeling]]). Cluster peak is $64 \times 989 \times 10^{12} \approx 6.33 \times 10^{16}$ FLOP/s. A measured 200,000 tokens/s gives $2 \times 10^5 \times 7.8 \times 10^{10} / 6.33 \times 10^{16} \approx 25\%$ MFU; 40% MFU would require about 325,000 tokens/s, or 5,100 per GPU. PaLM reports 46.2% MFU (57.8% HFU), against 21.3% for GPT-3 and 30.2% for Megatron-Turing NLG; the 52% of Narayanan et al. counts recomputation FLOPs, so it is closer to HFU.

## Data loading, checkpointing, and fault tolerance

Each data-parallel rank reads a disjoint shard of the token stream, and the next batch must be prefetched before the current step ends, or the loader stalls every replica. A checkpoint captures parameters, optimizer state and the data loader's position, so a restart resumes the exact token stream instead of repeating or skipping data. With sharded state (ZeRO/FSDP), a checkpoint either gathers the full state before writing, which is slow and blocks training, or writes each shard separately and reshards on load if the restart uses a different GPU count, as PyTorch's [Distributed Checkpoint](https://docs.pytorch.org/docs/stable/distributed.checkpoint.html) does.

A synchronous job stops at the next collective when any one GPU fails, and a slow GPU (a straggler) delays every replica at the same barrier; see [[systems/scheduling/4-cluster-and-datacenter/stragglers-speculation-and-overload|Stragglers, Speculation, and Overload]]. At scale failures are routine. Llama 3 405B pre-training on 16K H100s had 466 job interruptions in a 54-day period, 419 of them unexpected ([Dubey et al. 2024](https://arxiv.org/abs/2407.21783)), about one every 3.1 hours. After a failure the job restarts from its last checkpoint, so the checkpoint interval $T$ trades lost work (about $T/2$ per failure) against the time $C$ spent writing each checkpoint. [Young (1974)](https://doi.org/10.1145/361147.361115) gives the first-order optimum $T \approx \sqrt{2 C \mu}$ for mean time between failures $\mu$. With $\mu = 186$ minutes and a hypothetical blocking write of $C = 1$ minute, $T \approx 19$ minutes, and the two losses together take about $C/T + T/(2\mu) \approx 10\%$ of wall-clock time before restart costs. Asynchronous checkpointing, which copies state to host memory and writes it while training continues, reduces $C$.

## A small cluster topology

```mermaid
graph TB
    subgraph Node0["Node 0 (NVLink)"]
        G0[GPU 0] --- G1[GPU 1] --- G2[GPU 2] --- G3[GPU 3]
    end
    subgraph Node1["Node 1 (NVLink)"]
        G4[GPU 4] --- G5[GPU 5] --- G6[GPU 6] --- G7[GPU 7]
    end
    Node0 -.InfiniBand.- Node1
```

On A100 nodes, GPUs within a node have 600 GB/s of NVLink bandwidth (both directions combined), and an HDR InfiniBand port between nodes carries 25 GB/s in each direction ([[ml/training-systems/parallelism|Parallelism]]). Tensor parallelism, which communicates inside every layer, runs within the node. The inter-node links carry pipeline-stage activations, one tensor per microbatch per stage boundary, and the data-parallel gradient collective, which runs once per step and overlaps with the backward pass.

## Downstream consequences of training choices

The training parallelism does not fix the inference configuration, since a checkpoint can be resharded to whatever tensor- or pipeline-parallel degree the serving system uses. It affects deployment through the checkpoint format: a checkpoint saved as one file per tensor- and pipeline-parallel rank, as in Megatron-LM's original format, has to be merged or converted before a framework that expects a single unsharded state dict can load it. A model overtrained for inference (fewer parameters trained on more tokens, per [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]) moves cost into the one-time training run and lowers the cost of every token served.

## Related notes

- [[ml/training-systems/parallelism|Parallelism]]
- [[ml/training-systems/distributed-ml-runtimes|Distributed ML Runtimes]]
- [[ml/serving-systems/mixture-of-experts|Mixture of Experts]]
- [[ml/gpu-programming/gpu-interconnects|GPU Interconnects]]
- [[ml/deep-learning/modeling-architecture-and-data|Modeling, Architecture, and Data]]
- [[systems/scheduling/index|Scheduling]]
- [[systems/distributed-systems/index|Distributed Systems]]
