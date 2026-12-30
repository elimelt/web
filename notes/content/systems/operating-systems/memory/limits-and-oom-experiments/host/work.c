/* work.c: work ROLE CPU [FILE FROM_MB TO_MB SECONDS]
 * reader: looks up random pages in the first W megabytes of FILE, W growing
 *         evenly from FROM to TO, with a little arithmetic after each.
 * counter: arithmetic only.
 * Every half second prints: seconds, W, lookups done. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static volatile unsigned long x = 88172645463325252ul;
static unsigned long rnd(void) { unsigned long y = x; y ^= y << 13; y ^= y >> 7; y ^= y << 17; return x = y; }
int main(int c, char **v) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(atoi(v[2]), &s); sched_setaffinity(0, sizeof s, &s);
  if (!strcmp(v[1], "counter")) for (;;) rnd();
  int fd = open(v[3], O_RDONLY);
  posix_fadvise(fd, 0, 0, POSIX_FADV_RANDOM);
  double a = atof(v[4]), b = atof(v[5]), T = atof(v[6]), t0 = now(), last = t0, t;
  char buf[4096];
  for (long p = 0; p < a * 256; p++) pread(fd, buf, 4096, p * 4096);
  t0 = last = now();
  long n = 0;
  while ((t = now()) - t0 < T) {
    double w = a + (b - a) * (t - t0) / T;
    pread(fd, buf, 4096, (rnd() % (long)(w * 256)) * 4096);
    for (int i = 0; i < 2000; i++) rnd();
    n++;
    if (t - last >= 0.5) { printf("%.2f %.1f %ld\n", t - t0, w, n); fflush(stdout); n = 0; last = t; }
  }
}
