seq8:
  ldr   x9, [x20, x8]
  ldr   x10, [sp, #8]
  add   x9, x10, x9
  str   x9, [sp, #8]
  add   x8, x8, #64
  cmp   x8, x19
  b.lo  seq8

seq64:
  ldrb  w9, [x20, x8]
  ldr   x10, [sp, #8]
  add   x9, x10, x9
  str   x9, [sp, #8]
  add   x8, x8, #64
  cmp   x8, x19
  b.lo  seq64
