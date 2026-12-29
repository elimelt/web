// schedlab.c: small experiments on the Linux fair scheduler, bandwidth control,
// the fair deadline server and load balancing. Run as root on an idle machine.
//   schedlab slicelat CPU NHOGS SLICE_US PERIOD_US WORK_US SECS OUT
//   schedlab share    CPU SLICE_A_US SLICE_B_US SECS
//   schedlab bwlat    PERIOD_US QUOTA_US NHOGS PERIOD_REQ_US WORK_US SECS OUT
//   schedlab dlserver CPU SECS OUT
//   schedlab spread   NTASKS NCPUS SECS
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

struct sched_attr {
  uint32_t size, sched_policy;
  uint64_t sched_flags;
  int32_t sched_nice;
  uint32_t sched_priority;
  uint64_t sched_runtime, sched_deadline, sched_period;
  uint32_t util_min, util_max;
};

static uint64_t now_ns(clockid_t c) {
  struct timespec t;
  clock_gettime(c, &t);
  return (uint64_t)t.tv_sec * 1000000000ull + t.tv_nsec;
}
static uint64_t mono(void) { return now_ns(CLOCK_MONOTONIC); }
static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) perror("affinity"), exit(1);
}
static void set_slice(uint64_t slice_ns) {  // 0 = default slice
  struct sched_attr a = {.size = sizeof a, .sched_policy = SCHED_OTHER,
                         .sched_runtime = slice_ns};
  if (syscall(SYS_sched_setattr, 0, &a, 0)) perror("sched_setattr"), exit(1);
}
static void spin_cpu(uint64_t ns) {  // burn ns of this thread's CPU time
  uint64_t t0 = now_ns(CLOCK_THREAD_CPUTIME_ID);
  while (now_ns(CLOCK_THREAD_CPUTIME_ID) - t0 < ns) {
  }
}
static void sleep_until(uint64_t t) {
  struct timespec ts = {t / 1000000000ull, t % 1000000000ull};
  while (clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &ts, 0) == EINTR) {
  }
}
static pid_t spawn_hog(int cpu, uint64_t slice_ns) {
  pid_t p = fork();
  if (p == 0) {
    if (cpu >= 0) pin(cpu);
    if (slice_ns) set_slice(slice_ns);
    for (;;) {
    }
  }
  return p;
}
static int cmp_u64(const void *a, const void *b) {
  uint64_t x = *(uint64_t *)a, y = *(uint64_t *)b;
  return x < y ? -1 : x > y;
}
static void summarize(const char *tag, uint64_t *v, size_t n) {
  qsort(v, n, sizeof *v, cmp_u64);
  printf("%s n=%zu p50=%.1f p90=%.1f p99=%.1f max=%.1f (us)\n", tag, n,
         v[n / 2] / 1e3, v[n * 9 / 10] / 1e3, v[n * 99 / 100] / 1e3,
         v[n - 1] / 1e3);
}
static void dump(const char *path, uint64_t *v, size_t n) {
  FILE *f = fopen(path, "w");
  for (size_t i = 0; i < n; i++) fprintf(f, "%llu\n", (unsigned long long)v[i]);
  fclose(f);
}
static uint64_t rnd(uint64_t n) { return ((uint64_t)random() << 31 ^ random()) % n; }

// Wakeup latency of a periodic task that shares one CPU with CPU-bound hogs,
// and the time from its target to the end of its work.
static int slicelat(int cpu, int nhogs, uint64_t slice, uint64_t period,
                    uint64_t work, int secs, const char *out) {
  pid_t hogs[64];
  for (int i = 0; i < nhogs; i++) hogs[i] = spawn_hog(cpu, 0);
  pin(cpu);
  set_slice(slice);
  prctl(PR_SET_TIMERSLACK, 1);
  usleep(300000);
  size_t cap = secs * 1000000000ull / period + 16, n = 0;
  uint64_t *lat = malloc(cap * sizeof *lat), *fin = malloc(cap * sizeof *fin);
  uint64_t end = mono() + secs * 1000000000ull, t = mono();
  while (n < cap) {
    t += period + rnd(period / 2);  // random phase relative to the tick
    if (t > end) break;
    sleep_until(t);
    lat[n] = mono() - t;
    spin_cpu(work);
    fin[n++] = mono() - t;
  }
  for (int i = 0; i < nhogs; i++) kill(hogs[i], SIGKILL), waitpid(hogs[i], 0, 0);
  char tag[128];
  snprintf(tag, sizeof tag, "slicelat hogs=%d slice_us=%llu", nhogs,
           (unsigned long long)slice / 1000);
  double sum = 0;
  for (size_t i = 0; i < n; i++) sum += fin[i];
  summarize(tag, lat, n);
  if (out) dump(out, lat, n);
  summarize("  work done", fin, n);
  printf("  work done mean=%.1f (us)\n", sum / n / 1e3);
  return 0;
}

