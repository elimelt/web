/* The same random walk through memory, timed twice: once with every address
   read out of the last answer, once with all addresses known beforehand.
   gcc -O2 chase.c -o chase
   ./chase <array MB> [4k|2m]     (needs twice the array: the second loop reads a list)
   Pin it to one core: taskset -c 0 ./chase 4096 4k */
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

/* Kept out of main, so that the timed loops are the ones printed. */
__attribute__((noinline)) static size_t chase(const size_t *, size_t);
__attribute__((noinline)) static size_t visit(const size_t *, size_t, const size_t *);

/* A number from 0 to m - 1 (splitmix64; the bias is under 2^-32). */
static uint64_t seed = 1;
static size_t below(size_t m) {
  uint64_t z = (seed += 0x9e3779b97f4a7c15u);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9u;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebu;
  return (z ^ (z >> 31)) % m;
}

/* Sattolo's shuffle: one cycle through all n entries. */
static void link_up(size_t *next, size_t n) {
  for (size_t i = 0; i < n; i++)
    next[i] = i;
  for (size_t i = n - 1; i > 0; i--) {
    size_t j = below(i); /* 0 to i - 1 */
    size_t old = next[i];
    next[i] = next[j];
    next[j] = old;
  }
}

/* Each load returns the next address. */
static size_t chase(const size_t *next, size_t n) {
  size_t i = 0;
  for (size_t k = 0; k < n; k++)
    i = next[i];
  return i;
}

/* The same addresses in the same order, from a list. */
static size_t visit(const size_t *next, size_t n,
                    const size_t *order) {
  size_t sum = 0;
  for (size_t k = 0; k < n; k++)
    sum += next[order[k]];
  return sum;
}

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static size_t *get(size_t bytes, int huge) {
  size_t *p = aligned_alloc(1 << 21, bytes);
  if (!p) { perror("aligned_alloc"); exit(1); }
  madvise(p, bytes, huge ? MADV_HUGEPAGE : MADV_NOHUGEPAGE);
  memset(p, 1, bytes);
  return p;
}

/* How much of this process really sits on 2 MB pages, in MB. */
static size_t huge_mb(void) {
  FILE *f = fopen("/proc/self/smaps_rollup", "r");
  char line[256];
  size_t kb = 0;
  while (f && fgets(line, sizeof line, f))
    if (sscanf(line, "AnonHugePages: %zu", &kb) == 1) break;
  if (f) fclose(f);
  return kb >> 10;
}

#ifndef CHECK
int main(int argc, char **argv) {
  size_t mb = argc > 1 ? strtoull(argv[1], 0, 10) : 1024;
  int huge = argc > 2 && !strcmp(argv[2], "2m");
  size_t bytes = mb < 2 ? 1 << 21 : (mb / 2) << 21, n = bytes / sizeof(size_t);
  size_t *next = get(bytes, huge), *order = get(bytes, huge);

  link_up(next, n);
  size_t i = 0;
  for (size_t k = 0; k < n; k++, i = next[i])
    order[k] = i;

  double t0 = now();
  size_t end = chase(next, n);
  double t1 = now();
  size_t sum = visit(next, n, order);
  double t2 = now();

  /* A full cycle ends where it began, and visits 0 + 1 + ... + n - 1. */
  if (end != 0 || sum != n / 2 * (n - 1)) return puts("wrong answer"), 1;
  printf("%zu MB, asked for %s pages: chase %.2f, list %.2f ns per access\n",
         bytes >> 20, huge ? "2 MB" : "4 KB", (t1 - t0) / n, (t2 - t1) / n);
  printf("on 2 MB pages: %zu of %zu MB (array and list)\n", huge_mb(), bytes >> 19);
}
#endif
