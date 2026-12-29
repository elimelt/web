/* probe.c: probe counts (no timing).
 *
 *   cc -O2 -o probe probe.c -lm
 *   ./probe fill  <lg> <seed>                  experiment 1 -> fill.csv
 *   ./probe fill  <lg> <seed> <alpha>          the same at one load -> fill-7-8.csv
 *   ./probe weak  <lg> <seed>                  structured keys, identity hash
 *   ./probe churn <lg> <alpha> <scheme> <seed> experiment 3 -> churn.csv
 *
 * A probe is one slot inspected (one node compared for chaining, one
 * 16-byte control group for the SwissTable). Unsuccessful-search costs for
 * linear probing and Robin Hood are exact averages over all m home slots,
 * which is the expectation for an absent key whose hash is uniform; for
 * the other schemes they are averages over 2^19 random absent keys.
 */
#include <math.h>
#include "ht.h"

#define NMISS (1u << 19)

/* Exact miss cost of linear probing from every home: distance to the first
 * slot satisfying stop(), plus one. Returns mean; *mx gets the maximum. */
static double lp_scan(const lp_t *t, int stop_at_tomb, double *mx) {
  uint64_t m = t->mask + 1, e = ~0ULL;
  for (uint64_t i = 0; i < m; i++)
    if (t->s[i].k == EMPTY || (stop_at_tomb && t->s[i].k == TOMB)) { e = i; break; }
  if (e == ~0ULL) { *mx = INFINITY; return INFINITY; }
  double sum = 0; uint64_t run = 0, big = 0;
  for (uint64_t c = 0; c < m; c++) {
    uint64_t i = (e - c) & t->mask;
    uint64_t k = t->s[i].k;
    run = (k == EMPTY || (stop_at_tomb && k == TOMB)) ? 0 : run + 1;
    sum += run + 1;
    if (run + 1 > big) big = run + 1;
  }
  *mx = (double)big;
  return sum / m;
}
static double lp_succ(const lp_t *t, double *mx) {
  double sum = 0; uint64_t big = 0, n = 0;
  for (uint64_t i = 0; i <= t->mask; i++) {
    uint64_t k = t->s[i].k;
    if (k <= TOMB) continue;
    uint64_t d = ((i - lp_home(t, k)) & t->mask) + 1;
    sum += d; n++;
    if (d > big) big = d;
  }
  *mx = (double)big;
  return sum / n;
}
static double rh_miss(const rh_t *t, double *mx) {
  double sum = 0; unsigned big = 0;
  for (uint64_t i = 0; i <= t->mask; i++) {
    unsigned d = 1;
    for (uint64_t j = i; t->d[j] >= d; j = (j + 1) & t->mask) d++;
    sum += d;
    if (d > big) big = d;
  }
  *mx = big;
  return sum / (t->mask + 1);
}
static double rh_succ(const rh_t *t, double *mx) {
  double sum = 0; unsigned big = 0; uint64_t n = 0;
  for (uint64_t i = 0; i <= t->mask; i++)
    if (t->d[i]) { sum += t->d[i]; n++; if (t->d[i] > big) big = t->d[i]; }
  *mx = big;
  return sum / n;
}
/* SwissTable search with counters: groups loaded and keys compared. */
static int sw_count(const sw_t *t, uint64_t k, unsigned *groups, unsigned *cmps) {
  uint64_t h = fmix64(k ^ t->seed);
  int8_t h2 = (int8_t)(h & 0x7f);
  uint64_t pos = (h >> 7) & t->mask, step = 0;
  *groups = 0; *cmps = 0;
  for (;;) {
    ++*groups;
    const int8_t *g = t->c + pos;
    for (uint32_t m = sw_match(g, h2); m; m &= m - 1) {
      ++*cmps;
      if (t->s[(pos + (unsigned)__builtin_ctz(m)) & t->mask].k == k) return 1;
    }
    if (sw_match(g, SW_EMPTY)) return 0;
    step += SW_W;
    pos = (pos + step) & t->mask;
  }
}

/* Open addressing with a key-dependent probe sequence, insertion only:
 * double hashing (step = odd second hash) and quadratic probing
 * (triangular offsets j(j+1)/2, a permutation of a power-of-two table). */
