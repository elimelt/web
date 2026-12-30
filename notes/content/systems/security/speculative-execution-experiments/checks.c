/* What a fix costs when nothing is wrong: every index here is in bounds.
 * gcc -O2 checks.c -o checks; taskset -c 2 ./checks MODE RUNS
 * near: the sizes are in the cache. far: each size comes from memory.
 * chain: as far, and which table comes next depends on the last result. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

struct table { uint64_t size; char pad[56]; };

static inline uint32_t guess(uint64_t i, struct table *t, uint32_t *a) {
  if (i < t->size)
    return a[i];
  return 0;
}

static inline uint32_t fence(uint64_t i, struct table *t, uint32_t *a) {
  if (i < t->size) {
    __asm__ volatile("lfence" ::: "memory");
    return a[i];
  }
  return 0;
}

static inline uint32_t mask(uint64_t i, struct table *t, uint32_t *a) {
  uint64_t size = t->size, m;
  if (i < size) {
    __asm__ volatile("cmp %1,%2; sbb %0,%0"
                     : "=r"(m) : "r"(size), "r"(i) : "cc");
    return a[i & m];
  }
  return 0;
}

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

/* Each result is the next index. In the chain it also picks the next table. */
#define RUN(loop, name, link) \
  __attribute__((noinline)) static double loop##_##name(struct table *t, uint64_t tables, uint32_t *a, long n) { \
    uint64_t i = 1, r = 88172645463325252ull; \
    double start = now(); \
    for (long k = 0; k < n; k++) { \
      r = r * 6364136223846793005ull + 1442695040888963407ull link; \
      i = name(i, &t[(r >> 33) & (tables - 1)], a); \
    } \
    double took = now() - start; \
    if (i == 12345) puts(""); \
    return took / n; \
  }
RUN(free, guess, )
RUN(free, mask, )
RUN(free, fence, )
RUN(chain, guess, + i)
RUN(chain, mask, + i)
RUN(chain, fence, + i)

int main(int argc, char **argv) {
  const char *mode = argc > 1 ? argv[1] : "near";
  int far = strcmp(mode, "near") != 0;
  int chain = !strcmp(mode, "chain");
  int runs = argc > 2 ? atoi(argv[2]) : 5;
  uint64_t tables = far ? 1ull << 22 : 8;
  long n = far ? 3000000 : 50000000;
  struct table *t = mmap(0, tables * sizeof *t, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  static uint32_t a[1024];
  for (uint64_t i = 0; i < tables; i++) t[i].size = 1024;
  for (uint32_t i = 0; i < 1024; i++) a[i] = (i * 5 + 3) & 1023;
  for (int r = 0; r < runs; r++) {
    double g = (chain ? chain_guess : free_guess)(t, tables, a, n),
           m = (chain ? chain_mask : free_mask)(t, tables, a, n),
           f = (chain ? chain_fence : free_fence)(t, tables, a, n);
    printf("{\"mode\": \"%s\", \"guess\": %.2f, \"mask\": %.2f, \"fence\": %.2f}\n", mode, g, m, f);
  }
}
