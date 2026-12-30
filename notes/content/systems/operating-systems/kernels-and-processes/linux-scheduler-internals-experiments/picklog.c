// picklog.c: a few tasks share one CPU and write down, each time one of them
// gets it, what /proc/PID/sched says about all of them. No tracing needed.
//   cc -O2 -Wall picklog.c -o picklog
//   ./picklog CPU MS OUT.jsonl TASK...       (root, for negative nice only)
// TASK is name:hog:NICE:SLICE_US            always runnable
//      or name:nap:NICE:SLICE_US:WORK_US:PERIOD_US
//         sleeps to a target 1 to 1.5 periods after the last, then works
// SLICE_US 0 is the default slice. The parent calls setsid(), so with
// autogroup on, the tasks have a run queue of their own on that CPU.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <sched.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define MAXT 6
#define MAXR 200000
struct sched_attr {
  uint32_t size, sched_policy;
  uint64_t sched_flags;
  int32_t sched_nice;
  uint32_t sched_priority;
  uint64_t sched_runtime, sched_deadline, sched_period;
  uint32_t util_min, util_max;
};
struct task { char name[32], kind[8]; int nice; long slice, work, period; };
// One record: who is running, and for every task its virtual runtime, total
// CPU time and the clock of its last accounting, all in ns, from the kernel.
struct rec {
  int who, woke;
  uint64_t mono, target;
  int asleep[MAXT];
  int64_t v[MAXT], exec[MAXT], start[MAXT];
};
struct shared {
  volatile int go;
  volatile pid_t pid[MAXT];
  volatile int asleep[MAXT];
  volatile long n;
  struct rec r[MAXR];
};
static struct shared *S;
static struct task T[MAXT];
static int nt, fd[MAXT];

static uint64_t now(clockid_t c) {
  struct timespec t;
  clock_gettime(c, &t);
  return t.tv_sec * 1000000000ull + t.tv_nsec;
}
static int64_t field(const char *buf, const char *key) {
  const char *p = strstr(buf, key);
  if (!p || !(p = strchr(p, ':'))) return 0;
  while (*++p == ' ') {}
  int neg = *p == '-';  // a young task's virtual runtime is below zero
  long long ms, ns;
  sscanf(p + neg, "%lld.%lld", &ms, &ns);
  int64_t x = ms * 1000000ll + ns;
  return neg ? -x : x;
}
static void snap(int me, int woke, uint64_t mono, uint64_t target) {
  static char buf[8192];
  long k = __sync_fetch_and_add(&S->n, 1);
  if (k >= MAXR) return;
  struct rec *r = &S->r[k];
  r->who = me, r->woke = woke, r->mono = mono, r->target = target;
  for (int i = 0; i < nt; i++) {
    do {
      ssize_t n = pread(fd[i], buf, sizeof buf - 1, 0);
      buf[n > 0 ? n : 0] = 0;
    } while (!strstr(buf, "se.sum_exec_runtime"));
    r->asleep[i] = S->asleep[i];
    r->v[i] = field(buf, "se.vruntime");
    r->exec[i] = field(buf, "se.sum_exec_runtime");
    r->start[i] = field(buf, "se.exec_start");
  }
}
static void child(int me, int cpu) {
  struct task *t = &T[me];
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) perror("affinity"), exit(1);
  struct sched_attr a = {.size = sizeof a, .sched_nice = t->nice,
                         .sched_runtime = t->slice * 1000};
  if (syscall(SYS_sched_setattr, 0, &a, 0)) perror("setattr"), exit(1);
  prctl(PR_SET_TIMERSLACK, 1);
  prctl(PR_SET_PDEATHSIG, SIGKILL);
  while (!S->go) usleep(1000);
  for (int i = 0; i < nt; i++) {
    char path[64];
    snprintf(path, sizeof path, "/proc/%d/sched", S->pid[i]);
    if ((fd[i] = open(path, O_RDONLY)) < 0) perror(path), exit(1);
  }
  uint64_t last = now(CLOCK_MONOTONIC), at = last, busy = 0;
  srandom(me + 1);
  for (;;) {
    if (!strcmp(t->kind, "nap") &&
        now(CLOCK_THREAD_CPUTIME_ID) - busy >= t->work * 1000ull) {
      at += t->period * 1000 + random() % (t->period * 500);
      struct timespec ts = {at / 1000000000, at % 1000000000};
      S->asleep[me] = 1;
      while (clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &ts, 0) == EINTR) {}
      last = now(CLOCK_MONOTONIC);
      S->asleep[me] = 0;
      snap(me, 1, last, at);
      busy = now(CLOCK_THREAD_CPUTIME_ID);  // this read moves its own clock
      last = now(CLOCK_MONOTONIC);
    }
    uint64_t t1 = now(CLOCK_MONOTONIC);
    if (t1 - last > 20000) {  // off the CPU for 20 us: someone else ran
      snap(me, 0, t1, 0);
      t1 = now(CLOCK_MONOTONIC);
    }
    last = t1;
  }
}
int main(int argc, char **argv) {
  if (argc < 5) return 2;
  S = mmap(0, sizeof *S, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  memset(S, 0, sizeof *S);  // no page faults later
  pid_t me = fork();        // a group leader can't call setsid()
  if (me) return waitpid(me, 0, 0), 0;
  if (setsid() < 0) perror("setsid");
  for (int i = 4; i < argc; i++, nt++) {
    struct task *t = &T[nt];
    t->period = 1;
    if (sscanf(argv[i], "%31[^:]:%7[^:]:%d:%ld:%ld:%ld", t->name, t->kind,
               &t->nice, &t->slice, &t->work, &t->period) < 4) return 2;
  }
  for (int i = 0; i < nt; i++) {
    pid_t p = fork();
    if (p < 0) return perror("fork"), 1;
    if (!p) child(i, atoi(argv[1]));
    S->pid[i] = p;
  }
  S->go = 1;
  usleep(atol(argv[2]) * 1000);
  for (int i = 0; i < nt; i++) kill(S->pid[i], SIGKILL), waitpid(S->pid[i], 0, 0);
  FILE *f = fopen(argv[3], "w");
  long n = S->n < MAXR ? S->n : MAXR;
  for (long k = 0; k < n; k++) {
    struct rec *r = &S->r[k];
    fprintf(f, "{\"run\":\"%s\",\"woke\":%d,\"mono\":%llu,\"target\":%llu,\"tasks\":{",
            T[r->who].name, r->woke, (unsigned long long)r->mono, (unsigned long long)r->target);
    for (int i = 0; i < nt; i++)
      fprintf(f, "%s\"%s\":{\"v\":%lld,\"exec\":%lld,\"start\":%lld,\"asleep\":%d}",
              i ? "," : "", T[i].name, (long long)r->v[i],
              (long long)r->exec[i], (long long)r->start[i], r->asleep[i]);
    fprintf(f, "}}\n");
  }
  fclose(f);
  return 0;
}
