---
title: Developing FPGA Designs with Quartus and ModelSim
aliases:
  - hardware-design/369/quartus-workflow
  - hardware/digital-design/369/quartus-workflow
category: Hardware Design
tags:
  - quartus
  - modelsim
  - verilog
  - testing process
  - modular design
date: 2024-02-25
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: A module-by-module workflow for building and simulating FPGA designs in Quartus and ModelSim, and why each unit is synthesized and tested before integration.
sources:
  - title: UW CSE 369 lab material
    type: lecture
  - title: "CSE 369 section 3 runlab.do"
    url: https://courses.cs.washington.edu/courses/cse369/24sp/sections/03/code/runsec3.do
    type: lecture
  - title: "Quartus Help: Start Analysis & Synthesis"
    url: https://www.intel.com/content/www/us/en/programmable/quartushelp/17.0/mapIdTopics/mwh1465495268854.htm
    type: documentation
---

FPGA development in Quartus and ModelSim proceeds module by module. Each module is written with its own test bench and verified in simulation before it is instantiated in a larger design.

A test bench is a module with no ports that instantiates the device under test (DUT) and drives its inputs; ModelSim runs it and plots the chosen signals over time. The procedure is the one I use for the CSE 369 labs on the DE1-SoC board.

## Setup

Make a copy of a previous lab directory and build from it. The copy retains the Quartus project (its `.qsf` holds the pin assignments) and the ModelSim files, and the old design remains available as a reference. Files created outside Quartus must be added with Project > Add/Remove Files in Project.

## Per-module loop

1. Create and populate two new files, one for the module definition and one for that module's test bench.
2. Set the new module file as the top-level module in Quartus (right-click it in the Project Navigator, Set as Top-Level Entity).
3. Run Analysis and Synthesis (Processing > Start > Start Analysis & Synthesis) and fix any errors it finds.
4. Edit `runlab.do` to include the new module, its test bench, and its yet-to-be-created simulation view.
5. Start ModelSim and perform `do runlab.do`. Fix any errors the compiler finds.
6. When ModelSim reports a missing `*_wave.do` file, set up the Wave pane by drag-and-dropping signals from the Objects pane. Save the waveform setup with File > Save Format under the name `runlab.do` expects, then perform `do runlab.do` again.
7. Check the simulation results, correct errors, and iterate until the module works as intended.

## What `runlab.do` does

`runlab.do` is a ModelSim script. The [course template](https://courses.cs.washington.edu/courses/cse369/24sp/sections/03/code/runsec3.do), filled in for a `guessing_game` module that instantiates `comparator`:

```tcl
vlib work                     ;# create the work library
vlog "./comparator.sv"        ;# compile every file in the design
vlog "./guessing_game.sv"
vlog "./guessing_game_tb.sv"

vsim -voptargs="+acc" -t 1ps -lib work guessing_game_tb  ;# test bench last

do guessing_game_wave.do      ;# restore this module's saved wave setup

view wave
view structure
view signals

run -all
```

Each new module adds a `vlog` line per file and changes the test bench name and the `*_wave.do` file. `-voptargs="+acc"` keeps internal signals visible after ModelSim optimizes the design, so they appear in the Objects pane. `run -all` runs until no events remain, so a test bench with a free-running clock must call `$stop`.

## Reading the waveform

The [Lab 2 test bench](https://github.com/elimelt/web/blob/main/notes/content/hardware/digital-design/labs/lab2_tb.sv) steps `SW[7:0]` through all 256 values for a module that lights `LEDR[0]` when `SW[3:0]` and `SW[7:4]` each equal a chosen digit (4 here).

![ModelSim wave window for the Lab 2 test bench, with the cursor where SW[7:0] is 01000100 and LEDR[0] is high](hardware/digital-design/labs/modelsimlab2-full.png)

The internal check `d1` pulses whenever the low nibble is `0100`, and `d2` is high while the high nibble is `0100`. `LEDR[0]`, their AND, is high for one input only, at the cursor, where `SW[7:0]` is `0100_0100`. The red lines are `LEDR[9:1]`, which the design never assigns; an unassigned `logic` signal holds `X`, drawn in red.

## Why the loop works

Testing every module before the larger modules that instantiate it simplifies debugging, since a bug in a large design is unlikely to lie in a unit that has already been verified. Keeping a separate `*_wave.do` file per Verilog file means each module keeps its own formatted wave window. When a new bug appears in a larger design, a submodule can be re-tested by pointing `runlab.do` at that unit's test bench and `*_wave.do` file.

Synthesis comes before simulation because ModelSim accepts code that does not synthesize as intended. A variable assigned in two `always` blocks simulates, but Quartus rejects it (Error 10028, multiple constant drivers). A combinational `always` block that leaves an output unassigned on some path simulates without complaint, while Quartus infers a latch (Warning 10240).

Once the board's top-level module passes, set it as the top-level entity again, run Processing > Start Compilation to produce the `.sof` programming file, and load it onto the board with the Programmer.

## Related

- [[hardware/digital-design/system-verilog|SystemVerilog]]
- [[hardware/digital-design/waveform-diagram|Waveform Diagrams]]
- [[hardware/digital-design/combinational-logic|Combinational Logic]]
