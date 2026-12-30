// Empty programs for each way into getpid(), and one that reads kernel text.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

SEC("raw_tp/sys_enter") int on_raw_tp(void *ctx) { return 0; }
SEC("tp/syscalls/sys_enter_getpid") int on_tp(void *ctx) { return 0; }
SEC("tp/syscalls/sys_enter_getppid") int on_tp_other(void *ctx) { return 0; }
SEC("fentry/__do_sys_getpid") int on_fentry(void *ctx) { return 0; }
SEC("fexit/__do_sys_getpid") int on_fexit(void *ctx) { return 0; }
SEC("kprobe") int on_kprobe(void *ctx) { return 0; }
SEC("kretprobe") int on_kretprobe(void *ctx) { return 0; }

struct text { __u64 from; __u8 byte[128]; };

SEC("syscall")
int read_text(struct text *r)
{
	return bpf_probe_read_kernel(r->byte, sizeof(r->byte), (void *)r->from);
}

char LICENSE[] SEC("license") = "GPL";
