/* ht.h: five hash tables with 8-byte keys and 8-byte values, for the
 * experiments in ../hash-tables.mdx.
 *
 *   chain   separate chaining, nodes in a pool, insertion at the head
 *   lp      linear probing; erase leaves a tombstone (lp_erase_tomb) or
 *           shifts the cluster back (lp_erase_shift, Knuth's Algorithm R)
 *   rh      Robin Hood linear probing (Celis 1986), backward-shift erase,
 *           one metadata byte per slot holding displacement + 1
 *   sw      SwissTable layout (Abseil raw_hash_set): one control byte per
 *           slot, 7-bit H2 tag, 16-wide SSE2 group match, triangular probing
 *           over groups, Abseil's erase rule for kEmpty vs kDeleted
 *
 * Keys 0 and 1 are reserved as EMPTY and TOMB in lp. Every table has a
 * fixed power-of-two capacity and never resizes, so the load factor is
 * whatever the caller fills it to.
 *
 * Hash: MurmurHash3's 64-bit finalizer fmix64 (Appleby, SMHasher) applied
 * to key ^ seed. `weak` replaces it by the identity, so slot = key mod 2^k.
 */
#ifndef HT_H
#define HT_H
#pragma GCC diagnostic ignored "-Wunused-function"
#include <emmintrin.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "mix.h"

static void *xalloc(size_t bytes) {
  void *p = NULL;
  if (posix_memalign(&p, 64, bytes ? bytes : 64)) { perror("alloc"); exit(1); }
  memset(p, 0, bytes);
  return p;
}

typedef struct { uint64_t k, v; } slot_t;

/* ---------------------------------------------------------------- chain */
typedef struct { uint64_t k, v; uint32_t next; } node_t; /* 24 bytes */
typedef struct {
  uint32_t *head; node_t *pool; uint32_t free_list, used, cap;
  uint64_t mask, seed; int weak; size_t n;
} chain_t;
static chain_t chain_new(unsigned lg, size_t nodes, uint64_t seed, int weak) {
  chain_t t = {0};
  t.mask = (1ULL << lg) - 1; t.seed = seed; t.weak = weak; t.cap = (uint32_t)nodes;
  t.head = xalloc(sizeof(uint32_t) << lg);
  t.pool = xalloc(sizeof(node_t) * (nodes + 1));
  t.used = 1; /* index 0 is null */
  return t;
}
static void chain_free(chain_t *t) { free(t->head); free(t->pool); }
static inline uint64_t chain_home(const chain_t *t, uint64_t k) {
  return (t->weak ? k : fmix64(k ^ t->seed)) & t->mask;
}
static inline const uint64_t *chain_find(const chain_t *t, uint64_t k) {
  for (uint32_t e = t->head[chain_home(t, k)]; e; e = t->pool[e].next)
    if (t->pool[e].k == k) return &t->pool[e].v;
  return NULL;
}
static inline void chain_insert(chain_t *t, uint64_t k, uint64_t v) {
  uint64_t b = chain_home(t, k);
  for (uint32_t e = t->head[b]; e; e = t->pool[e].next)
    if (t->pool[e].k == k) { t->pool[e].v = v; return; }
  uint32_t e;
  if (t->free_list) { e = t->free_list; t->free_list = t->pool[e].next; }
  else { if (t->used > t->cap) { fprintf(stderr, "pool full\n"); exit(1); } e = t->used++; }
  t->pool[e].k = k; t->pool[e].v = v; t->pool[e].next = t->head[b]; t->head[b] = e; t->n++;
}
static inline int chain_erase(chain_t *t, uint64_t k) {
  uint32_t *p = &t->head[chain_home(t, k)];
  for (uint32_t e = *p; e; p = &t->pool[e].next, e = *p)
    if (t->pool[e].k == k) { *p = t->pool[e].next; t->pool[e].next = t->free_list; t->free_list = e; t->n--; return 1; }
  return 0;
}

