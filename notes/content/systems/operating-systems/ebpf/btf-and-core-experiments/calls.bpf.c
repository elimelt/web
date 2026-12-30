// One helper and three kfuncs, one of which no kernel has.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

// A bare declaration would not match the kernel's: libbpf compares the kinds.
struct task_struct { int pid; };
extern struct task_struct *bpf_task_from_pid(__s32 pid) __ksym;
extern void bpf_task_release(struct task_struct *p) __ksym;
extern void bpf_task_utime_ns(struct task_struct *p) __ksym __weak;

__u64 now;

SEC("syscall")
int calls(void *ctx)
{
	struct task_struct *p;

	now = bpf_ktime_get_ns();
	p = bpf_task_from_pid(1);
	if (!p)
		return 1;
	if (bpf_ksym_exists(bpf_task_utime_ns))
		bpf_task_utime_ns(p);
	bpf_task_release(p);
	return 0;
}

#ifdef WRONG
// The same name with another prototype.
extern int bpf_cpumask_first(int cpu) __ksym;
SEC("syscall")
int wrong(void *ctx)
{
	return bpf_cpumask_first(0);
}
#endif

char LICENSE[] SEC("license") = "GPL";
