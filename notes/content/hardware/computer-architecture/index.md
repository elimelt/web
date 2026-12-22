---
title: Computer Architecture
category: Computer Architecture
tags:
  - computer-architecture
  - microarchitecture
  - isa
  - rtl
  - benchmarking
date: 2026-08-01
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: An index of the computer architecture notes, arranged as a graph of questions and experiments rather than a course sequence, from ISA and datapath through pipelining to out-of-order execution.
sources:
  - title: The RISC-V Instruction Set Manual, Volume I - Unprivileged ISA
    url: https://riscv.github.io/riscv-isa-manual/snapshot/spec/
    type: docs
  - title: CVA6 (openhwgroup/cva6)
    url: https://github.com/openhwgroup/cva6
    type: source
  - title: riscv-boom (riscv-boom/riscv-boom)
    url: https://github.com/riscv-boom/riscv-boom
    type: source
---

A program is written against an ISA, an abstract contract of registers, memory and instructions.
A microarchitecture (pipelines, caches, predictors, out-of-order machinery) implements the ISA, RTL
(SystemVerilog, Chisel) describes the microarchitecture, and synthesis converts the RTL to gates.
Measurement runs in the opposite direction, from benchmarks and hardware counters on real silicon
to the observations that the architectural model must explain.

A reader can enter these notes from a performance symptom, an RTL question, or an ISA detail, since
they form a graph of questions and experiments rather than a sequence to be read in order. Each linked
note is self-contained and consists of a derivation, a reading of real source, or a measured benchmark.
Together they cover a university-level Computer Architecture I/II curriculum.

## Entry points

- **Performance symptoms** (a benchmark is slower than expected): the
  [[systems/performance/microbenchmarks/branch|branch misprediction]],
  [[systems/performance/microbenchmarks/mlp|memory-level parallelism]], and
  [[systems/performance/microbenchmarks/store_fwd|store-to-load forwarding]] benchmarks, whose "why"
  links lead into [[hardware/computer-architecture/pipelining-hazards-branch-prediction|pipelining]] and
  [[hardware/computer-architecture/out-of-order-execution|out-of-order execution]].
- **ISA questions** (what an instruction encodes, how a load executes):
  [[hardware/computer-architecture/isa-datapath-control|ISA, datapath, and control]].
