---
title: SystemVerilog Review
aliases:
  - hardware-design/371/verilog-review
  - hardware/digital-design/371/verilog-review
category: Hardware Design
tags:
  - systemverilog
  - review
  - combinational logic
  - sequential logic
  - fsm
  - test benches
date: 2025-04-03
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: SystemVerilog review for EE271/CSE371 Spring 2025, covering basic concepts for combinational and sequential logic, FSMs, and test benches.
sources:
  - title: UW CSE/EE 371 review material, Spring 2025
    type: lecture
  - title: "IEEE 1800-2017, IEEE Standard for SystemVerilog"
    url: https://ieeexplore.ieee.org/document/8299595
    type: standard
  - title: "Quartus Prime Pro User Guide: Initial Constructs"
    url: https://www.intel.com/content/www/us/en/docs/programmable/683236/25-3/initial-constructs-and-memory-system-tasks.html
    type: documentation
---

The SystemVerilog assumed as background for EE 271/CSE 371 (Spring 2025) comprises integer representation, constants and operators, modules, procedural blocks, FSMs and test benches. [[hardware/digital-design/system-verilog|SystemVerilog]] gives fuller explanations of the basics.

## Integer representation

- **Unsigned integers**: Standard binary (base 2) representation
  - With $n$ bits, can represent integers $0$ to $2^n - 1$
- **Signed integers**: Two's complement representation
  - Most significant bit (MSB) has negative weight $-2^{n-1}$
  - With $n$ bits, can represent integers $-2^{n-1}$ to $2^{n-1} - 1$
  - MSB functions as sign bit (0 = nonnegative, 1 = negative)
  - Negation: bitwise complement + 1 (`~x + 1`); in 8 bits, $5$ is `0000_0101` and $-5$ is `1111_1010 + 1 = 1111_1011`

## Constants and data types

- Multi-bit constants format: `<n>'<s><b>#...#`
  - `<n>` = width in bits; unsized constants (`5`, `'hF`) are at least 32 bits
  - `<s>` = signed designation (omit or `s`)
  - `<b>` = radix/base (`d` = decimal, `h` = hex, `b` = binary, `o` = octal)
  - Case-insensitive, underscores allowed for readability: `8'b1010_0110`
  - Digits may include `x` (unknown) and `z` (high impedance)
- `logic` is a 4-state type (0, 1, `x`, `z`) that replaces `wire` and `reg` for most signals: `logic [7:0] bus;`, or `logic signed [7:0]` for two's complement

## Operators

- Arithmetic: `+`, `-`, `*`, `/`, `%` (modulus), `**` (exponentiation)
- Shift: `>>`, `<<` (logical); `>>>`, `<<<` (arithmetic). `>>>` fills with the sign bit only if the operand is signed; otherwise it fills with zeros.
- Relational: `>`, `<`, `>=`, `<=`
- Equality: `==`, `!=` (`x` if any operand bit is `x` or `z`); `===`, `!==` (case equality: matches `x` and `z` bits literally, always 0 or 1)
- Bitwise: `~`, `&`, `|`, `^`
- Reduction: unary `&`, `|`, `^` reduce all bits of one operand to one bit (`^v` is the parity of `v`)
- Logical: `!`, `&&`, `||`
- Ternary operator: `select ? <then_expr> : <else_expr>`

## Bit manipulation

- Concatenation: `{sig, ..., sig}`, e.g. `{2'b11, 4'h0}` is `6'b110000`
- Replication: `{n{m}}` (repeats value m, n times), e.g. `{3{2'b10}}` is `6'b101010`

## Parameters

- Named constants with default values
- Format for parameterized modules:
  - `module <name> #(<parameter list>) (<port list>);`
  - Example: `#(parameter N = 8)`
- Override at instantiation: `counter #(.N(16)) c16 (...);`

## Modules and instantiation

- Modules are the building blocks of design hierarchy
- Ports define connections between module and environment
- Port direction: `input`, `output`, `inout`
- Module instantiation: `<type> <name> (<port connections>);` (the instance name is required)
- Connection styles, for a module `tri_buf` with ports `out`, `in`, `enable`:
  1. Positional: `tri_buf u1 (out, in, enable);`
  2. Named/explicit: `tri_buf u1 (.out(y), .in(a), .enable(en));`
  3. Implicit: `tri_buf u1 (.out, .in, .enable);` (when port and signal names match); `.*` does this for every port

