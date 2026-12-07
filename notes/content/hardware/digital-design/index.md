---
title: Digital Design
aliases:
  - hardware/digital-design/369/index
  - hardware/digital-design/371/index
category: Hardware Design
tags:
  - digital design
  - logic
  - systemverilog
  - fpga
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the digital design notes: combinational and sequential logic, Karnaugh maps, SystemVerilog, state machines, timing analysis, and the FPGA workflow."
---

Digital design is the construction of circuits from logic gates and flip-flops. Combinational logic computes its outputs from its current inputs alone. Sequential logic adds state held in flip-flops and updated on a clock edge, and the clock period is bounded below by the delay of the combinational logic between registers. Designs are written in a hardware description language such as SystemVerilog, simulated against test benches, and synthesized for an FPGA.

The notes come from two courses, CSE 369 (introduction to digital design) and CSE/EE 371 (digital systems design), and are grouped below from gates to timing. The two SystemVerilog notes overlap: [[hardware/digital-design/system-verilog|SystemVerilog]] is the first introduction, and [[hardware/digital-design/verilog-review|SystemVerilog review]] is the review for the second course. Processor datapaths and pipelines built from these components are treated in [[hardware/computer-architecture/index|computer architecture]].

## Combinational logic

- [[hardware/digital-design/combinational-logic|Combinational Logic]]: sum-of-products and product-of-sums forms read from truth tables, the boolean identities, and gate costs in minimization, worked on the majority function.
- [[hardware/digital-design/karnaugh-maps|Karnaugh Maps]]: building a map, reading a minimal sum of products from its prime implicants, don't-cares, and Verilog procedural blocks.

## Sequential logic and timing

- [[hardware/digital-design/sequential-logic|Sequential Logic (SL)]]: feedback as the source of state, D flip-flops and registers, and the timing constraints that set the maximum clock frequency.
- [[hardware/digital-design/waveform-diagram|Waveform Diagrams]]: reading signals and bus values over time, and Verilog syntax for buses, multi-bit constants, concatenation and test benches.
- [[hardware/digital-design/static-timing-analysis|Static Timing Analysis]]: setup, hold and clock-to-Q constraints, the bounds they place on combinational delay, slack and clock skew, and where timing analysis runs in the FPGA flow.

## SystemVerilog and design method

- [[hardware/digital-design/system-verilog|SystemVerilog]]: nets and variables, four-state values, modules, the hardware execution model, and one AOI circuit written three ways and composed into a 2:1 mux.
- [[hardware/digital-design/verilog-review|SystemVerilog Review]]: combinational and sequential logic, FSMs and test benches in SystemVerilog.
- [[hardware/digital-design/algorithmic-state-machines|Algorithmic State Machines]]: the split of a design into a control FSM and a datapath, ASM and ASMD chart notation, and a GCD circuit carried through to SystemVerilog.

## Tools

- [[hardware/digital-design/quartus-workflow|Developing FPGA Designs with Quartus and ModelSim]]: a module-by-module workflow in which each unit is synthesized and simulated before integration.
