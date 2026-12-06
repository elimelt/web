---
title: GPU Interconnects and Collective Communication
aliases:
  - llm-serving-systems/gpu-interconnects
  - ml/serving-systems/gpu-interconnects
category: Machine Learning Systems
tags:
  - gpu
  - interconnect
  - nvlink
  - nccl
  - collective-communication
  - rdma
  - parallelism
  - machine-learning
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: The communication hierarchy from HBM to a remote GPU (peer-to-peer, PCIe, NVLink/NVSwitch, RDMA fabric), the mapping of NCCL collectives onto that topology, a derivation of ring-AllReduce bandwidth, and the different network demands of tensor-parallel AllReduce and MoE All-to-All.
sources:
  - title: Overview of NCCL
    url: https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/overview.html
    type: docs
  - title: NVIDIA/nccl-tests
    url: https://github.com/NVIDIA/nccl-tests
    type: code
  - title: "Bandwidth optimal all-reduce algorithms for clusters of workstations (Patarasuk and Yuan, JPDC 2009)"
    url: https://www.cs.fsu.edu/~xyuan/paper/09jpdc.pdf
    type: paper
  - title: "Horovod: fast and easy distributed deep learning in TensorFlow"
    url: https://arxiv.org/abs/1802.05799
    type: paper
  - title: nccl-tests performance notes (algbw and busbw)
    url: https://github.com/NVIDIA/nccl-tests/blob/master/doc/PERFORMANCE.md
    type: docs
  - title: NVIDIA Hopper Architecture
    url: https://www.nvidia.com/en-us/data-center/technologies/hopper-architecture/
    type: docs
  - title: NVIDIA Blackwell Architecture
    url: https://www.nvidia.com/en-gb/data-center/technologies/blackwell-architecture/
    type: docs
---

GPU interconnects are the links over which data moves between a GPU's memory and other GPUs: peer-to-peer access within a node, PCIe, NVLink and NVSwitch, and RDMA network fabrics between nodes. A collective communication library such as NCCL implements operations such as AllReduce over these links, choosing algorithms and routes from the topology it detects.

[[ml/training-systems/parallelism|Parallelism in LLM Serving Systems]] defines the collective primitives and places tensor parallelism within a node and pipeline parallelism across nodes. The bandwidth figures behind that placement come from the physical hierarchy of links described here.

## The communication hierarchy

Each hop on the path between the memories of two GPUs has its own bandwidth, latency and failure domain.

```mermaid
flowchart TD
    HBM["GPU HBM"] --> SM["Local SM compute"]
    HBM --> P2P["GPU-to-GPU peer access<br/>(same node)"]
    P2P --> NVLink["NVLink / NVSwitch<br/>(intra-node fabric)"]
    HBM --> PCIe["PCIe<br/>(host bridge, intra-node)"]
    PCIe --> NIC["NIC (RDMA-capable)"]
    NIC --> Switch["Network switch fabric"]
    Switch --> RemoteNIC["Remote NIC"]
    RemoteNIC --> RemoteHBM["Remote GPU HBM"]
```

Figures are from NVIDIA's architecture pages and the PCIe and InfiniBand line rates; exact values depend on SKU and system.

