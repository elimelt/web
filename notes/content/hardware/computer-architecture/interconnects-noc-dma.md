---
title: Interconnects, NoCs, DMA, and Memory Controllers
category: Computer Architecture
tags:
  - interconnect
  - noc
  - bus
  - crossbar
  - dma
  - io
  - memory-controller
  - arbitration
  - flow-control
  - multicore
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: "Topologies, arbitration, flow control and deadlock freedom in TileLink and on-chip networks; DMA, MMIO and interrupts on one transport; memory-controller scheduling; and a mesh simulation run past saturation."
sources:
  - title: "rocket-chip: tilelink/Xbar.scala"
    url: https://github.com/chipsalliance/rocket-chip/blob/master/src/main/scala/tilelink/Xbar.scala
    type: source
  - title: "rocket-chip: tilelink/Arbiter.scala"
    url: https://github.com/chipsalliance/rocket-chip/blob/master/src/main/scala/tilelink/Arbiter.scala
    type: source
  - title: "rocket-chip: tilelink/Broadcast.scala"
    url: https://github.com/chipsalliance/rocket-chip/blob/master/src/main/scala/tilelink/Broadcast.scala
    type: source
  - title: "gem5: interconnection network documentation"
    url: https://www.gem5.org/documentation/general_docs/ruby/interconnection-network/
    type: docs
  - title: "gem5: Garnet 2.0"
    url: https://www.gem5.org/documentation/general_docs/ruby/garnet-2/
    type: docs
  - title: "gem5: MemCtrl.py"
    url: https://github.com/gem5/gem5/blob/stable/src/mem/MemCtrl.py
    type: source
  - title: "Dally and Seitz 1987, Deadlock-Free Message Routing"
    url: https://doi.org/10.1109/TC.1987.1676939
    type: paper
  - title: "Dally 1992, Virtual-Channel Flow Control"
    url: https://doi.org/10.1109/71.127260
    type: paper
  - title: "Karol et al. 1987, Input Versus Output Queueing"
    url: https://doi.org/10.1109/TCOM.1987.1096719
    type: paper
  - title: "Rixner et al. 2000, Memory Access Scheduling"
    url: https://doi.org/10.1145/339647.339668
    type: paper
  - title: "Linux kernel: MSI driver guide"
    url: https://docs.kernel.org/PCI/msi-howto.html
    type: docs
---

The interconnect of a processor is the transport that carries requests and responses between agents that are not wired directly to each other: cores and their caches, last-level cache slices, memory controllers, and I/O devices. Its traffic includes cache misses, coherence messages, **DMA** (direct memory access) transfers, in which a device or copy engine moves data to or from memory without per-word CPU loads and stores, and **MMIO** (memory-mapped I/O) accesses, in which CPU loads and stores reach device registers mapped into the physical address space.

An interconnect is characterized by its topology, by the arbitration policy applied when two requesters contend for the same output, by the flow control that keeps a sender from overrunning a full downstream buffer, and by the message abstraction that carries coherence traffic, DMA, and MMIO alike. Memory controllers sit at its edge and turn the request stream into DRAM commands.

## Topologies

- **Bus**: every node shares one set of wires; only one transfer happens at a time. A bus has the lowest hardware cost and makes every transfer visible to every node, which [[hardware/computer-architecture/multiprocessors-cache-coherence|snooping coherence]] relies on, but its bandwidth is fixed regardless of node count, so it does not scale beyond a few cores.
- **Crossbar**: every input port connects to every output port through a dedicated switch matrix; $N$ inputs and $M$ outputs need $O(NM)$ switch points. A crossbar is non-blocking (any input can reach any free output simultaneously), but its area grows quadratically, so crossbars are practical only for modest port counts. Rocket-chip's `TLXbar`, which connects TileLink masters to managers, prints a warning once `node.in.size * node.out.size > 8*32`.
- **Ring**: each node connects to two neighbors; a request hops node to node until it reaches its destination. Wiring is $O(N)$, but worst-case latency is also $O(N)$ hops, and a single ring saturates once enough nodes inject traffic simultaneously (a message in transit consumes bandwidth at every intermediate hop).
- **2D mesh**: nodes arranged on a grid, each connected to its 4 (or fewer, at edges) neighbors. Wiring cost is $O(N)$ and the worst-case hop count is $2(\sqrt{N}-1)$. gem5's Ruby memory system provides a [`Mesh_XY`](https://github.com/gem5/gem5/blob/stable/configs/topologies/Mesh_XY.py) topology that enforces **dimension-order (XY) routing** through link weights: a packet travels fully in X and then fully in Y.

