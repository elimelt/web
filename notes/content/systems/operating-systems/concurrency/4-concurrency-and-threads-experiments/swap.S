# void swap(void ***save, void **load)
# Leaves one stack and returns on another. Same order of pushes as
# __switch_to_asm in Linux, arch/x86/entry/entry_64.S.
.text
.globl swap
.type swap, @function
swap:
  push %rbp
  push %rbx
  push %r12
  push %r13
  push %r14
  push %r15
  mov %rsp, (%rdi)
  mov %rsi, %rsp
  pop %r15
  pop %r14
  pop %r13
  pop %r12
  pop %rbx
  pop %rbp
  ret
.size swap, .-swap
.section .note.GNU-stack,"",@progbits
