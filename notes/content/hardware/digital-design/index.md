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
updated: 2026-12-22
status: evergreen
description: "Index of the digital design notes from CSE 369 and CSE/EE 371, from combinational and sequential logic and Karnaugh maps to SystemVerilog, state machines, timing analysis and the FPGA workflow."
authors:
  - elimelt
  - claude-opus-5-5
---

Combinational logic computes its outputs from its current inputs alone. Sequential logic adds state held in flip-flops and updated on a clock edge, and the delay of the combinational logic between registers bounds the clock period from below. Circuits of both kinds are built from logic gates and flip-flops, written in a hardware description language such as SystemVerilog, simulated against test benches, and synthesized for an FPGA.

Processor datapaths and pipelines built from these components belong to [[hardware/computer-architecture/index|computer architecture]]. [[hardware/digital-design/system-verilog|SystemVerilog]] introduces the language, and [[hardware/digital-design/verilog-review|SystemVerilog review]] covers it again as review for the second of two courses, so the two notes overlap. The courses are CSE 369 (introduction to digital design) and CSE/EE 371 (digital systems design).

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
