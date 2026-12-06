---
title: Combinational Logic
aliases:
  - hardware-design/369/combinational-logic
  - hardware/digital-design/369/combinational-logic
category: Hardware Design
tags:
  - combinational logic
  - sequential logic
  - boolean algebra
  - logic gates
  - minimization
date: 2024-03-29
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The definition of combinational logic, sum-of-products and product-of-sums expressions read from truth tables, and the boolean identities and gate costs used in logic minimization, worked on the majority function.
sources:
  - title: UW CSE 369 lecture notes
    type: lecture
---

A combinational circuit is one whose outputs are a function of its present inputs alone. It contains no feedback paths and therefore holds no state.

Such a circuit can be specified by a truth table and built from a boolean expression read off it. Logic minimization replaces the expression with an equivalent one that has fewer gates, literals or levels; a smaller expression maps to fewer transistors and, usually, less delay.

## Combinational vs. sequential

Multiplexers, decoders and adders are combinational: the same inputs always produce the same outputs. Sequential logic adds feedback, so its output depends on the current input and on stored state. [[hardware/digital-design/sequential-logic|Sequential Logic]] treats that case.

## Representation

The same logic can be written as text, a circuit, a truth table, or an equation. A car's warning lights provide an example. The door is ajar if the driver door is open or the passenger door is open:

```plaintext
DoorAjar = DriverDoorOpen OR PassengerDoorOpen
```

The seat belt light is on if the driver's belt is unfastened, or if a passenger is present with their belt unfastened:

```plaintext
SeatBeltLight = (NOT DriverSeatBeltFastened) OR (NOT PassengerSeatBeltFastened AND PassengerPresent)
```

The gate network for the same expression is:

```mermaid
flowchart LR
    dsb["DriverSeatBeltFastened"] --> n1["NOT"]
    psb["PassengerSeatBeltFastened"] --> n2["NOT"]
    n2 --> a1["AND"]
    pp["PassengerPresent"] --> a1
    n1 --> o1["OR"]
    a1 --> o1
    o1 --> out["SeatBeltLight"]

    style dsb fill:#e3f2fd,stroke:#1565c0
    style psb fill:#e3f2fd,stroke:#1565c0
    style pp fill:#e3f2fd,stroke:#1565c0
    style out fill:#e8f5e9,stroke:#2e7d32
```

## Truth table to boolean expression

Below, $A'$ (or $\overline{A}$) is NOT $A$, $AB$ is AND, and $+$ is OR. A literal is a variable or its complement.

Sum of products (SOP): for each row where the output is 1, AND the inputs together, complementing any input that is 0 in that row. Each such product is a minterm. OR all of the minterms.

Product of sums (POS): for each row where the output is 0, OR the inputs together, complementing any input that is 1 in that row. Each such sum is a maxterm. AND all of the maxterms.

As an example, the 3-input majority function $M(A,B,C)$ is 1 when at least two inputs are 1, on rows $ABC = 011, 101, 110, 111$. Its canonical SOP is

$$
M = A'BC + AB'C + ABC' + ABC.
$$

This minimizes with the [[#Boolean identities|identities]] below: idempotence allows $ABC$ to be repeated three times, once to pair with each of the other minterms, and each pair combines because $X' + X = 1$:

$$
\begin{aligned}
M &= (A' + A)BC + (B' + B)AC \\
  &\quad + (C' + C)AB \\
  &= BC + AC + AB.
\end{aligned}
$$

The canonical form needs four 3-input ANDs, a 4-input OR and three inverters, with 12 literals in its products. The minimized form needs three 2-input ANDs and a 3-input OR, with 6 literals. The dual steps on the four maxterms give the minimal POS $M = (A+B)(A+C)(B+C)$. [[hardware/digital-design/karnaugh-maps|Karnaugh maps]] find such pairings graphically.

> [!tip]- Pick the form from the truth table
> Sum of products generates one term per 1 in the output column, and product of sums one term per 0. When the output is mostly 0s, SOP starts smaller; when it is mostly 1s, POS does. Both forms compute the same function, so the shorter one is the more convenient starting point. Their minimized forms can still differ in cost: $A + BC$ has 3 literals, while its minimal POS $(A+B)(A+C)$ has 4.

## Boolean identities

AND and OR are commutative and associative. Every identity has a dual, obtained by swapping AND with OR and 0 with 1.

| Name | OR form, AND form |
|------|------------------|
| Identity | `A+0 = A`<br>`A·1 = A` |
| Annihilation | `A+1 = 1`<br>`A·0 = 0` |
| Idempotent | `A+A = A`<br>`A·A = A` |
| Complement | `A+A' = 1`<br>`A·A' = 0` |
| Involution | `(A')' = A` |
| Distributive | `A+BC = (A+B)(A+C)`<br>`A(B+C) = AB+AC` |
| Absorption | `A+AB = A`<br>`A(A+B) = A` |
| Combining | `AB+AB' = A`<br>`(A+B)(A+B') = A` |

The OR-over-AND distributive law has no counterpart in ordinary arithmetic; it converts SOP to POS.

## Logic minimization

Minimization counts four quantities:

- Number of gates. Fewer gates means less area.
- Number of literals (gate inputs). Fewer literals means less wiring.
- Number of levels, the gates on the longest path from an input to an output. Fewer levels means a shorter critical path.
- Types of gates. Some gates cost fewer transistors than others.

CMOS transistor counts for 2-input gates, from lecture:

| Type | CMOS transistors required |
|------|---------------------------|
| NOT | 2 |
| AND | 6 |
| OR | 6 |
| NAND | 4 |
| NOR | 4 |
| XOR | 8 |
| XNOR | 8 |

A static CMOS gate uses one pMOS and one nMOS transistor per input, so NAND and NOR need 4, and AND and OR add an inverter for 6. XOR is $AB' + A'B$, four transistors in each network; the 8 assumes $A'$ and $B'$ are available, and generating them adds two inverters for 12.

NAND and NOR are universal gates. Every other gate type can be built from either one alone; an inverter, for example, is a NAND with both inputs tied together.

## DeMorgan's law

$$
\overline{A \cdot B} = \overline{A} + \overline{B}
$$

$$
\overline{A + B} = \overline{A} \cdot \overline{B}
$$

In a circuit, DeMorgan's law applies to an AND or OR gate by swapping the gate type and toggling the inversion on every terminal, inputs and output.

Applied to a two-level AND-OR circuit, the rule yields NAND-NAND: every gate becomes a NAND, and the inversions at the AND outputs cancel those at the OR inputs. The minimized majority function $AB + AC + BC$ costs $3 \times 6 + 8 = 26$ transistors as AND-OR (a 3-input OR is a 6-transistor NOR plus an inverter) and $3 \times 4 + 6 = 18$ as NAND-NAND.

## Related

- [[hardware/digital-design/karnaugh-maps|Karnaugh Maps]]
- [[hardware/digital-design/sequential-logic|Sequential Logic]]
- [[hardware/digital-design/system-verilog|SystemVerilog]]
