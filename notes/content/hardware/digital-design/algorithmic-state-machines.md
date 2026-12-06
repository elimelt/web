---
title: Algorithmic State Machines
aliases:
  - hardware-design/371/algorithmic-state-machines
  - hardware/digital-design/371/algorithmic-state-machines
category: Hardware Design
tags:
  - systemverilog
  - fsm
  - asmd
  - state machine
  - hardware design
  - datapath
date: 2025-05-07
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The division of a clocked digital design into a control FSM and a datapath under the Algorithmic State Machine method, ASM and ASMD chart notation, the ASMD design procedure, and a GCD circuit worked through to SystemVerilog.
sources:
  - title: UW CSE/EE 371 lecture notes
    type: lecture
---

An Algorithmic State Machine (ASM) is a method for implementing a sequential algorithm as a synchronous (clocked) digital system. The design is divided into a control unit, usually a finite state machine, and a datapath that performs the operations the control unit selects. An ASM chart is the flowchart notation in which such a design is specified.

## Review: Finite State Machines (FSMs)

A state machine models a system with **finite, discrete states**. Formally, a finite state machine with outputs is a 6-tuple

$$
FSM = (S, I, O, \delta, \lambda, s_0)
$$

where $S$, $I$ and $O$ are the sets of states, inputs and outputs, $\delta : S \times I \to S$ is the transition function, $\lambda$ is the output function, and $s_0 \in S$ is the initial state. The two machine types differ in the domain of $\lambda$:

