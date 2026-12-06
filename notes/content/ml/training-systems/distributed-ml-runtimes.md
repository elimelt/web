---
title: Distributed Machine Learning Runtime Architecture
aliases:
  - llm-serving-systems/distributed-ml-runtimes
  - ml/serving-systems/distributed-ml-runtimes
category: Machine Learning Systems
tags:
  - distributed-training
  - parameter-server
  - dataflow
  - collectives
  - machine-learning
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: The runtime abstractions underlying LLM training frameworks (parameter servers, dataflow-graph runtimes with device placement, and collective-based runtimes), compared by communication pattern, staleness and fault recovery.
sources:
  - title: "Large Scale Distributed Deep Networks (DistBelief)"
    url: https://papers.neurips.cc/paper/4687-large-scale-distributed-deep-networks.pdf
    type: paper
  - title: "More Effective Distributed ML via a Stale Synchronous Parallel Parameter Server"
    url: https://proceedings.nips.cc/paper_files/paper/2013/file/b7bb35b9c6ca2aee2df08cf09d7016c2-Paper.pdf
    type: paper
  - title: "Scaling Distributed Machine Learning with the Parameter Server"
    url: https://www.usenix.org/biblio/scaling-distributed-machine-learning-parameter-server
    type: paper
  - title: "TensorFlow: A System for Large-Scale Machine Learning"
    url: https://arxiv.org/abs/1605.08695
    type: paper
  - title: "Horovod: fast and easy distributed deep learning in TensorFlow"
    url: https://arxiv.org/abs/1802.05799
    type: paper
  - title: "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism"
    url: https://arxiv.org/abs/1909.08053
    type: paper
  - title: "GSPMD: General and Scalable Parallelization for ML Computation Graphs"
    url: https://arxiv.org/abs/2105.04663
    type: paper
---

The runtime of a distributed training system determines where model state is stored, how computation is placed on devices, and how updates are communicated between workers. Three runtime abstractions have been used for neural network training: parameter servers, dataflow-graph execution with device placement, and collective-based runtimes.

The PyTorch-based LLM training frameworks (Megatron-LM, DeepSpeed, PyTorch FSDP) are collective-based runtimes. The dataflow line continues in compiler-based systems such as XLA's GSPMD, which partition a graph and lower it to the same collectives ([Compiler-partitioned graphs](#compiler-partitioned-graphs)). Parameter servers remain in use where parameters are sparse, such as embedding tables. How these runtimes compose tensor, pipeline and data parallelism is covered in [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]].

## Parameter servers

In a parameter server, a set of server machines holds the authoritative copy of the model's parameters, sharded across servers, and worker machines pull parameters, compute gradients on a data shard, and push gradient updates back. The pattern was first used for topic models (Smola and Narayanamurthy, 2010). [DistBelief](https://papers.neurips.cc/paper/4687-large-scale-distributed-deep-networks.pdf) (Dean et al., NeurIPS 2012) applied it to deep networks trained with "tens of thousands of CPU cores".

