// Longest-prefix-match lookup benchmark: linear scan, binary (unibit) trie,
// path-compressed trie and DIR-24-8, on a real BGP prefix list.
//
// Input: text lines "a.b.c.d/len" on stdin (the prefix list, any order).
// Usage: lpm_bench SEED N_SUBSET WORKLOAD REPS
//   SEED      seeds the subset choice and the lookup keys
//   N_SUBSET  number of prefixes to keep (0 = all), chosen uniformly at random
//   WORKLOAD  "routed" (random address inside a random table prefix) or
//             "uniform" (uniform random 32-bit address)
//   REPS      timed repetitions per structure (after one warm-up pass)
// Output: one JSON object per structure on stdout.
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define NONE 0xFFFFFFFFu

typedef struct { uint32_t net; uint32_t len; } pfx_t;

static uint64_t rng_s;
static uint64_t rnd(void) {  // splitmix64
  uint64_t z = (rng_s += 0x9E3779B97F4A7C15ull);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
  return z ^ (z >> 31);
}
static inline uint32_t mask_of(uint32_t len) { return len ? 0xFFFFFFFFu << (32 - len) : 0; }
static double now(void) {
  struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

// ---------- linear scan: entries sorted by length, longest first ----------
static uint32_t *lin_net, *lin_mask, *lin_idx; static size_t lin_n;
static int by_len_desc(const void *a, const void *b, void *P) {
  const pfx_t *p = P; uint32_t x = *(const uint32_t *)a, y = *(const uint32_t *)b;
  if (p[x].len != p[y].len) return p[y].len > p[x].len ? 1 : -1;
  return x < y ? -1 : x > y;
}
static void lin_build(pfx_t *p, size_t n) {
  uint32_t *ord = malloc(n * 4);
  for (size_t i = 0; i < n; i++) ord[i] = i;
  qsort_r(ord, n, 4, by_len_desc, p);
  lin_net = malloc(n * 4); lin_mask = malloc(n * 4); lin_idx = ord; lin_n = n;
  for (size_t i = 0; i < n; i++) { lin_net[i] = p[ord[i]].net; lin_mask[i] = mask_of(p[ord[i]].len); }
}
static inline uint32_t lin_lookup(uint32_t a) {
  for (size_t i = 0; i < lin_n; i++)
    if ((a & lin_mask[i]) == lin_net[i]) return lin_idx[i];
  return NONE;
}

// ---------- binary trie: one node per bit ----------
typedef struct { int32_t ch[2]; uint32_t val; } bnode;
static bnode *bt; static size_t bt_n, bt_cap;
static int32_t bt_new(void) {
  if (bt_n == bt_cap) { bt_cap = bt_cap ? bt_cap * 2 : 1024; bt = realloc(bt, bt_cap * sizeof *bt); }
  bt[bt_n].ch[0] = bt[bt_n].ch[1] = -1; bt[bt_n].val = NONE; return bt_n++;
}
static void bt_build(pfx_t *p, size_t n) {
  bt_new();
  for (size_t i = 0; i < n; i++) {
    int32_t x = 0;
    for (uint32_t d = 0; d < p[i].len; d++) {
      int b = (p[i].net >> (31 - d)) & 1;
      if (bt[x].ch[b] < 0) { int32_t c = bt_new(); bt[x].ch[b] = c; }
      x = bt[x].ch[b];
    }
    bt[x].val = i;
  }
}
static inline uint32_t bt_lookup(uint32_t a) {
  uint32_t best = NONE; int32_t x = 0;
  for (uint32_t d = 0;; d++) {
    if (bt[x].val != NONE) best = bt[x].val;
    if (d == 32) break;
    x = bt[x].ch[(a >> (31 - d)) & 1];
    if (x < 0) break;
  }
  return best;
}
static uint32_t bt_visits(uint32_t a) {
  uint32_t v = 0; int32_t x = 0;
  for (uint32_t d = 0;; d++) { v++; if (d == 32) break; x = bt[x].ch[(a >> (31 - d)) & 1]; if (x < 0) break; }
  return v;
}

// ---------- path-compressed trie: a node per prefix or branch point ----------
typedef struct { uint32_t key, len; int32_t ch[2]; uint32_t val; } pnode;
static pnode *pt; static size_t pt_n;
static int32_t pt_from(int32_t x, uint32_t key, uint32_t len) {
  // skip binary-trie nodes that hold no prefix and have one child
  while (bt[x].val == NONE && ((bt[x].ch[0] < 0) != (bt[x].ch[1] < 0))) {
    int b = bt[x].ch[1] >= 0;
    key |= (uint32_t)b << (31 - len); len++; x = bt[x].ch[b];
  }
  int32_t me = pt_n++;
  pt[me].key = key; pt[me].len = len; pt[me].val = bt[x].val;
  for (int b = 0; b < 2; b++) {
    int32_t c = bt[x].ch[b];
    int32_t r = c < 0 ? -1 : pt_from(c, key | ((uint32_t)b << (31 - len)), len + 1);
    pt[me].ch[b] = r;
  }
  return me;
}
static void pt_build(void) { pt = malloc(bt_n * sizeof *pt); pt_n = 0; pt_from(0, 0, 0); }
static inline uint32_t pt_lookup(uint32_t a) {
  uint32_t best = NONE; int32_t x = 0;
  while (x >= 0) {
    const pnode *n = &pt[x];
    if ((a ^ n->key) & mask_of(n->len)) break;
    if (n->val != NONE) best = n->val;
    if (n->len == 32) break;
    x = n->ch[(a >> (31 - n->len)) & 1];
  }
  return best;
}
static uint32_t pt_visits(uint32_t a) {
  uint32_t v = 0; int32_t x = 0;
  while (x >= 0) { const pnode *n = &pt[x]; v++;
    if ((a ^ n->key) & mask_of(n->len)) break;
    if (n->len == 32) break;
    x = n->ch[(a >> (31 - n->len)) & 1]; }
  return v;
}

// ---------- DIR-24-8 (Gupta, Lin, McKeown 1998) ----------
#define EXT 0x80000000u
static uint32_t *t24, *t8; static size_t t8_groups;
static int by_len_asc(const void *a, const void *b, void *P) { return -by_len_desc(a, b, P); }
static void dir_build(pfx_t *p, size_t n) {
  t24 = malloc((size_t)4 << 24);
  for (size_t i = 0; i < (1u << 24); i++) t24[i] = NONE & ~EXT;  // 0x7FFFFFFF = no route
  uint32_t *ord = malloc(n * 4); for (size_t i = 0; i < n; i++) ord[i] = i;
  qsort_r(ord, n, 4, by_len_asc, p);
  size_t cap = 0; t8 = NULL; t8_groups = 0;
  for (size_t k = 0; k < n; k++) {
    uint32_t i = ord[k]; const pfx_t *q = &p[i];
    if (q->len <= 24) {
      uint32_t lo = q->net >> 8, cnt = 1u << (24 - q->len);
      for (uint32_t j = lo; j < lo + cnt; j++) t24[j] = i;  // shorter prefixes come first
    } else {
      uint32_t j = q->net >> 8;
      if (!(t24[j] & EXT)) {
        if (t8_groups == cap) { cap = cap ? cap * 2 : 1024; t8 = realloc(t8, cap * 256 * 4); }
        for (int s = 0; s < 256; s++) t8[t8_groups * 256 + s] = t24[j];
        t24[j] = EXT | t8_groups++;
      }
      uint32_t g = t24[j] & ~EXT, lo = q->net & 255, cnt = 1u << (32 - q->len);
      for (uint32_t s = lo; s < lo + cnt; s++) t8[g * 256 + s] = i;
    }
  }
  free(ord);
}
static inline uint32_t dir_lookup(uint32_t a) {
  uint32_t e = t24[a >> 8];
  if (e & EXT) e = t8[(e & ~EXT) * 256 + (a & 255)];
  return e == 0x7FFFFFFFu ? NONE : e;
}

// ---------- driver ----------
static int cmpd(const void *a, const void *b) { double x = *(const double *)a, y = *(const double *)b; return (x > y) - (x < y); }

#define BENCH(NAME, FN, NKEYS, MEMB, EXTRA)                                           \
  do {                                                                                 \
    size_t nk = (NKEYS); uint64_t sum = 0; double r[64];                               \
    for (size_t i = 0; i < nk; i++) sum += FN(keys[i]);                                \
    for (int rep = 0; rep < reps; rep++) {                                             \
      uint64_t s = 0; double t0 = now();                                               \
      for (size_t i = 0; i < nk; i++) s += FN(keys[i]);                                \
      double t1 = now();                                                               \
      if (s != sum) { fprintf(stderr, "nondeterministic\n"); exit(1); }                \
      r[rep] = nk / (t1 - t0) / 1e6;                                                   \
    }                                                                                  \
    qsort(r, reps, sizeof(double), cmpd);                                              \
    printf("{\"struct\":\"%s\",\"n\":%zu,\"workload\":\"%s\",\"seed\":%lu,"            \
           "\"keys\":%zu,\"checksum\":%lu,\"mlps_min\":%.4f,\"mlps_med\":%.4f,"        \
           "\"mlps_max\":%.4f,\"bytes\":%zu%s}\n",                                     \
           NAME, n, workload, seed, nk, (unsigned long)sum, r[0], r[reps / 2],         \
           r[reps - 1], (size_t)(MEMB), EXTRA);                                        \
    fflush(stdout);                                                                    \
  } while (0)

int main(int argc, char **argv) {
  if (argc != 5) { fprintf(stderr, "usage: %s SEED N WORKLOAD REPS < prefixes\n", argv[0]); return 2; }
  unsigned long seed = strtoul(argv[1], 0, 10); size_t want = strtoul(argv[2], 0, 10);
  const char *workload = argv[3]; int reps = atoi(argv[4]);
  size_t cap = 1 << 20, n = 0; pfx_t *p = malloc(cap * sizeof *p);
  char line[128];
  while (fgets(line, sizeof line, stdin)) {
    unsigned a, b, c, d, l;
    if (sscanf(line, "%u.%u.%u.%u/%u", &a, &b, &c, &d, &l) != 5) continue;
    p[n].net = (a << 24) | (b << 16) | (c << 8) | d; p[n].len = l;
    if (p[n].net & ~mask_of(l)) { fprintf(stderr, "host bits set: %s", line); return 1; }
    n++;
  }
  rng_s = seed;
  if (want && want < n) {  // partial Fisher-Yates: a uniform random subset
    for (size_t i = 0; i < want; i++) { size_t j = i + rnd() % (n - i); pfx_t t = p[i]; p[i] = p[j]; p[j] = t; }
    n = want;
  }
  const size_t NK = 1 << 22; uint32_t *keys = malloc(NK * 4);
  for (size_t i = 0; i < NK; i++) {
    if (!strcmp(workload, "uniform")) keys[i] = (uint32_t)rnd();
    else { const pfx_t *q = &p[rnd() % n]; keys[i] = q->net | ((uint32_t)rnd() & ~mask_of(q->len)); }
  }
  double t0 = now(); lin_build(p, n); double tl = now() - t0;
  t0 = now(); bt_build(p, n); double tb = now() - t0;
  t0 = now(); pt_build(); double tp = now() - t0;
  t0 = now(); dir_build(p, n); double td = now() - t0;
  // agreement of all four structures on every key
  size_t nomatch = 0, lin_check = n > 20000 ? 20000 : NK;
  for (size_t i = 0; i < NK; i++) {
    uint32_t r1 = bt_lookup(keys[i]), r2 = pt_lookup(keys[i]), r3 = dir_lookup(keys[i]);
    if (r1 != r2 || r1 != r3 || (i < lin_check && r1 != lin_lookup(keys[i]))) {
      fprintf(stderr, "disagree on key %u: %u %u %u\n", keys[i], r1, r2, r3); return 1; }
    nomatch += r1 == NONE;
  }
  double bv = 0, pv = 0; uint32_t bmax = 0, pmax = 0;
  for (size_t i = 0; i < NK; i++) {
    uint32_t a = bt_visits(keys[i]), b = pt_visits(keys[i]);
    bv += a; pv += b; if (a > bmax) bmax = a; if (b > pmax) pmax = b;
  }
  char ex[256];
  fprintf(stderr, "n=%zu build s: lin %.3f bt %.3f pt %.3f dir %.3f; no-match %.4f\n", n, tl, tb, tp, td, (double)nomatch / NK);
  // linear scan gets fewer keys so one pass takes about a second
  size_t lin_keys = n >= 400000 ? 4000 : n >= 100000 ? 20000 : n >= 10000 ? 200000 : NK;
  snprintf(ex, sizeof ex, ",\"nomatch\":%.6f", (double)nomatch / NK);
  BENCH("linear", lin_lookup, lin_keys, n * 12, ex);
  snprintf(ex, sizeof ex, ",\"nodes\":%zu,\"visits_mean\":%.3f,\"visits_max\":%u", bt_n, bv / NK, bmax);
  BENCH("binary_trie", bt_lookup, NK, bt_n * sizeof(bnode), ex);
  snprintf(ex, sizeof ex, ",\"nodes\":%zu,\"visits_mean\":%.3f,\"visits_max\":%u", pt_n, pv / NK, pmax);
  BENCH("path_compressed", pt_lookup, NK, pt_n * sizeof(pnode), ex);
  snprintf(ex, sizeof ex, ",\"tbl8_groups\":%zu", t8_groups);
  BENCH("dir_24_8", dir_lookup, NK, ((size_t)4 << 24) + t8_groups * 256 * 4, ex);
  return 0;
}
