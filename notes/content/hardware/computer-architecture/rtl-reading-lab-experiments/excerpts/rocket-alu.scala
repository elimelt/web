// See LICENSE.SiFive and LICENSE.Berkeley for license details
// Apache-2.0 and BSD-3-Clause
// chipsalliance/rocket-chip at 55bcad0f59436de98ea510334121de8546b9e9d7
// src/main/scala/rocket/ALU.scala, lines 86-96

// ADD, SUB
val in2_inv = Mux(isSub(io.fn), ~io.in2, io.in2)
val in1_xor_in2 = io.in1 ^ in2_inv
val in1_and_in2 = io.in1 & in2_inv
io.adder_out := io.in1 + in2_inv + isSub(io.fn)

// SLT, SLTU
val slt =
  Mux(io.in1(xLen-1) === io.in2(xLen-1), io.adder_out(xLen-1),
  Mux(cmpUnsigned(io.fn), io.in2(xLen-1), io.in1(xLen-1)))
io.cmp_out := cmpInverted(io.fn) ^
  Mux(cmpEq(io.fn), in1_xor_in2 === 0.U, slt)
