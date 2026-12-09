// shootdown.c: latency of munmap, mprotect and madvise(MADV_DONTNEED) on
// Linux/x86-64, and the TLB-shootdown interrupts each call makes other CPUs
// take, as counted by the "TLB" line of /proc/interrupts (irq_tlb_count,
// incremented by flush_tlb_func on every CPU other than the initiator;
// arch/x86/mm/tlb.c).
//
// The calling thread is pinned to CPU A. MODE decides what runs on CPU B:
//   alone      nothing of this process (no other thread exists)
//   spin       K threads of this process, all pinned to B, spinning in a loop
//              that touches no memory of the region under test
//   sleep      one thread of this process that ran on B once, then blocks in
//              read() on a pipe, so B goes idle in lazy TLB mode
//   otherproc  a forked child process pinned to B, spinning (separate mm)
//
// OP:
//   munmap     mmap NPAGES anonymous pages, write each, time munmap
//   mprotect   one mapping of NPAGES, write each page, time mprotect to
//              PROT_READ, then time mprotect back to PROT_READ|PROT_WRITE
//              (both calls are samples; both change the RW bit, which x86
//              Linux flushes on: pte_flags_need_flush in asm/tlbflush.h)
//   madvise    one mapping of NPAGES, write each page, time MADV_DONTNEED
//
// Output: one JSON line with latency percentiles in ns (CLOCK_MONOTONIC) and
// the per-CPU deltas of the TLB and CAL (function call IPI) interrupt counts
// over the timed loop, plus the same deltas over an idle interval of equal
// length measured just before, to estimate background interrupts.
//
// Build: gcc -O2 -pthread -o shootdown shootdown.c
// Run:   ./shootdown OP MODE NPAGES ITERS [K] [CPU_A] [CPU_B]
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define MAXCPU 64
static volatile int stop_flag;
static int cpu_b = 3;
static int pipefd[2];

static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("sched_setaffinity"); exit(1); }
}

static uint64_t now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint64_t)t.tv_sec * 1000000000u + t.tv_nsec;
}

// Reads the per-CPU counts of one /proc/interrupts row ("TLB:" or "CAL:").
static int read_irq(const char *tag, long *out) {
  FILE *f = fopen("/proc/interrupts", "r");
  char line[4096];
  int n = 0;
  while (fgets(line, sizeof line, f)) {
    char *p = line;
    while (*p == ' ') p++;
    if (strncmp(p, tag, strlen(tag))) continue;
    p += strlen(tag);
    char *end;
    while (n < MAXCPU) {
      long v = strtol(p, &end, 10);
      if (end == p) break;
      out[n++] = v;
      p = end;
    }
    break;
  }
  fclose(f);
  return n;
}

static pid_t spin_tid;

// Steal time (ticks the host ran something else while this vCPU was runnable)
// of one CPU, from /proc/stat.
static long steal_ticks(int cpu) {
  FILE *f = fopen("/proc/stat", "r");
  char line[512], want[16];
  long v[8] = {0};
  snprintf(want, sizeof want, "cpu%d ", cpu);
  while (fgets(line, sizeof line, f))
    if (!strncmp(line, want, strlen(want))) {
      sscanf(line + strlen(want), "%ld %ld %ld %ld %ld %ld %ld %ld", &v[0], &v[1], &v[2], &v[3], &v[4],
             &v[5], &v[6], &v[7]);
      break;
    }
  fclose(f);
  return v[7];
}

// Involuntary context switches of the first spinning thread so far.
static long spinner_preemptions(void) {
  if (!spin_tid) return -1;
  char path[64], line[256];
  long n = -1;
  snprintf(path, sizeof path, "/proc/self/task/%d/status", (int)spin_tid);
  FILE *f = fopen(path, "r");
  if (!f) return -1;
  while (fgets(line, sizeof line, f))
    if (!strncmp(line, "nonvoluntary_ctxt_switches:", 27)) n = atol(line + 27);
  fclose(f);
  return n;
}

