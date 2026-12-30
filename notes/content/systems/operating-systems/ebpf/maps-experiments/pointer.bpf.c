// What does a pointer from bpf_map_lookup_elem() read later on?
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

char LICENSE[] SEC("license") = "GPL";

#define MAP(name, how, flags) struct { \
    __uint(type, how); __uint(max_entries, 1024); __uint(map_flags, flags); \
    __type(key, __u32); __type(value, __u64); } name SEC(".maps")
MAP(hash, BPF_MAP_TYPE_HASH, 0);
MAP(grown, BPF_MAP_TYPE_HASH, BPF_F_NO_PREALLOC);
MAP(array, BPF_MAP_TYPE_ARRAY, 0);

// Part 1, one CPU. Look up key 1, run the script's updates, read the pointer
// after each. A step is a key, 1 to 3; its new value is key * 100 + step.
const volatile __u8 script[8] = {};
__u64 seen[9];

static __always_inline int replay(void *map)
{
    for (int i = 1; i <= 3; i++) {
        __u32 k = i;
        __u64 v = i * 100;
        bpf_map_update_elem(map, &k, &v, BPF_ANY);
    }
    __u32 one = 1;
    volatile __u64 *p = bpf_map_lookup_elem(map, &one);
    if (!p) return 2;
    seen[0] = *p;
    for (int i = 0; i < 8; i++) {
        __u32 k = script[i];
        __u64 v = k * 100 + i + 1;
        if (k) bpf_map_update_elem(map, &k, &v, BPF_ANY);
        seen[i + 1] = *p;
    }
    return 2;
}
SEC("xdp") int replay_hash(void *ctx) { return replay(&hash); }
SEC("xdp") int replay_grown(void *ctx) { return replay(&grown); }
SEC("xdp") int replay_array(void *ctx) { return replay(&array); }

// Part 2, two CPUs. write_two updates keys 1 and 2 in turn; every value is its key.
// read_one looks up key 1 and reads at once, then again after `hold` empty loops.
__u64 missed, wrong_now, wrong_later;
const volatile __u32 hold = 100;

static long nothing(__u64 i, void *c) { return 0; }
static long two(__u64 i, void *c)
{
    __u32 k = 1 + (i & 1);
    __u64 v = k;
    bpf_map_update_elem(&hash, &k, &v, BPF_ANY);
    return 0;
}
static long one(__u64 i, void *c)
{
    __u32 k = 1;
    volatile __u64 *p = bpf_map_lookup_elem(&hash, &k);
    if (!p) {
        missed++;
        return 0;
    }
    __u64 now = *p;
    bpf_loop(hold, nothing, 0, 0);
    __u64 later = *p;
    wrong_now += now != 1;
    wrong_later += later != 1;
    return 0;
}
SEC("xdp") int write_two(void *ctx) { bpf_loop(100000, two, 0, 0); return 2; }
SEC("xdp") int read_one(void *ctx) { bpf_loop(100000, one, 0, 0); return 2; }
