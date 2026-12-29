#include "choose.h"

void choose(int *c, const int *a, const int *b, int t, size_t n) {
  for (size_t i = 0; i < n; i++)
    if (a[i] < t) c[i] = a[i] + b[i];
    else          c[i] = a[i] - b[i];
}

// Only one side. With -O3 GCC makes vectors of this and jumps over one whose
// mask is empty: vptest or kortest, then je. See results/gcc-O3.s.
void add_where(int *restrict c, const int *restrict a, const int *restrict b,
               int t, size_t n) {
  for (size_t i = 0; i < n; i++)
    if (a[i] < t) c[i] = a[i] + b[i];
}
