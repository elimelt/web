// One-way cache-line handoff latency between two CPUs: two pinned threads
// alternately write odd and even values to one 64-byte-aligned word. A short
// handoff time suggests the two vCPUs share a physical core (SMT siblings).
//   gcc -O2 -pthread -o pingpong pingpong.c && ./pingpong <cpuA> <cpuB>
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static _Alignas(64) _Atomic long word;
static int cpu[2];
#define ROUNDS 1000000

static void pin(int c) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("sched_setaffinity"); exit(1); }
}
static void *side(void *arg) {
  long me = (long)arg;
  pin(cpu[me]);
  for (long i = 0; i < 2 * ROUNDS + 2000; i += 2) {
    long want = i + me;
    while (atomic_load_explicit(&word, memory_order_acquire) != want) ;
    atomic_store_explicit(&word, want + 1, memory_order_release);
  }
  return NULL;
}
int main(int argc, char **argv) {
  cpu[0] = atoi(argv[1]); cpu[1] = atoi(argv[2]);
  pthread_t a, b;
  struct timespec t0, t1;
  clock_gettime(CLOCK_MONOTONIC, &t0);
  pthread_create(&a, NULL, side, (void *)0);
  pthread_create(&b, NULL, side, (void *)1);
  pthread_join(a, NULL); pthread_join(b, NULL);
  clock_gettime(CLOCK_MONOTONIC, &t1);
  double ns = ((t1.tv_sec - t0.tv_sec) * 1e9 + (t1.tv_nsec - t0.tv_nsec)) / (2.0 * ROUNDS + 2000);
  printf("{\"cpus\":[%d,%d],\"ns_per_handoff\":%.1f}\n", cpu[0], cpu[1], ns);
  return 0;
}
