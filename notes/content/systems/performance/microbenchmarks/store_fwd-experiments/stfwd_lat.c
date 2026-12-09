/* Store-to-load forwarding latency harness (x86-64, Linux, AVX-512).
 *
 * Every kernel is a dependency chain: the data of each store comes from the
 * previous load, and each load reads bytes that the store may have written.
 * Elapsed TSC ticks per chain step are converted to core cycles with a chain
 * of dependent 1-cycle ADDs timed immediately before each cell.
 *
 *   ./stfwd_lat grid  REPS SEED   all (store width, load width, load offset) cells
 *   ./stfwd_lat extra REPS SEED   named scenarios (4K aliasing, line splits, ...)
 */
#define _GNU_SOURCE
#include <inttypes.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <x86intrin.h>

#include "stfwd_kernels.h"

enum { STEPS_PER_TRIP = 4, TRIPS = 25000, CAL_TRIPS = 4000, MAX_CELLS = 4096 };

static unsigned char *base; /* page-aligned, with one page before and after */

static inline uint64_t ticks(void) {
  _mm_lfence();
  uint64_t t = __rdtsc();
  _mm_lfence();
  return t;
}

static double time_kernel(kernel_fn fn, unsigned char *s, unsigned char *l, uint64_t trips) {
  fn(s, l, 500); /* warm the code, the TLB and the line */
  uint64_t t0 = ticks();
  fn(s, l, trips);
  uint64_t t1 = ticks();
  return (double)(t1 - t0) / (double)(trips * STEPS_PER_TRIP);
}

/* TSC ticks per core cycle, from 8 dependent ADDs per step. */
static double ticks_per_cycle(void) {
  return time_kernel(k_calib_add, base, base, CAL_TRIPS) / 8.0;
}

static uint64_t xorshift64(uint64_t *x) {
  uint64_t v = *x;
  v ^= v << 13; v ^= v >> 7; v ^= v << 17;
  return *x = v;
}

static void shuffle(int *a, int n, uint64_t *rng) {
  for (int i = n - 1; i > 0; --i) {
    int j = (int)(xorshift64(rng) % (uint64_t)(i + 1));
    int t = a[i]; a[i] = a[j]; a[j] = t;
  }
}

struct cell { const char *name; int s, l; kernel_fn fn; long soff, loff; };

static struct cell cells[MAX_CELLS];
static int ncells;

static kernel_fn pair(int s, int l) {
  for (size_t i = 0; i < sizeof(pair_kernels) / sizeof(pair_kernels[0]); ++i)
    if (pair_kernels[i].s == s && pair_kernels[i].l == l) return pair_kernels[i].fn;
  abort();
}

/* Grid: the store is naturally aligned and never splits a line (line offset
 * 32 for widths up to 32, 0 for 64); the load starts d bytes after the
 * store, for every d from -L (disjoint, just below) to S (disjoint, just above). */
static void build_grid(void) {
  static const int w[] = {1, 2, 4, 8, 16, 32, 64};
  for (int i = 0; i < 7; ++i)
    for (int j = 0; j < 7; ++j)
      for (int d = -w[j]; d <= w[i]; ++d) {
        long so = 4096 + 128 + (w[i] == 64 ? 0 : 32);
        cells[ncells++] = (struct cell){"grid", w[i], w[j], pair(w[i], w[j]), so, so + d};
      }
}

static void build_extra(void) {
  const long L = 4096 + 128; /* a line-aligned offset inside the middle page */
  struct cell e[] = {
      {"exact_8_8_two_regs", 8, 8, pair(8, 8), L + 32, L + 32},
      {"exact_8_8_same_reg", 8, 8, k_same_reg_8, L + 32, L + 32},
      {"exact_4_4_same_reg", 4, 4, k_same_reg_4, L + 32, L + 32},
      {"disjoint_plus64", 8, 8, pair(8, 8), L + 32, L + 32 + 64},
      {"alias4k_exact", 8, 8, pair(8, 8), L + 32, L + 32 + 4096},
      {"alias4k_shift4", 8, 8, pair(8, 8), L + 32, L + 32 + 4096 + 4},
      {"alias4k_shift8", 8, 8, pair(8, 8), L + 32, L + 32 + 4096 + 8},
      {"alias4k_minus4096", 8, 8, pair(8, 8), L + 32, L + 32 - 4096},
      {"misaligned_exact_8_8_off33", 8, 8, pair(8, 8), L + 33, L + 33},
      {"split_line_exact_8_8_off60", 8, 8, pair(8, 8), L + 60, L + 60},
      {"split_line_store8_load4_low", 8, 4, pair(8, 4), L + 60, L + 60},
      {"split_line_store8_load4_high", 8, 4, pair(8, 4), L + 60, L + 64},
      {"split_line_exact_16_16_off56", 16, 16, pair(16, 16), L + 56, L + 56},
      {"split_line_exact_32_32_off48", 32, 32, pair(32, 32), L + 48, L + 48},
      {"split_line_exact_64_64_off32", 64, 64, pair(64, 64), L + 32, L + 32},
      {"split_page_exact_8_8", 8, 8, pair(8, 8), 2 * 4096 - 4, 2 * 4096 - 4},
      {"two_store4_load8", 4, 8, k_two_st4_ld8, L + 32, L + 32},
      {"two_store4_load4_high", 4, 4, k_two_st4_ld4hi, L + 32, L + 32},
      {"two_store8_load16", 8, 16, k_two_st8_ld16, L + 32, L + 32},
      {"ref_imul_chain", 0, 0, k_imul_chain, L, L},
      {"ref_vmovq_roundtrip", 0, 0, k_xfer_roundtrip, L, L},
      {"ref_l1_pointer_chase", 0, 8, k_l1_chase, L + 256, L + 256},
  };
  memcpy(cells, e, sizeof(e));
  ncells = (int)(sizeof(e) / sizeof(e[0]));
}

int main(int argc, char **argv) {
  if (argc != 4 || (strcmp(argv[1], "grid") && strcmp(argv[1], "extra"))) {
    fprintf(stderr, "usage: %s grid|extra REPS SEED\n", argv[0]);
    return 2;
  }
  int reps = atoi(argv[2]);
  uint64_t rng = strtoull(argv[3], NULL, 0) | 1;
  base = aligned_alloc(4096, 4 * 4096);
  memset(base, 0, 4 * 4096);
  *(uint64_t *)(base + 4096 + 128 + 256) = (uint64_t)(base + 4096 + 128 + 256);
  if (!strcmp(argv[1], "grid")) build_grid(); else build_extra();

  int order[MAX_CELLS];
  printf("rep,name,store_bytes,load_bytes,store_off,load_off,ticks_per_step,ticks_per_cycle,cycles_per_step,cpu\n");
  for (int r = 0; r < reps; ++r) {
    for (int i = 0; i < ncells; ++i) order[i] = i;
    shuffle(order, ncells, &rng);
    for (int k = 0; k < ncells; ++k) {
      struct cell *c = &cells[order[k]];
      double tpc = ticks_per_cycle();
      double tps = time_kernel(c->fn, base + c->soff, base + c->loff, TRIPS);
      printf("%d,%s,%d,%d,%ld,%ld,%.4f,%.5f,%.3f,%d\n", r, c->name, c->s, c->l,
             c->soff - 4096, c->loff - 4096, tps, tpc, tps / tpc, sched_getcpu());
    }
  }
  return 0;
}
