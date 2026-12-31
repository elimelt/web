// A known piece of work between two readings of the counter, with and without a fence in each of four places.
//   gcc -O2 fences.c -o fences && taskset -c 2 ./fences
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <x86intrin.h>

// Three chains of multiplications, 3 cycles each. No chain needs another's result.
#ifndef E
#define E 40
#endif
#define STR_(x) #x
#define STR(x) STR_(x)
#define EARLIER ".rept " STR(E) "\n imul $3, %%r8, %%r8\n .endr\n"   // 3E cycles: 120
#define TIMED ".rept 30\n imul $3, %%r9, %%r9\n .endr\n"     // 90 cycles
#define LATER ".rept 60\n imul $3, %%r10, %%r10\n .endr\n"   // 180 cycles
#define ON "lfence\n"
#define OFF ""
#define READ(lo, hi) "rdtsc\n mov %%rax, " lo "\n mov %%rdx, " hi "\n"

#define MEASURE(name, a, b, c, d, work, second) \
  __attribute__((noipa)) uint64_t name(void) { \
    uint64_t l0, h0, l1, h1; \
    asm volatile("lfence\n" EARLIER a READ("%0", "%1") b work c second("%2", "%3") d LATER "lfence\n" \
                 : "=&r"(l0), "=&r"(h0), "=&r"(l1), "=&r"(h1) \
                 : : "rax", "rcx", "rdx", "r8", "r9", "r10", "cc", "memory"); \
    return (h1 << 32 | l1) - (h0 << 32 | l0); \
  }
#define READP(lo, hi) "rdtscp\n mov %%rax, " lo "\n mov %%rdx, " hi "\n"
#define PAIR(n, a, b, c, d) MEASURE(m##n, a, b, c, d, TIMED, READ) MEASURE(z##n, a, b, c, d, "", READ)
PAIR(0, OFF, OFF, OFF, OFF)  PAIR(1, ON, OFF, OFF, OFF)
PAIR(2, OFF, ON, OFF, OFF)   PAIR(3, ON, ON, OFF, OFF)
PAIR(4, OFF, OFF, ON, OFF)   PAIR(5, ON, OFF, ON, OFF)
PAIR(6, OFF, ON, ON, OFF)    PAIR(7, ON, ON, ON, OFF)
PAIR(8, OFF, OFF, OFF, ON)   PAIR(9, ON, OFF, OFF, ON)
PAIR(10, OFF, ON, OFF, ON)   PAIR(11, ON, ON, OFF, ON)
PAIR(12, OFF, OFF, ON, ON)   PAIR(13, ON, OFF, ON, ON)
PAIR(14, OFF, ON, ON, ON)    PAIR(15, ON, ON, ON, ON)
MEASURE(mp, ON, ON, OFF, ON, TIMED, READP) MEASURE(zp, ON, ON, OFF, ON, "", READP)
static uint64_t (*const with[])(void) = {m0, m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12, m13, m14, m15, mp};
static uint64_t (*const without[])(void) = {z0, z1, z2, z3, z4, z5, z6, z7, z8, z9, z10, z11, z12, z13, z14, z15, zp};

static int less(const void *a, const void *b) {
  double x = *(double *)a, y = *(double *)b;
  return (x > y) - (x < y);
}
enum { RUNS = 20001 };
static double s[RUNS], s2[RUNS];
static double median(double *a) { qsort(a, RUNS, sizeof *a, less); return a[RUNS / 2]; }

// Core cycles in one tick: a million dependent additions.
static double per_tick(void) {
  uint64_t t0 = __rdtsc();
  long x = 0;
  for (long i = 0; i < 100000; i++) asm volatile(".rept 10\n add $1, %0\n .endr" : "+r"(x));
  return 1e6 / (double)(__rdtsc() - t0);
}

int main(void) {
  printf("fences  with the work  without (medians of %d, ticks)  core cycles per tick\n", RUNS);
  for (int k = 0; k < 17; k++) {
    for (int r = 0; r < RUNS; r++) { s[r] = with[k](); s2[r] = without[k](); }
    double q1, q3, m = median(s);
    q1 = s[RUNS / 4]; q3 = s[3 * RUNS / 4];
    if (k < 16) printf("%c%c%c%c   ", k & 1 ? 'a' : '-', k & 2 ? 'b' : '-', k & 4 ? 'c' : '-', k & 8 ? 'd' : '-');
    else printf("rdtscp ");
    printf("%6.0f (%.0f, %.0f) %6.0f  %.3f\n", m, q1, q3, median(s2), per_tick());
  }
}
