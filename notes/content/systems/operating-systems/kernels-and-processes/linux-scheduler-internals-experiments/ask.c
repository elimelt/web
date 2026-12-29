// Ask for 0.5 ms slices, then let the kernel say what it noted.
//   cc ask.c -o ask && ./ask        (se.slice is in ns)
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>

struct attr {  // struct sched_attr in <linux/sched/types.h>
  uint32_t size, sched_policy;
  uint64_t sched_flags;
  int32_t sched_nice;
  uint32_t sched_priority;
  uint64_t sched_runtime, sched_deadline, sched_period;
};

long ask_for_slice(uint64_t ns) {
  struct attr a;
  // the call sets nice too: keep it
  if (syscall(SYS_sched_getattr, 0, &a, sizeof a, 0))
    return -1;
  a.sched_runtime = ns;
  return syscall(SYS_sched_setattr, 0, &a, 0);
}

int main(void) {
  if (ask_for_slice(500000)) return perror("sched_setattr"), 1;
  char line[256];
  FILE *f = fopen("/proc/self/sched", "r");
  while (f && fgets(line, sizeof line, f))
    if (strstr(line, "se.slice")) fputs(line, stdout);
  return 0;
}
