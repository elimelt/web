// replacement.c: do the page's results depend on exact LRU? Counts the L1
// misses of the linked loop and of the transpose under exact LRU and under
// LRU3PLRU4, the policy uops.info reports for Ice Lake's 12-way L1: three
// groups of four ways, the groups in LRU order, a binary tree in each group.
// Whether the two measured machines use the same policy isn't known.
//
//   gcc -O2 -o bin/replacement replacement.c
//   bin/replacement > out/replacement.txt
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { SETS = 64, WAYS = 12, LRU = 0, TREES = 1 };

typedef struct {
  int64_t tag[WAYS];
  uint64_t used[WAYS];  // LRU: time of last use
  int cold[3][3];       // TREES: colder half, colder way of each half
  int order[3];         // TREES: groups, least recently used first
  int filled;
} set;

static set cache[SETS];
static uint64_t now;

static void clear(void) {
  memset(cache, 0, sizeof cache);
  for (int s = 0; s < SETS; s++) {
    for (int w = 0; w < WAYS; w++) cache[s].tag[w] = -1;
    for (int g = 0; g < 3; g++) cache[s].order[g] = g;
  }
}

static void touch(set *s, int w) {
  int g = w / 4, half = w % 4 / 2, k = 0;
  s->used[w] = ++now;
  s->cold[g][0] = !half;
  s->cold[g][1 + half] = !(w % 2);
  while (s->order[k] != g) k++;
  for (; k < 2; k++) s->order[k] = s->order[k + 1];
  s->order[2] = g;
}

static int miss(int64_t block, int policy) {
  set *s = &cache[block % SETS];
  int victim = 0;
  for (int w = 0; w < WAYS; w++)
    if (s->tag[w] == block) { touch(s, w); return 0; }
  if (s->filled < WAYS) {
    victim = s->filled++;
  } else if (policy == LRU) {
    for (int w = 1; w < WAYS; w++)
      if (s->used[w] < s->used[victim]) victim = w;
  } else {
    int g = s->order[0], half = s->cold[g][0];
    victim = 4 * g + 2 * half + s->cold[g][1 + half];
  }
  s->tag[victim] = block;
  touch(s, victim);
  return 1;
}

static uint64_t seed = 88172645463325252ULL;
static uint64_t rng(void) {
  seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17;
  return seed;
}

int main(void) {
  // n blocks of one set, linked in 50 random orders
  for (int n = 12; n <= 14; n++)
    for (int policy = LRU; policy <= TREES; policy++) {
      long misses = 0, loads = 0;
      for (int run = 0; run < 50; run++) {
        int next[16], at = 0;
        for (int i = 0; i < n; i++) next[i] = i;
        for (int i = n - 1; i > 0; i--) {
          int j = rng() % i, t = next[i];
          next[i] = next[j]; next[j] = t;
        }
        clear();
        for (int i = 0; i < 20000; i++) {
          int m = miss((int64_t)(at = next[at]) * SETS, policy);
          if (i >= 10000) { misses += m; loads++; }
        }
      }
      printf("loop %d %s %.3f misses per load\n", n, policy ? "trees" : "lru", (double)misses / loads);
    }
  // the transpose, second pass, page-aligned as in transpose_bench.c
  for (int n = 200; n <= 300; n++) {
    double per[2];
    for (int policy = LRU; policy <= TREES; policy++) {
      int64_t bytes = ((int64_t)n * n * 8 + 4095) / 4096 * 4096;
      int64_t src = 1 << 24, dst = src + bytes + 4096;
      long misses = 0;
      clear();
      for (int pass = 0; pass < 2; pass++)
        for (int j = 0; j < n; j++)
          for (int i = 0; i < n; i++) {
            int m = miss((src + ((int64_t)i * n + j) * 8) / 64, policy);
            m += miss((dst + ((int64_t)j * n + i) * 8) / 64, policy);
            if (pass) misses += m;
          }
      per[policy] = (double)misses / n / n;
    }
    printf("transpose %d lru %.3f trees %.3f\n", n, per[LRU], per[TREES]);
  }
  return 0;
}