/* ------------------------------------------------------- linear probing */
#define EMPTY 0ULL
#define TOMB 1ULL
typedef struct { slot_t *s; uint64_t mask, seed; int weak; size_t n, tomb; } lp_t;
static lp_t lp_new(unsigned lg, uint64_t seed, int weak) {
  lp_t t = {0};
  t.mask = (1ULL << lg) - 1; t.seed = seed; t.weak = weak;
  t.s = xalloc(sizeof(slot_t) << lg);
  return t;
}
static void lp_free(lp_t *t) { free(t->s); }
static inline uint64_t lp_home(const lp_t *t, uint64_t k) {
  return (t->weak ? k : fmix64(k ^ t->seed)) & t->mask;
}
static inline const uint64_t *lp_find(const lp_t *t, uint64_t k) {
  for (uint64_t i = lp_home(t, k);; i = (i + 1) & t->mask) {
    uint64_t kk = t->s[i].k;
    if (kk == k) return &t->s[i].v;
    if (kk == EMPTY) return NULL; /* tombstones (TOMB) are skipped */
  }
}
static inline void lp_insert(lp_t *t, uint64_t k, uint64_t v) {
  uint64_t i = lp_home(t, k), tomb = ~0ULL;
  for (;; i = (i + 1) & t->mask) {
    uint64_t kk = t->s[i].k;
    if (kk == k) { t->s[i].v = v; return; }
    if (kk == EMPTY) break;
    if (kk == TOMB && tomb == ~0ULL) tomb = i;
  }
  if (tomb != ~0ULL) { i = tomb; t->tomb--; }
  t->s[i].k = k; t->s[i].v = v; t->n++;
}
static inline uint64_t lp_index(const lp_t *t, uint64_t k) {
  for (uint64_t i = lp_home(t, k);; i = (i + 1) & t->mask) {
    if (t->s[i].k == k) return i;
    if (t->s[i].k == EMPTY) return ~0ULL;
  }
}
static inline int lp_erase_tomb(lp_t *t, uint64_t k) {
  uint64_t i = lp_index(t, k);
  if (i == ~0ULL) return 0;
  t->s[i].k = TOMB; t->n--; t->tomb++;
  return 1;
}
/* Knuth, TAOCP vol. 3, 6.4 Algorithm R: deletion with linear probing. */
static inline int lp_erase_shift(lp_t *t, uint64_t k) {
  uint64_t i = lp_index(t, k);
  if (i == ~0ULL) return 0;
  for (uint64_t j = i;;) {
    j = (j + 1) & t->mask;
    if (t->s[j].k == EMPTY) break;
    uint64_t h = lp_home(t, t->s[j].k);
    /* the key at j may stay if its home lies cyclically in (i, j] */
    int stays = (i <= j) ? (i < h && h <= j) : (i < h || h <= j);
    if (stays) continue;
    t->s[i] = t->s[j];
    i = j;
  }
  t->s[i].k = EMPTY; t->n--;
  return 1;
}
/* Rebuild in place of tombstones: reinsert every live key into a fresh array. */
static void lp_rebuild(lp_t *t) {
  slot_t *old = t->s;
  t->s = xalloc(sizeof(slot_t) * (t->mask + 1));
  t->n = 0; t->tomb = 0;
  for (uint64_t i = 0; i <= t->mask; i++)
    if (old[i].k > TOMB) lp_insert(t, old[i].k, old[i].v);
  free(old);
}

