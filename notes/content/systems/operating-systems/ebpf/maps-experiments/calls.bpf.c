// Counts system calls by number, four ways. calls.c attaches one at a time.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

char LICENSE[] SEC("license") = "GPL";

struct {
    __uint(type, BPF_MAP_TYPE_HASH);
    __uint(max_entries, 1024);
    __type(key, __u32);
    __type(value, __u64);
} calls SEC(".maps");

SEC("raw_tp/sys_enter")
int count(struct bpf_raw_tracepoint_args *ctx)
{
    __u32 nr = ctx->args[1];  // system call number
    __u64 one = 1, *n;

    n = bpf_map_lookup_elem(&calls, &nr);
    if (n)
        *n += 1;
    else
        bpf_map_update_elem(&calls, &nr, &one, BPF_ANY);
    return 0;
}

SEC("raw_tp/sys_enter")
int count_atomic(struct bpf_raw_tracepoint_args *ctx)
{
    __u32 nr = ctx->args[1];
    __u64 one = 1, *n;

    n = bpf_map_lookup_elem(&calls, &nr);
    if (n)
        __sync_fetch_and_add(n, 1);
    else
        bpf_map_update_elem(&calls, &nr, &one, BPF_ANY);
    return 0;
}

SEC("raw_tp/sys_enter")
int count_update(struct bpf_raw_tracepoint_args *ctx)
{
    __u32 nr = ctx->args[1];
    __u64 next = 1, *n;

    n = bpf_map_lookup_elem(&calls, &nr);
    if (n)
        next = *n + 1;
    bpf_map_update_elem(&calls, &nr, &next, BPF_ANY);
    return 0;
}

struct {
    __uint(type, BPF_MAP_TYPE_PERCPU_HASH);
    __uint(max_entries, 1024);
    __type(key, __u32);
    __type(value, __u64);
} percpu_calls SEC(".maps");

SEC("raw_tp/sys_enter")
int count_percpu(struct bpf_raw_tracepoint_args *ctx)
{
    __u32 nr = ctx->args[1];
    __u64 one = 1, *n;

    n = bpf_map_lookup_elem(&percpu_calls, &nr);
    if (n)
        *n += 1;
    else
        bpf_map_update_elem(&percpu_calls, &nr, &one, BPF_ANY);
    return 0;
}

// Attached, and does nothing: what the hook itself costs.
SEC("raw_tp/sys_enter")
int count_nothing(struct bpf_raw_tracepoint_args *ctx)
{
    return 0;
}

__u64 uncounted;

// Counts every call, in `uncounted` if its key doesn't fit.
SEC("raw_tp/sys_enter")
int count_safe(struct bpf_raw_tracepoint_args *ctx)
{
    __u32 nr = ctx->args[1];
    __u64 zero = 0, *n;

    n = bpf_map_lookup_elem(&calls, &nr);
    if (!n) {
        bpf_map_update_elem(&calls, &nr, &zero, BPF_NOEXIST);
        n = bpf_map_lookup_elem(&calls, &nr);
    }
    if (n)
        __sync_fetch_and_add(n, 1);
    else
        __sync_fetch_and_add(&uncounted, 1);
    return 0;
}
