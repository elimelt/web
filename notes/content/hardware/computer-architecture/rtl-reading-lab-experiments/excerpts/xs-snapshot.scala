// Copyright (c) 2020-2021 Institute of Computing Technology, Chinese Academy of Sciences; Peng Cheng Laboratory
// Mulan PSL v2
// OpenXiangShan/XiangShan at 4ce2f88a
// src/main/scala/xiangshan/backend/rename/Rename.scala, lines 783-783

io.out.zip(io.in).foreach{ case (out, in) =>
  out.bits.snapshot := allowSnpt &&
    FuType.isJump(in.bits.fuType) && in.fire }
