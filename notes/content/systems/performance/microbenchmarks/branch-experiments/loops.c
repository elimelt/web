// The loops of the note. Add -DELEM=double for the other element type.
#include <stddef.h>
#include <stdint.h>

#ifndef ELEM
#define ELEM uint64_t
#endif

ELEM sum_if(const ELEM *array, size_t n, ELEM threshold) {
  ELEM sum = 0;
  for (size_t i = 0; i < n; i++) {
    if (array[i] < threshold)
      sum += array[i];
  }
  return sum;
}

uint64_t sum_mask(const uint64_t *array, size_t n,
                  uint64_t threshold) {
  uint64_t sum = 0;
  for (size_t i = 0; i < n; i++) {
    uint64_t pass = array[i] < threshold;
    // 1 becomes 64 ones, 0 stays 0
    uint64_t mask = -pass;
    sum += array[i] & mask;
  }
  return sum;
}

size_t keep_if(const uint64_t *array, size_t n,
               uint64_t threshold, uint64_t *out) {
  size_t k = 0;
  for (size_t i = 0; i < n; i++) {
    if (array[i] < threshold)
      out[k++] = array[i];
  }
  return k;
}

size_t keep_always(const uint64_t *array, size_t n,
                   uint64_t threshold, uint64_t *out) {
  size_t k = 0;
  for (size_t i = 0; i < n; i++) {
    out[k] = array[i];
    k += array[i] < threshold;
  }
  return k;
}
