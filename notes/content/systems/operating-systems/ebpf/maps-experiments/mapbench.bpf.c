// Per-operation cost of map lookups and updates, measured inside the kernel.
// Each program runs ITERS operations through bpf_loop; BPF_PROG_TEST_RUN repeats it.
// Every run continues where the last one stopped, so all nkeys keys are touched.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
char LICENSE[] SEC("license") = "GPL";
#define ITERS 10000
const volatile __u32 nkeys = 1024;   // set from user space before load
__u64 sink, base;

struct { __uint(type, BPF_MAP_TYPE_ARRAY); __uint(max_entries, 1 << 20); __type(key, __u32); __type(value, __u64); } arr SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_PERCPU_ARRAY); __uint(max_entries, 1 << 20); __type(key, __u32); __type(value, __u64); } parr SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_HASH); __uint(max_entries, 1 << 20); __type(key, __u32); __type(value, __u64); } hash SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_HASH); __uint(max_entries, 1 << 20); __uint(map_flags, BPF_F_NO_PREALLOC); __type(key, __u32); __type(value, __u64); } hash_np SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_PERCPU_HASH); __uint(max_entries, 1 << 20); __type(key, __u32); __type(value, __u64); } phash SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_LRU_HASH); __uint(max_entries, 1 << 20); __type(key, __u32); __type(value, __u64); } lru SEC(".maps");
struct lpm_key { __u32 prefixlen; __u32 addr; };
struct { __uint(type, BPF_MAP_TYPE_LPM_TRIE); __uint(max_entries, 1 << 20); __uint(map_flags, BPF_F_NO_PREALLOC); __type(key, struct lpm_key); __type(value, __u64); } lpm SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_BLOOM_FILTER); __uint(max_entries, 1 << 20); __uint(map_extra, 3); __type(value, __u32); } bloom SEC(".maps");

static __always_inline __u32 key_of(__u64 i) { return (__u32)(((i + base) * 2654435761u) % nkeys); }

#define LOOKUP_PROG(NAME, MAP) \
static long cb_##NAME(__u64 i, void *c) { __u32 k = key_of(i); __u64 *v = bpf_map_lookup_elem(&MAP, &k); if (v) *(__u64 *)c += *v; return 0; } \
SEC("xdp") int lookup_##NAME(struct xdp_md *ctx) { __u64 s = 0; bpf_loop(ITERS, cb_##NAME, &s, 0); sink = s; base += ITERS; return XDP_PASS; }
LOOKUP_PROG(arr, arr)
LOOKUP_PROG(parr, parr)
LOOKUP_PROG(hash, hash)
LOOKUP_PROG(hash_np, hash_np)
LOOKUP_PROG(phash, phash)
LOOKUP_PROG(lru, lru)

#define UPDATE_PROG(NAME, MAP) \
static long ucb_##NAME(__u64 i, void *c) { __u32 k = key_of(i); __u64 v = i; bpf_map_update_elem(&MAP, &k, &v, BPF_EXIST); return 0; } \
SEC("xdp") int update_##NAME(struct xdp_md *ctx) { bpf_loop(ITERS, ucb_##NAME, 0, 0); base += ITERS; return XDP_PASS; }
UPDATE_PROG(arr, arr)
UPDATE_PROG(hash, hash)
UPDATE_PROG(hash_np, hash_np)
UPDATE_PROG(lru, lru)

static long cb_lpm(__u64 i, void *c) { struct lpm_key k = { 32, key_of(i) }; __u64 *v = bpf_map_lookup_elem(&lpm, &k); if (v) *(__u64 *)c += *v; return 0; }
SEC("xdp") int lookup_lpm(struct xdp_md *ctx) { __u64 s = 0; bpf_loop(ITERS, cb_lpm, &s, 0); sink = s; base += ITERS; return XDP_PASS; }
static long cb_bloom(__u64 i, void *c) { __u32 k = key_of(i); if (bpf_map_peek_elem(&bloom, &k) == 0) *(__u64 *)c += 1; return 0; }
SEC("xdp") int lookup_bloom(struct xdp_md *ctx) { __u64 s = 0; bpf_loop(ITERS, cb_bloom, &s, 0); sink = s; base += ITERS; return XDP_PASS; }
static long cb_none(__u64 i, void *c) { *(__u64 *)c += key_of(i); return 0; }
SEC("xdp") int baseline(struct xdp_md *ctx) { __u64 s = 0; bpf_loop(ITERS, cb_none, &s, 0); sink = s; base += ITERS; return XDP_PASS; }
