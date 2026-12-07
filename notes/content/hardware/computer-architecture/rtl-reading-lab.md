---
title: Open-Source CPU RTL Reading Lab
category: Computer Architecture
tags:
  - rtl
  - risc-v
  - microarchitecture
  - cva6
  - boom
  - xiangshan
  - ibex
  - rocket
  - vexriscv
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: A repository map and annotated RTL walkthrough of six open-source RISC-V cores (Ibex, CVA6, Rocket, BOOM, XiangShan, VexRiscv), comparing how each implements the integer ALU, branch resolution and register renaming, with commit-pinned source excerpts.
sources:
  - title: lowRISC Ibex
    url: https://github.com/lowRISC/ibex
    type: repo
  - title: OpenHW Group CVA6
    url: https://github.com/openhwgroup/cva6
    type: repo
  - title: Chipsalliance Rocket Chip
    url: https://github.com/chipsalliance/rocket-chip
    type: repo
  - title: RISC-V BOOM
    url: https://github.com/riscv-boom/riscv-boom
    type: repo
  - title: OpenXiangShan
    url: https://github.com/OpenXiangShan/XiangShan
    type: repo
  - title: SpinalHDL VexRiscv
    url: https://github.com/SpinalHDL/VexRiscv
    type: repo
  - title: "BOOM documentation: The Rename Stage"
    url: https://github.com/riscv-boom/riscv-boom/blob/97bf5363/docs/sections/rename-stage.rst
    type: docs
  - title: "Latorre et al., CROB: Implementing a Large Instruction Window through Compression (2011)"
    url: https://doi.org/10.1007/978-3-642-19448-1_7
    type: paper
---

Register-transfer-level (RTL) source describes a processor as registers and the combinational logic between them. An ISA specification defines what each instruction must do, and the RTL records how one implementation does it; implementations of the same ISA differ in these choices.

The repository map and annotated excerpts cover six open-source RISC-V cores, pinned to commit SHAs, and three functions each core implements: integer ALU operations, branch resolution, and, in the out-of-order cores, register renaming. They serve as an entry point for reading the full sources.

## Repository map

| Core | Language | Style and pipeline |
|---|---|---|
| Ibex | SystemVerilog | In-order, 2-stage (optional 3rd): Fetch; Decode + Execute; optional Writeback |
| CVA6 (Ariane) | SystemVerilog | In-order, 6-stage, single-issue: PC gen, Fetch, Decode, Issue, Execute, Commit |
| Rocket | Chisel | In-order, 5-stage, single-issue: classic RISC 5-stage |
| BOOM (v3) | Chisel | Out-of-order, 1- to 5-wide (preset configs): Fetch, Decode, Rename, Dispatch, Issue, EX, WB, Commit |
| XiangShan | Chisel | Out-of-order, 8-wide rename (default config): same stage names as BOOM; 352-entry ROB |
| VexRiscv | SpinalHDL (Scala DSL) | In-order, plugin-composed pipeline: configurable stage count via plugins |

