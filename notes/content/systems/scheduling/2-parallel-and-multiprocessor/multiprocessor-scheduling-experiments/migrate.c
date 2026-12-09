// migrate.c: the cost of refilling a working set after a thread moves to
// another core. The working set is a random cyclic chain of 64-byte lines.
// For each repetition: warm the set on core A, time one pass there (warm),
// move to core B and time the first pass (after migration) and a second
// pass (warm again), then flush the set with clflush and time a pass from
// DRAM. Two kinds of pass: "chase" follows the chain (one dependent miss at
// a time); "stream" sums the lines in address order (misses overlap).
// usage: migrate <cpuA> <cpuB> <bytes> <reps>
// prints: bytes kind warmA migrated warmB flushed (ns per line, per rep)
#define _GNU_SOURCE
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <immintrin.h>

#define LINE 64
typedef struct node { struct node *next; char pad[LINE - sizeof(void *)]; } node;

static double now(void) {
  struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec * 1e9 + ts.tv_nsec;
}
static void pin(int cpu) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("affinity"); exit(1); }
  sched_yield();
}
static volatile uintptr_t sink;
static node *start;
static size_t n;
static node *arr;

static double chase(void) {
  double t0 = now(); node *p = start;
  for (size_t i = 0; i < n; i++) p = p->next;
  sink += (uintptr_t)p; return (now() - t0) / n;
}
static double stream(void) {
  double t0 = now(); uintptr_t s = 0;
  for (size_t i = 0; i < n; i++) s += (uintptr_t)arr[i].next;
  sink += s; return (now() - t0) / n;
}
static void flush(void) {
  for (size_t i = 0; i < n; i++) _mm_clflush(&arr[i]);
  _mm_mfence();
}

int main(int argc, char **argv) {
  if (argc != 5) { fprintf(stderr, "usage: migrate cpuA cpuB bytes reps\n"); return 2; }
  int a = atoi(argv[1]), b = atoi(argv[2]), reps = atoi(argv[4]);
  size_t bytes = strtoull(argv[3], 0, 10);
  n = bytes / LINE;
  arr = aligned_alloc(4096, n * LINE);
  size_t *perm = malloc(n * sizeof *perm);
  srand(42);
  for (size_t i = 0; i < n; i++) perm[i] = i;
  for (size_t i = n - 1; i > 0; i--) { size_t j = (((size_t)rand() << 16) ^ rand()) % (i + 1); size_t t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (size_t i = 0; i < n; i++) arr[perm[i]].next = &arr[perm[(i + 1) % n]];
  start = &arr[perm[0]];
  double (*pass[2])(void) = { chase, stream };
  const char *name[2] = { "chase", "stream" };
  for (int r = 0; r < reps; r++)
    for (int k = 0; k < 2; k++) {
      pin(a); pass[k](); pass[k](); pass[k]();
      double wa = pass[k]();
      pin(b);
      double mig = pass[k](), wb = pass[k]();
      flush();
      double fl = pass[k]();
      printf("%zu %s %.2f %.2f %.2f %.2f\n", bytes, name[k], wa, mig, wb, fl);
    }
  return 0;
}
