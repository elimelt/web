// Runs inside the guest: takes 512 MiB, gives it back, takes it again.
// Five times a second it prints the guest's own MemFree and MemTotal.
#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

static double t0;
static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec / 1e9;
}
static long meminfo(const char *key) {
  char line[256];
  long kb = -1;
  FILE *f = fopen("/proc/meminfo", "r");
  while (f && fgets(line, sizeof line, f))
    if (!strncmp(line, key, strlen(key))) { kb = atol(line + strlen(key)); break; }
  if (f) fclose(f);
  return kb;
}
static void say(const char *what) {
  printf("G %.2f %ld %ld %s\n", now() - t0, meminfo("MemFree:"), meminfo("MemTotal:"), what);
  fflush(stdout);
}
static void wait_for(double s, const char *what) {
  for (double end = now() + s; now() < end; usleep(200000)) say(what);
}
int main(int argc, char **argv) {
  size_t n = (size_t)atoi(argv[1]) << 20;
  t0 = now();
  wait_for(3, "idle");
  for (int round = 0; round < 2; round++) {
    char *p;
    while ((p = mmap(0, n, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0)) == MAP_FAILED) {
      say(errno == ENOMEM ? "refused-ENOMEM" : "refused");
      usleep(200000);
    }
    for (size_t i = 0; i < n; i += 4096) {
      p[i] = 1;
      if (i % (32 << 20) == 0) say("take");
    }
    wait_for(4, "hold");
    munmap(p, n);
    wait_for(8, "freed");
  }
}
