sum:  addi a2, zero, 0     # s = 0
      bge  zero, a1, done  # n <= 0?
      slli a1, a1, 2       # 4 * n
      add  a1, a0, a1      # end of p
loop: lw   a3, 0(a0)       # p[i]
      addi a0, a0, 4       # next p[i]
      add  a2, a3, a2      # s += p[i]
      bne  a0, a1, loop    # until end
done: addi a0, a2, 0       # result: s
      jalr zero, 0(ra)     # return
