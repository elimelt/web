// clang -O2 --target=bpf -DN=10000000 -c sum.c
#include <linux/bpf.h>
#define SEC(name) __attribute__((section(name)))

unsigned char bytes[4096];
__u64 total;
__u64 zero; // never written, but the verifier can't know that

SEC("xdp/a") int sum_from_0(struct xdp_md *ctx) {
  __u64 sum = 0;
  for (__u64 i = 0; i < N; i++)
    sum += bytes[i & 4095];
  total = sum;
  return XDP_PASS;
}

SEC("xdp/b") int sum_from_zero(struct xdp_md *ctx) {
  __u64 sum = zero;
  for (__u64 i = 0; i < N; i++)
    sum += bytes[i & 4095];
  total = sum;
  return XDP_PASS;
}
