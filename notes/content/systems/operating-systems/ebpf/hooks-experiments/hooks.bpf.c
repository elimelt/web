// Minimal programs for measuring the cost of reaching a BPF program from each hook.
// Each program increments one counter; the work inside the program is a few instructions.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>
char LICENSE[] SEC("license") = "GPL";
__u64 hits;
SEC("tp/syscalls/sys_enter_getpid") int tp_getpid(void *ctx) { hits++; return 0; }
SEC("raw_tp/sys_enter") int rawtp_sys_enter(struct bpf_raw_tracepoint_args *ctx) { if (ctx->args[1] == 39) hits++; return 0; }
SEC("tp_btf/sys_enter") int BPF_PROG(tpbtf_sys_enter, struct pt_regs *regs, long id) { if (id == 39) hits++; return 0; }
SEC("uprobe") int BPF_KPROBE(up_target) { hits++; return 0; }
SEC("uretprobe") int BPF_KRETPROBE(uret_target) { hits++; return 0; }
