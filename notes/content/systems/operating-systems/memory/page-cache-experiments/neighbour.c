// neighbour DIR SECONDS: a small program beside the big writer. Ten times a second it does three things and times each:
// appends 4 KiB to a log (l), appends 4 KiB to another file and calls fsync (f), and reads 4 KiB it has never read (r).
#define _GNU_SOURCE
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#define N 40000
static double t0, end;
static char dir[4096];
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e6 + t.tv_nsec / 1e3; }
static void *act(void *kind) {
  char k = *(char *)kind, path[4200], *b = aligned_alloc(4096, 4096), *out = malloc(1 << 20), *p = out;
  memset(b, 'n', 4096);
  sprintf(path, "%s/%c", dir, k == 'r' ? 'R' : k);
  int fd = open(path, k == 'r' ? O_RDONLY : O_WRONLY | O_CREAT | O_APPEND, 0600);
  if (k == 'r') posix_fadvise(fd, 0, 0, POSIX_FADV_RANDOM);
  unsigned long x = 1;
  for (int i = 0; now() - t0 < end; i++) {
    double a = now();
    if (k == 'r') { x = (x * 7919 + 13) % N; if (pread(fd, b, 4096, x * 4096) != 4096) perror("read"); }
    else { if (write(fd, b, 4096) != 4096) perror("write"); if (k == 'f') fsync(fd); }
    double d = now() - a;
    p += sprintf(p, "%c %.0f %.0f\n", k, a - t0, d);
    double rest = 100000 - d; if (rest > 0) usleep(rest);
  }
  return out;
}
int main(int argc, char **argv) {
  strcpy(dir, argv[1]); end = atof(argv[2]) * 1e6;
  char path[4200]; sprintf(path, "%s/R", dir);
  int fd = open(path, O_WRONLY | O_CREAT, 0600); char *b = calloc(N, 4096);
  if (write(fd, b, N * 4096L) < 0) perror("R");
  fsync(fd); posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED); close(fd); free(b);
  puts("ready"); fflush(stdout);
  t0 = now(); printf("t0 %.0f\n", t0);
  pthread_t t[3]; char *out;
  for (int i = 0; i < 3; i++) pthread_create(&t[i], 0, act, &"lfr"[i]);
  for (int i = 0; i < 3; i++) { pthread_join(t[i], (void **)&out); fputs(out, stdout); }
}
