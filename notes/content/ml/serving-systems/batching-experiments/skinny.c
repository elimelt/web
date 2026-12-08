// Y = X Wt^T for a short X (M rows, M small), with Wt stored N x K (one row per
// output column), so each weight byte is read from memory once per call and a
// block of up to 4 x 4 dot products accumulates in AVX-512 registers.
// Adapted from ../performance-modeling/skinny.c as a shared library for ctypes.
// Build: gcc -O3 -march=native -fopenmp -shared -fPIC skinny.c -o libskinny.so
// Needs K % 16 == 0 and N % 4 == 0.
#include <immintrin.h>

#define BLOCK(MR)                                                                          \
  static void block##MR(const float *X, const float *Wt, float *Y, long K, long N, long m0, \
                        long n0) {                                                         \
    __m512 acc[MR][4];                                                                     \
    for (int i = 0; i < MR; i++)                                                           \
      for (int j = 0; j < 4; j++) acc[i][j] = _mm512_setzero_ps();                         \
    for (long k = 0; k < K; k += 16) {                                                     \
      __m512 w[4];                                                                         \
      for (int j = 0; j < 4; j++) w[j] = _mm512_loadu_ps(Wt + (n0 + j) * K + k);           \
      for (int i = 0; i < MR; i++) {                                                       \
        __m512 x = _mm512_loadu_ps(X + (m0 + i) * K + k);                                  \
        for (int j = 0; j < 4; j++) acc[i][j] = _mm512_fmadd_ps(x, w[j], acc[i][j]);       \
      }                                                                                    \
    }                                                                                      \
    for (int i = 0; i < MR; i++)                                                           \
      for (int j = 0; j < 4; j++) Y[(m0 + i) * N + n0 + j] = _mm512_reduce_add_ps(acc[i][j]); \
  }
BLOCK(1)
BLOCK(2)
BLOCK(4)

void skinny(const float *X, const float *Wt, float *Y, long M, long K, long N) {
#pragma omp parallel for schedule(static)
  for (long n0 = 0; n0 < N; n0 += 4) {
    long m0 = 0;
    for (; m0 + 4 <= M; m0 += 4) block4(X, Wt, Y, K, N, m0, n0);
    for (; m0 + 2 <= M; m0 += 2) block2(X, Wt, Y, K, N, m0, n0);
    for (; m0 < M; m0++) block1(X, Wt, Y, K, N, m0, n0);
  }
}
