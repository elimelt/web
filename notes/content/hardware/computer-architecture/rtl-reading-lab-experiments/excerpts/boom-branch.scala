// Copyright (c) The Regents of the University of California. See LICENSE and LICENSE.SiFive
// BSD-3-Clause
// riscv-boom/riscv-boom at 97bf5363d814c460d4e8a3925bb5c08b9e0275e9
// src/main/scala/v3/exu/execution-units/functional-unit.scala, lines 327-327, 342-347

val alu = Module(new freechips.rocketchip.rocket.ALU())
// [14 lines left out]
val rs1 = io.req.bits.rs1_data
val rs2 = io.req.bits.rs2_data
val br_eq  = (rs1 === rs2)
val br_ltu = (rs1.asUInt < rs2.asUInt)
val br_lt  = (~(rs1(xLen-1) ^ rs2(xLen-1)) & br_ltu |
      rs1(xLen-1) & ~rs2(xLen-1)).asBool
