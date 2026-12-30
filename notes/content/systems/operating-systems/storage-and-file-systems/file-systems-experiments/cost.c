// cost DIR DEV N: what one save asks of the disk, and how long it takes, for each choice of the two fsyncs.
// Uses save.c as printed; an fsync that a line leaves out returns 0 at once.
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
static int dir, sync_file, sync_dir;
static int some_fsync(int fd) { return (fd == dir ? sync_dir : sync_file) ? fsync(fd) : 0; }
#define fsync some_fsync
#include "save.c"
#undef fsync

static void stat_of(const char *dev, long v[3])       // writes, sectors written, flushes
{
  char p[99];
  long f[17] = {0};
  snprintf(p, sizeof p, "/sys/block/%s/stat", dev);
  FILE *s = fopen(p, "r");
  for (int i = 0; i < 17 && s && fscanf(s, "%ld", &f[i]) == 1; i++) ;
  if (s) fclose(s);
  v[0] = f[4], v[1] = f[6], v[2] = f[15];
}
int cmp(const void *a, const void *b) { double x = *(double *)a - *(double *)b; return x < 0 ? -1 : x > 0; }

int main(int argc, char **argv)
{
  static char text[6000];
  int n = atoi(argv[3]);
  double *us = malloc(n * sizeof *us);
  dir = open(argv[1], O_RDONLY | O_DIRECTORY);
  for (int k = 0; k < 6000; k++) text[k] = 'N';
  save(dir, "config", "config.tmp", text, sizeof text);
  for (int how = 0; how < 4; how++) {
    long a[3], b[3];
    sync_file = how & 1, sync_dir = how >> 1;
    syncfs(dir);
    usleep(200000);
    stat_of(argv[2], a);
    for (int i = 0; i < n; i++) {
      struct timespec s, e;
      clock_gettime(CLOCK_MONOTONIC, &s);
      if (save(dir, "config", "config.tmp", text, sizeof text) < 0) { perror("save"); return 1; }
      clock_gettime(CLOCK_MONOTONIC, &e);
      us[i] = (e.tv_sec - s.tv_sec) * 1e6 + (e.tv_nsec - s.tv_nsec) / 1e3;
    }
    stat_of(argv[2], b);
    qsort(us, n, sizeof *us, cmp);
    printf("{\"fsync_file\":%d,\"fsync_dir\":%d,\"writes\":%.2f,\"kib\":%.1f,\"flushes\":%.2f,\"us\":%.1f}\n",
           sync_file, sync_dir, (b[0] - a[0]) / (double)n, (b[1] - a[1]) / 2.0 / n, (b[2] - a[2]) / (double)n, us[n / 2]);
  }
}