static void proc_stat(pid_t p, double *cpu_s, long *nivcsw) {
  char path[64], line[256];
  snprintf(path, sizeof path, "/proc/%d/stat", p);
  FILE *f = fopen(path, "r");
  unsigned long ut, st;
  fscanf(f, "%*d %*s %*c %*d %*d %*d %*d %*d %*u %*u %*u %*u %*u %lu %lu", &ut, &st);
  fclose(f);
  *cpu_s = (ut + st) / (double)sysconf(_SC_CLK_TCK);
  snprintf(path, sizeof path, "/proc/%d/status", p);
  f = fopen(path, "r");
  while (fgets(line, sizeof line, f))
    if (sscanf(line, "nonvoluntary_ctxt_switches: %ld", nivcsw) == 1) break;
  fclose(f);
}

// CPU shares of two hogs with different slices on one CPU.
static int share(int cpu, uint64_t sa, uint64_t sb, int secs) {
  pid_t a = spawn_hog(cpu, sa), b = spawn_hog(cpu, sb);
  sleep(secs);
  double ca, cb;
  long ia, ib;
  proc_stat(a, &ca, &ia);
  proc_stat(b, &cb, &ib);
  kill(a, SIGKILL), kill(b, SIGKILL);
  waitpid(a, 0, 0), waitpid(b, 0, 0);
  printf("share slice_a_us=%llu slice_b_us=%llu cpu_a=%.2fs cpu_b=%.2fs frac_a=%.3f "
         "nivcsw_a=%ld nivcsw_b=%ld mean_run_a_ms=%.2f mean_run_b_ms=%.2f\n",
         (unsigned long long)sa / 1000, (unsigned long long)sb / 1000, ca, cb,
         ca / (ca + cb), ia, ib, ca * 1e3 / (ia ? ia : 1), cb * 1e3 / (ib ? ib : 1));
  return 0;
}

// Response time of periodic requests in a cgroup whose other threads exhaust
// its CFS bandwidth quota.
static volatile int stop_flag;
static void *hog_thread(void *x) {
  (void)x;
  while (!stop_flag) {
  }
  return 0;
}
static void wfile(const char *path, const char *val) {
  int fd = open(path, O_WRONLY);
  if (fd < 0 || write(fd, val, strlen(val)) < 0) perror(path), exit(1);
  close(fd);
}
static void read_cpustat(const char *dir, long *nr_thr, long *thr_ns) {
  char path[256], k[64];
  long v;
  snprintf(path, sizeof path, "%s/cpu.stat", dir);
  FILE *f = fopen(path, "r");
  while (fscanf(f, "%63s %ld", k, &v) == 2) {
    if (!strcmp(k, "nr_throttled")) *nr_thr = v;
    if (!strcmp(k, "throttled_time")) *thr_ns = v;
  }
  fclose(f);
}
static int bwlat(long period_us, long quota_us, int nhogs, uint64_t req_period,
                 uint64_t work, int secs, const char *out) {
  const char *dir = "/sys/fs/cgroup/cpu/schedlab";
  char buf[64];
  mkdir(dir, 0755);
  snprintf(buf, sizeof buf, "%ld", period_us);
  wfile("/sys/fs/cgroup/cpu/schedlab/cpu.cfs_period_us", buf);
  snprintf(buf, sizeof buf, "%ld", quota_us);
  wfile("/sys/fs/cgroup/cpu/schedlab/cpu.cfs_quota_us", buf);
  snprintf(buf, sizeof buf, "%d", getpid());
  wfile("/sys/fs/cgroup/cpu/schedlab/cgroup.procs", buf);
  prctl(PR_SET_TIMERSLACK, 1);
  pthread_t th[64];
  for (int i = 0; i < nhogs; i++) pthread_create(&th[i], 0, hog_thread, 0);
  usleep(500000);
  long n0 = 0, t0 = 0, n1 = 0, t1 = 0;
  read_cpustat(dir, &n0, &t0);
  size_t cap = secs * 1000000000ull / req_period + 16, n = 0;
  uint64_t *rt = malloc(cap * sizeof *rt);
  uint64_t end = mono() + secs * 1000000000ull, t = mono();
  while (n < cap) {
    t += req_period / 2 + rnd(req_period);
    if (t > end) break;
    sleep_until(t);
    spin_cpu(work);
    rt[n++] = mono() - t;
  }
  read_cpustat(dir, &n1, &t1);
  stop_flag = 1;
  for (int i = 0; i < nhogs; i++) pthread_join(th[i], 0);
  char tag[160];
  snprintf(tag, sizeof tag, "bwlat period_us=%ld quota_us=%ld hogs=%d nr_throttled=%ld throttled_ms=%.1f",
           period_us, quota_us, nhogs, n1 - n0, (t1 - t0) / 1e6);
  summarize(tag, rt, n);
  if (out) dump(out, rt, n);
  return 0;
}

