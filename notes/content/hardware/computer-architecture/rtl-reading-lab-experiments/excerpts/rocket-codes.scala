// See LICENSE.SiFive and LICENSE.Berkeley for license details
// Apache-2.0 and BSD-3-Clause
// chipsalliance/rocket-chip at 55bcad0f59436de98ea510334121de8546b9e9d7
// src/main/scala/rocket/ALU.scala, lines 15-15, 17-17, 25-27, 36-36, 58-58

def FN_ADD  = 0.U
// [1 line left out]
def FN_SEQ  = 2.U
// [7 lines left out]
def FN_SUB  = 10.U
def FN_SRA  = 11.U
def FN_SLT  = 12.U
// [8 lines left out]
def FN_ANDN = 24.U
// [21 lines left out]
def isSub(cmd: UInt) = cmd(3)
