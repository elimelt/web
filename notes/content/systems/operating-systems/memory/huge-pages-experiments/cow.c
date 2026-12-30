/* cow MB small|huge: a parent with MB of data forks, then writes 8 bytes to a random place in each 2 MB while the child lives,
 * as a database does that saves a snapshot. Prints the time of the fork and of the writes, and what the writes copied. */
#define _GNU_SOURCE
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
static double us(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e6 + t.tv_nsec / 1e3; }
static int cmp(const void *a, const void *b) { double x = *(double *)a, y = *(double *)b; return (x > y) - (x < y); }
static long private_kb(void) {
  char l[256]; long v, s = 0; FILE *f = fopen("/proc/self/smaps_rollup", "r");
  while (fgets(l, sizeof l, f)) if (sscanf(l, "Private_Dirty: %ld", &v) == 1) s = v;
  fclose(f); return s;
}
int main(int c, char **v) {
  size_t size = (size_t)atol(v[1]) << 20, two = 2 << 20, n = size / two; int small = !strcmp(v[2], "small");
  char *raw = mmap(0, size + two, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  char *m = (char *)(((uintptr_t)raw + two - 1) & ~(two - 1));
  if (raw == MAP_FAILED || madvise(m, size, small ? MADV_NOHUGEPAGE : MADV_HUGEPAGE)) { perror("mmap"); return 1; }
  memset(m, 1, size);
  double t = us(); pid_t p = fork(); if (!p) { pause(); _exit(0); }
  double forked = us() - t, *w = calloc(n, sizeof *w); memset(w, 0, n * sizeof *w); srand(1);
  long before = private_kb();
  for (size_t i = 0; i < n; i++) { size_t at = i * two + rand() % 512 * 4096; t = us(); m[at] = 2; w[i] = us() - t; }
  long copied = private_kb() - before;
  qsort(w, n, sizeof *w, cmp);
  printf("{\"mb\": %zu, \"pages\": \"%s\", \"fork_us\": %.0f, \"writes\": %zu, \"p50_us\": %.2f, \"p99_us\": %.2f, \"copied_kb\": %ld}\n", size >> 20, v[2], forked, n, w[n / 2], w[n * 99 / 100], copied);
  kill(p, SIGKILL); wait(0); return 0;
}
