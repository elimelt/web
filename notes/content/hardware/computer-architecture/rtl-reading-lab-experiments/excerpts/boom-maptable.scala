// Copyright (c) The Regents of the University of California. See LICENSE and LICENSE.SiFive
// BSD-3-Clause
// riscv-boom/riscv-boom at 97bf5363d814c460d4e8a3925bb5c08b9e0275e9
// src/main/scala/v3/exu/rename/rename-maptable.scala, lines 70-71, 97-109

val map_table =
  RegInit(VecInit(Seq.fill(numLregs){0.U(pregSz.W)}))
val br_snapshots =
  Reg(Vec(maxBrCount, Vec(numLregs, UInt(pregSz.W))))
// [25 lines left out]
for (i <- 0 until plWidth) {
  when (io.ren_br_tags(i).valid) {
    br_snapshots(io.ren_br_tags(i).bits) := remap_table(i+1)
  }
}

when (io.brupdate.b2.mispredict) {
  // Restore the map table to a branch snapshot.
  map_table := br_snapshots(io.brupdate.b2.uop.br_tag)
} .otherwise {
  // Update mappings.
  map_table := remap_table(plWidth)
}
