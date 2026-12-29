// Two ways to read one field, compiled once against struct task as it was.
// The object they read, laid out as some other kernel would, is put in memory
// by contest.c, which also says which kernel's BTF libbpf should use.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_core_read.h>

struct task {
	int pid;
	long state;
	unsigned long utime;
	char comm[16];
} __attribute__((preserve_access_index));

struct {
	__u64 out;
	char object[8192];
} mem;

SEC("raw_tp/sched_switch")
int plain(void *ctx)
{
	struct task *t = (void *)mem.object;
	unsigned long utime = 0;

	bpf_core_read(&utime, 8, &t->utime);
	mem.out = utime;
	return 0;
}

SEC("raw_tp/sched_switch")
int careful(void *ctx)
{
	struct task *t = (void *)mem.object;

	mem.out = BPF_CORE_READ_BITFIELD_PROBED(t, utime);
	return 0;
}

char LICENSE[] SEC("license") = "GPL";
