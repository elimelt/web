/* check.c: randomized differential test of every table in ht.h against a
 * reference (a sorted array via bsearch is too slow to update, so the
 * reference is a plain "present" flag per key index).
 *   cc -O2 -o check check.c && ./check
 */
#include "ht.h"

#define LG 12
#define M (1u << LG)
#define U 6000 /* key universe: indices 0..U-1 */

int main(void) {
  static uint8_t present[U];
  for (int trial = 0; trial < 20; trial++) {
    uint64_t seed = splitmix_at(77, trial);
    chain_t c = chain_new(LG, M, seed, 0);
    lp_t lt = lp_new(LG, seed, 0), ls = lp_new(LG, seed, 0);
    rh_t r = rh_new(LG, seed, 0);
    sw_t s = sw_new(LG, seed);
    memset(present, 0, sizeof present);
    size_t n = 0, cap = (size_t)(M * (0.5 + 0.024 * trial));
    rng_t g = {splitmix_at(99, trial)};
    for (long op = 0; op < 400000; op++) {
      uint64_t i = rng_next(&g) % U, k = splitmix_at(5, i) | 2, v = op;
      int ins = (rng_next(&g) & 1) && n < cap;
      if (ins) {
        chain_insert(&c, k, v); lp_insert(&lt, k, v); lp_insert(&ls, k, v);
        rh_insert(&r, k, v); sw_insert(&s, k, v);
        if (!present[i]) n++;
        present[i] = 1;
      } else {
        int a = chain_erase(&c, k), b = lp_erase_tomb(&lt, k), d = lp_erase_shift(&ls, k),
            e = rh_erase(&r, k), f = sw_erase(&s, k);
        if (a != present[i] || b != a || d != a || e != a || f != a) {
          printf("erase mismatch trial %d op %ld\n", trial, op); return 1;
        }
        if (present[i]) n--;
        present[i] = 0;
      }
      if (lt.n + lt.tomb > M - M / 32) lp_rebuild(&lt);
      if (s.n + s.deleted > M - M / 32) sw_rebuild(&s);
      if (op % 997 == 0) {
        for (uint64_t j = 0; j < U; j++) {
          uint64_t kk = splitmix_at(5, j) | 2;
          int p = present[j];
          if (!!chain_find(&c, kk) != p || !!lp_find(&lt, kk) != p || !!lp_find(&ls, kk) != p ||
              !!rh_find(&r, kk) != p || !!sw_find(&s, kk) != p) {
            printf("find mismatch trial %d op %ld key %lu\n", trial, op, (unsigned long)j); return 1;
          }
        }
        if (c.n != n || lt.n != n || ls.n != n || r.n != n || s.n != n) { printf("size\n"); return 1; }
        /* Robin Hood invariant: d[i+1] <= d[i] + 1 and d[i] = displacement + 1 */
        for (uint64_t j = 0; j < M; j++) {
          if (r.d[j] && r.d[j] - 1 != ((j - rh_home(&r, r.s[j].k)) & r.mask)) { printf("rh disp\n"); return 1; }
          if (r.d[(j + 1) & r.mask] > r.d[j] + 1) { printf("rh invariant\n"); return 1; }
        }
      }
    }
    if (ls.tomb) { printf("shift left tombstones\n"); return 1; }
    printf("trial %2d cap %.3f ok (lp tombstones %zu, swiss deleted %zu)\n", trial, (double)cap / M, lt.tomb, s.deleted);
    chain_free(&c); lp_free(&lt); lp_free(&ls); rh_free(&r); sw_free(&s);
  }
  return 0;
}