/* ------------------------------------------------------------ Robin Hood */
typedef struct { slot_t *s; uint8_t *d; uint64_t mask, seed; int weak; size_t n; } rh_t;
static rh_t rh_new(unsigned lg, uint64_t seed, int weak) {
  rh_t t = {0};
  t.mask = (1ULL << lg) - 1; t.seed = seed; t.weak = weak;
  t.s = xalloc(sizeof(slot_t) << lg);
  t.d = xalloc(1ULL << lg);
  return t;
}
static void rh_free(rh_t *t) { free(t->s); free(t->d); }
static inline uint64_t rh_home(const rh_t *t, uint64_t k) {
  return (t->weak ? k : fmix64(k ^ t->seed)) & t->mask;
}
/* d[i] = 0 for an empty slot, else displacement + 1. A search for a key
 * at displacement `dist` stops at an empty slot or at a slot whose
 * resident is closer to its own home than the search is to the key's. */
static inline const uint64_t *rh_find(const rh_t *t, uint64_t k) {
  uint64_t i = rh_home(t, k);
  for (unsigned dist = 1;; dist++, i = (i + 1) & t->mask) {
    unsigned m = t->d[i];
    if (m < dist) return NULL; /* includes m == 0 */
    if (m == dist && t->s[i].k == k) return &t->s[i].v;
  }
}
static inline void rh_insert(rh_t *t, uint64_t k, uint64_t v) {
  uint64_t i = rh_home(t, k);
  unsigned dist = 1;
  for (;; dist++, i = (i + 1) & t->mask) { /* update if present */
    unsigned m = t->d[i];
    if (m < dist) break;
    if (m == dist && t->s[i].k == k) { t->s[i].v = v; return; }
  }
  slot_t cur = {k, v};
  for (;; dist++, i = (i + 1) & t->mask) {
    if (dist > 255) { fprintf(stderr, "rh displacement > 254\n"); exit(1); }
    unsigned m = t->d[i];
    if (m == 0) { t->s[i] = cur; t->d[i] = (uint8_t)dist; t->n++; return; }
    if (m < dist) { /* take from the rich */
      slot_t tmp = t->s[i]; t->s[i] = cur; cur = tmp;
      t->d[i] = (uint8_t)dist; dist = m;
    }
  }
}
static inline int rh_erase(rh_t *t, uint64_t k) {
  uint64_t i = rh_home(t, k);
  for (unsigned dist = 1;; dist++, i = (i + 1) & t->mask) {
    unsigned m = t->d[i];
    if (m < dist) return 0;
    if (m == dist && t->s[i].k == k) break;
  }
  for (uint64_t j = (i + 1) & t->mask; t->d[j] > 1; i = j, j = (j + 1) & t->mask) {
    t->s[i] = t->s[j]; t->d[i] = t->d[j] - 1;
  }
  t->d[i] = 0; t->n--;
  return 1;
}

/* ------------------------------------------------------------- SwissTable */
#define SW_EMPTY ((int8_t)-128) /* 0b10000000 */
#define SW_DELETED ((int8_t)-2) /* 0b11111110 */
#define SW_W 16
typedef struct { int8_t *c; slot_t *s; uint64_t mask, seed; size_t n, deleted; } sw_t;
static sw_t sw_new(unsigned lg, uint64_t seed) {
  sw_t t = {0};
  uint64_t m = 1ULL << lg;
  t.mask = m - 1; t.seed = seed;
  t.c = xalloc(m + SW_W);
  memset(t.c, SW_EMPTY, m + SW_W);
  t.s = xalloc(sizeof(slot_t) * m);
  return t;
}
static void sw_free(sw_t *t) { free(t->c); free(t->s); }
/* The first SW_W - 1 control bytes are cloned after the end, so a group
 * load at any position reads 16 consecutive (cyclic) slots. */
