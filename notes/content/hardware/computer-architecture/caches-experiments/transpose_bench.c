// transpose_bench.c: time the naive transpose of transpose.c on real hardware,
// N x N doubles with row pitch P, to compare a power-of-two pitch with a
// padded one. Prints one JSON line per repetition: ns per element.
//
//   gcc -O2 -o transpose_bench transpose_bench.c
//   ./transpose_bench N P REPS
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

__attribute__((noinline)) static void transpose(double *dst, const double *src, int n, int pitch) {
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++)
      dst[(size_t)j * pitch + i] = src[(size_t)i * pitch + j];
}

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

int main(int argc, char **argv) {
  int n = atoi(argv[1]), pitch = atoi(argv[2]), reps = atoi(argv[3]);
  size_t bytes = (size_t)n * pitch * sizeof(double);
  double *src = aligned_alloc(4096, (bytes + 4095) / 4096 * 4096);
  double *dst = aligned_alloc(4096, (bytes + 4095) / 4096 * 4096);
  for (size_t k = 0; k < (size_t)n * pitch; k++) { src[k] = (double)k; dst[k] = 0; }
  int inner = (int)(4e7 / ((double)n * n)) + 1;  // about 40 M elements per timing
  for (int r = 0; r < reps + 1; r++) {
    double t0 = now_ns();
    for (int k = 0; k < inner; k++) transpose(dst, src, n, pitch);
    double t1 = now_ns();
    if (r > 0)  // the first repetition is a warm-up
      printf("{\"exp\":\"transpose\",\"n\":%d,\"pitch\":%d,\"rep\":%d,\"ns_per_elem\":%.4f,\"check\":%.0f}\n",
             n, pitch, r - 1, (t1 - t0) / ((double)inner * n * n), dst[(size_t)(n - 1) * pitch + 1]);
  }
  return 0;
}
