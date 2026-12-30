loop: vpaddq (%rdi,%rax,8),%ymm0,%ymm0
      vpaddq 0x20(%rdi,%rax,8),%ymm1,%ymm1
      vpaddq 0x40(%rdi,%rax,8),%ymm2,%ymm2
      vpaddq 0x60(%rdi,%rax,8),%ymm3,%ymm3
      add    $0x10,%rax
      cmp    %rax,%rcx
      jne    loop
