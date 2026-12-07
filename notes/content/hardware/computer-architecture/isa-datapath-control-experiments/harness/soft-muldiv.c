/* Multiply and divide helpers that the compiler calls when the target has no
   M extension (-march=rv32i): shift-and-add multiply and shift-subtract
   division, written for this harness (not libgcc's code). */
typedef unsigned int u32;
typedef unsigned long long u64;
u32 __mulsi3(u32 a, u32 b) { u32 r = 0; while (b) { if (b & 1) r += a; a <<= 1; b >>= 1; } return r; }
u64 __muldi3(u64 a, u64 b) { u64 r = 0; while (b) { if (b & 1) r += a; a <<= 1; b >>= 1; } return r; }
static u32 udivmod32(u32 n, u32 d, u32 *rem) {
  if (d == 0) { *rem = n; return 0xffffffffu; }
  u32 q = 0, bit = 1;
  while (d < n && !(d & 0x80000000u)) { d <<= 1; bit <<= 1; }
  while (bit) { if (n >= d) { n -= d; q |= bit; } d >>= 1; bit >>= 1; }
  *rem = n; return q;
}
static u64 udivmod64(u64 n, u64 d, u64 *rem) {
  if (d == 0) { *rem = n; return ~0ull; }
  u64 q = 0, bit = 1;
  while (d < n && !(d >> 63)) { d <<= 1; bit <<= 1; }
  while (bit) { if (n >= d) { n -= d; q |= bit; } d >>= 1; bit >>= 1; }
  *rem = n; return q;
}
u32 __udivsi3(u32 n, u32 d) { u32 r; return udivmod32(n, d, &r); }
u32 __umodsi3(u32 n, u32 d) { u32 r; udivmod32(n, d, &r); return r; }
int __divsi3(int n, int d) { u32 r; u32 q = udivmod32(n < 0 ? -(u32)n : n, d < 0 ? -(u32)d : d, &r); return (n < 0) != (d < 0) ? -(int)q : (int)q; }
int __modsi3(int n, int d) { u32 r; udivmod32(n < 0 ? -(u32)n : n, d < 0 ? -(u32)d : d, &r); return n < 0 ? -(int)r : (int)r; }
u64 __udivdi3(u64 n, u64 d) { u64 r; return udivmod64(n, d, &r); }
u64 __umoddi3(u64 n, u64 d) { u64 r; udivmod64(n, d, &r); return r; }
long long __divdi3(long long n, long long d) { u64 r; u64 q = udivmod64(n < 0 ? -(u64)n : n, d < 0 ? -(u64)d : d, &r); return (n < 0) != (d < 0) ? -(long long)q : (long long)q; }
long long __moddi3(long long n, long long d) { u64 r; udivmod64(n < 0 ? -(u64)n : n, d < 0 ? -(u64)d : d, &r); return n < 0 ? -(long long)r : (long long)r; }
