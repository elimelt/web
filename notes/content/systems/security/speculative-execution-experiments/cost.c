// Cost of the three bounds-check variants of leak.c on in-bounds calls.
// Each victim is called N times with x cycling through 0..15 (always in
// bounds, so the branch is predicted correctly); reports ns per call.
// Usage: cost N
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <x86intrin.h>
unsigned int array1_size = 16;
uint8_t array1[160] = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16};
uint8_t array2[256 * 64];
volatile uint8_t temp = 0;
__attribute__((noinline)) void victim_plain(size_t x) {
  if (x < array1_size) temp &= array2[array1[x] * 64];
}
__attribute__((noinline)) void victim_lfence(size_t x) {
  if (x < array1_size) { _mm_lfence(); temp &= array2[array1[x] * 64]; }
}
__attribute__((noinline)) void victim_mask(size_t x) {
  size_t size = array1_size;
  if (x < size) {
    size_t mask = (size_t)((long)(x - size) >> 63);
    temp &= array2[array1[x & mask] * 64];
  }
}
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
int main(int argc, char **argv) {
  long n = argc > 1 ? atol(argv[1]) : 100000000;
  void (*v[3])(size_t) = {victim_plain, victim_lfence, victim_mask};
  const char *name[3] = {"plain", "lfence", "mask"};
  for (int k = 0; k < 3; k++) {
    for (long i = 0; i < n / 10; i++) v[k](i & 15);
    double t0 = now();
    for (long i = 0; i < n; i++) v[k](i & 15);
    double t1 = now();
    printf("{\"mode\":\"%s\",\"calls\":%ld,\"ns_per_call\":%.3f}\n", name[k], n, (t1 - t0) / n);
  }
  return 0;
}
