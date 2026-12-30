; a thousand times out, then hlt
bits 16
org 0x1000
  mov bp, 1000
  mov dx, 0x3f8
  mov cl, 0
again:
  xor eax, eax
  out dx, al
  dec bp
  jnz again
  hlt
