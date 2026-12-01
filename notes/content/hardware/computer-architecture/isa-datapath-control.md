---
title: Instruction Sets, Datapaths, and Control
category: Computer Architecture
tags:
  - isa
  - risc-v
  - datapath
  - control
  - register-file
  - alu
  - rtl
  - systemverilog
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: RV32I encoding, a single-cycle datapath and its multicycle controller, and the implementation of decode, register files, and ALU control in two open cores (CVA6, Rocket).
sources:
  - title: The RISC-V Instruction Set Manual, Volume I - Unprivileged ISA
    url: https://riscv.github.io/riscv-isa-manual/snapshot/spec/
    type: docs
  - title: CVA6 (openhwgroup/cva6), commit e4184b6
    url: https://github.com/openhwgroup/cva6/tree/e4184b665b7c777224688e8973167c8c5842762a
    type: source
  - title: Rocket Chip (chipsalliance/rocket-chip), commit 55bcad0
    url: https://github.com/chipsalliance/rocket-chip/tree/55bcad0f59436de98ea510334121de8546b9e9d7
    type: source
---

An **instruction set architecture** (ISA) specifies the instructions, their encodings, the
architectural registers, and the memory model that a processor implements. A microarchitecture
implements the ISA with a datapath, which moves and transforms data, and a control unit, which
configures the datapath for each instruction.

