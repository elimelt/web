---
title: Waveform Diagrams
aliases:
  - hardware-design/369/waveform-diagram
  - hardware/digital-design/369/waveform-diagram
category: Hardware Design
tags:
  - waveform diagrams
  - bit vectors
  - bus
  - circuit timing behavior
date: 2024-04-03
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Reading signals and bus values over time in a waveform diagram, a glitch traced through a gate-level multiplexer, and the Verilog syntax for buses, multi-bit constants, concatenation and test benches.
sources:
  - title: UW CSE 369 lecture notes
    type: lecture
---

A 2:1 multiplexer with both data inputs held at 1 should output 1 whatever its select signal does. Built from gates with 1 ns delays, it outputs 0 for 1 ns, starting 4 ns after the select falls. Plotting the value of each of its signals against time, in a waveform diagram, shows where that pulse comes from and how long each change takes to propagate.

In the diagram each signal is a row, and all rows share one time axis running left to right. An undetermined value, such as a gate output before any input has reached it, is drawn as `X`.

## Buses and waveforms

Related wires interpreted together as a bit field form a **bus**, also called a **bit vector**. A vertical slice of the diagram at any time gives the full state of the system, with each bus's bits at that slice reading as a number.

## Circuit timing behavior

The course's simple model gives every gate a fixed delay, 1 ns for hand analysis, and its output responds 1 ns after an input changes. Real delays vary with load, voltage and temperature. For an FPGA, the vendor's timing analyzer computes them ([[hardware/digital-design/static-timing-analysis|Static Timing Analysis]]).

Paths through a circuit have different delays. After an input change, the output can pass through wrong values (a **glitch**) before the slowest path settles. The 2:1 multiplexer in the code, built from two inverters and the AOI gate of [[#Verilog buses]], computes $V = I \cdot \mathit{SEL} + J \cdot \overline{\mathit{SEL}}$. We hold `I = J = 1`, so `V` should stay 1, and let `SEL` fall at $t = 0$:

```verilog
module MUX2 (V, SEL, I, J);
    output logic V;
    input logic SEL, I, J;
    logic SELN, VN;
    assign SELN = ~SEL;
    AOI G2 (.F(VN), .A(I), .B(SEL), .C(SELN), .D(J));
    assign V = ~VN;
endmodule
```

```text
t (ns) -1  0   1   2   3   4   5
SEL    ‾‾‾‾\_______________________
SELN   ________/‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾
w[0]   ‾‾‾‾‾‾‾‾\___________________
w[1]   ____________/‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾
w[2]   ‾‾‾‾‾‾‾‾‾‾‾‾\___/‾‾‾‾‾‾‾‾‾‾‾
VN     ________________/‾‾‾\_______
V      ‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾\___/‾‾‾
```

`w[0] = I & SEL` falls at 1 ns, but `w[1] = SELN & J` rises only at 2 ns, because `SELN` lags by 1 ns. For 1 ns both OR inputs are 0, and that pulse reaches `V` two gates later, from 4 to 5 ns. The longest path is five gates, and `V` is valid 5 ns after `SEL` changes.

When `SEL` rises instead, `w[0]` rises before `w[1]` falls. One OR input is always 1, and no glitch occurs.

Registers keep such glitches out of downstream logic by sampling only at clock edges ([[hardware/digital-design/sequential-logic|Sequential Logic]]).

> [!note]- Checking the trace in a simulator
> Giving each `assign` in `AOI` and `MUX2` a `#1` delay under `` `timescale 1ns/1ns `` and simulating with Icarus Verilog 12 reproduces this trace, including the 1 ns pulse on `V` at 4 ns and no pulse when `SEL` rises. A continuous-assignment delay in Verilog is inertial: a pulse shorter than the delay is filtered out. The pulse on `V` is exactly 1 ns wide, so it passes.

## Verilog buses

`[n-1:0]` declares an $n$-bit bus. Individual bits are accessed with array syntax, and `bus[msb:lsb]` takes a slice of the bus, such as `bus[4:2]`.

```verilog
// SystemVerilog code for AND-OR-INVERT circuit
module AOI (F, A, B, C, D);
    output logic F;
    input logic A, B, C, D;
    logic [2:0] w; // necessary
    assign w[0] = A & B;
    assign w[1] = C & D;
    assign w[2] = w[0] | w[1];
    assign F = ~w[2];
endmodule
```

## Multi-bit constants

`n'b#...#` is a binary constant with width $n$; `d` and `h` select decimal and hexadecimal, so `4'd12`, `4'b1100` and `4'hC` are the same value. [[hardware/digital-design/verilog-review|SystemVerilog Review]] covers the full constant syntax.

## Concatenation

`{A, B, C, ...}` concatenates signals into one wider value. The first signal supplies the most significant bits and the result's width is the sum of the widths, so `{2'b10, 3'b011}` is `5'b10011`. A concatenation can also be assigned to, as in the test bench below.

## Test benches

A test bench is a portless module used only in simulation. It instantiates the device under test (DUT), drives its inputs with a timed sequence of values (test vectors), and exposes its outputs for plotting. `#10` waits 10 time units, set by `` `timescale `` or the simulator's default.

```verilog
module MUX2_tb ();
    logic SEL, I, J; // simulated inputs
    logic V; // net for reading output

    // instance of module we want to test ("device under test")
    MUX2 dut (.V(V), .SEL(SEL), .I(I), .J(J));

    initial // build stimulus (test vectors)
    begin // start of "block" of code
      {SEL, I, J} = 3'b100; #10; // t=0: S=1, I=0, J=0 -> V=0
      I = 1; #10; // t=10: S=1, I=1, J=0 -> V=1
      SEL = 0; #10; // t=20: S=0, I=1, J=0 -> V=0
      J = 1; #10; // t=30: S=0, I=1, J=1 -> V=1
      end // end of "block" of code
endmodule // MUX2_tb
```

These four vectors cover half of the input combinations. The loop `for (i = 0; i < 8; i++) begin {SEL, I, J} = i; #10; end`, with `int i`, applies all eight, since the assignment keeps the low three bits of `i`.

## Related

- [[hardware/digital-design/static-timing-analysis|Static Timing Analysis]]
- [[hardware/digital-design/sequential-logic|Sequential Logic]]
- [[hardware/digital-design/quartus-workflow|the Quartus and ModelSim workflow]]
- [[hardware/digital-design/system-verilog|SystemVerilog]]
