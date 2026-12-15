#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>
char LICENSE[] SEC("license") = "GPL";
int hits;
#if 0
SEC("lsm/file_open")
int BPF_PROG(on_open, void *file, int ret) { __sync_fetch_and_add(&hits, 1); return ret; }
#endif
SEC("tp/syscalls/sys_enter_openat")
int on_enter(void *ctx) { __sync_fetch_and_add(&hits, 1); return 0; }