RV32I serves as the concrete ISA because its [specification](https://riscv.github.io/riscv-isa-manual/snapshot/spec/)
is small enough to decode by hand, and because two open cores implement it in different styles: [CVA6](https://github.com/openhwgroup/cva6)
as a six-stage in-order pipeline written by hand in SystemVerilog, [Rocket](https://github.com/chipsalliance/rocket-chip)
as a five-stage in-order core generated from Chisel. Both provide RTL for the abstract division between datapath and
control. This Computer Architecture I material precedes
[[hardware/computer-architecture/pipelining-hazards-branch-prediction|pipelining]] and
[[hardware/computer-architecture/out-of-order-execution|out-of-order execution]] in
[[hardware/computer-architecture/index|the computer architecture map]].

## Core idea

A processor repeatedly performs fetch, decode, execute, memory access, and writeback. The
**datapath** consists of the register file, ALU, memories, and multiplexers, the components that move
and transform data. The **control** is a function from the current instruction (and, in a multicycle
or pipelined design, the current stage) to the multiplexer-select and enable signals that configure
the datapath for that instruction.

## RV32I encoding

RV32I instructions are 32 bits and aligned on a four-byte boundary. The specification defines four
core formats (R, I, S, U) and two variants (B, J) that differ from S and U only in how the immediate
is encoded. `opcode` (bits 6:0) is in the same place in every format, so decode can begin before the
other fields are interpreted. In the layout below, as in the specification, `imm[x]` names bit x of
the immediate value, not a bit position in the instruction:

```text
bit:     31          25 24  20 19  15 14  12 11          7 6      0
R-type:  funct7         rs2    rs1    funct3 rd            opcode
I-type:  imm[11:0]             rs1    funct3 rd            opcode
S-type:  imm[11:5]      rs2    rs1    funct3 imm[4:0]      opcode
B-type:  imm[12|10:5]   rs2    rs1    funct3 imm[4:1|11]   opcode
U-type:  imm[31:12]                          rd            opcode
J-type:  imm[20|10:1|11|19:12]               rd            opcode
```

`rs1`, `rs2`, and `rd` sit in the same bit positions in every format that uses them, so the register
file read ports can be addressed before decode has resolved the instruction. The cost appears in the
S format, whose immediate is split between bits 31:25 and the bits where other formats keep `rd`. The
sign bit of every immediate is instruction bit 31, so sign extension runs in parallel with decoding
rather than after it.

B and J immediates encode offsets in multiples of 2 bytes. Instead of shifting an S- or U-style
immediate left by one in hardware, the encoding keeps the sign bit and `imm[10:1]` in the instruction
bits where the S and I formats put them and moves the displaced bit elsewhere: `imm[11]` of a branch
sits in instruction bit 7, where S keeps `imm[0]`. Per the specification, this rotation
reduces instruction-bit fanout and immediate-multiplexer cost by about a factor of 2 ([ISA manual, "Immediate Encoding Variants"](https://riscv.github.io/riscv-isa-manual/snapshot/spec/)).
In Rocket's `ImmGen`, immediate bits 10:5 come from instruction bits 30:25 in every format that has them.

For example, `add x5, x6, x7` is R-type with `opcode=0110011`, `funct3=000`,
`funct7=0000000`, `rd=00101`, `rs1=00110`, `rs2=00111`, giving `0000000 00111 00110 000 00101 0110011`
= `0x007302B3`. `addi x5, x6, -1` is I-type with `imm=111111111111` (-1 in 12-bit two's complement)
and `opcode=0010011`, giving `0xFFF30293`. `beq x5, x6, -8` encodes the 13-bit offset `1111111111000`
as `imm[12|10:5]=1111111` in bits 31:25 and `imm[4:1|11]=11001` in bits 11:7, giving `0xFE628CE3`.
All three agree with `llvm-mc -triple=riscv32 -show-encoding`.

CVA6's `sign_extend` block builds every immediate variant from `instruction_i[31]` unconditionally,
beside the main decoder block, then selects one with `imm_select`, which the decoder sets from
`opcode`:

```systemverilog
imm_i_type = {{CVA6Cfg.XLEN - 12{instruction_i[31]}}, instruction_i[31:20]};
imm_s_type = {{CVA6Cfg.XLEN - 12{instruction_i[31]}}, instruction_i[31:25], instruction_i[11:7]};
imm_sb_type = {{CVA6Cfg.XLEN - 13{instruction_i[31]}}, instruction_i[31], instruction_i[7],
               instruction_i[30:25], instruction_i[11:8], 1'b0};
```

(from [CVA6 `core/decoder.sv`](https://github.com/openhwgroup/cva6/blob/e4184b665b7c777224688e8973167c8c5842762a/core/decoder.sv), commit `e4184b6`, reformatted)

## Single-cycle datapath

A single-cycle RV32I core executes one instruction per clock. A load passes through instruction
memory, register file read, ALU, data memory, and register file write in that one cycle, so the
clock period is bounded by the *slowest* instruction (loads), even though register-register ALU
operations require less time.

```text
PC -> IMEM -> {rs1,rs2,imm} -> RegFile read -> ALU -> DMEM (loads/stores) -> RegFile write -> PC+4 or branch target
```

Control is a combinational function of `opcode`/`funct3`/`funct7`. It drives `ALUSrc` (register vs.
immediate), `ALUOp` (which ALU operation), `MemRead`/`MemWrite`, `RegWrite`, `MemToReg` (ALU result,
loaded value, or `PC+4` for jumps), and `PCSrc` (`PC+4`, `PC+imm` for taken branches and `JAL`, or the
ALU result for `JALR`). Because the whole instruction finishes in one cycle, there is no hazard
logic: the next instruction always sees a fully updated register file and PC.

```mermaid
flowchart TD
    PC[PC] --> IMEM[Instruction memory]
    PC --> ADD4[PC + 4]
    PC --> BADD[PC + imm]
    IMEM --> DEC[Decode: opcode / funct3 / funct7]
    DEC --> RF[Register file read: rs1, rs2]
    DEC --> IMM[Immediate generate + sign-extend]
    DEC -->|opcode/funct| CTRL[Control logic]
    IMM --> BADD
    RF --> ALU[ALU]
    IMM --> ALU
    CTRL -->|ALUSrc, ALUOp| ALU
    ALU -->|branch condition| CTRL
    ALU -->|address| DMEM[Data memory]
    RF -->|store data| DMEM
    CTRL -->|MemRead, MemWrite| DMEM
    ALU --> WBMUX{MemToReg mux}
    DMEM --> WBMUX
    ADD4 --> WBMUX
    WBMUX --> RF
    CTRL -->|RegWrite| RF
    ADD4 --> PCMUX{PCSrc mux}
    BADD --> PCMUX
    ALU -->|JALR target| PCMUX
    CTRL -->|PCSrc| PCMUX
    PCMUX --> PC
```

CVA6's integer register file is the flip-flop structure that the model assumes, parameterized over
read ports and commit (write) ports:

```systemverilog
for (genvar i = 0; i < NR_READ_PORTS; i++) begin
  assign rdata_o[i] = mem[raddr_i[i]];
end
```

(from [CVA6 `core/ariane_regfile_ff.sv`](https://github.com/openhwgroup/cva6/blob/e4184b665b7c777224688e8973167c8c5842762a/core/ariane_regfile_ff.sv), commit `e4184b6`)

Reads are combinational (a mux on the address, not a clocked read), and writes are synchronous and
gated per commit port by a write-enable decoder. The decoder enables `x0` like any other register;
with the parameter `ZERO_REG_ZERO` set, as it is for the integer file, the same clocked block then
assigns `mem[0] <= '0`, which overrides any write to `x0` in that cycle.

## Multicycle controller

Splitting fetch, decode, execute, memory access, and writeback into separate cycles turns the single
combinational controller into a finite state machine. Values that must survive from one cycle to the
next (the fetched instruction, the register operands, the ALU result, the loaded word) are held in
non-architectural registers between the units. In a Moore-style controller each state fixes the
control signals for its cycle, and the opcode only selects the next state after decode. In a typical
textbook design, branches take 3 cycles (IF, ID, EX), ALU operations and stores take 4, and loads
take 5 (IF, ID, EX, MEM, WB).

CPI rises above 1, but the clock period falls to the *longest single stage* instead of the longest
whole instruction, and one ALU and one memory serve every stage. A pipeline forgoes this reuse,
since all five stages are active at once and each needs its own resources.

## ALU control and register-register instructions

`funct3` and `funct7` together select the ALU operation. Instruction bit 30 (`funct7[5]`) separates
`SUB` from `ADD` and `SRA` from `SRL` in R-type, and `SRAI` from `SRLI` in the I-type shift encoding.
`ADDI` has no subtract counterpart, and its bit 30 is part of the immediate, so the ALU decoder must
check `opcode` before it interprets bit 30.

Rocket's `IDecode` replaces a case statement on raw `funct3`/`funct7` with a truth table: one row
per instruction, keyed by a bit pattern over `opcode`, `funct3` and `funct7`, mapping to a
fixed-width control-signal vector (legal, uses rs1/rs2, ALU operand selects, ALU function, memory
command, writes rd, ...):

```scala
ADD->  List(Y,N,N,N,N,N,Y,Y,A2_RS2,A1_RS1,IMM_X,DW_XPR,FN_ADD, N,M_X, N,N,N,N,N,N,Y,CSR.N,N,N,N,N),
SUB->  List(Y,N,N,N,N,N,Y,Y,A2_RS2,A1_RS1,IMM_X,DW_XPR,FN_SUB, N,M_X, N,N,N,N,N,N,Y,CSR.N,N,N,N,N),
SLL->  List(Y,N,N,N,N,N,Y,Y,A2_RS2,A1_RS1,IMM_X,DW_XPR,FN_SL,  N,M_X, N,N,N,N,N,N,Y,CSR.N,N,N,N,N),
```

(from [Rocket Chip `src/main/scala/rocket/IDecode.scala`](https://github.com/chipsalliance/rocket-chip/blob/55bcad0f59436de98ea510334121de8546b9e9d7/src/main/scala/rocket/IDecode.scala), commit `55bcad0`)

At elaboration time, `DecodeLogic` minimizes the table with the Quine-McCluskey algorithm, treating
`X` entries as don't-cares, and emits the resulting logic. Every control signal for every
instruction is enumerated in advance; the table is less readable than a case statement, but it is
exhaustive and mechanically checkable.

CVA6's ALU folds the base RV32I operations into a wider operation set (RV64 and the Zba/Zbb
bit-manipulation extensions among them) behind a `case` on a decoded `operation` enum instead of raw
`funct3`/`funct7` bits. The decoder performs that translation once, upstream:

```systemverilog
unique case (fu_data_i.operation)
  ANDL, ANDN: result_o = operand_a & operand_b_neg[CVA6Cfg.XLEN:1];
  ADD, SUB, ADDUW, SH1ADD, SH2ADD, SH3ADD: result_o = adder_result;
  SLTS, SLTU: result_o = {{CVA6Cfg.XLEN - 1{1'b0}}, less};
```

(from [CVA6 `core/alu.sv`](https://github.com/openhwgroup/cva6/blob/e4184b665b7c777224688e8973167c8c5842762a/core/alu.sv), commit `e4184b6`)

Each functional unit (ALU, branch unit, load/store unit) then switches on that internal opcode
instead of re-deriving meaning from `funct3`/`funct7`.

## Memory operations, control flow, and traps

Loads use the I-type format and stores the S-type format, with a 12-bit signed byte offset added to
`rs1`. `LB`/`LH`/`LW` and the unsigned `LBU`/`LHU` set the access width and whether the loaded
value is sign- or zero-extended into `rd`. Branches (B-type: `BEQ`, `BNE`, `BLT`, `BLTU`, `BGE`,
`BGEU`) compare `rs1` with `rs2` and, if taken, add the sign-extended offset to the PC, giving a
range of ±4 KiB; otherwise they fall through to `PC+4`. `JAL` (J-type, ±1 MiB) and `JALR` (I-type, target `rs1 + imm` with bit 0 cleared) are
unconditional; both write `PC+4` into `rd` (by convention `x1`, the return address register) before
jumping, which is how call and return are built without dedicated instructions. The U-type
instructions supply upper bits: `LUI` places `imm[31:12]` in `rd` with the low 12 bits zero, and
`AUIPC` adds that value to the PC, so `AUIPC` followed by `JALR` reaches any 32-bit PC-relative target.

A trap (an exception or interrupt) into machine mode records the PC in `mepc` and the cause in
`mcause` and jumps to the handler address in `mtvec`; `MRET` restores the PC and the previous
privilege mode (`SRET` for traps delegated to S-mode). In a single-cycle or multicycle design this
is one more input to the PC mux. In a pipelined or out-of-order design, later
instructions are already in flight when the trap is detected, which makes it a
[[hardware/computer-architecture/out-of-order-execution#Precise exceptions and recovery as architectural obligations|precise-exception]] problem.

## CPI, clock period, and the single-cycle vs. multicycle vs. pipelined tradeoff

| Design | CPI | Clock period bound | Hardware reuse |
|---|---|---|---|
| Single-cycle | 1 | Slowest instruction (load) | None; each unit used once per instruction |
| Multicycle | 3 to 5 per instruction, averaged over the mix | Slowest single stage | Full; one ALU, one memory |
| Pipelined | Approaches 1 (plus hazard stalls) | Slowest stage plus pipeline-register overhead | None; each stage has its own units |

Time per instruction is CPI times the clock period. Take stage delays of 200 ps for instruction
fetch, ALU, and data access and 100 ps for register read and write (the figures Patterson and
Hennessy use in their pipelining example), and an assumed mix of 25% loads, 10% stores, 15% branches
and 50% ALU instructions:

- Single-cycle: the load sets the period at 200 + 100 + 200 + 200 + 100 = 800 ps, so every
  instruction takes 800 ps.
- Multicycle: the period is 200 ps, and CPI = 0.25·5 + 0.10·4 + 0.15·3 + 0.50·4 = 4.1, so the
  average instruction takes 820 ps. Each 100 ps register step occupies a full cycle, and the
  overhead of the extra state registers, ignored here, would widen the gap.
- Pipelined: the period is again about 200 ps and CPI is near 1, so about 200 ps per instruction,
  four times faster than single-cycle.

Multicycle outperforms single-cycle only when CPI times its clock period is below the single-cycle
period, which requires nearly equal stage delays and a mix dominated by short instructions; its main
advantage is hardware reuse. Pipelining keeps the short period and overlaps instructions, which
brings CPI back toward 1 but introduces hazards.

## Edge cases or limits

RV32I alone has no multiply, divide, or floating point; those are separate extensions (M, F/D) that
plug into the same register-file and decode structure but add functional units; dividers are
usually iterative, so cores stall dependent instructions until the result is ready. Because `x0` is
hardwired to zero, the register file must special-case register 0: Rocket's `RegFile.write` skips
address 0 and its decode stage treats a read of `x0` as a bypass of the constant 0, while CVA6
overrides `mem[0]` as described above. Misaligned loads and stores have behavior defined by the
execution environment: some implementations handle them in hardware, others trap and emulate them
in software. A taken branch or jump to a target that is not four-byte aligned (without the
compressed extension) raises an instruction-address-misaligned exception on the branch or jump.

## Sources

- [The RISC-V Instruction Set Manual, Volume I](https://riscv.github.io/riscv-isa-manual/snapshot/spec/)
- [CVA6 source, commit e4184b6](https://github.com/openhwgroup/cva6/tree/e4184b665b7c777224688e8973167c8c5842762a)
- [Rocket Chip source, commit 55bcad0](https://github.com/chipsalliance/rocket-chip/tree/55bcad0f59436de98ea510334121de8546b9e9d7)

## Related notes

- [[hardware/computer-architecture/index|A working map of computer architecture]]
- [[hardware/computer-architecture/pipelining-hazards-branch-prediction|Pipelining, hazards, and branch prediction]]
- [[hardware/computer-architecture/out-of-order-execution|Out-of-order and superscalar execution]]
- [[hardware/digital-design/369/system-verilog|SystemVerilog]]
- [[hardware/digital-design/371/algorithmic-state-machines|Algorithmic state machines]]
