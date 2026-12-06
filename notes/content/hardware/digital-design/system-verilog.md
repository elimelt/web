---
title: SystemVerilog
aliases:
  - hardware-design/369/system-verilog
  - hardware/digital-design/369/system-verilog
category: Hardware Design
tags:
  - system-verilog
  - hardware
  - digital electronics
  - hardware description languages
date: 2024-04-02
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: SystemVerilog basics from CSE 369, covering nets and variables, four-state signal values, modules, the hardware execution model, and one AOI circuit written three ways and composed into a 2:1 mux.
sources:
  - title: UW CSE 369 lecture notes
    type: lecture
  - title: "IEEE 1800-2017: SystemVerilog Unified Hardware Design, Specification, and Verification Language"
    url: https://standards.ieee.org/ieee/1800/6700/
    type: standard
  - title: "Dave Rich, What's the deal with those wire's and reg's in Verilog"
    url: https://blogs.sw.siemens.com/verificationhorizons/2013/05/03/wire-vs-reg/
    type: article
---

SystemVerilog is a hardware description language (HDL). A SystemVerilog program describes a digital circuit, as an interconnection of components or as behavior, for simulation and synthesis.

The primitives and coding style are those used in CSE 369. The examples implement one AND-OR-INVERT circuit in three styles and compose it into a 2:1 multiplexer.

## What Verilog is

Verilog is a language for describing hardware. A design is described programmatically, so it can be tested in simulation before it is implemented in hardware. The syntax resembles C, but the execution model is different. SystemVerilog extends the older Verilog (IEEE 1364), and since 2009 the two have been a single standard, IEEE 1800. The name Verilog is often used for both.

## Nets and variables

A net (`wire`) transmits the value of whatever drives it. It behaves as a branching wire, since it can connect to many places. A net may have several drivers; when two drive different values, the result is contention, and the simulator resolves the net to `X`.

A variable (`reg`) acts as a voltage source to which arbitrary values can be assigned, and it holds its value until the next assignment. A variable may have at most one continuous driver, so a signal with more than one driver must be a net.

`logic` is a data type (a 4-state bit), not a third kind of signal. Declared on its own in a module body, `logic x;` is a variable; `wire logic x;` is a net. `reg` is an older name for the same type, and despite the name it does not imply a register. CSE 369 code declares almost every signal as `logic` and gives each one driver.

## Signal values

Each bit of a `wire` or `logic` signal takes one of four values:

- `0`: low, treated as false
- `1`: high, treated as true
- `X`: unknown, from contention or because nothing has assigned the signal yet
- `Z`: floating, high impedance (nothing drives the net)

`X` exists only in simulation; real hardware settles to some voltage. An `X` in a waveform usually points to an unassigned or multiply driven signal.

## Modules

Modules are the unit of design in Verilog, comparable to classes in software. They define blocks with a boundary. Inputs are signals passed from outside the block to inside, and outputs are signals passed from inside to outside. Using a module inside another creates an instance, a separate copy of its hardware. Unlike objects, instances are fixed before simulation or synthesis begins; none are created at run time.

## Execution model

A wire cannot be turned off. Wires transmit voltages almost instantly, and every gate and module computes continuously, unlike the sequential execution of a software program. The order of `assign` statements and instances in a module therefore does not matter: each describes a piece of hardware, and all of them operate at once.

Hardware also has no inherent notion of initialization. A physical wire that nothing drives can pick up voltage from its environment. In simulation, an undriven net reads `Z` and a `logic` variable reads `X` until it is first assigned.

## One circuit, three descriptions

The AND-OR-INVERT (AOI) circuit computes $F = \overline{AB + CD}$. The first description uses a single continuous assignment, which continuously drives `F` from a Boolean expression:

```verilog
// SystemVerilog code for AND-OR-INVERT circuit
module AOI (F, A, B, C, D);
    output logic F;                     // each variable
    input logic A, B, C, D;             // is 1-bit (logic)

    assign F = ~((A & B) | (C & D));    // continuous assignment
endmodule
```

The second names the intermediate signals and gives each its own assignment:

```verilog
// SystemVerilog code for AND-OR-INVERT circuit
module AOI (F, A, B, C, D);
    output logic F;
    input logic A, B, C, D;
    logic AB, CD, O; // internal signals

    assign AB = A & B;
    assign CD = C & D;
    assign O = AB | CD;
    assign F = ~O;
endmodule
```

The third is structural: it instantiates the built-in gate primitives `and`, `or` and `not`, whose first port is the output.

```verilog
// SystemVerilog code for AND-OR-INVERT circuit
module AOI (F, A, B, C, D);
    output logic F;
    input logic A, B, C, D;
    logic AB, CD, O; // internal signals

    // "and" is the module name. a1 is the instance name.
    // AB, A, B are port connections.
    and a1(AB, A, B);
    and a2(CD, C, D);
    or o1(O, AB, CD);
    not n1(F, O);
endmodule
```

All three describe the same hardware and give identical outputs for all 16 input combinations. Declaring `AB`, `CD` and `O` is optional by default: an undeclared name on the left of an `assign` or in a port connection becomes an implicit 1-bit net, so a misspelled name silently creates an unconnected wire. `` `default_nettype none `` turns implicit nets off.

## 2-input MUX from AOI

A 2:1 multiplexer outputs one of two inputs, chosen by a select signal. The following one instantiates the AOI module:

```verilog
// 2:1 multiplexer built on top of AOI module
module MUX2 (V, SEL, I, J);
    output logic V;
    input logic SEL, I, J;
    logic SELN, VN;

    not G1 (SELN, SEL);
    // Explicit (named) port assignment, so port
    // order doesn't matter.
    AOI G2 (.F(VN), .A(I), .B(SEL), .C(SELN), .D(J));
    not G3 (V, VN);
endmodule
```

Substituting the port connections into the AOI equation gives

$$V = \overline{\mathit{VN}} = I \cdot \mathit{SEL} + J \cdot \overline{\mathit{SEL}},$$

so `SEL = 1` selects `I` and `SEL = 0` selects `J`. With `SEL = 1`, `I = 1` and `J = 0`, the AND terms are `1` and `0`, so `VN = ~(1 | 0) = 0` and `V = 1`. The AOI output is inverted, so `VN` is low when the selected input is high, and the final `not` restores the intended mux output.

## Related

- [[hardware/digital-design/combinational-logic|Combinational Logic]]
- [[hardware/digital-design/sequential-logic|Sequential Logic]]
- [[hardware/digital-design/quartus-workflow|the Quartus and ModelSim workflow]]
- [[hardware/computer-architecture/rtl-reading-lab|Open-Source CPU RTL Reading Lab]]
