// An update that interrupts an update on its own CPU. The kernel calls
// bpf_obj_cancel_fields() while an update holds the bucket's lock, when the map's
// values hold a timer. A program attached there updates the same map again.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>

char LICENSE[] SEC("license") = "GPL";

struct val {
    struct bpf_timer t;
    __u64 n;
};
struct {
    __uint(type, BPF_MAP_TYPE_HASH);
    __uint(max_entries, 64);
    __type(key, __u32);
    __type(value, struct val);
} m SEC(".maps");

__u32 inner_key;
long inner = 1, outer = 1;

SEC("fentry/bpf_obj_cancel_fields")
int BPF_PROG(interrupt)
{
    struct val v = {};
    __u32 k = inner_key;
    if (inner == 1)
        inner = bpf_map_update_elem(&m, &k, &v, BPF_ANY);
    return 0;
}

SEC("xdp")
int update(void *ctx)
{
    struct val v = {};
    __u32 k = 1;
    outer = bpf_map_update_elem(&m, &k, &v, BPF_ANY);
    return 2;
}

// The ordinary refusals, for the same table.
struct {
    __uint(type, BPF_MAP_TYPE_HASH);
    __uint(max_entries, 4);
    __type(key, __u32);
    __type(value, __u64);
} small SEC(".maps");
struct {
    __uint(type, BPF_MAP_TYPE_LRU_HASH);
    __uint(max_entries, 4);
    __type(key, __u32);
    __type(value, __u64);
} small_lru SEC(".maps");
struct {
    __uint(type, BPF_MAP_TYPE_RINGBUF);
    __uint(max_entries, 4096);
} ring SEC(".maps");

long full, full_lru, exists, absent, ring_output, ring_reserved;

SEC("xdp")
int refusals(void *ctx)
{
    __u64 v = 0;
    __u32 k = 0;
    for (int i = 0; i < 64 && !full; i++) {
        k = i;
        full = bpf_map_update_elem(&small, &k, &v, BPF_ANY);
    }
    for (int i = 0; i < 64 && !full_lru; i++) {
        k = i;
        full_lru = bpf_map_update_elem(&small_lru, &k, &v, BPF_ANY);
    }
    k = 0;
    exists = bpf_map_update_elem(&small, &k, &v, BPF_NOEXIST);
    k = 1000;
    absent = bpf_map_update_elem(&small, &k, &v, BPF_EXIST);
    for (int i = 0; i < 1024 && !ring_output; i++) {
        ring_output = bpf_ringbuf_output(&ring, &v, sizeof v, 0);
        ring_reserved += !ring_output;
    }
    return 2;
}
