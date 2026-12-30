// Checks every kernel of the benchmarks against plain scalar loops: same
// arrays afterwards, nothing written past the end, for 1 to 4 threads.
// gcc -O3 -march=native -fopenmp check_kernels.c -o check && ./check
#define NO_MAIN
#include "split_bench.c"

#define PAD 64
static double *a0, *b0, *c0;

static void fill(double *v, size_t n, double seed) {
  for (size_t i = 0; i < n + PAD; i++) v[i] = seed + 0.25 * (double)(i % 1000);
}

static void compare(const char *what, const double *got, const double *want,
                    size_t n) {
  for (size_t i = 0; i < n + PAD; i++)
    if (got[i] != want[i]) {
      printf("%s: element %zu is %g, not %g\n", what, i, got[i], want[i]);
      exit(1);
    }
}

int main(void) {
  const size_t max = 40000;
  double **all[] = {&A, &B, &C, &a0, &b0, &c0};
  for (int i = 0; i < 6; i++) *all[i] = alloc_array((max + PAD) * 8);
  int checks = 0;
  for (int threads = 1; threads <= 4; threads++) {
    omp_set_num_threads(threads);
    for (size_t lines = threads; lines * 8 <= max; lines = lines * 3 + threads) {
      size_t n = lines / threads * threads * 8;
      for (int k = 0; k < K_COUNT + S_COUNT; k++) {
        fill(A, max, 1), fill(B, max, 2), fill(C, max, 3);
        fill(a0, max, 1), fill(b0, max, 2), fill(c0, max, 3);
        if (k < K_COUNT) run(k, n, 1);
        else split(k - K_COUNT, n);
        for (size_t i = 0; i < n; i++) {
          if (k == K_COPY || k == K_COPY_NT) c0[i] = a0[i];
          if (k == K_TRIAD || k == K_TRIAD_NT) a0[i] = b0[i] + 3.0 * c0[i];
          if (k == K_COUNT + S_UPDATE) a0[i] += 3.0 * b0[i];
          if (k == K_COUNT + S_FILL_NT) a0[i] = 3.0;
        }
        const char *name = k < K_COUNT ? kname[k] : sname[k - K_COUNT];
        compare(name, A, a0, n), compare(name, B, b0, n), compare(name, C, c0, n);
        if (k == K_COUNT + S_READ2) {
          double want = 0;
          for (size_t i = 0; i < n; i++) want += a0[i] + b0[i];
          if (total != want) return printf("read2 %g, not %g\n", total, want), 1;
        }
        checks++;
      }
    }
  }
  printf("%d runs agree with the scalar loops\n", checks);
}
