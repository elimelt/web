# 6,144 functions, one to a page: 24 MB of program code.
        .text
        .balign 4096
        .globl code
code:
        .set i, 0
        .rept 6144
        lea 1(%rdi), %rax
        xor $i, %rax
        ret
        .balign 4096, 0xcc
        .set i, i + 1
        .endr
        .section .note.GNU-stack,"",@progbits
