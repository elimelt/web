/* One indirect call, always to the same function.
 * gcc -O2 -fcf-protection=none jumps.c -o plain
 * gcc -O2 -fcf-protection=none -mindirect-branch=thunk -mindirect-branch-register jumps.c -o retpoline */
#include <stdio.h>
#include <time.h>

__attribute__((noinline)) static long step(long x) { return x + 1; }
long (*volatile slot)(long) = step;

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

int main(void) {
  const long n = 100000000;
  for (int r = 0; r < 5; r++) {
    long x = 0;
    double start = now();
    for (long i = 0; i < n; i++) x = slot(x);
    printf("%.2f\n", (now() - start) / n);
    if (x != n) return 1;
  }
}
