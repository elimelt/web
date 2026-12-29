// Copyright (c) 2016 Spinal HDL contributors
// MIT
// SpinalHDL/VexRiscv at 68075606
// src/main/scala/vexriscv/plugin/SrcPlugin.scala, lines 45-45, 50-52, 58-58, 63-63, 68-69, 81-81

if(separatedAddSub) {
    // [4 lines left out]
    val add = (U(input(SRC1)) + U(input(SRC2)))
      .asBits.addAttribute("keep")
    val sub = (U(input(SRC1)) - U(input(SRC2)))
      .asBits.addAttribute("keep")
    when(input(SRC_ADD_ZERO)){ add := input(SRC1) }
    // [5 lines left out]
    insert(SRC_ADD_SUB) :=
      input(SRC_USE_SUB_LESS) ? sub | add
    // [4 lines left out]
}else{
    // [4 lines left out]
    val addSub =
      (input(SRC1).asSInt +
       Mux(input(SRC_USE_SUB_LESS),
         ~input(SRC2), input(SRC2)).asSInt +
       Mux(input(SRC_USE_SUB_LESS),
         S(1, 32 bits), S(0, 32 bits))).asBits
    when(input(SRC2_FORCE_ZERO)){ addSub := input(SRC1) }
    // [11 lines left out]
}
