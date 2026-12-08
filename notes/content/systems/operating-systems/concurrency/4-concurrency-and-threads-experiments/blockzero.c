// OSPP's blockzero: zero a buffer with k threads, each memset()ing one
// contiguous slice, timing thread creation and join together with the work.
// The buffer is touched first so page faults are not counted.
//
//   blockzero <MiB> <threads> <runs>
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

struct params { unsigned char *buf; size_t len; };

static void *go(void *arg) {
  struct params *p = arg;
  memset(p->buf, 0, p->len);
  return NULL;
}

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: blockzero <MiB> <threads> <runs>\n"); return 1; }
  size_t len = (size_t)atol(argv[1]) << 20;
  int k = atoi(argv[2]);
  int runs = atoi(argv[3]);
  unsigned char *buf = mmap(NULL, len, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_POPULATE, -1, 0);
  if (buf == MAP_FAILED) { perror("mmap"); return 1; }
  memset(buf, 1, len);
  pthread_t th[64];
  struct params ps[64];
  for (int r = 0; r < runs; r++) {
    memset(buf, 1, len);
    double t0 = now_ns();
    for (int i = 0; i < k; i++) {
      ps[i].buf = buf + i * (len / k);
      ps[i].len = len / k;
      pthread_create(&th[i], NULL, go, &ps[i]);
    }
    for (int i = 0; i < k; i++) pthread_join(th[i], NULL);
    double dt = now_ns() - t0;
    for (size_t i = 0; i < len; i += 4096) if (buf[i]) { fprintf(stderr, "not zero\n"); return 1; }
    printf("{\"test\":\"blockzero\",\"mib\":%zu,\"threads\":%d,\"run\":%d,\"ms\":%.3f}\n", len >> 20, k, r, dt / 1e6);
  }
  return 0;
}
