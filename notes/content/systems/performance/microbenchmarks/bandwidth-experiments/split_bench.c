// Three more loops, to divide the note's two accounts of a core's limit.
//
//   read2    sum += a[i] + b[i]     two lines read
//   update   a[i] += s * b[i]       two read, one written
//   fill-nt  a[i] = s, streaming    one written, none read
//
// If a core is limited by lines it waits to read, update reads as fast as
// read2 does, and fill-nt isn't held to 19 GB/s. If every line costs the same,
// update moves about 19 GB/s of lines. If read2 beats the plain read, that one
// was held back by having a single array to follow.
//
// NOT RUN YET on a quiet machine. It needs one, and 6.1 GB of free memory:
//   gcc -O3 -march=native -mprefer-vector-width=512 -fopenmp split_bench.c -o split
//   OMP_PROC_BIND=close OMP_PLACES=cores ./split > split-results.jsonl
#define main bandwidth_bench_main
#include "../bandwidth_bench.c"
#undef main

enum { S_READ2, S_UPDATE, S_FILL_NT, S_COUNT };
static const char *sname[S_COUNT] = {"read2", "update", "fill-nt"};
static const int sread[S_COUNT] = {2, 2, 0}, swritten[S_COUNT] = {0, 1, 1};
static double total;

static void split(int k, size_t n) {
  double sum = 0;
#pragma omp parallel reduction(+ : sum)
  {
    size_t lo, hi;
    my_range(n, omp_get_thread_num(), omp_get_num_threads(), &lo, &hi);
    double *restrict a = A, *restrict b = B;
    const __m512d s = _mm512_set1_pd(3.0);
    if (k == S_READ2) {
      __m512d x = _mm512_setzero_pd(), y = x;
      for (size_t i = lo; i < hi; i += 8) {
        x = _mm512_add_pd(x, _mm512_load_pd(a + i));
        y = _mm512_add_pd(y, _mm512_load_pd(b + i));
      }
      sum = _mm512_reduce_add_pd(_mm512_add_pd(x, y));
    } else if (k == S_UPDATE) {
      for (size_t i = lo; i < hi; i++) a[i] += 3.0 * b[i];
    } else {
      for (size_t i = lo; i < hi; i += 8) _mm512_stream_pd(a + i, s);
      _mm_sfence();
    }
  }
  total = sum;
}

#ifndef NO_MAIN
int main(void) {
  const size_t n = (2UL << 30) / 8;
  A = alloc_array(n * 8), B = alloc_array(n * 8), C = alloc_array(n * 8);
#pragma omp parallel for schedule(static)
  for (size_t i = 0; i < n; i++) A[i] = B[i] = C[i] = 1.0;
  // Every pass runs all loops in turn, the note's read and copy-nt included.
  for (int pass = 0; pass < 15; pass++)
    for (int t = 1; t <= 4; t++)
      for (int k = 0; k < S_COUNT + 2; k++) {
        omp_set_num_threads(t);
        int old = k == S_COUNT ? K_READ : K_COPY_NT;
        size_t m = n / (32 * t) * (32 * t);
        double t0 = now_ns();
        if (k < S_COUNT) split(k, m);
        else run(old, m, 1);
        double ns = now_ns() - t0;
        int reads = k < S_COUNT ? sread[k] : 1;
        int writes = k < S_COUNT ? swritten[k] : old == K_COPY_NT;
        printf("{\"pass\":%d,\"kernel\":\"%s\",\"threads\":%d,"
               "\"read_gbs\":%.3f,\"written_gbs\":%.3f}\n",
               pass, k < S_COUNT ? sname[k] : kname[old], t,
               8.0 * m * reads / ns, 8.0 * m * writes / ns);
        fflush(stdout);
      }
}
#endif
