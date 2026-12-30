// The three numbers for the figure, on your machine, in ns per element:
//   cc -O2 branch_bench.c -o branch_bench && ./branch_bench 64
// 64 is the size of the array in MB. "./branch_bench 64 sweep" also times
// the branch with 0, 5, ... 100% of a shuffled array passing the test.
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

enum { PASSES = 9 };
static const uint64_t THRESHOLD = 1u << 20;
static volatile uint64_t sink;

// The empty asm keeps the compiler from replacing this branch.
static uint64_t sum_if(const uint64_t *array, size_t n) {
  uint64_t sum = 0;
  for (size_t i = 0; i < n; i++) {
    if (array[i] < THRESHOLD) {
      __asm__ volatile("" : "+r"(sum));
      sum += array[i];
    }
  }
  return sum;
}

static uint64_t sum_mask(const uint64_t *array, size_t n) {
  uint64_t sum = 0;
  for (size_t i = 0; i < n; i++) {
    uint64_t mask = -(uint64_t)(array[i] < THRESHOLD);
    sum += array[i] & mask;
  }
  return sum;
}

static uint64_t state = 88172645463325252u;
static uint64_t rnd(void) {
  state ^= state << 13;
  state ^= state >> 7;
  return state ^= state << 17;
}

// Elements that pass first, the others after them.
static void fill(uint64_t *array, size_t n, double share) {
  size_t pass = (size_t)(share * (double)n + 0.5);
  for (size_t i = 0; i < n; i++)
    array[i] = (rnd() >> 44) + (i < pass ? 0 : THRESHOLD);
}

static void shuffle(uint64_t *array, size_t n) {
  for (size_t i = n - 1; i > 0; i--) {
    size_t j = rnd() % (i + 1);
    uint64_t t = array[i];
    array[i] = array[j];
    array[j] = t;
  }
}

static double once(uint64_t (*f)(const uint64_t *, size_t),
                   const uint64_t *array, size_t n) {
  struct timespec a, b;
  clock_gettime(CLOCK_MONOTONIC, &a);
  sink = f(array, n);
  clock_gettime(CLOCK_MONOTONIC, &b);
  return ((b.tv_sec - a.tv_sec) * 1e9 + (b.tv_nsec - a.tv_nsec)) / (double)n;
}

static int by_size(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return (x > y) - (x < y);
}

static void report(const char *name, double *t) {
  qsort(t, PASSES, sizeof *t, by_size);
  printf("%-28s %6.2f   (%.2f to %.2f)\n", name, t[PASSES / 2], t[0],
         t[PASSES - 1]);
}

int main(int argc, char **argv) {
  double mb = argc > 1 ? atof(argv[1]) : 64;
  size_t n = (size_t)(mb * (1 << 20) / sizeof(uint64_t));
  if (n < 2) return fprintf(stderr, "usage: branch_bench MB [sweep]\n"), 1;
  uint64_t *split = malloc(n * sizeof *split);
  uint64_t *mixed = malloc(n * sizeof *mixed);
  if (!split || !mixed) return fprintf(stderr, "not enough memory\n"), 1;

  double t[3][PASSES];
  fill(split, n, 0.5);
  memcpy(mixed, split, n * sizeof *mixed);
  for (int p = 0; p < PASSES; p++) {
    // A new order each time, so that no pass can be learned from the last.
    shuffle(mixed, n);
    t[0][p] = once(sum_if, split, n);
    t[1][p] = once(sum_if, mixed, n);
    t[2][p] = once(sum_mask, mixed, n);
  }
  if (sum_if(split, n) != sum_if(mixed, n) ||
      sum_if(split, n) != sum_mask(mixed, n))
    return fprintf(stderr, "the sums differ\n"), 1;
  printf("ns per element, median of %d passes (lowest to highest)\n", PASSES);
  report("branch, passing half first", t[0]);
  report("branch, random order", t[1]);
  report("mask, random order", t[2]);

  if (argc > 2 && !strcmp(argv[2], "sweep"))
    for (int percent = 0; percent <= 100; percent += 5) {
      char name[32];
      snprintf(name, sizeof name, "random order, %d%% pass", percent);
      fill(mixed, n, percent / 100.0);
      for (int p = 0; p < PASSES; p++) {
        shuffle(mixed, n);
        t[0][p] = once(sum_if, mixed, n);
      }
      report(name, t[0]);
    }
}