static void *spinner(void *arg) {
  (void)arg;
  pin(cpu_b);
  __sync_bool_compare_and_swap(&spin_tid, 0, gettid());
  while (!stop_flag) __asm__ volatile("pause");
  return NULL;
}

static void *sleeper(void *arg) {
  (void)arg;
  pin(cpu_b);
  char c;
  if (read(pipefd[0], &c, 1) < 0) perror("read");
  return NULL;
}

static int cmp_u64(const void *a, const void *b) {
  uint64_t x = *(const uint64_t *)a, y = *(const uint64_t *)b;
  return x < y ? -1 : x > y;
}

int main(int argc, char **argv) {
  if (argc < 5) {
    fprintf(stderr, "usage: %s OP MODE NPAGES ITERS [K] [CPU_A] [CPU_B]\n", argv[0]);
    return 2;
  }
  const char *op = argv[1], *mode = argv[2];
  long npages = atol(argv[3]), iters = atol(argv[4]);
  int k = argc > 5 ? atoi(argv[5]) : 1;
  int cpu_a = argc > 6 ? atoi(argv[6]) : 2;
  if (argc > 7) cpu_b = atoi(argv[7]);
  size_t len = (size_t)npages * 4096;
  pin(cpu_a);

  pthread_t th[64];
  int nth = 0;
  pid_t child = -1;
  if (!strcmp(mode, "spin")) {
    for (int i = 0; i < k && i < 64; i++) pthread_create(&th[nth++], NULL, spinner, NULL);
  } else if (!strcmp(mode, "sleep")) {
    if (pipe(pipefd)) { perror("pipe"); return 1; }
    pthread_create(&th[nth++], NULL, sleeper, NULL);
  } else if (!strcmp(mode, "otherproc")) {
    child = fork();
    if (child == 0) {
      pin(cpu_b);
      for (;;) __asm__ volatile("pause");
    }
  } else if (strcmp(mode, "alone")) {
    fprintf(stderr, "bad mode\n");
    return 2;
  }
  usleep(200000);  // let the other CPU settle into its state

  int nsamp = !strcmp(op, "mprotect") ? 2 * iters : iters;
  uint64_t *lat = malloc(sizeof(uint64_t) * nsamp);
  char *region = NULL;
  if (strcmp(op, "munmap")) {
    region = mmap(NULL, len, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (region == MAP_FAILED) { perror("mmap"); return 1; }
  }

  // Warm-up: a few hundred untimed calls.
  for (int w = 0; w < 200; w++) {
    if (!strcmp(op, "munmap")) {
      char *p = mmap(NULL, len, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
      for (long i = 0; i < npages; i++) p[i * 4096] = 1;
      munmap(p, len);
    } else if (!strcmp(op, "mprotect")) {
      for (long i = 0; i < npages; i++) region[i * 4096] = 1;
      mprotect(region, len, PROT_READ);
      mprotect(region, len, PROT_READ | PROT_WRITE);
    } else {
      for (long i = 0; i < npages; i++) region[i * 4096] = 1;
      madvise(region, len, MADV_DONTNEED);
    }
  }

  long tlb0[MAXCPU] = {0}, tlb1[MAXCPU] = {0}, cal0[MAXCPU] = {0}, cal1[MAXCPU] = {0};
  long btlb0[MAXCPU] = {0}, btlb1[MAXCPU] = {0}, bcal0[MAXCPU] = {0}, bcal1[MAXCPU] = {0};

  long steal0 = steal_ticks(cpu_b), pre0 = spinner_preemptions();
  int ncpu = read_irq("TLB:", tlb0);
  read_irq("CAL:", cal0);
  uint64_t start = now_ns();
  int s = 0;
  for (long it = 0; it < iters; it++) {
    uint64_t t0, t1;
    if (!strcmp(op, "munmap")) {
      char *p = mmap(NULL, len, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
      for (long i = 0; i < npages; i++) p[i * 4096] = 1;
      t0 = now_ns();
      munmap(p, len);
      t1 = now_ns();
      lat[s++] = t1 - t0;
    } else if (!strcmp(op, "mprotect")) {
      for (long i = 0; i < npages; i++) region[i * 4096] = 1;
      t0 = now_ns();
      mprotect(region, len, PROT_READ);
      t1 = now_ns();
      lat[s++] = t1 - t0;
      t0 = now_ns();
      mprotect(region, len, PROT_READ | PROT_WRITE);
      t1 = now_ns();
      lat[s++] = t1 - t0;
    } else {
      for (long i = 0; i < npages; i++) region[i * 4096] = 1;
      t0 = now_ns();
      madvise(region, len, MADV_DONTNEED);
      t1 = now_ns();
      lat[s++] = t1 - t0;
    }
  }
  uint64_t elapsed = now_ns() - start;
  read_irq("TLB:", tlb1);
  read_irq("CAL:", cal1);
  long steal1 = steal_ticks(cpu_b), pre1 = spinner_preemptions();

  // Background: the same interval with the calling thread asleep.
  read_irq("TLB:", btlb0);
  read_irq("CAL:", bcal0);
  struct timespec ts = {(time_t)(elapsed / 1000000000u), (long)(elapsed % 1000000000u)};
  nanosleep(&ts, NULL);
  read_irq("TLB:", btlb1);
  read_irq("CAL:", bcal1);

  stop_flag = 1;
  if (!strcmp(mode, "sleep")) { if (write(pipefd[1], "x", 1) < 0) perror("write"); }
  for (int i = 0; i < nth; i++) pthread_join(th[i], NULL);
  if (child > 0) { kill(child, SIGKILL); waitpid(child, NULL, 0); }

  // Overhead of the two clock reads.
  uint64_t ov[1001];
  for (int i = 0; i < 1001; i++) { uint64_t a = now_ns(); ov[i] = now_ns() - a; }
  qsort(ov, 1001, sizeof ov[0], cmp_u64);

  qsort(lat, s, sizeof lat[0], cmp_u64);
  // Samples above SLOW_NS, which on this VM separates calls that waited for
  // an IPI from calls that did not (see the bimodal distributions).
  const uint64_t SLOW_NS = 8000;
  int nslow = 0;
  while (nslow < s && lat[s - 1 - nslow] > SLOW_NS) nslow++;
  int nfast = s - nslow;
  double mean = 0;
  for (int i = 0; i < s; i++) mean += lat[i];
  mean /= s;
#define P(q) lat[(long)((q) * (s - 1))]
  printf("{\"op\":\"%s\",\"mode\":\"%s\",\"npages\":%ld,\"k\":%d,\"iters\":%ld,\"samples\":%d,"
         "\"cpu_a\":%d,\"cpu_b\":%d,\"p10\":%lu,\"p50\":%lu,\"p90\":%lu,\"p99\":%lu,\"mean\":%.1f,"
         "\"clock_overhead_p50\":%lu,\"elapsed_ns\":%lu,\"slow_frac\":%.4f,\"fast_p50\":%lu,"
         "\"slow_p50\":%lu,\"steal_ticks_b\":%ld,\"spinner_preempt\":%ld,",
         op, mode, npages, k, iters, s, cpu_a, cpu_b, P(0.10), P(0.50), P(0.90), P(0.99), mean,
         ov[500], elapsed, (double)nslow / s, nfast ? lat[nfast / 2] : 0,
         nslow ? lat[nfast + nslow / 2] : 0, steal1 - steal0, pre1 >= 0 ? pre1 - pre0 : -1);
  const char *names[4] = {"tlb", "cal", "bg_tlb", "bg_cal"};
  long *a0[4] = {tlb0, cal0, btlb0, bcal0}, *a1[4] = {tlb1, cal1, btlb1, bcal1};
  for (int j = 0; j < 4; j++) {
    printf("\"%s\":[", names[j]);
    for (int c = 0; c < ncpu; c++) printf("%s%ld", c ? "," : "", a1[j][c] - a0[j][c]);
    printf("]%s", j < 3 ? "," : "");
  }
  printf("}\n");
  return 0;
}