## Procedural blocks

- **Always blocks**: Used for behavioral code, run repeatedly based on sensitivity list
- SystemVerilog variants:
  - `always_comb`: For combinational logic (auto sensitivity list)
  - `always_latch`: For latch-based logic (auto sensitivity list)
  - `always_ff`: For sequential/clocked logic (must specify sensitivity, e.g. `@(posedge clk)`)
- **Assignments**: blocking `=` in `always_comb`, nonblocking `<=` in `always_ff`. Nonblocking assignments evaluate every right-hand side before updating any left-hand side, so `a <= b; b <= a;` swaps two registers, as two flip-flops would; with `=`, the second statement reads the new `a`.
- **Initial blocks**: Run once at time zero, mainly in test benches. Quartus uses them as register and memory power-up values, but some synthesis tools ignore them, so they do not replace a reset.

## Latches vs. flip-flops

- Both store one bit:
  - A latch is level-sensitive: transparent (output follows input) while its enable is active, holding otherwise.
  - A flip-flop is edge-triggered: it samples its input only at a clock edge.
- Incomplete assignments can infer latches inadvertently

> [!warning] Accidental latch inference
> If any path through a combinational always block leaves an output unassigned, the synthesizer must hold its old value, and it does that by inferring a latch. Assign every output on every path, add a `default` to case statements, or set default values at the top of the block. Using `always_comb` instead of `always @(*)` helps because tools warn when a block declared combinational infers storage.

## Case statements

- Select among alternatives inside always blocks
- In combinational blocks, include a `default` case or assign defaults first
- Each case has an implied break; there is no fall-through as in C

## Finite State Machines (FSMs)

- A way to conceptualize computation over time using state transition diagrams
- Components:
  1. State register (sequential logic)
  2. Next state logic (combinational)
  3. Output logic (combinational)
- Implementation notes:
  - States need some bit encoding (binary, one-hot, Gray); declare them with `enum` for readability
  - Reset can be synchronous or asynchronous
  - State logic can be one combined block or two separate blocks

### Moore vs. Mealy FSMs

- **Moore**: Outputs depend only on current state
  - Output changes synchronously with state changes
- **Mealy**: Outputs depend on state and inputs
  - Input changes can cause immediate output changes, so it can respond a cycle earlier

### Example

A Moore machine with synchronous reset whose output `z` is 1 once input `w` has been 1 for two or more consecutive cycles:

```systemverilog
module detect11 (input  logic clk, reset, w,
                 output logic z);
  enum logic [1:0] {A, B, C} ps, ns;   // present and next state

  always_comb begin                    // next-state logic
    ns = A;                            // default: no latch
    case (ps)
      A: if (w) ns = B;
      B: if (w) ns = C;
      C: if (w) ns = C;
    endcase
  end

  assign z = (ps == C);                // Moore output

  always_ff @(posedge clk)             // state register
    if (reset) ps <= A;
    else       ps <= ns;
endmodule
```

With `w` held at 1 after reset, `z` becomes 1 after the second clock edge. The default `ns = A` covers every case where `w` is 0.

## Test benches

- Simulation-only modules, with no ports, that drive the device under test and check its outputs
- Control timing of signals using:
  - Delay: `#<time>`
  - Edge-sensitive: `@(<pos/neg>edge <signal>)`
  - Level-sensitive: `wait(<expression>)`
- Output test results using `$display` and related system tasks
- Format specifiers for output: `%h` (hex), `%d` (decimal), `%b` (binary), `%t` (time)

```systemverilog
module detect11_tb;
  logic clk, reset, w, z;
  detect11 dut (.*);

  initial clk = 0;
  always #5 clk = ~clk;                // 10-unit clock period

  initial begin
    // change inputs at falling edges, away from the rising edge
    reset = 1; w = 0; @(negedge clk);
    reset = 0; w = 1; @(negedge clk);
                      @(negedge clk);
    $display("t=%0t z=%b", $time, z);   // expect z=1
    $finish;
  end
endmodule
```

## Related

- [[hardware/digital-design/system-verilog|SystemVerilog]]
- [[hardware/digital-design/algorithmic-state-machines|Algorithmic State Machines]]