typedef struct { uint64_t *k, mask, seed; int quad; double sum_ins; uint64_t n, max_ins; } oa_t;
static inline uint64_t oa_slot(const oa_t *t, uint64_t h, uint64_t j) {
  return t->quad ? (h + j * (j + 1) / 2) & t->mask : (h + j * ((h >> 32) | 1)) & t->mask;
}
static void oa_insert(oa_t *t, uint64_t k) {
  uint64_t h = fmix64(k ^ t->seed);
  for (uint64_t j = 0;; j++) {
    uint64_t i = oa_slot(t, h, j);
    if (t->k[i] == EMPTY) {
      t->k[i] = k; t->n++; t->sum_ins += j + 1;
      if (j + 1 > t->max_ins) t->max_ins = j + 1;
      return;
    }
  }
}
static uint64_t oa_miss(const oa_t *t, uint64_t k) {
  uint64_t h = fmix64(k ^ t->seed);
  for (uint64_t j = 0;; j++)
    if (t->k[oa_slot(t, h, j)] == EMPTY) return j + 1;
}

static void row(const char *scheme, unsigned lg, uint64_t seed, double a, const char *metric, double v) {
  printf("%s,%u,%lu,%.4f,%s,%.6g\n", scheme, lg, (unsigned long)seed, a, metric, v);
}

static void fill(unsigned lg, uint64_t seed, double only) {
  uint64_t m = 1ULL << lg, ks = splitmix_at(seed, 11), hs = splitmix_at(seed, 12);
  lp_t l = lp_new(lg, hs, 0);
  rh_t r = rh_new(lg, hs, 0);
  chain_t c = chain_new(lg, m, hs, 0);
  sw_t s = sw_new(lg, hs);
  oa_t dh = {xalloc(8 * m), m - 1, hs, 0, 0, 0, 0}, qp = {xalloc(8 * m), m - 1, hs, 1, 0, 0, 0};
  uint64_t n = 0;
  for (int step = 1; step <= (only > 0 ? 1 : 19); step++) {
    double a = only > 0 ? only : 0.05 * step;
    uint64_t target = (uint64_t)llround(a * m);
    for (; n < target; n++) {
      uint64_t k = splitmix_at(ks, n) | 2;
      lp_insert(&l, k, n); rh_insert(&r, k, n); chain_insert(&c, k, n); sw_insert(&s, k, n);
      oa_insert(&dh, k); oa_insert(&qp, k);
    }
    double mx, v;
    v = lp_succ(&l, &mx); row("lp", lg, seed, a, "succ_mean", v); row("lp", lg, seed, a, "succ_max", mx);
    v = lp_scan(&l, 0, &mx); row("lp", lg, seed, a, "miss_mean", v); row("lp", lg, seed, a, "miss_max", mx);
    v = rh_succ(&r, &mx); row("rh", lg, seed, a, "succ_mean", v); row("rh", lg, seed, a, "succ_max", mx);
    v = rh_miss(&r, &mx); row("rh", lg, seed, a, "miss_mean", v); row("rh", lg, seed, a, "miss_max", mx);
    /* variance of successful-search cost, lp vs rh */
    double s2l = 0, s2r = 0, ml = lp_succ(&l, &mx), mr = rh_succ(&r, &mx);
    for (uint64_t i = 0; i < m; i++) {
      if (l.s[i].k > TOMB) { double d = ((i - lp_home(&l, l.s[i].k)) & l.mask) + 1 - ml; s2l += d * d; }
      if (r.d[i]) { double d = r.d[i] - mr; s2r += d * d; }
    }
    row("lp", lg, seed, a, "succ_var", s2l / n); row("rh", lg, seed, a, "succ_var", s2r / n);
    /* chaining: nodes compared */
    double cs = 0, cm = 0; uint64_t cmax = 0;
    for (uint64_t b = 0; b < m; b++) {
      uint64_t pos = 0;
      for (uint32_t e = c.head[b]; e; e = c.pool[e].next) cs += ++pos;
      cm += pos;
      if (pos > cmax) cmax = pos;
    }
    row("chain", lg, seed, a, "succ_mean", cs / n); row("chain", lg, seed, a, "miss_mean", cm / m);
    row("chain", lg, seed, a, "miss_max", cmax);
    /* swiss: groups and key comparisons */
    double sg = 0, sc = 0; unsigned g, k2, gmax = 0;
    for (uint64_t i = 0; i < n; i++) {
      sw_count(&s, splitmix_at(ks, i) | 2, &g, &k2); sg += g; sc += k2; if (g > gmax) gmax = g;
    }
    row("sw", lg, seed, a, "succ_groups", sg / n); row("sw", lg, seed, a, "succ_cmps", sc / n);
    row("sw", lg, seed, a, "succ_groups_max", gmax);
    sg = sc = 0; gmax = 0;
    double dm = 0, qm = 0;
    for (uint32_t i = 0; i < NMISS; i++) {
      uint64_t k = splitmix_at(ks, (1ULL << 40) + (uint64_t)step * NMISS + i) | 2;
      sw_count(&s, k, &g, &k2); sg += g; sc += k2; if (g > gmax) gmax = g;
      dm += oa_miss(&dh, k); qm += oa_miss(&qp, k);
    }
    row("sw", lg, seed, a, "miss_groups", sg / NMISS); row("sw", lg, seed, a, "miss_cmps", sc / NMISS);
    row("sw", lg, seed, a, "miss_groups_max", gmax);
    row("dh", lg, seed, a, "succ_mean", dh.sum_ins / dh.n); row("dh", lg, seed, a, "miss_mean", dm / NMISS);
    row("qp", lg, seed, a, "succ_mean", qp.sum_ins / qp.n); row("qp", lg, seed, a, "miss_mean", qm / NMISS);
    fflush(stdout);
  }
}

