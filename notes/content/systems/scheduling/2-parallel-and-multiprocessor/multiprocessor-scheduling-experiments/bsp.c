// bsp.c: a bulk-synchronous program. T threads each run S supersteps of a
// fixed amount of CPU-bound work, separated by a barrier.
// usage: bsp <threads> <steps> <iters_per_step> <spin|block> <cpus|any>
//   cpus: comma list, thread i is pinned to cpus[i % n]; "any" leaves the
//   inherited affinity (set it with taskset).
// prints one line: wall seconds, per-thread CPU seconds, per-thread seconds
// spent in the barrier.
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <immintrin.h>

static int T, S, spin;
static long iters;
static int cpus[64], ncpus;
static pthread_barrier_t pbar;
static _Atomic int count;
static _Atomic int sense;
static double cpu_s[64], wait_s[64];
static volatile uint64_t sink;

static double now(clockid_t c) {
  struct timespec ts; clock_gettime(c, &ts);
  return ts.tv_sec + ts.tv_nsec * 1e-9;
}

static void spin_barrier(int *local) {
  *local = !*local;
  if (atomic_fetch_add(&count, 1) == T - 1) {
    atomic_store(&count, 0);
    atomic_store(&sense, *local);
  } else {
    while (atomic_load_explicit(&sense, memory_order_acquire)
           != *local) _mm_pause();
  }
}

static void *worker(void *arg) {
  int id = (int)(intptr_t)arg, local = 0;
  if (ncpus) {
    cpu_set_t set; CPU_ZERO(&set); CPU_SET(cpus[id % ncpus], &set);
    if (pthread_setaffinity_np(pthread_self(), sizeof set, &set)) { perror("affinity"); exit(1); }
  }
  uint64_t x = id + 1; double waited = 0;
  for (int s = 0; s < S; s++) {
    for (long i = 0; i < iters; i++) x = x * 6364136223846793005ULL + 1442695040888963407ULL;
    double t0 = now(CLOCK_MONOTONIC);
    if (spin) spin_barrier(&local); else pthread_barrier_wait(&pbar);
    waited += now(CLOCK_MONOTONIC) - t0;
  }
  sink += x;
  cpu_s[id] = now(CLOCK_THREAD_CPUTIME_ID);
  wait_s[id] = waited;
  return NULL;
}

int main(int argc, char **argv) {
  if (argc != 6) { fprintf(stderr, "usage: bsp threads steps iters spin|block cpus|any\n"); return 2; }
  T = atoi(argv[1]); S = atoi(argv[2]); iters = atol(argv[3]); spin = !strcmp(argv[4], "spin");
  if (strcmp(argv[5], "any")) {
    char *p = strtok(argv[5], ",");
    while (p) { cpus[ncpus++] = atoi(p); p = strtok(NULL, ","); }
  }
  pthread_barrier_init(&pbar, NULL, T);
  pthread_t th[64];
  double t0 = now(CLOCK_MONOTONIC);
  for (int i = 0; i < T; i++) pthread_create(&th[i], NULL, worker, (void *)(intptr_t)i);
  for (int i = 0; i < T; i++) pthread_join(th[i], NULL);
  double wall = now(CLOCK_MONOTONIC) - t0;
  printf("wall=%.4f", wall);
  for (int i = 0; i < T; i++) printf(" cpu%d=%.4f wait%d=%.4f", i, cpu_s[i], i, wait_s[i]);
  printf("\n");
  return 0;
}