**Synchronous** parameter-server training waits for all workers to report gradients each step before updating, which has the same effect as an AllReduce through a central node; it makes progress deterministic but ties throughput to the slowest worker. **Asynchronous** training (DistBelief's Downpour SGD) has no barrier: each worker pulls and pushes whenever it is ready, so other workers' pushes may change the parameters between the moment a worker reads them and the moment its gradient is applied. This effect is **staleness**. The DistBelief paper states that a model replica "is almost certainly computing its gradients based on a set of parameters that are slightly out of date", and that the authors found little theoretical support for this on nonconvex problems but good results in practice. With it, DistBelief trained a network 30 times larger than any previously reported, with state-of-the-art accuracy on ImageNet.

Bounded-staleness models lie between the two. Under stale synchronous parallel ([Ho et al., NeurIPS 2013](https://proceedings.nips.cc/paper_files/paper/2013/file/b7bb35b9c6ca2aee2df08cf09d7016c2-Paper.pdf)), each worker counts its iterations, and the fastest worker blocks when it is more than $s$ iterations ahead of the slowest. [Li et al. (OSDI 2014)](https://www.usenix.org/biblio/scaling-distributed-machine-learning-parameter-server) give a similar bounded-delay model, in which a task waits until every task issued more than $\tau$ steps earlier has finished. A bound of 0 gives synchronous training, and an unbounded one gives asynchronous training.

DistBelief's second algorithm, Sandblaster, runs L-BFGS on the same server/worker split: a coordinator issues small operations that each parameter shard executes locally. The abstraction concerns *where state lives and how updates flow*, independent of the optimizer.

The server set is the abstraction's structural weakness. Every worker's gradients pass through it, so its links become a bandwidth bottleneck (the "centralized" implementation in [[ml/training-systems/parallelism|Parallelism]]), and it is a single point of failure unless replicated; Li et al. replicate server shards with chain replication. The design scales well when parameters are sparse and each update touches a small part of them. In an embedding table, each worker pulls and pushes only the rows for the IDs in its batch, which is why parameter servers persisted in recommendation-system training after dense-model training moved to collectives.

## Dataflow-graph runtimes

[TensorFlow](https://arxiv.org/abs/1605.08695) (Abadi et al., OSDI 2016) represents the whole computation, including parameter updates, as a dataflow graph of operators and tensors. The runtime places each operator on a device (CPU, GPU or TPU), partitions the graph into one subgraph per device, and replaces every edge that crosses a device boundary with a Send/Recv pair. The paper presents this as a generalization of the parameter server: "whereas in previous 'parameter server' designs the management of shared state is built into the system, TensorFlow enables developers to experiment with novel optimizations and training algorithms." Shared state (a variable) is an ordinary stateful node, so a parameter server, an AllReduce scheme or another scheme is expressed as graph structure.

Placement is a constraint problem. The user may pin operators to devices or give partial preferences ("a GPU in any task"), stateful operators must be colocated with the variables they read and write, and the placer selects a device for each colocation group that satisfies these constraints. The design separates placement policy from the runtime; it does not provide an optimal placement algorithm. In the paper's own training setups the policy was a parameter server: client-side helpers pinned the variables to "PS" tasks (17 of them for the Inception-v3 experiments) and the computation to GPU workers, so TensorFlow's distributed training inherited the parameter server's communication pattern.

## Collective-based runtimes

[Horovod](https://arxiv.org/abs/1802.05799) (Sergeev and Del Balso, 2018) narrows the abstraction. Each worker runs an ordinary single-GPU training script, and a thin library averages gradients with a ring AllReduce at each step, using NCCL for the transfers. The paper's motivation was that distributed TensorFlow in its parameter-server configuration "lost about half of our resources due to communication overhead when training on 128 GPUs" and required substantial changes to model code. Horovod reduced the changes a user makes to a single-GPU program to four operations.

Ring AllReduce splits each device's gradient into $N$ chunks for $N$ devices and passes chunks around a ring in two phases, ReduceScatter then AllGather. Each device talks only to its two ring neighbors and sends $2\frac{N-1}{N}$ times the gradient size, which is under twice the gradient size for any $N$. The decomposition and its optimality are derived in [[ml/training-systems/parallelism|Parallelism]], and the mapping onto physical links in [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]].

[Megatron-LM](https://arxiv.org/abs/1909.08053) (Shoeybi et al., 2019) builds on the same model. Its tensor parallelism splits each transformer layer across GPUs and can be "fully implemented with the insertion of a few communication operations in native PyTorch": two AllReduces in the forward pass and two in the backward pass of each layer. Pipeline parallelism, which sends activations point to point between adjacent stages, was added in later Megatron work ([Narayanan et al., 2021](https://arxiv.org/abs/2104.04473)). ZeRO and FSDP keep the collective model but shard parameters, gradients and optimizer state across workers, using AllGather and ReduceScatter in place of a single AllReduce. In each case the communication pattern is fixed by hand in the model or library code. There is no placement decision at run time, and an engineer can analyze the pattern and assign each collective to a suitable link (tensor-parallel AllReduces to NVLink, data-parallel ones across nodes).

## Compiler-partitioned graphs

The dataflow and collective abstractions meet in compiler-based partitioning. In [GSPMD](https://arxiv.org/abs/2105.04663) (Xu et al., 2021), part of XLA and used through JAX, the user writes a single-device program and annotates the sharding of a few tensors. The compiler propagates shardings to every operator, partitions the graph, and inserts the AllReduce, AllGather and ReduceScatter calls that a Megatron or ZeRO implementation writes by hand. [PaLM](https://arxiv.org/abs/2204.02311) was trained on 6144 TPU v4 chips with Pathways, a dataflow runtime that schedules such compiled programs across TPU pods. As in TensorFlow, the system makes the placement decision, but the communication it emits consists of collectives.

## Comparing the three for dense model training

| Property | Parameter server | Dataflow graph (TensorFlow) | Collective-based (Horovod, Megatron, FSDP) |
| --- | --- | --- | --- |
| Where shared state lives | dedicated server processes | variable node on a placed device | replicated on every worker, or sharded across workers (ZeRO, FSDP) |
| Communication pattern | worker to server, star topology | Send/Recv at placement boundaries, any scheme | fixed collectives (ring or tree), peer to peer |
| Bottleneck risk | server bandwidth, single point of failure | that of the encoded scheme; placement quality | slowest peer at each collective |
| Staleness options | synchronous, asynchronous, bounded | whatever the graph encodes | synchronous (barrier at each collective) |
| Best fit | sparse parameters (embeddings) | heterogeneous devices, research flexibility | dense models on homogeneous GPU clusters |

Dense transformer training falls in the last column. Every parameter is used and updated on every step, so a parameter server has no sparsity to exploit and its links carry the full gradient from every worker. The accelerators are identical, so one collective schedule, matched once to the interconnect topology, serves every step. These are the conditions under which Megatron, DeepSpeed and FSDP adopted collectives, and under which GSPMD emits them.

## Fault recovery and stragglers

The runtime abstraction shapes fault recovery. A parameter-server system can often restart one failed worker without disturbing the others, because workers do not coordinate directly, and asynchronous or bounded-staleness updates already tolerate a worker being briefly absent. A collective-based runtime has the opposite property. A synchronous collective needs every participant, so one slow GPU stalls the whole step (the straggler problem, treated in [[systems/scheduling/4-cluster-and-datacenter/stragglers-speculation-and-overload|Stragglers, Speculation, and Overload]]), and a failed GPU requires either restarting the whole group from the last checkpoint or an elastic mechanism that rebuilds the process group with a replacement or one fewer member. Long collective-based runs therefore checkpoint frequently; checkpoint intervals and failure rates at scale are covered in [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]].

## An analytic trace of one step

Consider $N$ workers running synchronous data parallelism with per-worker compute time $T_{compute}$, a gradient of $|\theta|$ bytes, and per-link bandwidth $BW$. The bandwidth term of ring AllReduce gives

$$
T_{comm} \approx 2\,\frac{N-1}{N} \cdot \frac{|\theta|}{BW}.
$$

```text
worker 0:   [--- compute T_c ---]......[allreduce][update]
worker 1:   [--- compute T_c ---]......[allreduce][update]
...
worker N-1: [---- compute 1.3 T_c ----][allreduce][update]
            (...... = idle at the barrier)
```

For a 1B-parameter model with bf16 gradients ($|\theta| = 2$ GB) and 50 GB/s per link (400 Gb/s InfiniBand), $T_{comm}$ is 70 ms at $N = 8$, 79 ms at $N = 64$ and 80 ms at $N = 1024$. If every worker's compute time is identical, the step time $T_{compute} + T_{comm}$ is therefore nearly independent of $N$. The model omits two effects. The ring's latency term, $2(N-1)$ sequential message latencies, grows with $N$. DistributedDataParallel also overlaps the AllReduce with the backward pass bucket by bucket, so less than $T_{comm}$ is exposed.

If one worker takes $1.3\,T_{compute}$, every other worker idles at the AllReduce barrier until it arrives, and the step takes $1.3\,T_{compute} + T_{comm}$ for all $N$ workers. If each worker is independently a straggler on a given step with probability $p$, the step is delayed with probability $1 - (1-p)^N$. At $p = 0.001$ that is 0.8% of steps for $N = 8$ and 64% for $N = 1024$, so straggler mitigation matters more as the worker count grows. The trace is analytic, not a measurement.

## Related notes

- [[ml/training-systems/parallelism|Parallelism]]
- [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]]
- [[ml/gpu-programming/gpu-interconnects|GPU Interconnects and Collective Communication]]
- [[systems/distributed-systems/index|Distributed Systems]]
- [[systems/distributed-systems/replication-and-consistency/consistency|Consistency Models]]
- [[systems/scheduling/index|Scheduling]]
- [[systems/performance/latency-throughput-and-utilization|Latency, Throughput, and Utilization]]
