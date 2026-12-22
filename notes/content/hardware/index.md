---
title: Hardware
category: Hardware
tags:
  - hardware
  - digital design
  - timing
  - signals
  - computer-architecture
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The hardware notes, from logic gates and analog signal conditioning through processor microarchitecture to a GPU's streaming multiprocessor.
sources:
  - title: The RISC-V Instruction Set Manual
    url: https://riscv.github.io/riscv-isa-manual/snapshot/spec/
    type: spec
  - title: NVIDIA Hopper Architecture
    url: https://www.nvidia.com/en-us/data-center/technologies/hopper-architecture/
    type: docs
---

Logic gates and clocked flip-flops are the parts that every processor is built from, a pipelined RISC-V core and a GPU's streaming multiprocessor alike. [[hardware/digital-design/index|Digital design]] treats discrete state, timing closure and the HDL workflow that turns a design into an implementation. [[hardware/computer-architecture/index|Computer architecture]] builds on it. It defines the abstractions (ISA, pipeline, out-of-order execution) through which a digital design becomes a target for compilers, and follows them from the ISA through microarchitecture to RTL. A GPU replicates and specializes the same logic at large scale to exploit data parallelism, and [[hardware/gpu-architecture|GPU architecture]] builds SIMT execution up from clocked RTL primitives.

[[hardware/signal-conditioning/lecture-notes/lecture-1|Signal conditioning]] covers the analog circuits that shape physical signals before a digital system can use them reliably, under constraints of their own.

## Sections

- Digital design: [[hardware/digital-design/index|index]], [[hardware/digital-design/combinational-logic|combinational logic]], [[hardware/digital-design/sequential-logic|sequential logic]], [[hardware/digital-design/static-timing-analysis|static timing analysis]]
- Signal conditioning: [[hardware/signal-conditioning/lecture-notes/lecture-1|lecture 1]], [[hardware/signal-conditioning/lecture-notes/lecture-2|lecture 2]], [[hardware/signal-conditioning/lecture-notes/lecture-3|lecture 3]]
- Computer architecture: [[hardware/computer-architecture/index|map]], [[hardware/computer-architecture/isa-datapath-control|ISA/datapath/control]], [[hardware/computer-architecture/pipelining-hazards-branch-prediction|pipelining and hazards]], [[hardware/computer-architecture/out-of-order-execution|out-of-order execution]], [[hardware/computer-architecture/simd-vectors-gpus-accelerators|SIMD to SIMT]], [[hardware/computer-architecture/rtl-reading-lab|RTL reading lab]], [[hardware/computer-architecture/experiments-and-benchmarking|experiments and benchmarking]]
- GPU architecture: [[hardware/gpu-architecture|GPU Architecture from First Principles]], building SIMT execution up from clocked RTL primitives
