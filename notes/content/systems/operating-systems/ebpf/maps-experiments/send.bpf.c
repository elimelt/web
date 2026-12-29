// Sends one event per system call to user space, under four wakeup policies.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

char LICENSE[] SEC("license") = "GPL";

struct event {
    __u64 time;
    __u64 pid;
};
struct {
    __uint(type, BPF_MAP_TYPE_RINGBUF);
    __uint(max_entries, 1 << 22);
} events SEC(".maps");
const volatile __u64 watched = 0;  // set by the loader

#define BATCH 4096  // bytes
__u64 dropped;

SEC("raw_tp/sys_enter")
int send(struct bpf_raw_tracepoint_args *ctx)
{
    struct event *e;
    __u64 waiting;

    if (ctx->args[1] != watched)
        return 0;
    e = bpf_ringbuf_reserve(&events, sizeof *e, 0);
    if (!e) {
        __sync_fetch_and_add(&dropped, 1);
        return 0;
    }
    e->time = bpf_ktime_get_ns();
    e->pid = bpf_get_current_pid_tgid() >> 32;
    waiting = bpf_ringbuf_query(&events, BPF_RB_AVAIL_DATA);
    bpf_ringbuf_submit(e, waiting >= BATCH
                              ? BPF_RB_FORCE_WAKEUP
                              : BPF_RB_NO_WAKEUP);
    return 0;
}

static __always_inline int plain(struct bpf_raw_tracepoint_args *ctx, __u64 flag)
{
    struct event *e;
    if (ctx->args[1] != watched)
        return 0;
    e = bpf_ringbuf_reserve(&events, sizeof *e, 0);
    if (!e) {
        __sync_fetch_and_add(&dropped, 1);
        return 0;
    }
    e->time = bpf_ktime_get_ns();
    e->pid = bpf_get_current_pid_tgid() >> 32;
    bpf_ringbuf_submit(e, flag);
    return 0;
}
SEC("raw_tp/sys_enter") int send_default(struct bpf_raw_tracepoint_args *ctx) { return plain(ctx, 0); }
SEC("raw_tp/sys_enter") int send_quiet(struct bpf_raw_tracepoint_args *ctx) { return plain(ctx, BPF_RB_NO_WAKEUP); }
SEC("raw_tp/sys_enter") int send_nothing(struct bpf_raw_tracepoint_args *ctx) { return 0; }
