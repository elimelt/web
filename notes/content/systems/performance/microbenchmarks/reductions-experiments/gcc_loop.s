loop: vpaddq (%rax),%ymm0,%ymm0
      add    $0x20,%rax
      cmp    %rdx,%rax
      jne    loop