/* Structured keys through linear probing, identity hash (slot = key mod m)
 * against fmix64. page: keys are multiples of 4096 (page-aligned
 * addresses). blocks: runs of 256 consecutive integers at random bases. */
static uint64_t weak_key(int set, uint64_t ks, uint64_t i) {
  if (set == 0) return splitmix_at(ks, i) | 2;
  if (set == 1) return (i + 1) << 12;
  return (splitmix_at(ks, i >> 8) & ~255ULL) + (i & 255) + 2;
}
static void weak(unsigned lg, uint64_t seed) {
  static const char *names[] = {"random", "page", "blocks"};
  static const double as[] = {0.5, 0.75, 0.9};
  uint64_t m = 1ULL << lg, ks = splitmix_at(seed, 21), hs = splitmix_at(seed, 22);
  for (int set = 0; set < 3; set++)
    for (int weakh = 0; weakh < 2; weakh++) {
      if (set == 0 && weakh) continue;
      lp_t l = lp_new(lg, hs, weakh);
      uint64_t n = 0;
      for (int ai = 0; ai < 3; ai++) {
        uint64_t target = (uint64_t)(as[ai] * m);
        for (; n < target; n++) lp_insert(&l, weak_key(set, ks, n), n);
        double mx, v; char sch[64];
        snprintf(sch, sizeof sch, "lp-%s-%s", names[set], weakh ? "identity" : "fmix64");
        v = lp_succ(&l, &mx); row(sch, lg, seed, as[ai], "succ_mean", v); row(sch, lg, seed, as[ai], "succ_max", mx);
        v = lp_scan(&l, 0, &mx); row(sch, lg, seed, as[ai], "miss_mean", v); row(sch, lg, seed, as[ai], "miss_max", mx);
        fflush(stdout);
      }
      lp_free(&l);
    }
}

/* Steady churn at load alpha: each step erases a uniformly random present
 * key and inserts a fresh one. Schemes:
 *   lp-tomb          tombstones, never rebuilt
 *   lp-tomb-rebuild  tombstones, rebuilt every R = n/(2x) insertions, x = 1/(1-alpha)
 *   lp-shift         backward-shift deletion
 *   rh               Robin Hood with backward shift
 *   sw               SwissTable, Abseil's erase rule, rebuilt in place when an
 *                    insertion into an empty slot would push size + kDeleted
 *                    past 7/8 of the capacity (Abseil's max load)
 * Every m/16 steps it prints the tombstone fraction and the exact mean
 * unsuccessful-search cost; for lp also the distance to the first free
 * (empty or tombstone) slot, which is where an insertion lands. */
