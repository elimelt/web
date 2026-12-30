// The access time of the file that the current process runs, in seconds,
// on kernels that store it under three names.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_core_read.h>
#pragma clang attribute push(__attribute__((preserve_access_index)), apply_to = record)

struct timespec64 { __s64 tv_sec; long tv_nsec; };

struct inode { __s64 i_atime_sec; };
struct inode___v6_7 { struct timespec64 __i_atime; };
struct inode___v6_6 { struct timespec64 i_atime; };

static __s64 atime_sec(void *p)
{
	struct inode *now = p;
	struct inode___v6_7 *mid = p;
	struct inode___v6_6 *old = p;

	if (bpf_core_field_exists(now->i_atime_sec))
		return BPF_CORE_READ(now, i_atime_sec);
	if (bpf_core_field_exists(mid->__i_atime))
		return BPF_CORE_READ(mid, __i_atime.tv_sec);
	return BPF_CORE_READ(old, i_atime.tv_sec);
}

struct file { struct inode *f_inode; };
struct mm_struct { struct file *exe_file; };
struct task_struct { struct mm_struct *mm; };
#pragma clang attribute pop

struct {
	__s64 sec;
	char object[8192];
} mem;

SEC("raw_tp/sched_switch")
int own_exe(void *ctx)
{
	struct task_struct *t = (void *)bpf_get_current_task();

	mem.sec = atime_sec(BPF_CORE_READ(t, mm, exe_file, f_inode));
	return 0;
}

// The same function on an inode that atime.c has put in memory.
SEC("raw_tp/sched_switch")
int given(void *ctx)
{
	mem.sec = atime_sec(mem.object);
	return 0;
}

char LICENSE[] SEC("license") = "GPL";
