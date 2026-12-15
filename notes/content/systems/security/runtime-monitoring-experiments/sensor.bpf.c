// Records the path argument of openat(2) at the sys_enter tracepoint, the way
// a syscall-tracing sensor does, and the return value at sys_exit.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>

char LICENSE[] SEC("license") = "GPL";

struct enter_args { unsigned long long pad; long nr; unsigned long args[6]; };
struct exit_args { unsigned long long pad; long nr; long ret; };
struct event { __u32 tid; __u32 kind; __s64 val; __u64 ptr; char path[32]; };

struct { __uint(type, BPF_MAP_TYPE_RINGBUF); __uint(max_entries, 1 << 24); } events SEC(".maps");
volatile const __u32 target_tgid = 0;

static __always_inline struct event *start(__u32 kind) {
  __u64 id = bpf_get_current_pid_tgid();
  if ((id >> 32) != target_tgid) return 0;
  struct event *e = bpf_ringbuf_reserve(&events, sizeof *e, 0);
  if (!e) return 0;
  e->tid = (__u32)id; e->kind = kind;
  return e;
}

/* kind 0: non-sleepable program, bpf_probe_read_user_str (cannot take a page fault) */
SEC("tracepoint/syscalls/sys_enter_openat")
int on_enter(struct enter_args *ctx) {
  struct event *e = start(0);
  if (!e) return 0;
  e->ptr = ctx->args[1];
  e->val = bpf_probe_read_user_str(e->path, sizeof e->path, (const char *)ctx->args[1]);
  bpf_ringbuf_submit(e, 0);
  return 0;
}

/* kind 2: sleepable program, bpf_copy_from_user (may fault the page in) */
SEC("tracepoint/syscalls/sys_enter_openat")
int on_enter_s(struct enter_args *ctx) {
  struct event *e = start(2);
  if (!e) return 0;
  e->ptr = ctx->args[1];
  e->val = bpf_copy_from_user(e->path, 16, (const void *)ctx->args[1]);
  bpf_ringbuf_submit(e, 0);
  return 0;
}

SEC("tracepoint/syscalls/sys_exit_openat")
int on_exit(struct exit_args *ctx) {
  struct event *e = start(1);
  if (!e) return 0;
  e->val = ctx->ret; e->path[0] = 0;
  bpf_ringbuf_submit(e, 0);
  return 0;
}
