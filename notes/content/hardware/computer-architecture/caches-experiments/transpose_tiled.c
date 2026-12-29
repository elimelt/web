// transpose_tiled.c: the transpose of transpose.c in 8 x 8 tiles, checked
// against the plain loop for every n up to 300.
//
//   gcc -O2 -o bin/transpose_tiled transpose_tiled.c && bin/transpose_tiled
#include <stdio.h>
#include <stdlib.h>

static void transpose(double *dst, const double *src, int n) {
  for (int jj = 0; jj < n; jj += 8)
    for (int ii = 0; ii < n; ii += 8)
      for (int j = jj; j < jj + 8 && j < n; j++)
        for (int i = ii; i < ii + 8 && i < n; i++)
          dst[j * n + i] = src[i * n + j];
}

int main(void) {
  double *src = malloc(300 * 300 * 8), *dst = malloc(300 * 300 * 8);
  for (int k = 0; k < 300 * 300; k++) src[k] = k;
  for (int n = 1; n <= 300; n++) {
    transpose(dst, src, n);
    for (int j = 0; j < n; j++)
      for (int i = 0; i < n; i++)
        if (dst[j * n + i] != src[i * n + j]) {
          printf("wrong at n = %d\n", n);
          return 1;
        }
  }
  puts("n = 1 to 300: right");
  return 0;
}
