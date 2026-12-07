/* fsync_lat.c: latency of an 8 KiB write followed by fdatasync, the shape of a
 * WAL flush at commit. Usage: fsync_lat <file> <iterations> [fsync|fdatasync|odsync]
 * Prints percentiles in microseconds. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static int cmp(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return x < y ? -1 : x > y;
}
static double now_us(void) {
  struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e6 + t.tv_nsec / 1e3;
}
int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage\n"); return 2; }
  int n = atoi(argv[2]);
  const char *mode = argc > 3 ? argv[3] : "fdatasync";
  int flags = O_WRONLY | O_CREAT;
  if (!strcmp(mode, "odsync")) flags |= O_DSYNC;
  int fd = open(argv[1], flags, 0600);
  if (fd < 0) { perror("open"); return 1; }
  /* preallocate 16 MiB like a WAL segment, so only data is flushed */
  static char buf[8192];
  memset(buf, 'w', sizeof buf);
  for (int i = 0; i < 2048; i++) if (pwrite(fd, buf, sizeof buf, (off_t)i * 8192) != 8192) return 1;
  fsync(fd);
  double *lat = malloc(sizeof(double) * n);
  double t0 = now_us();
  for (int i = 0; i < n; i++) {
    double s = now_us();
    if (pwrite(fd, buf, sizeof buf, (off_t)(i % 2048) * 8192) != 8192) { perror("pwrite"); return 1; }
    if (!strcmp(mode, "fsync")) fsync(fd);
    else if (!strcmp(mode, "fdatasync")) fdatasync(fd);
    lat[i] = now_us() - s;
  }
  double total = now_us() - t0;
  qsort(lat, n, sizeof(double), cmp);
  printf("{\"mode\":\"%s\",\"n\":%d,\"ops_per_s\":%.1f,\"p50_us\":%.1f,\"p90_us\":%.1f,\"p99_us\":%.1f,\"max_us\":%.1f}\n",
         mode, n, n / (total / 1e6), lat[n / 2], lat[n * 9 / 10], lat[n * 99 / 100], lat[n - 1]);
  close(fd);
  unlink(argv[1]);
  return 0;
}
