// row_sweep.c: count the misses of the transpose in transpose.c for every
// matrix size N in a range. Counts only; nothing is timed.
//
//   gcc -O2 -o bin/row_sweep row_sweep.c
//   bin/row_sweep 64 640 1            plain loop, one element at a time
//   bin/row_sweep 256 256 8           the same work in 8 x 8 tiles
//   bin/row_sweep 256 256 1 257       rows padded to 257 doubles
//
// Three caches see the same accesses, all with 64-byte blocks and LRU:
//   l1    48 KiB, 12 ways, 64 sets
//   full  the same 768 blocks as one set, so any block may go anywhere
//   l2    2 MiB, 16 ways, 2,048 sets, fed by the misses of l1, with the
//         matrices contiguous in physical memory
// Both matrices start on a page, as in transpose_bench.c. Output is misses
// per element for one transpose from empty caches.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct { int sets, ways; int64_t *tag; uint64_t *used, now; } cache;

static cache make(int sets, int ways) {
  size_t n = (size_t)sets * ways;
  cache c = {sets, ways, malloc(n * 8), calloc(n, 8), 0};
  for (size_t i = 0; i < n; i++) c.tag[i] = -1;
  return c;
}

// 1 on a miss. The least recently used way of the set makes room.
static int miss(cache *c, int64_t block) {
  int64_t *tag = c->tag + (block % c->sets) * c->ways;
  uint64_t *used = c->used + (block % c->sets) * c->ways;
  int oldest = 0;
  c->now++;
  for (int w = 0; w < c->ways; w++) {
    if (tag[w] == block) { used[w] = c->now; return 0; }
    if (used[w] < used[oldest]) oldest = w;
  }
  tag[oldest] = block;
  used[oldest] = c->now;
  return 1;
}

int main(int argc, char **argv) {
  int lo = atoi(argv[1]), hi = atoi(argv[2]);
  int tile = argc > 3 ? atoi(argv[3]) : 1;
  for (int n = lo; n <= hi; n++) {
    int pitch = argc > 4 ? atoi(argv[4]) : n;
    cache l1 = make(64, 12), full = make(1, 768), l2 = make(2048, 16);
    int64_t bytes = ((int64_t)n * pitch * 8 + 4095) / 4096 * 4096;
    int64_t src = 1 << 24, dst = src + bytes + 4096;
    long m1 = 0, mf = 0, m2 = 0;
    // tile = 1 is the plain loop: column after column of src
    int tj = tile, ti = tile > 1 ? tile : n;
    for (int jj = 0; jj < n; jj += tj)
      for (int ii = 0; ii < n; ii += ti)
        for (int j = jj; j < jj + tj && j < n; j++)
          for (int i = ii; i < ii + ti && i < n; i++) {
            int64_t a[2] = {src + ((int64_t)i * pitch + j) * 8,
                            dst + ((int64_t)j * pitch + i) * 8};
            for (int k = 0; k < 2; k++) {
              int64_t block = a[k] / 64;
              if (miss(&l1, block)) { m1++; m2 += miss(&l2, block); }
              mf += miss(&full, block);
            }
          }
    double e = (double)n * n;
    printf("%d l1 %.3f full %.3f l2 %.3f\n", n, m1 / e, mf / e, m2 / e);
    free(l1.tag); free(l1.used); free(full.tag); free(full.used);
    free(l2.tag); free(l2.used);
  }
}
