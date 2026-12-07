# Reset entry: set the stack pointer, call main, stop at ebreak with the
# return value in a0.
  .section .text.start
  .globl _start
_start:
  la sp, __stack_top
  call main
  ebreak
