// CO-RE field accesses whose offsets libbpf resolves against a target kernel's BTF.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_core_read.h>
#include <bpf/bpf_tracing.h>
char LICENSE[] SEC("license") = "GPL";
struct out { int tgid, ppid; char comm[16]; unsigned long total_vm, ino; long long atime; int has_atime_sec; } o;
SEC("raw_tp/sched_process_exec")
int on_exec(struct bpf_raw_tracepoint_args *ctx)
{
	struct task_struct *t = (void *)bpf_get_current_task();
	o.tgid = BPF_CORE_READ(t, tgid);
	o.ppid = BPF_CORE_READ(t, real_parent, tgid);
	BPF_CORE_READ_STR_INTO(&o.comm, t, comm);
	o.total_vm = BPF_CORE_READ(t, mm, total_vm);
	o.ino = BPF_CORE_READ(t, mm, exe_file, f_inode, i_ino);
	o.has_atime_sec = bpf_core_field_exists(struct inode, i_atime_sec);
	return 0;
}
