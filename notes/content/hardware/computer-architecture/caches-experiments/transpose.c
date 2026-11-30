// transpose.c: naive out-of-place transpose of an N x N matrix of doubles,
// stored with a row pitch of P doubles (P >= N). Run under Valgrind's lackey
// tool to record the kernel's data addresses:
//
//   gcc -O2 -o transpose transpose.c
//   valgrind --tool=lackey --trace-mem=yes --log-file=trace.txt ./transpose 64 64
//
// The program reads the variable `marker` immediately before and after the
// kernel, and prints marker's address and both matrices' base addresses, so
// the kernel's accesses can be cut out of the whole-program trace.
#include <stdio.h>
#include <stdlib.h>

volatile int marker;

__attribute__((noinline)) static void transpose(double *dst, const double *src,
                                                int n, int pitch) {
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++)
      dst[(size_t)j * pitch + i] = src[(size_t)i * pitch + j];
}

int main(int argc, char **argv) {
  int n = argc > 1 ? atoi(argv[1]) : 64;
  int pitch = argc > 2 ? atoi(argv[2]) : n;
  size_t bytes = (size_t)n * pitch * sizeof(double);
  double *src = aligned_alloc(4096, (bytes + 4095) / 4096 * 4096);
  double *dst = aligned_alloc(4096, (bytes + 4095) / 4096 * 4096);
  for (size_t k = 0; k < (size_t)n * pitch; k++) { src[k] = (double)k; dst[k] = 0; }
  (void)marker;
  transpose(dst, src, n, pitch);
  (void)marker;
  double check = 0;
  for (int i = 0; i < n; i++) check += dst[(size_t)i * pitch + (n - 1 - i)];
  printf("marker=%p src=%p dst=%p n=%d pitch=%d check=%.0f\n", (void *)&marker,
         (void *)src, (void *)dst, n, pitch, check);
  return 0;
}
