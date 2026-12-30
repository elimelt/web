// Checks the chain of chase.c, and that it is the chain of tlb_sweep.c.
// Built and run by the note's figure tests. Times nothing.
#define main chase_main
#define now_ns chase_now_ns
#include "chase.c"
#undef main
#undef now_ns
#define main sweep_main
#include "../tlb_sweep.c"
#undef main
#include <assert.h>

int main(void) {
  long sizes[] = {1, 8, 96, 512, 2048, 5792};
  for (int s = 0; s < 6; s++) {
    long n = sizes[s];
    int *order = malloc(n * sizeof *order);
    char *seen = calloc(n, 1), *a = aligned_alloc(4096, n * 4096);
    shuffle(order, n);
    join(a, order, n);
    char *start = a + spot(order[0]), *p = start;
    for (long i = 0; i < n; i++) {
      long at = p - a, page = at / 4096;
      assert(at >= 0 && page < n && !seen[page]);     // a new page each time
      assert(at % 4096 == off(page) && at % 64 == 0); // on the sweep's line
      seen[page] = 1;
      p = follow(p, 1);
    }
    assert(p == start);                               // one closed cycle
    assert(follow(start, 3 * n + 1) == follow(start, 1));
    free(order); free(seen); free(a);
  }
  puts("ok");
}
