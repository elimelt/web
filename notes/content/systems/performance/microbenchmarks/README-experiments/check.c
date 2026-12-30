/* gcc -O2 -fsanitize=address,undefined check.c && ./a.out */
#define CHECK
#include "chase.c"
#include "loops.c"
#include <assert.h>

static struct node *insert(struct node *t, struct node *x) {
  if (!t) return x;
  if (x->key < t->key) t->left = insert(t->left, x);
  else t->right = insert(t->right, x);
  return t;
}

int main(void) {
  /* One cycle through every entry, for many sizes and shuffles. */
  int loops = 0;
  for (size_t n = 1; n <= 300; n++)
    for (int round = 0; round < 20; round++, loops++) {
      size_t next[300], order[300], i = 0;
      char seen[300] = {0};
      link_up(next, n);
      for (size_t k = 0; k < n; k++, i = next[i]) {
        assert(!seen[i]);
        seen[i] = 1;
        order[k] = i;
      }
      assert(i == 0 && chase(next, n) == 0);
      assert(visit(next, n, order) == n * (n - 1) / 2);
    }
  /* All 6 cycles of 4 entries turn up about equally often. */
  int count[256] = {0}, kinds = 0;
  for (int r = 0; r < 60000; r++) {
    size_t x[4];
    link_up(x, 4);
    count[x[0] | x[1] << 2 | x[2] << 4 | x[3] << 6]++;
  }
  for (int k = 0; k < 256; k++)
    if (count[k]) { kinds++; assert(count[k] > 9500 && count[k] < 10500); }
  assert(kinds == 6);

  /* The quiz loops give right answers. */
  for (size_t n = 1; n <= 200; n++) {
    long a[200];
    struct node pool[200], *root = 0;
    for (size_t k = 0; k < n; k++) a[k] = 2 * (long)k;
    for (size_t k = 0; k < n; k++) {
      pool[k] = (struct node){(long)below(1000), 0, 0};
      root = insert(root, &pool[k]);
    }
    for (long key = 0; key < 2 * (long)n + 3; key++) {
      size_t want = 0;
      for (size_t k = 0; k < n; k++) if (a[k] <= key) want = k;
      assert(find(a, n, key) == want);
      size_t d = 0;
      for (struct node *t = root; t; t = key < t->key ? t->left : t->right) d++;
      assert(depth(root, key) == d);
    }
    long slots[64] = {0}, sum = 0;
    tally(slots, 64, a, n);
    for (int k = 0; k < 64; k++) sum += slots[k];
    assert(sum == (long)n);
  }
  printf("%d shuffles, each one cycle; 6 of 6 cycles of four seen; quiz loops right\n", loops);
}
