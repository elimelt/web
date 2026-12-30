// spawn_bench: time to start a child running /usr/bin/true and wait for it,
// by fork+execve, vfork+execve and posix_spawn, and fork+_exit (no exec),
// while the parent has M MiB of private anonymous memory touched.
//
//   gcc -O2 -Wall -o spawn_bench spawn_bench.c
//   ./spawn_bench MIB REPS ITERS     (one JSON line per method and repetition)
//   ./spawn_bench MIB REPS ITERS huge    the same with 2 MiB pages
//
// Each repetition runs ITERS spawns of every method, methods interleaved in
// a rotating order, and reports the median and quartiles per spawn in
// microseconds (CLOCK_MONOTONIC around spawn-to-reap), plus the median time
// spent inside the creating call alone (until it returns in the parent).
#define _GNU_SOURCE
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

extern char **environ;
static char *const ARGV[] = {"true", NULL};
static const char *PROG = "/usr/bin/true";

static double now_us(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e6 + t.tv_nsec / 1e3;
}

static int cmp(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return (x > y) - (x < y);
}

static double q(double *v, int n, double p) {
  qsort(v, n, sizeof *v, cmp);
  double i = p * (n - 1);
  int lo = (int)i;
  return lo + 1 < n ? v[lo] + (i - lo) * (v[lo + 1] - v[lo]) : v[lo];
}

enum { FORK_EXEC, VFORK_EXEC, POSIX_SPAWN, FORK_EXIT, NMETHOD };
static const char *NAME[] = {"fork+exec", "vfork+exec", "posix_spawn", "fork+_exit"};

// Returns the time to reap; *call gets the time until the creating call returned.
static double one(int m, double *call) {
  double t0 = now_us();
  pid_t pid;
  if (m == POSIX_SPAWN) {
    if (posix_spawn(&pid, PROG, NULL, NULL, ARGV, environ) != 0) { perror("posix_spawn"); exit(1); }
  } else if (m == VFORK_EXEC) {
    pid = vfork();
    if (pid == 0) { execve(PROG, ARGV, environ); _exit(127); }
  } else {
    pid = fork();
    if (pid == 0) {
      if (m == FORK_EXEC) execve(PROG, ARGV, environ);
      _exit(m == FORK_EXEC ? 127 : 0);
    }
  }
  *call = now_us() - t0;
  if (pid < 0) { perror("spawn"); exit(1); }
  int st;
  if (waitpid(pid, &st, 0) != pid || !WIFEXITED(st) || WEXITSTATUS(st) != 0) { fprintf(stderr, "child failed\n"); exit(1); }
  return now_us() - t0;
}

int main(int argc, char **argv) {
  if (argc != 4 && argc != 5) { fprintf(stderr, "usage: %s MIB REPS ITERS [huge]\n", argv[0]); return 2; }
  long mib = atol(argv[1]);
  int reps = atoi(argv[2]), iters = atoi(argv[3]);
  size_t len = (size_t)mib << 20;
  int huge = argc == 5;
  if (len) {
    char *p = mmap(NULL, len, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) { perror("mmap"); return 1; }
    madvise(p, len, huge ? MADV_HUGEPAGE : MADV_NOHUGEPAGE);  // 4 KiB pages: one PTE per page
    for (size_t i = 0; i < len; i += 4096) p[i] = 1;
  }
  struct rusage ru;
  getrusage(RUSAGE_SELF, &ru);
  double *tot = malloc(sizeof(double) * iters * NMETHOD), *call = malloc(sizeof(double) * iters * NMETHOD);
  for (int w = 0; w < 20; w++) { double c; one(w % NMETHOD, &c); }  // warm-up
  for (int r = 0; r < reps; r++) {
    for (int i = 0; i < iters; i++)
      for (int k = 0; k < NMETHOD; k++) {
        int m = (k + i + r) % NMETHOD;
        tot[m * iters + i] = one(m, &call[m * iters + i]);
      }
    for (int m = 0; m < NMETHOD; m++) {
      double *t = tot + m * iters, *c = call + m * iters;
      double q1 = q(t, iters, 0.25), med = q(t, iters, 0.5), q3 = q(t, iters, 0.75);
      printf("{\"mib\": %ld, \"huge\": %d, \"rss_kib\": %ld, \"rep\": %d, \"iters\": %d, \"method\": \"%s\", "
             "\"median_us\": %.2f, \"q1_us\": %.2f, \"q3_us\": %.2f, \"call_median_us\": %.2f}\n",
             mib, huge, ru.ru_maxrss, r, iters, NAME[m], med, q1, q3, q(c, iters, 0.5));
    }
    fflush(stdout);
  }
  return 0;
}