- **Moore**: $\lambda : S \to O$. An output can change only when the state changes ([Moore machine](https://en.wikipedia.org/wiki/Moore_machine)).
- **Mealy**: $\lambda : S \times I \to O$. An output can change as soon as an input changes, without a state transition ([Mealy machine](https://en.wikipedia.org/wiki/Mealy_machine)).

## What an Algorithmic State Machine is

An ASM design is divided into two parts:

1. **Control**: An FSM that sequences the algorithm. From its state, the external inputs, and status signals from the datapath, it generates the control signals that determine which operations happen and when.
2. **Datapath**: Registers, multiplexers, arithmetic units, and comparators that perform the operations the control signals select. It reports status signals (comparison results, zero flags) back to the controller.

In software terms, the datapath corresponds roughly to the model and the control unit to the controller of the model-view-controller pattern, although the correspondence is loose.

## Register Transfer Level (RTL) design

A sequential algorithm uses variables as symbolic memory locations, and sequential execution dictates the ordering of operations. The hardware implementation mirrors this. Registers store the intermediate data (the variables), the datapath implements every register operation as combinational logic attached to register inputs, and a control FSM sequences the register operations. This scheme is called register-transfer level (RTL) design.

The basic RTL operation is

$$
r_{\text{dest}} \leftarrow f(r_{\text{src1}}, r_{\text{src2}}, \ldots, r_{\text{srcn}})
$$

where each $r_{i}$ is a register and $f$ is a combinational function. For example, $r_{1} \leftarrow r_{2} + r_{3}$ stores the sum of registers 2 and 3 in register 1, and $r_{1} \leftarrow 0$ clears register 1.

### Timing interpretation

- After a clock edge, the outputs of all registers update simultaneously and become available.
- During the rest of the clock cycle, those outputs propagate through the combinational logic that performs $f$.
- At the *next* clock edge, the result is stored into $r_{\text{dest}}$ and the process repeats.

Every RTL operation therefore takes one clock cycle, and the slowest $f$ sets the clock period. With clock-to-Q delay $t_{co}$, combinational delay $t_{\text{comb}}$ and setup time $t_s$, the period must satisfy $T_{clk} \geq t_{co} + t_{\text{comb}} + t_s$ (see [[hardware/digital-design/static-timing-analysis|Static Timing Analysis]]).

## ASM and ASMD charts

An ASM chart consists of:

- **State boxes**: Rectangles containing the state name and the Moore outputs.
- **Transition arrows**: The transitions between states.
- **Decision boxes**: Diamonds containing a condition on an input or status signal, with a $0$ exit and a $1$ exit.
- **Conditional output boxes**: Rounded boxes containing Mealy outputs, attached to an exit of a decision box.
- **ASM block**: A state box together with all the decision and conditional output boxes connected to its exit path. Blocks do not overlap, every valid combination of inputs selects exactly one exit path, and no path loops back into the block without passing through a state box. A block takes one clock cycle, and its register operations take effect at the clock edge that exits it.

An ASMD (ASM with datapath) chart is an ASM chart with the datapath's RTL operations written next to the control signals that cause them, such as $a \leftarrow a - b$ beside `sub_a`.

> [!warning] Register updates land at state exit
> An RTL operation written in an ASM block, such as $r \leftarrow r + 1$, does not change $r$ during that state. The datapath computes $r + 1$ over the cycle and the register captures it on the clock edge that exits the block, so any decision box in the same block still reads the old value of $r$.

## ASMD design procedure

Starting from a problem description or pseudocode, the procedure taught in [UW CSE/EE 371](https://courses.cs.washington.edu/courses/cse371/26sp/lectures/06/EECSE371-Sp26-06-ASMD-I.pdf) has five steps:

1. Identify the **datapath** components (registers, ALUs, multiplexers) and the **operations** performed on them.
2. Identify the **states** and the **signals** that cause state transitions: external inputs and status signals from the datapath.
3. Name the **control signals**, the controller outputs that cause each datapath operation.
4. Draw the ASM chart for the controller from the states, decision boxes and signals above.
5. Add the RTL operation associated with each control signal, which makes it an ASMD chart.

## Example: GCD by repeated subtraction

Euclid's subtractive algorithm computes the greatest common divisor of two positive integers:

```txt
a = x; b = y
while a != b:
    if a > b: a = a - b
    else:     b = b - a
return a
```

Applying the procedure:

1. The datapath holds two $W$-bit registers $a$ and $b$, two subtractors, and two comparators.
2. `S_idle` waits for the input `start`; `S_calc` runs the loop. The status signals are `a_eq_b` ($a = b$) and `a_gt_b` ($a > b$).
3. The control signals are `load` ($a \leftarrow x$, $b \leftarrow y$), `sub_a` ($a \leftarrow a - b$) and `sub_b` ($b \leftarrow b - a$), plus `ready`, a Moore output of `S_idle`.

Steps 4 and 5 give the ASMD chart. Each loop iteration becomes one cycle in `S_calc`, and the RTL operations sit in conditional output boxes because each depends on an input or status signal.

```mermaid
flowchart TD
    idle["S_idle: ready"] --> st{"start"}
    st -- "0" --> idle
    st -- "1" --> ld(["load: a ← x, b ← y"])
    ld --> calc["S_calc"]
    calc --> eq{"a_eq_b"}
    eq -- "1" --> idle
    eq -- "0" --> gt{"a_gt_b"}
    gt -- "1" --> sa(["sub_a: a ← a − b"])
    gt -- "0" --> sb(["sub_b: b ← b − a"])
    sa --> calc
    sb --> calc
```

### SystemVerilog

Both units follow the course template: the controller has a state enum, a state register with synchronous reset, next-state logic and output assignments; the datapath has registers, one register transfer per control signal, and status assignments.

```verilog
module gcd_controller(
    input  logic clk, reset, start,      // input signals
    input  logic a_eq_b, a_gt_b,         // status signals
    output logic ready,                  // status indicator
    output logic load, sub_a, sub_b      // control signals
);
  // state names
  enum logic {S_idle, S_calc} ps, ns;

  // state register with synchronous reset
  always_ff @(posedge clk)
    if (reset) ps <= S_idle;
    else       ps <= ns;

  // next-state logic
  always_comb begin
    ns = ps;                             // default: stay
    case (ps)
      S_idle: if (start)  ns = S_calc;
      S_calc: if (a_eq_b) ns = S_idle;
    endcase
  end

  // output assignment
  assign ready = (ps == S_idle);                    // Moore
  assign load  = (ps == S_idle) & start;            // Mealy
  assign sub_a = (ps == S_calc) & ~a_eq_b &  a_gt_b;
  assign sub_b = (ps == S_calc) & ~a_eq_b & ~a_gt_b;
endmodule

module gcd_datapath #(parameter W=8)(
    input  logic clk,
    input  logic [W-1:0] x, y,           // input data
    output logic [W-1:0] result,         // output data
    input  logic load, sub_a, sub_b,     // control signals
    output logic a_eq_b, a_gt_b          // status signals
);
  // registers
  logic [W-1:0] a, b;

  // register transfers, one per control signal
  always_ff @(posedge clk)
    if      (load)  begin a <= x; b <= y; end
    else if (sub_a) a <= a - b;
    else if (sub_b) b <= b - a;

  // output and status assignments
  assign result = a;
  assign a_eq_b = (a == b);
  assign a_gt_b = (a > b);
endmodule

module gcd #(parameter W=8)(
    input  logic clk, reset, start,
    input  logic [W-1:0] x, y,
    output logic ready,
    output logic [W-1:0] result
);
  logic load, sub_a, sub_b, a_eq_b, a_gt_b;
  gcd_controller c_unit (.*);
  gcd_datapath #(W) d_unit (.*);
endmodule
```

### Trace for $x = 12$, $y = 18$

Each row is one clock cycle, showing the register values held during it. In cycle 0 the input `start` is 1.

| Cycle | State    | $a$ | $b$ | Asserted |
| ----- | -------- | --- | --- | -------- |
| 0     | `S_idle` | –   | –   | `load`   |
| 1     | `S_calc` | 12  | 18  | `sub_b`  |
| 2     | `S_calc` | 12  | 6   | `sub_a`  |
| 3     | `S_calc` | 6   | 6   | none (`a_eq_b`) |
| 4     | `S_idle` | 6   | 6   | `ready`  |

In cycle 2 the comparator reads $a = 12$ while the subtractor computes $12 - 6$; the new value appears only in cycle 3, as the [exit-time rule](#asm-and-asmd-charts) requires. The run time depends on the data: one cycle in `S_calc` per subtraction plus one for the final comparison, so $\gcd(255, 1)$ spends 255 cycles there. Both inputs must be nonzero; with $b = 0$ the controller asserts `sub_a` forever without changing $a$.

> [!note]- How the example was checked
> The three modules were compiled with Icarus Verilog 12.0 (`iverilog -g2012`) and simulated against a testbench that runs every pair $1 \le x, y \le 255$ at $W = 8$. For all 65,025 pairs, `result` matched a reference GCD computed with the remainder form of Euclid's algorithm, and the number of cycles from `start` to `ready` equaled the number of subtractions plus two. The trace above is the simulator output for $(12, 18)$.

## Related

- [[hardware/digital-design/sequential-logic|Sequential Logic]]
- [[hardware/digital-design/verilog-review|SystemVerilog Review]]
- [[hardware/digital-design/static-timing-analysis|Static Timing Analysis]]
- [[hardware/computer-architecture/rtl-reading-lab|Open-Source CPU RTL Reading Lab]]