A 4x4 mesh, the size simulated in [[#Latency under load]], has one router per tile, each linked only to its grid neighbors.

```mermaid
flowchart TD
    R00((0,0)) --- R01((1,0)) --- R02((2,0)) --- R03((3,0))
    R10((0,1)) --- R11((1,1)) --- R12((2,1)) --- R13((3,1))
    R20((0,2)) --- R21((1,2)) --- R22((2,2)) --- R23((3,2))
    R30((0,3)) --- R31((1,3)) --- R32((2,3)) --- R33((3,3))
    R00 --- R10 --- R20 --- R30
    R01 --- R11 --- R21 --- R31
    R02 --- R12 --- R22 --- R32
    R03 --- R13 --- R23 --- R33
```

## Arbitration

Every switch point where multiple requesters can target the same output requires an arbitration policy. Rocket-chip's `TLArbiter` implements three, generically over any `DecoupledIO` channel:

```scala
val lowestIndexFirst: Policy = (width, valids, select) => ~(leftOR(valids) << 1)(width-1, 0)
val highestIndexFirst: Policy = (width, valids, select) => ~((rightOR(valids) >> 1).pad(width))
val roundRobin: Policy = (width, valids, select) => if (width == 1) 1.U(1.W) else {
  val mask = RegInit(((BigInt(1) << width)-1).U(width-1,0))
  ...
}
```

(from [rocket-chip `Arbiter.scala`](https://github.com/chipsalliance/rocket-chip/blob/master/src/main/scala/tilelink/Arbiter.scala))

`lowestIndexFirst` and `highestIndexFirst` are fixed-priority policies: fast to compute, but under `lowestIndexFirst` a low-index requester with dense traffic can starve a high-index one indefinitely. `roundRobin` records the most recent winner in its `mask` register and grants next to the following pending requester in a fixed cyclic order, so a pending requester waits for at most $N-1$ other grants. `TLXbar.circuit` instantiates an arbiter at every fan-in point (`out(o).a`, `out(o).c`, `out(o).e`, `in(i).b`, `in(i).d`), one per channel per port, with `roundRobin` as the default policy.

The arbiter also holds a grant for a whole multi-beat burst: `beatsLeft` is loaded with the winner's beat count and the selection stays fixed until it reaches zero, while each beat advances only when the sink is ready. This is the channel-allocation rule of **wormhole** flow control, in which a packet holds a channel from its first flit to its last but takes buffer space flit by flit, so a stalled packet can stretch across several switches and block the output of each. **Virtual cut-through** forwards a packet only when the next buffer can hold all of it, so a blocked packet collects in one node. **Virtual channels** give a physical link several independent buffer queues, so flits of different packets interleave on it and a blocked packet no longer holds it ([Dally 1992](https://doi.org/10.1109/71.127260)).

## Backpressure and deadlock avoidance

A switch must not accept a message it has no buffer for. TileLink channels use a **ready/valid** handshake, in which a beat transfers in a cycle where the sender asserts `valid` and the receiver asserts `ready`. In `TLXbar.fanout`, the input's `ready` is `Mux1H(select, filtered.map(_.ready))`, the `ready` of the output the request is addressed to, so a beat leaves its input only when its destination accepts it, and messages stall instead of being dropped.

A combinational `ready` must arrive within one cycle, which limits it to short wires. Routers joined by pipelined links use **credit-based** flow control instead: the upstream router counts free slots in the downstream buffer, sends only while the count is positive, and receives a credit back when a flit leaves that buffer. Full link throughput then requires buffers at least as deep as the credit round trip in cycles. In the simulator below, where a freed slot is visible upstream one cycle later, one-flit buffers cap delivered throughput at 0.29 packets/node/cycle, against 0.62 with four-flit buffers.

**Deadlock** is a cycle of packets, each holding a buffer and waiting for one held by the next. [Dally and Seitz](https://doi.org/10.1109/TC.1987.1676939) showed that routing is deadlock-free if the channel dependency graph, with an edge from $c_1$ to $c_2$ when a packet can hold $c_1$ while requesting $c_2$, is acyclic. XY routing on a mesh never turns from Y to X and moves in one direction within each dimension, so every dependency points forward in a fixed order of channels. A torus's wraparound links, and adaptive routes that turn from Y to X, can close a cycle and need virtual channels or turn restrictions to break it.

Coherence adds **protocol deadlock**: if requests and responses share buffers, full request queues can block the responses that would drain them. Protocols therefore put message classes on separate virtual networks; gem5's `MESI_Two_Level` DMA controller, for example, sends requests to the directory on virtual network 0 and receives responses on virtual network 1.

## DMA, MMIO, and coherence traffic share one transport

At the transport layer, a cache miss, a DMA transfer, and an MMIO write are all request messages that name an address and an operation and are routed to the manager that owns that address. In TileLink an L1 miss issues `AcquireBlock` (see the MSHR in [[hardware/computer-architecture/caches-virtual-memory|the caches note]]), a DMA engine issues the `Get` and `Put` operations that an uncached access uses, and an MMIO write is a `Put` to a manager that is a device's registers instead of DRAM.

DMA into cacheable memory must stay coherent. Rocket-chip's `TLBroadcast` hub runs every channel-A request, a DMA `Put` included, through its probe filter; a request that needs write permission probes the other caches to invalidate the line (`toN`) before the write proceeds, so software need not flush caches around the transfer ([`Broadcast.scala`](https://github.com/chipsalliance/rocket-chip/blob/master/src/main/scala/tilelink/Broadcast.scala)).

Interrupts do not fit the request/response pattern. In rocket-chip they are wires, connected through diplomacy's interrupt nodes to the PLIC and CLINT. PCIe's message-signaled interrupts (MSI) make an interrupt a memory write by the device to a designated address. PCI ordering rules keep that write behind the device's earlier DMA writes, so the data is in memory when the interrupt arrives, which a separate interrupt pin does not guarantee ([Linux MSI guide](https://docs.kernel.org/PCI/msi-howto.html)).

## Worked example: link bandwidth and zero-load latency

A link that moves $b$ bytes per cycle at frequency $f$ has peak bandwidth $bf$, and an $L$-byte packet occupies it for $\lceil L/b \rceil$ cycles, its **serialization latency**. Over $H$ hops with router delay $t_r$ and link delay $t_w$, the zero-load latency is $T_0 = H(t_r + t_w) + \lceil L/b \rceil$ cycles: the head flit's traversal plus the rest of the packet behind it.

gem5's [Garnet](https://www.gem5.org/documentation/general_docs/ruby/garnet-2/) network defaults to 16-byte flits, 1-cycle routers and links, and 72-byte data messages (a 64-byte line plus an 8-byte header), or 5 flits. At an assumed 2 GHz a link carries $16 \times 2\times10^9 = 32$ GB/s, and a line refill from corner to corner of a 4x4 mesh ($H = 6$) takes $6 \cdot 2 + 5 = 17$ cycles, or 8.5 ns.

One DDR5-4800 channel peaks at $8\ \text{B} \times 4800\ \text{MT/s} = 38.4$ GB/s ([[systems/operating-systems/benchmarks/bandwidth|measured figures]]), more than one such link carries, while the mesh bisection (4 links each way) carries 128 GB/s each way. Memory traffic converges on the few tiles that host controllers, so the links next to a controller saturate before the bisection does; the uniform-random traffic simulated below spreads load more evenly. Both figures assume no contention, so they bound latency from below and throughput from above.

## Memory controllers

A memory controller turns read and write requests into DRAM commands (activate, read, write, precharge, refresh) that respect the device timing constraints. It maps each physical address to a channel, rank, bank, row, and column. gem5's default mapping, `RoRaBaCoCh` (most to least significant), interleaves consecutive bursts across channels and keeps a sequential stream within one open row per bank.

A row-buffer hit costs only a column access, while a miss adds precharge and activation ([[hardware/computer-architecture/caches-virtual-memory#DRAM: row buffers and why access has two costs|DRAM row buffers]]), so controllers reorder their queues. **FR-FCFS** (first-ready, first-come first-served) issues, among requests whose next command is legal now, row hits first and then the oldest ([Rixner et al. 2000](https://doi.org/10.1145/339647.339668)); it is the default `mem_sched_policy` in gem5's [`MemCtrl`](https://github.com/gem5/gem5/blob/stable/src/mem/MemCtrl.py). It can delay a request to a closed row behind a long run of row hits.

Writes are buffered and drained in batches, since each read/write switch of the data bus costs turnaround time ($t_{WTR}$ is 5 ns in gem5's DDR4-2400 model). gem5's controller starts draining when the write queue is 85% full, or 50% full with no reads waiting, and issues at least 16 writes before switching back.

## Latency under load

Below saturation, latency stays near the zero-load value. As the offered load $\lambda$ approaches the **saturation throughput** $\lambda_{sat}$, queueing delay grows without bound (an M/M/1 queue with service rate $\mu$ has mean time in system $W = 1/(\mu - \lambda)$), and by **Little's law**, $L = \lambda W$, so does the number of packets in the network. The most heavily loaded channel sets $\lambda_{sat}$. With uniform-random traffic and XY routing on a 4x4 mesh, every channel crossing the middle of the mesh carries $\tfrac{16}{15}\lambda$ flits per cycle, so with one-flit packets no router sustains more than $15/16 \approx 0.94$ packets/node/cycle.

`noc-latency-model.py` simulates that mesh cycle by cycle: one-flit packets, XY routing, a four-flit FIFO per router input, one round-robin arbiter per output as in `TLXbar`, and an unbounded source queue per node, with latency measured from packet generation.

```bash
python3 content/hardware/computer-architecture/noc-latency-model.py
```

Offered and delivered load are in packets/node/cycle; each entry is the median of three seeds, with the range in parentheses.

| offered | latency (cycles) | delivered |
|---|---|---|
| 0.02 | 2.70 (2.67-2.75) | 0.021 |
| 0.20 | 2.89 (2.87-2.92) | 0.200 |
| 0.55 | 5.14 (5.09-5.35) | 0.550 |
| 0.60 | 10.0 (9.2-13.0) | 0.601 |
| 0.70 | 212 (206-215) | 0.629 |
| 0.80 | 428 (425-431) | 0.624 |

At low load the latency matches the mean hop count between distinct nodes of a $k \times k$ mesh, $2k/3 = 8/3 \approx 2.67$ cycles here at one cycle per hop, which the script also computes by enumeration. Above about 0.62 packets/node/cycle the delivered throughput stops rising, the source queues grow for the whole run, and the latencies at 0.7 and 0.8 reflect the run length rather than a steady state. That saturation point is two-thirds of the 0.94 bound, and 64-flit buffers raise it only to 0.72. The gap is consistent with **head-of-line blocking**: a packet at the front of an input FIFO that waits for a busy output blocks the packets behind it, including those bound for idle outputs. [Karol, Hluchyj and Morgan](https://doi.org/10.1109/TCOM.1987.1096719) showed that this limits a large input-queued switch to $2 - \sqrt{2} \approx 58.6\%$ of capacity under uniform traffic; virtual channels reduce it by giving each input several queues.

> [!note]- How the simulation was run
> The simulator is deterministic for a given seed, so the table does not depend on the machine. I ran it on 2026-12-01 with Python 3.13 on a shared 4-vCPU cloud VM (Intel Xeon, Granite Rapids, Linux 6.18), where the full sweep takes about 10 s. Each point uses seeds 1, 2 and 3, with 500 warmup cycles followed by 3000 measured cycles. The buffer-depth figures (delivered throughput 0.29 at depth 1, 0.62 at 4, 0.70 at 16 and 0.72 at 64, at offered load 0.9) come from calling `simulate(0.9, seed)` after setting `BUFFER_DEPTH`. In this model a flit takes one cycle per hop, a router output passes one flit per cycle, and a slot freed in one cycle is offered upstream in the next.

## Related notes

- [[hardware/computer-architecture/caches-virtual-memory|caches, virtual memory, and memory systems]]
- [[hardware/computer-architecture/multiprocessors-cache-coherence|multiprocessors, cache coherence, and memory consistency]]
- [[systems/operating-systems/benchmarks/bandwidth|memory bandwidth benchmarks]]
- [[systems/operating-systems/benchmarks/mlp|memory-level parallelism]]
- [[ml/serving-systems/parallelism|parallelism in LLM serving systems]]
- [[ml/serving-systems/gpu-basics|GPU architecture and programming]]
