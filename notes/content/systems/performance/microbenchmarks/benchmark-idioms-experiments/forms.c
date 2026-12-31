// The same loop with each kind of asm statement, and what is left of it.
//   ./forms.sh prints the loops that GCC emits and times them.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <x86intrin.h>

#define KEEP(x) asm volatile("" : : "r"(x))        // x has to exist here
#define HIDE(x) asm volatile("" : "+r"(x))         // and afterwards it may be anything
#define BARRIER() asm volatile("" : : : "memory")  // so may everything in memory

// A chain: every multiplication needs the one before. The result isn't used.
#define CHAIN(name, statement) \
  __attribute__((noipa)) void name(long n, long k) { \
    long x = 1; \
    for (long i = 0; i < n; i++) { x *= k; statement; } \
  }
CHAIN(chain_bare, )
CHAIN(chain_empty, asm volatile(""))
CHAIN(chain_memory, BARRIER())
CHAIN(chain_dropped, asm("" : "+r"(x)))  // no volatile: deleted with x
CHAIN(chain_keep, KEEP(x))
CHAIN(chain_hide, HIDE(x))
CHAIN(chain_2, HIDE(x); x *= k; HIDE(x))
__attribute__((noipa)) void chain_volatile(long n, long k) {
  volatile long x = 1;
  for (long i = 0; i < n; i++) x *= k;
}

// The same division every time.
__attribute__((noipa)) void divide_keep(long n, long a, long b) {
  for (long i = 0; i < n; i++) {
    long q = a / b;
    KEEP(q);
  }
}
__attribute__((noipa)) void divide_hide(long n, long a, long b) {
  for (long i = 0; i < n; i++) {
    HIDE(a);
    long q = a / b;
    KEEP(q);
  }
}

// Stores to a buffer that nothing reads.
__attribute__((noipa)) void fill_bare(void) {
  long a[64];
  for (long i = 0; i < 64; i++) a[i] = i;
}
__attribute__((noipa)) void fill_memory(void) {
  long a[64];
  for (long i = 0; i < 64; i++) a[i] = i;
  BARRIER();
}
__attribute__((noipa)) void fill_pointer(void) {
  long a[64];
  for (long i = 0; i < 64; i++) a[i] = i;
  asm volatile("" : : "r"(a) : "memory");
}

// A sum with the statement after the loop and inside it.
__attribute__((noipa)) void sum_after(const long *a, long n) {
  long s = 0;
  for (long i = 0; i < n; i++) s += a[i];
  KEEP(s);
}
__attribute__((noipa)) void sum_inside(const long *a, long n) {
  long s = 0;
  for (long i = 0; i < n; i++) { s += a[i]; HIDE(s); }
}

// One division between two readings of the counter.
__attribute__((noipa)) uint64_t between_bare(long a, long b, long *out) {
  uint64_t t0 = __rdtsc();
  long q = a / b;
  uint64_t t1 = __rdtsc();
  *out = q;
  return t1 - t0;
}
__attribute__((noipa)) uint64_t between_memory(long a, long b, long *out) {
  uint64_t t0 = __rdtsc();
  BARRIER();
  long q = a / b;
  BARRIER();
  uint64_t t1 = __rdtsc();
  *out = q;
  return t1 - t0;
}
__attribute__((noipa)) uint64_t between_kept(long a, long b, long *out) {
  uint64_t t0 = __rdtsc();
  HIDE(a);
  long q = a / b;
  KEEP(q);
  uint64_t t1 = __rdtsc();
  *out = q;
  return t1 - t0;
}

// The helpers that are called, or not.
__attribute__((noinline)) static long square_noinline(long x) { return x * x; }
__attribute__((noipa)) static long square_noipa(long x) { return x * x; }
void call_noinline(void) { square_noinline(7); }
void call_noipa(void) { square_noipa(7); }

// Core cycles from a chain of dependent additions, one cycle each.
__attribute__((noipa)) static void cycles(long n) {
  long x = 0;
  for (long i = 0; i < n; i++)
    asm volatile("add $1,%0\nadd $1,%0\nadd $1,%0\nadd $1,%0\nadd $1,%0\n"
                 "add $1,%0\nadd $1,%0\nadd $1,%0\nadd $1,%0\nadd $1,%0" : "+r"(x));
}

static int less(const void *a, const void *b) {
  double x = *(double *)a, y = *(double *)b;
  return (x > y) - (x < y);
}

#ifdef MAIN
enum { RUNS = 41 };
#define N 1000000L
int main(void) {
  static long a[1024];
  for (int i = 0; i < 1024; i++) a[i] = i;
  const char *name[] = {"nothing", "asm volatile(\"\")", "\"memory\"", "\"r\"(x)", "\"+r\"(x)",
                        "two multiplications", "volatile long x", "divide, \"r\"(q)", "divide, \"+r\"(a) too",
                        "sum, after", "sum, inside"};
  static double t[11][RUNS], ratio[RUNS];
  for (int r = 0; r < RUNS; r++) {
    uint64_t t0 = __rdtsc();
    cycles(N / 10);
    double per = (double)N / (__rdtsc() - t0);  // core cycles in one tick of the counter
    ratio[r] = per;
    for (int k = 0; k < 11; k++) {
      t0 = __rdtsc();
      switch (k) {
        case 0: chain_bare(N, 3); break;
        case 1: chain_empty(N, 3); break;
        case 2: chain_memory(N, 3); break;
        case 3: chain_keep(N, 3); break;
        case 4: chain_hide(N, 3); break;
        case 5: chain_2(N, 3); break;
        case 6: chain_volatile(N, 3); break;
        case 7: divide_keep(N, 1000003, 7); break;
        case 8: divide_hide(N, 1000003, 7); break;
        case 9: for (int i = 0; i < 1000; i++) sum_after(a, 1000); break;
        case 10: for (int i = 0; i < 1000; i++) sum_inside(a, 1000); break;
      }
      t[k][r] = (double)(__rdtsc() - t0) * per / N;
    }
  }
  qsort(ratio, RUNS, sizeof(double), less);
  printf("core cycles per tick %.3f (%.3f to %.3f)\n", ratio[RUNS / 2], ratio[0], ratio[RUNS - 1]);
  for (int k = 0; k < 11; k++) {
    qsort(t[k], RUNS, sizeof(double), less);
    printf("%-24s %6.2f cycles a step (quartiles %.2f, %.2f)\n", name[k], t[k][RUNS / 2], t[k][RUNS / 4], t[k][3 * RUNS / 4]);
  }
}
#endif
