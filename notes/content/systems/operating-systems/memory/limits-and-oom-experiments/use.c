/* use.c: use KIND MB LOG [HOLD]: take MB megabytes of one kind, one at a time, and
 * note the time each megabyte was reached. Kinds: own, disk (reads /mnt/f, from
 * 320 MB on, so that two groups don't share pages). */
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#define MB (1L << 20)
static char block[1 << 20];
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
int main(int c, char **v) {
  long n = atol(v[2]);
  int log = open(v[3], O_WRONLY | O_CREAT | O_TRUNC, 0644), fd = open("/mnt/f", O_RDONLY);
  char *p = mmap(0, n * MB, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0), s[64];
  double t0 = now();
  lseek(fd, 320 * MB, SEEK_SET);
  posix_fadvise(fd, 0, 0, POSIX_FADV_RANDOM);
  for (long i = 0; i < n; i++) {
    if (*v[1] == 'o') for (long j = 0; j < MB; j += 4096) p[i * MB + j] = 1;
    else if (read(fd, block, MB) != MB) break;
    write(log, s, sprintf(s, "%ld %.2f\n", i + 1, now() - t0));
  }
  write(log, "done\n", 5);
  if (c > 4) pause();
}
