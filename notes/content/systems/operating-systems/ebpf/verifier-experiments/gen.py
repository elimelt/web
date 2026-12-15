"""Generate verifier-cost test programs. Each is compiled separately with -D values."""
import sys
LOOP = r'''
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
char LICENSE[] SEC("license") = "GPL";
__u64 out[4];
extern int bpf_iter_num_new(struct bpf_iter_num *it, int start, int end) __ksym;
extern int *bpf_iter_num_next(struct bpf_iter_num *it) __ksym;
extern void bpf_iter_num_destroy(struct bpf_iter_num *it) __ksym;
static long cb(__u64 i, void *c) { *(__u64 *)c += i ^ out[1]; return 0; }

SEC("xdp") int plain_loop(struct xdp_md *ctx) {
  __u64 s = 0; __u32 k = ctx->ingress_ifindex;
#pragma clang loop unroll(disable)
  for (__u32 i = 0; i < N; i++) s += i ^ k;
  out[0] = s; return XDP_PASS;
}
SEC("xdp") int helper_loop(struct xdp_md *ctx) {
  __u64 s = 0; bpf_loop(N, cb, &s, 0); out[0] = s; return XDP_PASS;
}
SEC("xdp") int iter_loop(struct xdp_md *ctx) {
  __u64 s = 0; __u32 k = ctx->ingress_ifindex; struct bpf_iter_num it; int *v;
  bpf_iter_num_new(&it, 0, N);
  while ((v = bpf_iter_num_next(&it))) s += *v ^ k;
  bpf_iter_num_destroy(&it);
  out[0] = s; return XDP_PASS;
}
'''
def paths(k):
    # k data-dependent branches, each adding a distinct power of two to r3.
    body = []
    for i in range(k):
        body.append(f'"r4 = *(u8 *)(%[p] + {i});"')
        body.append(f'"if r4 > 127 goto +1;"')
        body.append(f'"r3 += {1<<i};"')
    asm = "\n    ".join(body)
    return r'''
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
char LICENSE[] SEC("license") = "GPL";
__u8 arr[1 << KK];
__u64 sink;
SEC("xdp") int paths_precise(struct xdp_md *ctx) {
  void *d = (void *)(long)ctx->data, *e = (void *)(long)ctx->data_end;
  if (d + KK > e) return XDP_DROP;
  void *a = arr;
  asm volatile("r3 = 0;"
    ASM
    "%[a] += r3;"
    "r4 = 1;"
    "*(u8 *)(%[a] + 0) = r4;"
    : [a]"+r"(a) : [p]"r"(d) : "r3", "r4", "memory");
  return XDP_PASS;
}
SEC("xdp") int paths_imprecise(struct xdp_md *ctx) {
  void *d = (void *)(long)ctx->data, *e = (void *)(long)ctx->data_end;
  if (d + KK > e) return XDP_DROP;
  void *a = &sink;
  asm volatile("r3 = 0;"
    ASM
    "*(u64 *)(%[a] + 0) = r3;"
    : : [a]"r"(a), [p]"r"(d) : "r3", "r4", "memory");
  return XDP_PASS;
}
'''.replace("ASM", asm).replace("KK", str(k))
if __name__ == "__main__":
    kind, val = sys.argv[1], int(sys.argv[2])
    if kind == "loop": print(LOOP.replace("N;", f"{val};").replace("(N,", f"({val},").replace(", N)", f", {val})"))
    else: print(paths(val))
