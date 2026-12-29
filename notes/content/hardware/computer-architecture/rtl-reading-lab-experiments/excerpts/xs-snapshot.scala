// Copyright (c) 2020-2021 Institute of Computing Technology, Chinese Academy of Sciences; Peng Cheng Laboratory
// Mulan PSL v2
// OpenXiangShan/XiangShan at 4ce2f88a
// src/main/scala/xiangshan/backend/rename/Rename.scala, lines 779-779, 781-783

val sameSnptDistance = (RobCommitWidth * 4).U
// [1 line left out]
val notInSameSnpt =
  GatedValidRegNext(
    distanceBetween(robIdxHeadNext, io.snptLastEnq.bits)
    >= sameSnptDistance
    || !io.snptLastEnq.valid)
val allowSnpt =
  if (EnableRenameSnapshot)
    notInSameSnpt && !lastCycleCreateSnpt &&
    io.in.head.bits.firstUop else false.B
io.out.zip(io.in).foreach{ case (out, in) =>
  out.bits.snapshot := allowSnpt &&
    FuType.isJump(in.bits.fuType) && in.fire }
