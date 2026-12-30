// writer FILE MB MODE: writes MB megabytes, one per call, times every call, then calls fsync.
// MODE is plain, steadyN (keep_up.h after each write, with windows of N MB) or dontcache (RWF_DONTCACHE on each write).
// A second thread asks every 50 ms how much of the file is dirty or on its way to the disk (cachestat).
// Output: "w <start us> <took us>", "s <us> <dirty MB> <writeback MB> <cached MB>", "t <background MB> <limit MB>".
#define _GNU_SOURCE

#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <sys/uio.h>
#include <time.h>
#include <unistd.h>
#include "keep_up.h"
#ifndef RWF_DONTCACHE
#define RWF_DONTCACHE 0x80
#endif
#define MB (1 << 20)
static double t0;
static int fd;
static volatile int stop;
static char *text, *at;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e6 + t.tv_nsec / 1e3; }
static long vmstat(const char *key) {
  static char b[65536];
  int f = open("/proc/vmstat", O_RDONLY); ssize_t n = read(f, b, sizeof b - 1); close(f);
  b[n > 0 ? n : 0] = 0;
  char *p = strstr(b, key); return p ? atol(p + strlen(key)) / 256 : -1;
}
static void *sampler(void *x) {
  while (!stop) {
    struct { unsigned long long off, len; } r = {0, 0};
    struct { unsigned long long cache, dirty, writeback, evicted, recently; } c = {0};
    double t = now();
    if (syscall(451, fd, &r, &c, 0)) { perror("cachestat"); exit(1); }
    at += sprintf(at, "s %.0f %.1f %.1f %.1f\n", t - t0, c.dirty / 256., c.writeback / 256., c.cache / 256.);
    usleep(50000);
  }
  return x;
}
int main(int argc, char **argv) {
  long n = atol(argv[2]);
  long steady = strncmp(argv[3], "steady", 6) ? 0 : (argv[3][6] ? atol(argv[3] + 6) : 1) * MB;
  int flags = strcmp(argv[3], "dontcache") ? 0 : RWF_DONTCACHE;
  char *buf = malloc(MB); memset(buf, 'x', MB);
  double *start = malloc(n * 8), *took = malloc(n * 8);
  text = at = malloc(4 << 20);
  fd = open(argv[1], O_WRONLY | O_CREAT | O_TRUNC, 0600);
  if (fd < 0) { perror(argv[1]); return 1; }
  printf("t %ld %ld\n", vmstat("nr_dirty_background_threshold "), vmstat("nr_dirty_threshold "));
  t0 = now();
  pthread_t th; pthread_create(&th, 0, sampler, 0);
  for (long i = 0; i < n; i++) {
    struct iovec v = {buf, MB};
    double a = now();
    if (pwritev2(fd, &v, 1, i * (off_t)MB, flags) != MB) { perror("write"); return 1; }
    if (steady) keep_up(fd, (i + 1) * (off_t)MB, steady);
    start[i] = a - t0; took[i] = now() - a;
  }
  printf("done %.0f\n", now() - t0);
  fsync(fd);
  printf("fsynced %.0f\n", now() - t0);
  usleep(100000); stop = 1; pthread_join(th, 0);
  for (long i = 0; i < n; i++) printf("w %.0f %.0f\n", start[i], took[i]);
  fputs(text, stdout);
  return 0;
}