static inline void sw_set(sw_t *t, uint64_t i, int8_t c) {
  t->c[i] = c;
  if (i < SW_W - 1) t->c[t->mask + 1 + i] = c;
}
static inline uint32_t sw_match(const int8_t *p, int8_t b) {
  __m128i g = _mm_loadu_si128((const __m128i *)p);
  return (uint32_t)_mm_movemask_epi8(_mm_cmpeq_epi8(g, _mm_set1_epi8(b)));
}
static inline uint32_t sw_match_nonfull(const int8_t *p) { /* empty or deleted: top bit set */
  return (uint32_t)_mm_movemask_epi8(_mm_loadu_si128((const __m128i *)p));
}
static inline const uint64_t *sw_find(const sw_t *t, uint64_t k) {
  uint64_t h = fmix64(k ^ t->seed);
  int8_t h2 = (int8_t)(h & 0x7f);
  uint64_t pos = (h >> 7) & t->mask, step = 0;
  for (;;) {
    const int8_t *g = t->c + pos;
    for (uint32_t m = sw_match(g, h2); m; m &= m - 1) {
      uint64_t i = (pos + (unsigned)__builtin_ctz(m)) & t->mask;
      if (t->s[i].k == k) return &t->s[i].v;
    }
    if (sw_match(g, SW_EMPTY)) return NULL;
    step += SW_W;
    pos = (pos + step) & t->mask;
  }
}
static inline uint64_t sw_index(const sw_t *t, uint64_t k) {
  uint64_t h = fmix64(k ^ t->seed);
  int8_t h2 = (int8_t)(h & 0x7f);
  uint64_t pos = (h >> 7) & t->mask, step = 0;
  for (;;) {
    const int8_t *g = t->c + pos;
    for (uint32_t m = sw_match(g, h2); m; m &= m - 1) {
      uint64_t i = (pos + (unsigned)__builtin_ctz(m)) & t->mask;
      if (t->s[i].k == k) return i;
    }
    if (sw_match(g, SW_EMPTY)) return ~0ULL;
    step += SW_W;
    pos = (pos + step) & t->mask;
  }
}
static inline void sw_insert(sw_t *t, uint64_t k, uint64_t v) {
  uint64_t i = sw_index(t, k);
  if (i != ~0ULL) { t->s[i].v = v; return; }
  uint64_t h = fmix64(k ^ t->seed);
  uint64_t pos = (h >> 7) & t->mask, step = 0;
  for (;;) {
    uint32_t m = sw_match_nonfull(t->c + pos);
    if (m) { i = (pos + (unsigned)__builtin_ctz(m)) & t->mask; break; }
    step += SW_W;
    pos = (pos + step) & t->mask;
  }
  if (t->c[i] == SW_DELETED) t->deleted--;
  sw_set(t, i, (int8_t)(h & 0x7f));
  t->s[i].k = k; t->s[i].v = v; t->n++;
}
/* Abseil raw_hash_set EraseMetaOnly: the slot may become kEmpty only if no
 * 16-wide window containing it was ever completely full, which holds when
 * the empties nearest before and after it are less than 16 apart. */
static inline int sw_erase(sw_t *t, uint64_t k) {
  uint64_t i = sw_index(t, k);
  if (i == ~0ULL) return 0;
  uint64_t before = (i - SW_W) & t->mask;
  uint32_t ea = sw_match(t->c + i, SW_EMPTY), eb = sw_match(t->c + before, SW_EMPTY);
  int never_full = ea && eb &&
      ((unsigned)__builtin_ctz(ea) + (unsigned)(__builtin_clz(eb) - 16)) < SW_W;
  if (never_full) sw_set(t, i, SW_EMPTY);
  else { sw_set(t, i, SW_DELETED); t->deleted++; }
  t->n--;
  return 1;
}
/* Rebuild: reinsert every live key into fresh arrays, clearing kDeleted. */
static void sw_rebuild(sw_t *t) {
  int8_t *oc = t->c; slot_t *os = t->s;
  uint64_t m = t->mask + 1;
  t->c = xalloc(m + SW_W); memset(t->c, SW_EMPTY, m + SW_W);
  t->s = xalloc(sizeof(slot_t) * m);
  t->n = 0; t->deleted = 0;
  for (uint64_t i = 0; i < m; i++)
    if (oc[i] >= 0) sw_insert(t, os[i].k, os[i].v);
  free(oc); free(os);
}
#endif
