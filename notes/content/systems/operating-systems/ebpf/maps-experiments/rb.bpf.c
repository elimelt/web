// Producer side of the ring buffer / perf buffer comparison: one event per getpid().
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
char LICENSE[] SEC("license") = "GPL";
const volatile int mode = 0;      // 4 reserve/submit without wakeup, 5 perf_event_output with wakeup_events=64; 0 count only, 1 ringbuf_output, 2 ringbuf_reserve/submit, 3 perf_event_output
const volatile int tgid = 0;
struct ev { __u64 ts; __u64 pad[EVWORDS - 1]; };
struct { __uint(type, BPF_MAP_TYPE_RINGBUF); __uint(max_entries, 1 << 22); } rb SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_PERF_EVENT_ARRAY); __uint(key_size, 4); __uint(value_size, 4); } pb SEC(".maps");
__u64 drops, seen;
SEC("tp/syscalls/sys_enter_getpid") int on_getpid(void *ctx) {
  if ((bpf_get_current_pid_tgid() >> 32) != tgid) return 0;
  seen++;
  if (mode == 1) { struct ev e = { .ts = seen }; if (bpf_ringbuf_output(&rb, &e, sizeof e, 0)) drops++; }
  else if (mode == 2) { struct ev *e = bpf_ringbuf_reserve(&rb, sizeof *e, 0); if (!e) { drops++; return 0; } e->ts = seen; bpf_ringbuf_submit(e, 0); }
  else if (mode == 4) { struct ev *e = bpf_ringbuf_reserve(&rb, sizeof *e, 0); if (!e) { drops++; return 0; } e->ts = seen; bpf_ringbuf_submit(e, BPF_RB_NO_WAKEUP); }
  else if (mode == 3 || mode == 5) { struct ev e = { .ts = seen }; if (bpf_perf_event_output(ctx, &pb, BPF_F_CURRENT_CPU, &e, sizeof e)) drops++; }
  return 0;
}
