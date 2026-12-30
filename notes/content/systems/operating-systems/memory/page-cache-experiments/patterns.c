// patterns FILE ROUNDS: reads a cold 64 MiB file 4 KiB at a time in several orders and prints the time and the bytes the disk
// delivered (/proc/self/io) for each. The orders take turns, so that a change in the disk's speed hits them all.
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
#define N 16384
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static long from_disk(void) { char b[512] = ""; int f = open("/proc/self/io", O_RDONLY); if (read(f, b, 511) < 0) return -1; close(f); return atol(strstr(b, "read_bytes:") + 11); }
static long cached(int fd) { struct { unsigned long long o, l; } r = {0, 0}; unsigned long long c[5]; return syscall(451, fd, &r, c, 0) ? -1 : (long)c[0]; }
int main(int argc, char **argv) {
  static const char *name[] = {"forwards", "backwards", "every other block", "random", "two readers, one descriptor", "forwards, POSIX_FADV_RANDOM", "forwards, POSIX_FADV_SEQUENTIAL", "forwards, already cached"};
  static int o[N]; static char b[4096] __attribute__((aligned(4096)));
  int f = open(argv[1], O_RDWR | O_CREAT, 0600);
  for (int i = 0; i < N; i++) { memset(b, i, 4096); if (pwrite(f, b, 4096, i * 4096L) != 4096) return 1; }
  fsync(f);
  for (int r = 0; r < atoi(argv[2]); r++)
    for (int k = 0; k < 8; k++) {
      int n = N;
      for (int i = 0; i < N; i++) o[i] = k == 1 ? N - 1 - i : k == 4 ? (i & 1 ? N / 2 : 0) + i / 2 : i;
      if (k == 2) { n = N / 2; for (int i = 0; i < n; i++) o[i] = 2 * i; }
      if (k == 3) { srand(1 + r); for (int i = N - 1; i > 0; i--) { int j = rand() % (i + 1), t = o[i]; o[i] = o[j]; o[j] = t; } }
      if (k != 7) while (posix_fadvise(f, 0, 0, POSIX_FADV_DONTNEED), cached(f) > 0) usleep(2000);
      int fd = open(argv[1], O_RDONLY);
      if (k == 5) posix_fadvise(fd, 0, 0, POSIX_FADV_RANDOM);
      if (k == 6) posix_fadvise(fd, 0, 0, POSIX_FADV_SEQUENTIAL);
      if (k == 7) for (int i = 0; i < N; i++) if (pread(fd, b, 4096, i * 4096L) < 0) return 1;
      long d = from_disk(); double t = now();
      for (int i = 0; i < n; i++) if (pread(fd, b, 4096, o[i] * 4096L) != 4096) return 1;
      t = now() - t; d = from_disk() - d;
      printf("%d\t%s\t%d\t%.1f\t%.1f\n", r, name[k], n, t, d / 1048576.);
      close(fd);
    }
  unlink(argv[1]);
}