| Core | Repository and pinned commit |
|---|---|
| Ibex | [lowRISC/ibex](https://github.com/lowRISC/ibex) at `3250d994` |
| CVA6 (Ariane) | [openhwgroup/cva6](https://github.com/openhwgroup/cva6) at `e4184b66` |
| Rocket | [chipsalliance/rocket-chip](https://github.com/chipsalliance/rocket-chip) at `55bcad0f` |
| BOOM (v3) | [riscv-boom/riscv-boom](https://github.com/riscv-boom/riscv-boom) at `97bf5363` |
| XiangShan | [OpenXiangShan/XiangShan](https://github.com/OpenXiangShan/XiangShan) at `4ce2f88a` |
| VexRiscv | [SpinalHDL/VexRiscv](https://github.com/SpinalHDL/VexRiscv) at `68075606` |

Ibex is a 32-bit microcontroller-class core; Rocket is a 5-stage core with virtual memory that runs Linux. BOOM, the Berkeley Out-of-Order Machine, was built as an out-of-order sibling to Rocket and instantiates Rocket's ALU. XiangShan has the largest out-of-order window of the six: a 352-entry reorder buffer (ROB) by default, against 130 entries in BOOM's largest preset. VexRiscv's pipeline depth and stage composition are not fixed in the source; they are assembled at elaboration time from a list of plugins (`BranchPlugin`, `IntAluPlugin`, and so on), so its branch logic reads more like a builder pattern than fixed RTL.

## Same idea, different implementation

### Integer ALU

Each core implements `add`, `sub`, shifts and comparisons. The ALUs excerpted here, Ibex's and Rocket's (which BOOM reuses), implement subtraction and comparison by inverting an operand and adding, so one adder performs both.

Ibex (`rtl/ibex_alu.sv`, commit `3250d994`) prepares the adder operands explicitly and reuses the same 33-bit adder for `SLT`/`SLTU`:

```systemverilog
// prepare operand b
assign operand_b_neg = {operand_b_i,1'b0} ^ {33{1'b1}};
always_comb begin
  unique case (1'b1)
    multdiv_sel_i:     adder_in_b = multdiv_operand_b_i;
    adder_op_b_negate: adder_in_b = operand_b_neg;
    default:           adder_in_b = {operand_b_i, 1'b0};
  endcase
end
// actual adder
assign adder_result_ext_o = $unsigned(adder_in_a) + $unsigned(adder_in_b);
```

The extra low bit supplies the carry-in for two's-complement subtraction, $a - b = a + \bar{b} + 1$. Operand A (not shown) gets a 1 appended, and `operand_b_neg` appends a 1 to $\bar{b}$. For $a = 5$, $b = 3$, bit 0 of the sum is $1 + 1$, which carries 1 into bit 1, so bits 32:1 hold $5 + \bar{3} + 1 = 2$. For addition, B gets a 0 appended and no carry occurs. The module keeps bits 32:1 as `adder_result`.

Rocket's `ALU.scala` (commit `55bcad0f`, instantiated unmodified by BOOM) adds the carry-in explicitly as `+ isSub(io.fn)`, then derives `SLT` from the adder's sign bit and the two operand signs:

```scala
val in2_inv = Mux(isSub(io.fn), ~io.in2, io.in2)
val in1_xor_in2 = io.in1 ^ in2_inv
io.adder_out := io.in1 + in2_inv + isSub(io.fn)

val slt =
  Mux(io.in1(xLen-1) === io.in2(xLen-1), io.adder_out(xLen-1),
  Mux(cmpUnsigned(io.fn), io.in2(xLen-1), io.in1(xLen-1)))
```

When the operands have the same sign bit, $a - b$ cannot overflow, so the sign of the difference is the answer. When the sign bits differ, a signed compare returns the sign bit of $a$ (the negative operand is smaller) and an unsigned compare returns the top bit of $b$ (the operand with the top bit set is larger). With 32-bit $a = \texttt{0xFFFFFFFF}$ and $b = 1$, `slt` returns 1 (signed, $-1 < 1$) and `sltu` returns 0 ($2^{32}-1 > 1$). Ibex's `is_greater_equal` logic and VexRiscv's `SrcPlugin` implement the same rule.

The two ALUs differ in bit-manipulation support. Most of the roughly 1,400 lines of `ibex_alu.sv` implement optional bit-manipulation instructions selected by the `RV32B` parameter: CLZ/CTZ/CPOP through a parallel-prefix bit counter that its comments describe as Brent-Kung structured, carry-less multiply (also used for CRC-32), and a butterfly network for bit compress/decompress. With the default `RV32B = RV32BNone`, this logic is not generated. Rocket's `ALU.scala` folds a smaller Zbb subset (`FN_UNARY` for clz/ctz/cpop/orc.b/rev8 and sign/zero extension, `FN_MAX`/`FN_MIN`, `FN_ROL`/`FN_ROR`) into the same `MuxLookup` as the base operations, included only `if (coreParams.useZbb)`.

### Branch resolution

CVA6 predicts branch direction in its frontend branch history table (BHT) (`core/frontend/bht.sv`, commit `e4184b66`), a direct-mapped, untagged table of 2-bit saturating counters indexed by PC bits (1024 entries by default):

```systemverilog
if (saturation_counter == 2'b11) begin
  if (!bht_update_i.taken)
    bht_d[update_pc][update_row_index].saturation_counter = saturation_counter - 1;
end else if (saturation_counter == 2'b00) begin
  if (bht_update_i.taken)
    bht_d[update_pc][update_row_index].saturation_counter = saturation_counter + 1;
end else begin
  if (bht_update_i.taken)
    bht_d[update_pc][update_row_index].saturation_counter = saturation_counter + 1;
  else bht_d[update_pc][update_row_index].saturation_counter = saturation_counter - 1;
end
```

The prediction is the counter's high bit, and counters are reset to `2'b10` (weakly taken). From a strongly biased state, two consecutive mispredictions are required to change the prediction, so a single anomalous outcome leaves it unchanged. Because entries carry no tag, two branches whose PCs share the index bits share a counter. [[hardware/computer-architecture/pipelining-hazards-branch-prediction#Dynamic prediction with counters|Dynamic prediction with counters]] covers this predictor and its limits.

BOOM's `ALUUnit` (`functional-unit.scala`, commit `97bf5363`) evaluates the branch condition with its own comparators beside the Rocket ALU and checks the outcome against the prediction (cases elided):

```scala
val br_lt  = (~(rs1(xLen-1) ^ rs2(xLen-1)) & br_ltu |
              rs1(xLen-1) & ~rs2(xLen-1)).asBool

val pc_sel = MuxLookup(uop.ctrl.br_type, PC_PLUS4)(
               Seq(   BR_N   -> PC_PLUS4,
                      BR_EQ  -> Mux( br_eq,  PC_BRJMP, PC_PLUS4),
                      BR_LT  -> Mux( br_lt,  PC_BRJMP, PC_PLUS4),
                      // ... NE, GE, GEU, LTU, J, JR
                      ))

when (is_br || is_jalr) {
  when (pc_sel === PC_PLUS4) { mispredict := uop.taken }
  when (pc_sel === PC_BRJMP) { mispredict := !uop.taken }
}
```

`br_lt` is the same sign rule as Rocket's `slt`, built on an unsigned comparator `br_ltu`. `uop.taken` is the prediction stored with the instruction at fetch, and `pc_sel` is the outcome computed in execute. A mismatch asserts `brinfo.mispredict`, and the core kills every micro-op whose branch mask includes the mispredicted branch. [[systems/performance/microbenchmarks/branch|A C benchmark]] measures the resulting flush at about 11 cycles per miss on an x86 core.

VexRiscv's `BranchPlugin.scala` (commit `68075606`) implements the same structure, early prediction and late correction, as a plugin with three build methods (`buildWithoutPrediction`, `buildFetchPrediction`, `buildDecodePrediction`). `build` picks one at elaboration according to which prediction interface, if any, the instruction-fetch plugin requested, and the `earlyBranch` parameter places resolution in the execute stage or one stage later in memory. All three methods contain the same `funct3`-indexed mux, shown here from the no-prediction build:

```scala
insert(BRANCH_DO) := input(BRANCH_CTRL).mux(
  BranchCtrlEnum.INC  -> False,
  BranchCtrlEnum.JAL  -> True,
  BranchCtrlEnum.JALR -> True,
  BranchCtrlEnum.B    -> input(INSTRUCTION)(14 downto 12).mux(
    B"000"  -> eq  ,
    B"001"  -> !eq  ,
    B"101"  -> !less,
    B"111"  -> !less,
    default -> less
  )
)
```

The less-than branches, `blt` (100) and `bltu` (110), fall to `default`. One `less` signal serves both because `SrcPlugin` computes it with the signedness the decoder selected. In the decode-prediction build the same mux produces `BRANCH_COND_RESULT`, which is compared with the prediction.

BOOM and VexRiscv resolve branches with the same comparators and mux; the cores differ in where prediction is made and in which stage the outcome is checked.

### Register renaming

Ibex, CVA6, Rocket and VexRiscv are in-order and have no rename stage. BOOM and XiangShan are out-of-order and rename architectural registers to physical ones to remove false (WAW and WAR) dependencies before instructions enter the out-of-order window ([[hardware/computer-architecture/out-of-order-execution#Renaming removes the false ones|renaming]] covers the mechanism). Both keep a map table, a free list of unallocated physical registers, and a busy table of physical registers whose producers have not written back. They differ in how they recover the map after a misprediction:

- BOOM (`src/main/scala/v3/exu/rename/`) instantiates one `RenameStage` for integer and one for floating-point registers. Its physical register file holds both committed and speculative values, with no separate architectural register file. `RenameMapTable` saves a full copy of the map for every unresolved branch (`br_snapshots`, up to `maxBrCount` = 8 to 20 in the preset configurations), so recovery restores the map in one cycle. Within one rename group, a `scanLeft` over the slots lets each instruction see mappings written by older instructions in the same group.
- XiangShan (`src/main/scala/xiangshan/backend/rename/`, commit `4ce2f88a`) keeps separate rename tables for integer, floating-point, vector, `v0` and `vl` registers (`RenameTable.scala`), each with a speculative and an architectural copy. `Snapshot.scala` holds only four snapshots (`RenameSnapshotNum`), taken at jump instructions at least 32 ROB entries apart. On a misprediction the table is restored from the nearest older snapshot, or from the architectural copy, and the renames between that point and the branch are replayed from the rename buffer (a walk). This stores less state than one copy per branch, at the cost of a multi-cycle recovery.

`CompressUnit.scala` in the same directory decides which consecutive instructions in a rename group can share one ROB entry, a technique from Latorre et al.'s CROB paper that its header cites. In the default configuration general compression is disabled (`robCompressEn = false`), and it applies only to fused instruction pairs.

## How to read further

Clone each repository at the pinned commit rather than `HEAD`, or use GitHub's blob view with the commit SHA in the URL, since all six repositories are under active development and line numbers change between commits. The ALU or functional-unit file is a convenient starting point; module instantiations lead upward to the pipeline stage that contains it. The `FUConstants` object in BOOM's `functional-unit.scala` enumerates the functional unit types of the core as one-hot codes: ALU, jump, memory, integer multiply, integer divide, CSR, FPU, FP divide, int-to-FP and FP-to-int.

## Edge cases and limits

Commit SHAs pin exact source text, but the projects change frequently, and each excerpt reflects its file at the pinned commit, which may differ from the current version. CVA6's BHT file has an FPGA-target branch (`gen_fpga_bht`) that the excerpt omits in favor of the ASIC-target branch (`gen_asic_bht`); the FPGA path adapts the same update to synchronous block-RAM timing. A VexRiscv plugin read in isolation shows only part of the design, because the pipeline it extends is assembled from the plugin list of a given configuration.

## Sources

- [lowRISC Ibex](https://github.com/lowRISC/ibex), `rtl/ibex_alu.sv` at commit `3250d994`
- [OpenHW Group CVA6](https://github.com/openhwgroup/cva6), `core/frontend/bht.sv` at commit `e4184b66`
- [chipsalliance Rocket Chip](https://github.com/chipsalliance/rocket-chip), `src/main/scala/rocket/ALU.scala` at commit `55bcad0f`
- [riscv-boom/riscv-boom](https://github.com/riscv-boom/riscv-boom), `src/main/scala/v3/exu/execution-units/functional-unit.scala` and `src/main/scala/v3/exu/rename/` at commit `97bf5363`; [The Rename Stage](https://github.com/riscv-boom/riscv-boom/blob/97bf5363/docs/sections/rename-stage.rst) in the BOOM documentation
- [OpenXiangShan/XiangShan](https://github.com/OpenXiangShan/XiangShan), `src/main/scala/xiangshan/backend/rename/` and `src/main/scala/xiangshan/Parameters.scala` at commit `4ce2f88a`
- [SpinalHDL/VexRiscv](https://github.com/SpinalHDL/VexRiscv), `src/main/scala/vexriscv/plugin/BranchPlugin.scala` and `SrcPlugin.scala` at commit `68075606`
- F. Latorre, G. Magklis, J. González, P. Chaparro and A. González, "[CROB: Implementing a Large Instruction Window through Compression](https://doi.org/10.1007/978-3-642-19448-1_7)", *Transactions on HiPEAC III*, 2011

## Related notes

- [[hardware/computer-architecture/pipelining-hazards-branch-prediction|Pipelining, Hazards, and Branch Prediction]]
- [[hardware/computer-architecture/out-of-order-execution|Out-of-Order and Superscalar Execution]]
- [[hardware/computer-architecture/simd-vectors-gpus-accelerators|From SIMD to SIMT]]
- [[hardware/digital-design/algorithmic-state-machines|Algorithmic State Machines]]
- [[hardware/digital-design/system-verilog|SystemVerilog]]
- [[systems/performance/microbenchmarks/branch|Branch Prediction Benchmarks]]
- [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and Benchmarking in Computer Architecture]]
