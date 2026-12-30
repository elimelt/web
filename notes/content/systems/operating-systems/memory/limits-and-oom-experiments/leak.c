/* leak.c: leak KIND MB_PER_S LOG: takes memory at a steady rate, 1 MB at a time. own or shm.
 * hold MB / hold MB FILE: keeps MB of its own, or reads the first MB of FILE again and again. */
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#define MB (1L << 20)
static char b[1 << 20];
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
int main(int c, char **v) {
  if (!strcmp(v[1], "hold")) {
    long n = atol(v[2]) * MB;
    if (c > 3) { int f = open(v[3], O_RDONLY); posix_fadvise(f, 0, 0, POSIX_FADV_RANDOM); for (;;) { for (long i = 0; i < n; i += 65536) pread(f, b, 65536, i); } }
    char *p = mmap(0, n, 3, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    for (long i = 0; i < n; i += 4096) p[i] = 1;
    for (;;) pause();
  }
  double r = atof(v[2]), t0 = now();
  int log = open(v[3], O_WRONLY | O_CREAT | O_TRUNC, 0644), f = open("/tmp/s", O_RDWR | O_CREAT, 0600);
  char *p = mmap(0, 2048 * MB, 3, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0), s[64];
  for (long i = 0; i < 1000; i++) {
    double wait = t0 + i / r - now();
    if (wait > 0) usleep(wait * 1e6);
    if (*v[1] == 'o') for (long j = 0; j < MB; j += 4096) p[i * MB + j] = 1;
    else if (write(f, b, MB) != MB) break;
    write(log, s, sprintf(s, "%ld %.2f\n", i + 1, now() - t0));
  }
  pause();
}