static void churn(unsigned lg, double alpha, const char *scheme, uint64_t seed) {
  uint64_t m = 1ULL << lg, n = (uint64_t)(alpha * m), ks = splitmix_at(seed, 31), hs = splitmix_at(seed, 32);
  int sc = !strcmp(scheme, "lp-tomb") ? 0 : !strcmp(scheme, "lp-tomb-rebuild") ? 1 :
           !strcmp(scheme, "lp-shift") ? 2 : !strcmp(scheme, "rh") ? 3 : 4;
  lp_t l = lp_new(lg, hs, 0); rh_t r = rh_new(lg, hs, 0); sw_t s = sw_new(lg, hs);
  uint64_t *live = malloc(8 * n), next = 0, rebuilds = 0, since = 0;
  double x = 1.0 / (1.0 - alpha);
  uint64_t R = (uint64_t)(n / (2 * x));
  rng_t g = {splitmix_at(seed, 33)};
  for (; next < n; next++) {
    uint64_t k = splitmix_at(ks, next) | 2;
    live[next] = k;
    if (sc <= 2) lp_insert(&l, k, 0); else if (sc == 3) rh_insert(&r, k, 0); else sw_insert(&s, k, 0);
  }
  uint64_t total = 8 * m, every = m / 16;
  for (uint64_t step = 0; step <= total; step++) {
    if (step % every == 0) {
      double mx, miss, free_d = NAN, tomb = 0;
      if (sc <= 2) {
        miss = lp_scan(&l, 0, &mx);
        free_d = lp_scan(&l, 1, &mx);
        tomb = (double)l.tomb / m;
      } else if (sc == 3) {
        miss = rh_miss(&r, &mx);
      } else {
        double sg = 0; unsigned gg, cc;
        for (uint32_t i = 0; i < NMISS; i++) {
          sw_count(&s, splitmix_at(ks, (1ULL << 50) + step + (uint64_t)i * 977) | 2, &gg, &cc); sg += gg;
        }
        miss = sg / NMISS;
        tomb = (double)s.deleted / m;
      }
      printf("%s,%u,%lu,%.3f,%.4f,%.6g,%.6g,%.6g,%lu\n", scheme, lg, (unsigned long)seed, alpha,
             (double)step / m, tomb, miss, free_d, (unsigned long)rebuilds);
      fflush(stdout);
      if (sc <= 1 && (double)(m - l.n - l.tomb) < 0.002 * m) break; /* almost no empty slot left */
    }
    if (step == total) break;
    uint64_t j = rng_next(&g) % n, old = live[j], k = splitmix_at(ks, next++) | 2;
    live[j] = k;
    if (sc == 0 || sc == 1) {
      lp_erase_tomb(&l, old); lp_insert(&l, k, 0);
      if (sc == 1 && ++since >= R) { lp_rebuild(&l); since = 0; rebuilds++; }
    } else if (sc == 2) { lp_erase_shift(&l, old); lp_insert(&l, k, 0); }
    else if (sc == 3) { rh_erase(&r, old); rh_insert(&r, k, 0); }
    else {
      sw_erase(&s, old);
      /* will this insertion take an empty slot? (Abseil: growth_left) */
      if (s.n + s.deleted + 1 > (m / 8) * 7) {
        uint64_t h = fmix64(k ^ s.seed), pos = (h >> 7) & s.mask, st = 0;
        for (;;) {
          uint32_t mm = sw_match_nonfull(s.c + pos);
          if (mm) {
            if (s.c[(pos + (unsigned)__builtin_ctz(mm)) & s.mask] == SW_EMPTY) { sw_rebuild(&s); rebuilds++; }
            break;
          }
          st += SW_W; pos = (pos + st) & s.mask;
        }
      }
      sw_insert(&s, k, 0);
    }
  }
}

int main(int argc, char **argv) {
  if (argc >= 4 && !strcmp(argv[1], "fill")) fill(atoi(argv[2]), strtoull(argv[3], 0, 10), argc > 4 ? atof(argv[4]) : 0);
  else if (argc >= 4 && !strcmp(argv[1], "weak")) weak(atoi(argv[2]), strtoull(argv[3], 0, 10));
  else if (argc >= 6 && !strcmp(argv[1], "churn")) churn(atoi(argv[2]), atof(argv[3]), argv[4], strtoull(argv[5], 0, 10));
  else { fprintf(stderr, "usage: see header\n"); return 1; }
  return 0;
}
