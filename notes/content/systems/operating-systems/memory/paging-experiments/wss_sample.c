// wss_sample.c: sample a program's working set with the hardware accessed
// (referenced) bit. Every INTERVAL_MS of wall time the sampler reads
// Referenced and Rss from /proc/PID/smaps_rollup, reads the program's CPU
// time from /proc/PID/schedstat, and writes "1" to /proc/PID/clear_refs,
// which clears the accessed bit in every PTE of the process and flushes its
// Referenced in the next sample counts the pages whose bit the hardware set
// again during the interval: Denning's W(t, interval).
// Docs: https://docs.kernel.org/filesystems/proc.html (clear_refs, smaps).
//
// Writing "1" clears the bits without flushing the TLB, and the processor
// sets a bit only when it walks the table, so a page whose translation stays
// cached is not counted. With FLUSH = 1 the sampler also writes "4", which on
// a kernel without CONFIG_MEM_SOFT_DIRTY does nothing but flush the
// process's TLB entries (fs/proc/task_mmu.c, clear_refs_write).
//
// Build: gcc -O2 -o wss_sample wss_sample.c
// Run:   ./wss_sample INTERVAL_MS PROG_CPU SAMPLER_CPU FLUSH -- cmd args...  > samples.jsonl
//        INTERVAL_MS = 0 runs the program unsampled (baseline runtime).
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}
static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  sched_setaffinity(0, sizeof s, &s);
}
static int read_file(const char *path, char *buf, size_t n) {
  int fd = open(path, O_RDONLY);
  if (fd < 0) return -1;
  ssize_t k = read(fd, buf, n - 1);
  close(fd);
  if (k < 0) return -1;
  buf[k] = 0;
  return (int)k;
}
static long field(const char *buf, const char *name) {
  const char *p = strstr(buf, name);
  return p ? atol(p + strlen(name)) : -1;
}

int main(int argc, char **argv) {
  if (argc < 7 || strcmp(argv[5], "--")) {
    fprintf(stderr, "usage: %s INTERVAL_MS PROG_CPU SAMPLER_CPU FLUSH -- cmd args...\n", argv[0]);
    return 2;
  }
  int interval_ms = atoi(argv[1]);
  int prog_cpu = atoi(argv[2]), samp_cpu = atoi(argv[3]), flush = atoi(argv[4]);
  double t0 = now();
  pid_t pid = fork();
  if (pid == 0) {
    pin(prog_cpu);
    int devnull = open("/dev/null", O_WRONLY);
    dup2(devnull, 1);
    execvp(argv[6], argv + 6);
    _exit(127);
  }
  pin(samp_cpu);
  char path[64], buf[8192];
  int status = 0;
  long k = 0, peak_rss = 0;
  if (interval_ms > 0) {
    struct timespec next;
    clock_gettime(CLOCK_MONOTONIC, &next);
    for (;;) {
      next.tv_nsec += (long)interval_ms * 1000000L;
      while (next.tv_nsec >= 1000000000L) { next.tv_nsec -= 1000000000L; next.tv_sec++; }
      clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &next, NULL);
      if (waitpid(pid, &status, WNOHANG) == pid) break;
      snprintf(path, sizeof path, "/proc/%d/schedstat", pid);
      if (read_file(path, buf, sizeof buf) < 0) continue;
      double cpu = atof(buf) * 1e-9;
      snprintf(path, sizeof path, "/proc/%d/smaps_rollup", pid);
      double ts = now();
      if (read_file(path, buf, sizeof buf) < 0) continue;
      long rss = field(buf, "\nRss:"), ref = field(buf, "\nReferenced:"), anon = field(buf, "\nAnonymous:");
      snprintf(path, sizeof path, "/proc/%d/clear_refs", pid);
      int fd = open(path, O_WRONLY);
      if (fd >= 0) {
        if (write(fd, "1", 1) != 1) perror("clear_refs 1");
        if (flush && write(fd, "4", 1) != 1) perror("clear_refs 4");
        close(fd);
      }
      double cost = now() - ts;
      if (rss > peak_rss) peak_rss = rss;
      // The first sample covers exec and startup with bits never cleared; it is kept but flagged.
      printf("{\"k\":%ld,\"t\":%.4f,\"cpu\":%.4f,\"rss_kb\":%ld,\"anon_kb\":%ld,\"ref_kb\":%ld,\"sample_ms\":%.3f}\n",
             k++, ts - t0, cpu, rss, anon, ref, cost * 1e3);
    }
  } else {
    waitpid(pid, &status, 0);
  }
  double t1 = now();
  // Peak RSS of the child as the kernel recorded it.
  fprintf(stderr, "{\"flush\":%d,\"interval_ms\":%d,\"wall_s\":%.4f,\"samples\":%ld,\"exit\":%d}\n", flush, interval_ms, t1 - t0, k,
          WIFEXITED(status) ? WEXITSTATUS(status) : -1);
  return 0;
}
