// The table lookup from C. clang -O2 --target=bpf -DWAY=n -c lookup.c
#include <linux/bpf.h>

#define hide(x) asm volatile("" : "+r"(x)) // the compiler forgets what it knows of x

__attribute__((section("xdp"))) int lookup(struct xdp_md *ctx) {
  unsigned char *data = (void *)(long)ctx->data, *end = (void *)(long)ctx->data_end;
  volatile unsigned char table[16];
  if (data + 1 > end) return 1;
  *(volatile __u64 *)table = 0;
  *(volatile __u64 *)(table + 8) = 0;
  __u64 i = *data;
#if WAY == 1
  i = i % 10;
#elif WAY == 2
  i = i % 10 & 15;
#elif WAY == 3
  i = i % 10;
  hide(i);
  i &= 15;
#elif WAY == 4
  i = i % 16;
#endif
  return table[i];
}
