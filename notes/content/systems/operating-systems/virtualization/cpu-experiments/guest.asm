; nasm -f bin -o guest.bin guest.asm
bits 16
org 0x1000
  mov cx, 1000
sum:
  add ax, cx
  loop sum
  cli
  sti
  xor eax, eax
  cpuid
  mov dx, 0x3f8
  mov cx, 3
print:
  mov al, bl
  out dx, al
  shr ebx, 8
  loop print
  hlt
