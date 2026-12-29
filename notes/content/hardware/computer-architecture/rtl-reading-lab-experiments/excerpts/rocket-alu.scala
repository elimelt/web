// See LICENSE.SiFive and LICENSE.Berkeley for license details
// Apache-2.0 and BSD-3-Clause
// chipsalliance/rocket-chip at 55bcad0f59436de98ea510334121de8546b9e9d7
// src/main/scala/rocket/ALU.scala, lines 87-90, 109-109

val in2_inv = Mux(isSub(io.fn), ~io.in2, io.in2)
val in1_xor_in2 = io.in1 ^ in2_inv
val in1_and_in2 = io.in1 & in2_inv
io.adder_out := io.in1 + in2_inv + isSub(io.fn)
// [18 lines left out]
val shout_r =
  (Cat(isSub(io.fn) & shin(xLen-1), shin)
    .asSInt >> shamt)(xLen-1,0)