// A SCHED_FIFO hog and a fair spinner on one CPU: when does the fair task run?
static int dlserver(int cpu, int secs, const char *out) {
  pin(cpu);
  uint64_t t_start = mono();
  pid_t rt = fork();
  if (rt == 0) {
    struct sched_param sp = {.sched_priority = 50};
    usleep(1000000);
    if (sched_setscheduler(0, SCHED_FIFO, &sp)) perror("fifo"), exit(1);
    uint64_t e = mono() + (secs - 2) * 1000000000ull;
    while (mono() < e) {
    }
    exit(0);
  }
  // record intervals during which the fair spinner was running
  FILE *f = fopen(out, "w");
  uint64_t end = t_start + secs * 1000000000ull, last = mono(), run0 = last;
  while (last < end) {
    uint64_t t = mono();
    if (t - last > 50000) {  // gap > 50 us: we were not running
      fprintf(f, "%llu %llu\n", (unsigned long long)(run0 - t_start),
              (unsigned long long)(last - t_start));
      run0 = t;
    }
    last = t;
  }
  fprintf(f, "%llu %llu\n", (unsigned long long)(run0 - t_start),
          (unsigned long long)(last - t_start));
  fclose(f);
  waitpid(rt, 0, 0);
  return 0;
}

// Load balancing: N hogs start on CPU 0, then are allowed on all CPUs.
static int cpu_of(pid_t p) {
  char path[64], buf[1024];
  snprintf(path, sizeof path, "/proc/%d/stat", p);
  int fd = open(path, O_RDONLY);
  int n = read(fd, buf, sizeof buf - 1);
  close(fd);
  buf[n] = 0;
  char *s = strrchr(buf, ')') + 2;
  int field = 3, cpu = -1;
  for (char *tok = strtok(s, " "); tok; tok = strtok(0, " "), field++)
    if (field == 39) { cpu = atoi(tok); break; }
  return cpu;
}
static long nr_migr(pid_t p) {
  char path[64], line[256];
  long v = -1;
  snprintf(path, sizeof path, "/proc/%d/sched", p);
  FILE *f = fopen(path, "r");
  while (fgets(line, sizeof line, f))
    if (sscanf(line, "se.nr_migrations : %ld", &v) == 1) break;
  fclose(f);
  return v;
}
static int spread(int ntasks, int ncpus, int secs) {
  pid_t kids[64];
  cpu_set_t one, all;
  CPU_ZERO(&one);
  CPU_SET(0, &one);
  CPU_ZERO(&all);
  for (int c = 0; c < ncpus; c++) CPU_SET(c, &all);
  for (int i = 0; i < ntasks; i++) {
    kids[i] = fork();
    if (kids[i] == 0) {
      sched_setaffinity(0, sizeof one, &one);
      for (;;) {
      }
    }
  }
  usleep(500000);
  long m0[64];
  for (int i = 0; i < ntasks; i++) m0[i] = nr_migr(kids[i]);
  uint64_t t0 = mono();
  for (int i = 0; i < ntasks; i++) sched_setaffinity(kids[i], sizeof all, &all);
  int target = ntasks / ncpus;
  double t_bal = -1;
  int changes = 0, prev_ok = 0;
  while (mono() - t0 < secs * 1000000000ull) {
    int cnt[64] = {0};
    for (int i = 0; i < ntasks; i++) cnt[cpu_of(kids[i])]++;
    int ok = 1;
    for (int c = 0; c < ncpus; c++) ok &= cnt[c] == target;
    if (ok && t_bal < 0) t_bal = (mono() - t0) / 1e6;
    if (ok != prev_ok) changes++;
    prev_ok = ok;
    usleep(1000);
  }
  long mig = 0;
  for (int i = 0; i < ntasks; i++) mig += nr_migr(kids[i]) - m0[i];
  for (int i = 0; i < ntasks; i++) kill(kids[i], SIGKILL), waitpid(kids[i], 0, 0);
  printf("spread tasks=%d cpus=%d balanced_after_ms=%.1f flips=%d migrations=%ld\n",
         ntasks, ncpus, t_bal, changes, mig);
  return 0;
}

int main(int argc, char **argv) {
  srandom(getpid());
  if (argc < 2) return 2;
  const char *m = argv[1];
  if (!strcmp(m, "slicelat") && argc >= 9)
    return slicelat(atoi(argv[2]), atoi(argv[3]), atoll(argv[4]) * 1000,
                    atoll(argv[5]) * 1000, atoll(argv[6]) * 1000, atoi(argv[7]), argv[8]);
  if (!strcmp(m, "share") && argc >= 6)
    return share(atoi(argv[2]), atoll(argv[3]) * 1000, atoll(argv[4]) * 1000, atoi(argv[5]));
  if (!strcmp(m, "bwlat") && argc >= 9)
    return bwlat(atol(argv[2]), atol(argv[3]), atoi(argv[4]), atoll(argv[5]) * 1000,
                 atoll(argv[6]) * 1000, atoi(argv[7]), argv[8]);
  if (!strcmp(m, "dlserver") && argc >= 5) return dlserver(atoi(argv[2]), atoi(argv[3]), argv[4]);
  if (!strcmp(m, "spread") && argc >= 5) return spread(atoi(argv[2]), atoi(argv[3]), atoi(argv[4]));
  fprintf(stderr, "bad args\n");
  return 2;
}
