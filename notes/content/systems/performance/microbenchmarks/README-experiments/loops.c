/* The three loops of the note. Correctness is tested in check.c. */
#include <stddef.h>

struct node { long key; struct node *left, *right; };

/* 1. A tree: the number of steps to an empty branch. */
size_t depth(const struct node *t, long key) {
  size_t d = 0;
  for (; t; d++)
    t = key < t->key ? t->left : t->right;
  return d;
}

/* 2. A sorted array: the last entry that isn't above key. */
size_t find(const long *a, size_t n, long key) {
  size_t lo = 0;
  while (n > 1) {
    size_t half = n / 2;
    if (a[lo + half] <= key)
      lo += half;
    n -= half;
  }
  return lo;
}

/* 3. A table of counters, a power of two long. */
void tally(long *count, size_t slots,
           const long *key, size_t n) {
  for (size_t k = 0; k < n; k++)
    count[key[k] * 0x9e3779b1u & (slots - 1)]++;
}
