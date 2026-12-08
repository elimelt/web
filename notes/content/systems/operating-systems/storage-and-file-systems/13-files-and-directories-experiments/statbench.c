// Time fstatat() path lookups.
//
//   statbench warm <dir> <calls> <reps> <path>...   ns per call, one line per rep
//   statbench once <dir> <path>                      ns for a single call, and its errno
//
// <path> is resolved relative to <dir>, which is opened first so that its own
// lookup is not timed. Build: cc -O2 -o statbench statbench.c
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>

static long long now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000000000LL + t.tv_nsec;
}

int main(int argc, char **argv) {
  if (argc < 4) return 2;
  int dfd = open(argv[2], O_PATH | O_DIRECTORY);
  if (dfd < 0) { perror(argv[2]); return 1; }
  struct stat st;
  if (!strcmp(argv[1], "once")) {
    long long t0 = now_ns();
    int r = fstatat(dfd, argv[3], &st, 0);
    long long t1 = now_ns();
    printf("%lld %d\n", t1 - t0, r == 0 ? 0 : errno);
    return 0;
  }
  long calls = atol(argv[3]);
  int reps = atoi(argv[4]);
  for (int p = 5; p < argc; p++) {
    for (long i = 0; i < calls / 10; i++) fstatat(dfd, argv[p], &st, 0);  // warm up
    printf("%s", argv[p]);
    for (int r = 0; r < reps; r++) {
      long long t0 = now_ns();
      for (long i = 0; i < calls; i++) fstatat(dfd, argv[p], &st, 0);
      long long t1 = now_ns();
      printf(" %.1f", (double)(t1 - t0) / calls);
    }
    printf("\n");
  }
  return 0;
}