- **RTL modules** (a decoder, a BTB, a reorder buffer): the three narrative notes pin real source
  snippets to commits from [CVA6](https://github.com/openhwgroup/cva6),
  [Rocket Chip](https://github.com/chipsalliance/rocket-chip), and [BOOM](https://github.com/riscv-boom/riscv-boom),
  which connects each mechanism to an implementation.
- **Multicore anomalies**: the load/store queue and memory disambiguation discussion in
  [[hardware/computer-architecture/out-of-order-execution|out-of-order execution]] is the single-core
  prerequisite for coherence and consistency questions.

## The three narrative branches

| Note | Type | What it answers |
|---|---|---|
| [[hardware/computer-architecture/isa-datapath-control\|ISA, datapath, and control]] | Narrative + source reading | How does RV32I encoding become a working single-cycle/multicycle processor? |
| [[hardware/computer-architecture/pipelining-hazards-branch-prediction\|Pipelining, hazards, and branch prediction]] | Narrative + source reading + benchmark | Why does overlapping instructions require forwarding, stalls, and speculation, and what does a misprediction actually cost? |
| [[hardware/computer-architecture/out-of-order-execution\|Out-of-order and superscalar execution]] | Narrative + source reading + benchmark | How do real cores extract ILP beyond in-order issue, and why do the MLP/reduction benchmarks look the way they do? |

Each note first derives its mechanism from first principles, in the order a course would. It then
grounds the mechanism in real RTL (a specific file, pinned to a commit SHA) and, where the mechanism
is directly measurable, in an existing benchmark note.

## Coverage matrix

Each row is a typical Computer Architecture I/II course outcome.

| Course outcome | Covered by | Evidence type |
|---|---|---|
| Instruction encoding and decoding | [[hardware/computer-architecture/isa-datapath-control\|ISA note]] | Derivation + CVA6 decoder source |
| Single-cycle / multicycle datapath design | [[hardware/computer-architecture/isa-datapath-control\|ISA note]] | Derivation + CVA6 register file source |
| CPI and clock period tradeoffs | [[hardware/computer-architecture/isa-datapath-control\|ISA note]], [[hardware/computer-architecture/pipelining-hazards-branch-prediction\|pipelining note]] | Derivation + worked CPI models |
| Pipeline hazards (structural, data, control) | [[hardware/computer-architecture/pipelining-hazards-branch-prediction\|pipelining note]] | Derivation |
| Forwarding and stall logic | [[hardware/computer-architecture/pipelining-hazards-branch-prediction\|pipelining note]] | Derivation |
| Branch prediction (BTB, RAS) | [[hardware/computer-architecture/pipelining-hazards-branch-prediction\|pipelining note]] | CVA6 BTB/RAS source + Agner Fog's measured penalties across microarchitectures |
| Branch misprediction cost, measured | [[systems/performance/microbenchmarks/branch\|branch benchmark]] | Real-hardware measurement (~11 cycles/misprediction) |
| Tomasulo's algorithm, register renaming | [[hardware/computer-architecture/out-of-order-execution\|OoO note]] | Derivation + BOOM rename-maptable source |
| Reorder buffer, precise exceptions | [[hardware/computer-architecture/out-of-order-execution\|OoO note]] | Derivation + BOOM ROB source |
| Load/store queue, memory disambiguation | [[hardware/computer-architecture/out-of-order-execution\|OoO note]] | Derivation + Drepper's ordering discussion |
| ILP extraction, measured | [[systems/performance/microbenchmarks/mlp\|MLP benchmark]], [[systems/performance/microbenchmarks/reductions\|reductions benchmark]] | Real-hardware measurement |
| Store-to-load forwarding | [[systems/performance/microbenchmarks/store_fwd\|store-forwarding benchmark]] | Real-hardware measurement |

The table does not yet map the notes on [[hardware/computer-architecture/caches-virtual-memory|caches and virtual memory]],
[[hardware/computer-architecture/multiprocessors-cache-coherence|coherence]],
[[hardware/computer-architecture/interconnects-noc-dma|interconnects]] and
[[hardware/computer-architecture/simd-vectors-gpus-accelerators|SIMD and accelerators]]. No note has an
RTL implementation lab (a working RV32I core with a testbench).

## What's measured vs. simulated vs. inferred from source vs. conceptual

- **Measured on real hardware**: the [[systems/performance/microbenchmarks/branch|branch]],
  [[systems/performance/microbenchmarks/mlp|MLP]], and [[systems/performance/microbenchmarks/store_fwd|store-forwarding]]
  benchmarks. The branch results come from a CPU whose model was not recorded. The MLP note's
  recorded run used an Emerald Rapids VM and the store-forwarding note's an i9-13900HK and a
  Granite Rapids VM, and both notes also keep older numbers whose CPU was not recorded. None of
  these results generalizes to all out-of-order cores.
- **Inferred from source, not simulated or measured**: every RTL snippet pinned to a commit SHA (CVA6
  decoder/ALU/BTB/RAS, BOOM rename/ROB). These show *what a real implementation does*, not how fast it
  is; timing and area claims about them would require synthesis or simulation, which the notes do not
  yet include.
- **Purely conceptual / derived**: the CPI models, the hazard taxonomy, and Tomasulo's algorithm as
  presented are textbook derivations, cross-checked against source and measurement where a link exists
  but not independently re-derived from a simulator run.
- **Not yet present**: gem5/ChampSim simulation results, a from-scratch RV32I RTL build
  with its own testbench, and ISA extensions beyond RV32I (M/F/D/V, privileged spec).

## Sources

- [The RISC-V Instruction Set Manual, Volume I](https://riscv.github.io/riscv-isa-manual/snapshot/spec/)
- [CVA6 source](https://github.com/openhwgroup/cva6)
- [riscv-boom source](https://github.com/riscv-boom/riscv-boom)

## Related notes

- [[hardware/computer-architecture/isa-datapath-control|Instruction sets, datapaths, and control]]
- [[hardware/computer-architecture/pipelining-hazards-branch-prediction|Pipelining, hazards, and branch prediction]]
- [[hardware/computer-architecture/out-of-order-execution|Out-of-order and superscalar execution]]
- [[hardware/index|Hardware]]
- [[systems/performance/microbenchmarks/README|Operating systems benchmarks]]
