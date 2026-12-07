/* bench.c: time per lookup (hit and miss) against load factor.
 *
 *   cc -O2 -o bench bench.c
 *   flock /tmp/locks/bench.lock taskset -c 2,3 ./bench <scheme> <lg> <seed>
 *
 * scheme: chain | lp | rh | sw. The table has 2^lg slots (buckets for
 * chain) and is filled with random 64-bit keys to each load factor in
 * ALPHAS; at each one it times Q lookups of keys drawn uniformly from the
 * present keys (hit), Q lookups of absent keys (miss), and Q dependent
 * hits in which each key depends on the previous result (hit-dep), so
 * consecutive lookups cannot overlap. Each timing is the median of 3
 * passes after one warm-up pass. Output: one CSV line per measurement.
 */
#include <time.h>
#include "ht.h"

static const double ALPHAS[] = {0.1, 0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.875, 0.9, 0.95};
#define NA (sizeof ALPHAS / sizeof ALPHAS[0])
#define Q (1u << 20)

static double now(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec + 1e-9 * ts.tv_nsec;
}
static int cmpd(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return (x > y) - (x < y);
}
volatile uint64_t sink, vzero = 0;

#define TIME3(result, body)                                   \
  do {                                                        \
    double tt[4];                                             \
    for (int rep = 0; rep < 4; rep++) {                       \
      double t0 = now();                                      \
      body;                                                   \
      tt[rep] = (now() - t0) * 1e9 / Q;                       \
    }                                                         \
    qsort(tt + 1, 3, sizeof(double), cmpd);                   \
    result = tt[2];                                           \
  } while (0)

#define MEASURE(FIND, T)                                                     \
  do {                                                                       \
    uint64_t zero = vzero;                                                   \
    double th, tm, td;                                                       \
    TIME3(th, { uint64_t acc = 0; for (uint32_t i = 0; i < Q; i++) acc += *FIND(T, hit[i]); sink = acc; }); \
    TIME3(tm, { uint64_t acc = 0; for (uint32_t i = 0; i < Q; i++) acc += FIND(T, miss[i]) != NULL; sink = acc; }); \
    TIME3(td, { uint64_t res = 0; for (uint32_t i = 0; i < Q; i++) res = *FIND(T, hit[i] ^ (res & zero)); sink = res; }); \
    printf("%s,%u,%lu,%.4f,hit,%.3f\n", scheme, lg, (unsigned long)seed, alpha, th); \
    printf("%s,%u,%lu,%.4f,miss,%.3f\n", scheme, lg, (unsigned long)seed, alpha, tm); \
    printf("%s,%u,%lu,%.4f,hit-dep,%.3f\n", scheme, lg, (unsigned long)seed, alpha, td); \
    fflush(stdout);                                                          \
  } while (0)

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: bench scheme lg seed\n"); return 1; }
  const char *scheme = argv[1];
  unsigned lg = (unsigned)atoi(argv[2]);
  uint64_t seed = strtoull(argv[3], 0, 10);
  uint64_t m = 1ULL << lg, nmax = (uint64_t)(ALPHAS[NA - 1] * m) + 1;
  uint64_t kseed = splitmix_at(seed, 1000), hseed = splitmix_at(seed, 2000);
  uint64_t *hit = malloc(Q * 8), *miss = malloc(Q * 8);
  rng_t g = {splitmix_at(seed, 3000)};
  chain_t c; lp_t l; rh_t r; sw_t s;
  int which = !strcmp(scheme, "chain") ? 0 : !strcmp(scheme, "lp") ? 1 : !strcmp(scheme, "rh") ? 2 : 3;
  if (which == 0) c = chain_new(lg, nmax, hseed, 0);
  if (which == 1) l = lp_new(lg, hseed, 0);
  if (which == 2) r = rh_new(lg, hseed, 0);
  if (which == 3) s = sw_new(lg, hseed);
  uint64_t n = 0;
  for (unsigned a = 0; a < NA; a++) {
    double alpha = ALPHAS[a];
    uint64_t target = (uint64_t)(alpha * m);
    for (; n < target; n++) {
      uint64_t k = splitmix_at(kseed, n) | 2; /* keys 0 and 1 are reserved */
      if (which == 0) chain_insert(&c, k, n);
      if (which == 1) lp_insert(&l, k, n);
      if (which == 2) rh_insert(&r, k, n);
      if (which == 3) sw_insert(&s, k, n);
    }
    for (uint32_t i = 0; i < Q; i++) {
      hit[i] = splitmix_at(kseed, rng_next(&g) % n) | 2;
      miss[i] = splitmix_at(kseed, (1ULL << 40) + (uint64_t)a * Q + i) | 2;
    }
    alpha = (double)n / m;
    if (which == 0) MEASURE(chain_find, &c);
    if (which == 1) MEASURE(lp_find, &l);
    if (which == 2) MEASURE(rh_find, &r);
    if (which == 3) MEASURE(sw_find, &s);
  }
  return 0;
}
