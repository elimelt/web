// Four sensors for one question: who opened which file?
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>
#include <bpf/bpf_core_read.h>

char LICENSE[] SEC("license") = "GPL";

#define KERNEL_TYPE __attribute__((preserve_access_index))
struct inode { unsigned long i_ino; } KERNEL_TYPE;
struct path { } KERNEL_TYPE;
struct file { struct path f_path; struct inode *f_inode; } KERNEL_TYPE;

struct syscall_args { __u64 common; long nr; unsigned long args[6]; };
struct event { __u32 sensor; __s32 len; __u64 inode; char name[64]; };

struct {
  __uint(type, BPF_MAP_TYPE_RINGBUF);
  __uint(max_entries, 1 << 24);
} ring SEC(".maps");

struct {
  __uint(type, BPF_MAP_TYPE_PERCPU_ARRAY);
  __uint(max_entries, 1);
  __type(key, __u32);
  __type(value, __u64);
} lost SEC(".maps");

volatile const __u32 watched = 0;

extern int bpf_copy_from_user_str(void *dst, __u32 size,
                                  const void *user, __u64 flags) __ksym;

static __always_inline struct event *new_event(__u32 sensor) {
  if (bpf_get_current_pid_tgid() >> 32 != watched)
    return 0;
  struct event *e = bpf_ringbuf_reserve(&ring, sizeof *e, 0);
  if (!e) {
    __u32 zero = 0;
    __u64 *n = bpf_map_lookup_elem(&lost, &zero);
    if (n)
      (*n)++;
    return 0;
  }
  e->sensor = sensor;
  e->inode = 0;
  e->name[0] = 0;
  return e;
}

SEC("tracepoint/syscalls/sys_enter_openat")
int log_openat(struct syscall_args *ctx) {
  struct event *e = new_event(0);
  if (!e)
    return 0;
  // the name is still in the program's own memory
  const char *name = (const char *)ctx->args[1];
  e->len = bpf_probe_read_user_str(e->name, 64, name);
  bpf_ringbuf_submit(e, 0);
  return 0;
}

SEC("tracepoint/raw_syscalls/sys_enter")
int log_open_calls(struct syscall_args *ctx) {
  long nr = ctx->nr;
  // which register holds the name differs by call
  const char *name = (const char *)ctx->args[1];
  if (nr == 2) // open
    name = (const char *)ctx->args[0];
  else if (nr == 304) // open_by_handle_at takes no name
    name = 0;
  else if (nr != 257 && nr != 437) // openat, openat2
    return 0;
  struct event *e = new_event(1);
  if (!e)
    return 0;
  e->len = bpf_probe_read_user_str(e->name, 64, name);
  bpf_ringbuf_submit(e, 0);
  return 0;
}

// The same program as log_openat, allowed to wait for a page.
SEC("tracepoint.s/syscalls/sys_enter_openat")
int log_openat_sleepable(struct syscall_args *ctx) {
  struct event *e = new_event(2);
  if (!e)
    return 0;
  const char *name = (const char *)ctx->args[1];
  e->len = bpf_copy_from_user_str(e->name, 64, name, 0);
  bpf_ringbuf_submit(e, 0);
  return 0;
}

SEC("lsm/file_open")
int BPF_PROG(log_file, struct file *file, int ret) {
  struct event *e = new_event(3);
  if (!e)
    return ret;
  // the kernel has found the file: ask it which one
  e->len = bpf_d_path(&file->f_path, e->name, 64);
  e->inode = BPF_CORE_READ(file, f_inode, i_ino);
  bpf_ringbuf_submit(e, 0);
  return ret;
}