| Layer | Bandwidth per GPU | Latency | Failure domain |
| --- | --- | --- | --- |
| HBM (local) | 3.35 TB/s (H100 SXM) to 8 TB/s (B200) | Hundreds of ns per load (about 660 cycles measured on [H100](https://arxiv.org/abs/2507.10789)) | Single GPU |
| NVLink 4 (Hopper) | 900 GB/s over both directions | Sub-microsecond per hop | 8-GPU node |
| NVLink 5 (Blackwell) | 1.8 TB/s over both directions | Sub-microsecond per hop | Node, or a 72-GPU NVL72 rack |
| PCIe Gen5 x16 | ~63 GB/s per direction | About 1 µs | Host/device pair |
| InfiniBand/RoCE NIC (RDMA) | 25-50 GB/s per direction (200-400 Gb/s port) | Low microseconds | Node-to-node link |
| Cross-node switch fabric | Set by switch radix and bisection bandwidth | Microseconds plus hop count | Switch or link |

On a [DGX H100](https://docs.nvidia.com/dgx/dgxh100-user-guide/introduction-to-dgxh100.html), each GPU has 900 GB/s of NVLink and one 400 Gb/s NIC port, which carries 50 GB/s per direction and 100 GB/s over both. Bandwidth therefore drops by a factor of 9 at the node boundary, close to the factor of 12 that [[ml/training-systems/parallelism|Parallelism]] computes for A100 with HDR InfiniBand. A collective runs at the speed of the slowest level its communication pattern crosses, the same reasoning that [[ml/serving-systems/performance-modeling|Performance Modeling]] applies to HBM and compute.

## CUDA peer access, GPUDirect RDMA, and pinned memory

Three mechanisms avoid staging copies.

- **CUDA peer access** (`cudaDeviceCanAccessPeer`, `cudaDeviceEnablePeerAccess`) lets one GPU read and write another GPU's memory over NVLink or PCIe without staging through host memory. The [Blackwell Tuning Guide](https://docs.nvidia.com/cuda/archive/12.8.1/blackwell-tuning-guide/index.html) notes that the enable call "remains necessary to enable direct transfers" over either link.
- **GPUDirect RDMA** lets a network adapter read and write GPU memory directly. Without it, a cross-node transfer is staged through host memory, which adds a copy and latency.
- **Pinned (page-locked) host memory** (`cudaMallocHost`) is required for `cudaMemcpyAsync` to overlap with compute, because the DMA engines can only address pages that the OS cannot move. A copy from pageable memory is staged through a pinned bounce buffer and does not overlap.

## How NCCL maps collectives to physical links

[NCCL](https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/overview.html) "implements each collective in a single kernel handling both communication and computation operations," which avoids a kernel launch and a synchronization at each step. It provides AllReduce, Broadcast, Reduce, AllGather, ReduceScatter, AlltoAll, Gather and Scatter, plus point-to-point send and receive.

1. **Topology detection.** At initialization NCCL probes NVLink connectivity, the PCIe switch tree, NIC placement and the InfiniBand or RoCE fabric, and builds a topology graph from which it chooses algorithms and routes. A rank pinned to the CPU socket far from its GPU and NIC therefore loses bandwidth without reporting an error.
2. **Channels.** NCCL splits a collective's data across parallel channels, each a ring or tree that can be routed over different NVLinks or NICs, so that the aggregate bandwidth of several links is used at once. `NCCL_MIN_NCHANNELS`, `NCCL_MAX_NCHANNELS` and `NCCL_ALGO` (ring, tree and others) override NCCL's choices.

## Ring, tree, and hierarchical AllReduce

AllReduce decomposes into ReduceScatter followed by AllGather ([[ml/training-systems/parallelism|Parallelism]]). Three algorithms implement it, with different latency and bandwidth costs.

- **Ring AllReduce.** $N$ devices form a logical ring. Each sends to its right neighbor and receives from its left, for $N-1$ ReduceScatter steps and then $N-1$ AllGather steps, and each step moves a $\frac{1}{N}$ chunk of the data. Every device sends and receives the same amount, and [Patarasuk and Yuan](https://www.cs.fsu.edu/~xyuan/paper/09jpdc.pdf) show that this amount is the minimum any AllReduce must send. A 2017 Baidu article popularized the algorithm for deep-learning gradient synchronization, and [Horovod](https://arxiv.org/abs/1802.05799) adopted Baidu's implementation.
- **Tree AllReduce.** Values are reduced up a tree to a root and broadcast back down, so the number of sequential steps grows as $O(\log N)$ instead of the ring's $O(N)$. Tree finishes sooner for small messages and large device counts, where per-step latency dominates; ring finishes sooner for large messages, where bandwidth dominates. NCCL chooses between them from a cost model of message size and topology.
- **Hierarchical AllReduce.** On $M$ nodes of $G$ GPUs each, a ReduceScatter within each node over NVLink leaves each GPU with a $\frac{1}{G}$ shard of the node's partial sum. GPUs holding the same shard on different nodes then AllReduce it across nodes, each over its own NIC, and an AllGather within each node restores the full result. The cross-node step moves $\frac{1}{G}$ of the data per GPU, uses all $G$ NICs in parallel, and has $M$ participants instead of $MG$, which shortens the latency term. NCCL's tree algorithm has the same two-level shape, chaining the GPUs within a node and running a tree across nodes.

## Worked bandwidth model: ring AllReduce

Let each of $N$ devices hold $S$ bytes, let $B$ be the bandwidth at which a device sends to its neighbor (and receives from the other neighbor at the same time), and let $\alpha$ be the fixed latency of one step. Each of the $2(N-1)$ steps moves $\frac{S}{N}$ bytes, so

$$T_{ring} = 2(N-1)\,\alpha + \frac{2(N-1)}{N} \cdot \frac{S}{B}$$

The bandwidth term approaches $\frac{2S}{B}$ as $N$ grows, independent of cluster size; the latency term grows linearly in $N$, which is the cost the tree algorithm reduces.

**Large message.** Take $N = 8$ H100 GPUs on NVSwitch and $S = 500$ MB of gradients per device. NVLink 4 provides 450 GB/s in each direction, and NVSwitch spreads the traffic to a single peer across all of a GPU's links, so take an achieved $B = 400$ GB/s. The bandwidth term is

$$\frac{2 \times 7}{8} \times \frac{500 \times 10^6 \text{ B}}{400 \times 10^9 \text{ B/s}} = 1.75 \times 1.25\text{ ms} \approx 2.19\text{ ms}$$

and even a per-step latency of $\alpha = 10$ µs adds only $14 \times 10 = 140$ µs.

**Small message.** A tensor-parallel AllReduce during decode carries one activation row per token: 64 tokens of hidden size 8192 in BF16 is $64 \times 8192 \times 2 = 1$ MiB. The bandwidth term is $1.75 \times 1.05\text{ MB} / 400\text{ GB/s} \approx 4.6$ µs, while an assumed $\alpha = 1$ µs already contributes 14 µs. Decode-time tensor parallelism is latency-bound, which is why NCCL uses low-latency protocols and tree or NVSwitch-offloaded algorithms for small messages.

A naive AllReduce, in which every device sends its full $S$ bytes to every other device, sends $(N-1)S$ per device, a factor of $\frac{N}{2}$ more than the ring.

## Hopper and Blackwell systems

- **Hopper (DGX H100).** NVLink 4 connects the 8 GPUs of a node at 900 GB/s per GPU over both directions ([Hopper architecture](https://www.nvidia.com/en-us/data-center/technologies/hopper-architecture/)). NVSwitch gives every pair of GPUs the full NVLink bandwidth.
- **Blackwell (GB200 NVL72).** NVLink 5 and the NVLink Switch extend the single-hop NVLink domain from 8 GPUs to 72 GPUs in one rack, with 130 TB/s of aggregate GPU bandwidth, or 1.8 TB/s per GPU ([Blackwell architecture](https://www.nvidia.com/en-gb/data-center/technologies/blackwell-architecture/)). Tensor and expert parallelism can then span a rack instead of a node.

Traffic that crossed the RDMA fabric between 8-GPU nodes moves onto NVLink, and the split point of hierarchical AllReduce moves from the node boundary to the rack boundary.

## Mapping parallelism strategies onto topology

[[ml/training-systems/parallelism|Parallelism]] derives each strategy's communication volume; its pattern determines where it fits.

| Strategy | Communication pattern | Topology fit |
| --- | --- | --- |
| Tensor parallelism | Two AllReduces per layer in the forward pass, on the critical path; small messages in decode | Fastest single-hop domain (NVLink within a node or NVL72 rack) |
| Pipeline parallelism | Point-to-point activation transfer per microbatch at each stage boundary | Cross-node network, since traffic is small and only between neighboring stages |
| Data parallelism | Gradient AllReduce (or ReduceScatter and AllGather) once per step, overlapped with the backward pass | Full cluster, often hierarchical |
| Expert (MoE) parallelism | All-to-All dispatch and combine in every MoE layer, with data-dependent routing | Whichever fabric connects the expert-hosting GPUs |

## MoE All-to-All and tensor-parallel AllReduce

A tensor-parallel AllReduce moves a fixed volume of activations in every layer among a fixed set of peers, so its network demand is known in advance, and it is optimized mainly by keeping the group inside the fastest NVLink domain.

The MoE All-to-All (see [[ml/serving-systems/mixture-of-experts|Mixture of Experts]] for routing) depends on the data. The amount each GPU sends to each other GPU is set by the token-to-expert routing at runtime, so the traffic matrix is not known in advance and becomes imbalanced when routing favors a subset of experts. The exchange involves every GPU that hosts an expert, so it crosses the node boundary more often. MoE deployments reduce its cost with load-balanced routing, which keeps the traffic matrix close to uniform, and by placing experts that are often activated together in the same NVLink domain.

## Overlap, congestion, and stragglers

NCCL collectives run as CUDA kernels on a stream, so a collective on a separate stream overlaps with compute when independent work exists. Pipeline parallelism overlaps one microbatch's communication with another's compute, and ZeRO-3 and FSDP prefetch the next unit's parameter AllGather during the current unit's forward pass (see [[ml/training-systems/parallelism|Parallelism]]). Overlap reduces step time only when the two streams do not contend for the same resources; each NCCL channel runs as a thread block on an SM that compute kernels would otherwise use.

Concurrent collectives that share a link, such as a top-of-rack switch or a NIC, each achieve less bandwidth than in an isolated benchmark; dedicated fabrics and adaptive routing reduce this contention.

A collective completes only when its slowest participant does. One slow GPU (thermal throttling, a competing process, a faulty NIC) stalls every other rank, so per-rank timing diagnoses a slowdown better than aggregate utilization. A rank that never calls a collective, because of divergent control flow or an exception on that rank, appears as every other rank hanging in the collective, with no error on the rank at fault. Per-rank stack traces or `NCCL_DEBUG=INFO` logs identify it.

## Benchmark protocol: nccl-tests

[nccl-tests](https://github.com/NVIDIA/nccl-tests) measures the performance and correctness of NCCL collectives; `all_reduce_perf`, `alltoall_perf` and the other binaries share one harness.

1. **Sweep message sizes** from `-b` to `-e` bytes, multiplying by `-f` (commonly 2) at each step. Small messages are latency-bound and large ones bandwidth-bound.
2. **Warm up.** `-w` sets untimed iterations (default 1) that absorb NCCL initialization; `-n` sets timed iterations (default 20).
3. **Read bus bandwidth.** The `algbw` column is $S/t$. The `busbw` column multiplies it by the collective's per-device traffic factor, $\frac{2(N-1)}{N}$ for AllReduce as derived above ([PERFORMANCE.md](https://github.com/NVIDIA/nccl-tests/blob/master/doc/PERFORMANCE.md)), so results for different collectives and rank counts can be compared with the hardware's link bandwidth.
4. **Run at the intended scale.** A single-node run measures only NVLink and NVSwitch; the cross-node fabric needs one rank per GPU across nodes under MPI.
5. **Check correctness.** `-c` (on by default) compares each result with a reference, which catches silent data corruption from bit flips or faulty transceivers that a timing-only run would miss.

A vendor bandwidth figure applies to a cluster only once this protocol reproduces it there. No nccl-tests run backs the figures here, since no multi-GPU hardware was available.

## Related notes

- [[ml/training-systems/parallelism|Parallelism in LLM Serving Systems]]
- [[ml/serving-systems/mixture-of-experts|Mixture of Experts]]
- [[ml/serving-systems/performance-modeling|Performance Modeling for LLM Serving Systems]]
- [[ml/training-systems/distributed-training|Distributed Training of Large Language Models]]
- [[hardware/gpu-architecture|GPU Architecture from First Principles]]
- [[ml/gpu-programming/gpu-basics|GPU Architecture and Programming]]
