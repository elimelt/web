// One ring, one event per run. The flag passed to submit or discard is set from user space.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

char LICENSE[] SEC("license") = "GPL";

struct {
    __uint(type, BPF_MAP_TYPE_RINGBUF);
    __uint(max_entries, 1 << 20);
} events SEC(".maps");

__u64 vars[2];  // the flag, and how many events were dropped
#define flag vars[0]
#define dropped vars[1]

SEC("xdp")
int submit(void *ctx)
{
    __u64 *e = bpf_ringbuf_reserve(&events, sizeof *e, 0);
    if (!e) {
        dropped++;
        return 2;
    }
    *e = 1;
    bpf_ringbuf_submit(e, flag);
    return 2;
}

SEC("xdp")
int discard(void *ctx)
{
    __u64 *e = bpf_ringbuf_reserve(&events, sizeof *e, 0);
    if (!e)
        return 2;
    bpf_ringbuf_discard(e, flag);
    return 2;
}
