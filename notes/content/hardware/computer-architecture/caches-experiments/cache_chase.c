// cache_chase.c: dependent-load (pointer-chase) latency for two experiments.
//
//   ./cache_chase ws RUNS        latency vs working-set size, 4 KiB .. 1 GiB
//   ./cache_chase stride RUNS    N lines spaced S bytes apart (conflict misses)
//   ./cache_chase amat RUNS      a known mix of L1 hits and L2 hits (AMAT check)
//
// Every node is one 64-byte cache line; the first word of each line holds the
// address of the next line of a single random cycle (Sattolo's algorithm), so
// each load depends on the previous one and no prefetcher can predict it.
// The buffer is 2 MiB aligned and advised MADV_HUGEPAGE, so up to the STLB
// reach of 2 MiB pages translation does not add to the time; the AnonHugePages
// value from /proc/self/smaps_rollup is printed with every result.
// Output: one JSON object per line.
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

#define LINE 64
#define HUGE (2UL << 20)

static uint64_t rng_state = 0x9E3779B97F4A7C15ULL;
static uint64_t rng(void) {  // splitmix64
  uint64_t z = (rng_state += 0x9E3779B97F4A7C15ULL);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
  return z ^ (z >> 31);
}

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static long anon_huge_kb(void) {
  FILE *f = fopen("/proc/self/smaps_rollup", "r");
  char line[256];
  long kb = -1;
  if (!f) return -1;
  while (fgets(line, sizeof line, f))
    if (sscanf(line, "AnonHugePages: %ld kB", &kb) == 1) break;
  fclose(f);
  return kb;
}

typedef struct { char *raw; size_t len; } mapping;

static char *alloc_huge(size_t bytes, mapping *m) {
  size_t len = (bytes + HUGE - 1) / HUGE * HUGE;
  m->len = len + HUGE;
  m->raw = mmap(NULL, m->len, PROT_READ | PROT_WRITE,
                MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (m->raw == MAP_FAILED) { perror("mmap"); exit(1); }
  char *p = (char *)(((uintptr_t)m->raw + HUGE - 1) & ~(HUGE - 1));
  madvise(p, len, MADV_HUGEPAGE);
  memset(p, 0, len);
  return p;
}

// Link n nodes, node i at base + i*spacing, into one random cycle.
static void build_cycle(char *base, size_t n, size_t spacing) {
  for (size_t i = 0; i < n; i++)
    *(char **)(base + i * spacing) = base + i * spacing;  // identity
  // Sattolo: a uniformly random cyclic permutation, applied in place to the
  // pointer stored in each node.
  for (size_t i = n - 1; i > 0; i--) {
    size_t j = rng() % i;
    char **a = (char **)(base + i * spacing), **b = (char **)(base + j * spacing);
    char *t = *a; *a = *b; *b = t;
  }
}

static char *volatile sink;

static double chase(char *start, long loads) {
  char *p = start;
  // warm-up: one pass of the same length
  for (long i = 0; i < loads; i++) p = *(char **)p;
  double t0 = now_ns();
  for (long i = 0; i < loads; i += 8) {
    p = *(char **)p; p = *(char **)p; p = *(char **)p; p = *(char **)p;
    p = *(char **)p; p = *(char **)p; p = *(char **)p; p = *(char **)p;
  }
  double t1 = now_ns();
  sink = p;
  return (t1 - t0) / loads;
}

static void run_ws(int runs) {
  // 4 KiB .. 1 GiB in steps of sqrt(2)
  for (int run = 0; run < runs; run++) {
    for (int k = 24; k <= 60; k++) {
      size_t bytes = (size_t)(0.5 + __builtin_pow(2.0, k / 2.0));
      bytes = bytes / LINE * LINE;
      size_t n = bytes / LINE;
      mapping m;
      char *buf = alloc_huge(bytes, &m);
      build_cycle(buf, n, LINE);
      long loads = bytes <= (64UL << 20) ? 20000000L : 4000000L;
      if ((long)n * 2 > loads) loads = (long)n * 2;  // visit every line twice
      double ns = chase(buf, loads);
      printf("{\"exp\":\"ws\",\"run\":%d,\"bytes\":%zu,\"loads\":%ld,"
             "\"ns\":%.4f,\"anon_huge_kb\":%ld}\n",
             run, bytes, loads, ns, anon_huge_kb());
      fflush(stdout);
      munmap(m.raw, m.len);
    }
  }
}

static void run_stride(int runs) {
  const size_t strides[] = {4096, 4096 + 64, 131072, 131072 + 64};
  for (int run = 0; run < runs; run++) {
    for (int s = 0; s < 4; s++) {
      for (int n = 2; n <= 64; n += (n < 24 ? 1 : 4)) {
        size_t spacing = strides[s];
        mapping m;
        char *buf = alloc_huge(spacing * n, &m);
        build_cycle(buf, n, spacing);
        double ns = chase(buf, 20000000L);
        printf("{\"exp\":\"stride\",\"run\":%d,\"stride\":%zu,\"n\":%d,"
               "\"ns\":%.4f,\"anon_huge_kb\":%ld}\n",
               run, spacing, n, ns, anon_huge_kb());
        fflush(stdout);
        munmap(m.raw, m.len);
      }
    }
  }
}

// AMAT check. One random cycle through two kinds of node:
//  - hot: the 8 words of H lines whose L1 set index (address bits 6-11) is
//    below 32, 8 lines per set at most, so they stay in the 48 KiB 12-way L1;
//  - cold: K lines, one per 4 KiB page, at L1 sets 32 to 35. 4 sets x 12
//    ways hold 48 lines, so with K >= 64 a cold node revisited in cycle order
//    has always been evicted from L1 (for LRU-like replacement). Page c holds
//    its node at L1 set 32 + (c / 32) % 4, so with 2 MiB pages bits 12-16
//    (c mod 32) and the set vary independently: the cold lines spread over
//    128 L2 sets, which hold 2,048 lines, and all K <= 1,536 fit in L2.
// Hot and cold addresses never share an L1 or L2 set. A fraction
// p = 8H / (8H + K) of loads should hit L1 and the rest L2.
static void run_amat(int runs) {
  const int hots[] = {0, 64, 256};
  const int colds[] = {0, 64, 128, 256, 512, 1024, 1536};
  for (int run = 0; run < runs; run++) {
    for (int hi = 0; hi < 3; hi++) {
      for (int ci = 0; ci < 7; ci++) {
        int H = hots[hi], K = colds[ci];
        size_t n = (size_t)8 * H + K;
        if (n == 0) continue;
        mapping mh, mc;
        char *hot = alloc_huge((size_t)(H / 32 + 1) * 4096, &mh);
        char *cold = alloc_huge((size_t)(K + 1) * 4096, &mc);
        char **node = malloc(n * sizeof *node);
        size_t k = 0;
        for (int h = 0; h < H; h++)
          for (int w = 0; w < 8; w++)
            node[k++] = hot + (size_t)(h / 32) * 4096 + (size_t)(h % 32) * LINE + 8 * w;
        for (int c = 0; c < K; c++)
          node[k++] = cold + (size_t)c * 4096 + (size_t)(32 + (c / 32) % 4) * LINE;
        // Sattolo over the node list, then link node[i] -> node[perm[i]].
        size_t *perm = malloc(n * sizeof *perm);
        for (size_t i = 0; i < n; i++) perm[i] = i;
        for (size_t i = n - 1; i > 0; i--) {
          size_t j = rng() % i, t = perm[i];
          perm[i] = perm[j]; perm[j] = t;
        }
        for (size_t i = 0; i < n; i++) *(char **)node[i] = node[perm[i]];
        double ns = chase(node[0], 20000000L);
        printf("{\"exp\":\"amat\",\"run\":%d,\"hot_lines\":%d,\"cold_lines\":%d,"
               "\"p_hot\":%.6f,\"ns\":%.4f}\n",
               run, H, K, (double)(8 * H) / n, ns);
        fflush(stdout);
        free(perm); free(node);
        munmap(mh.raw, mh.len); munmap(mc.raw, mc.len);
      }
    }
  }
}

int main(int argc, char **argv) {
  if (argc < 3) {
    fprintf(stderr, "usage: %s ws|stride|amat RUNS\n", argv[0]);
    return 1;
  }
  int runs = atoi(argv[2]);
  rng_state ^= (uint64_t)now_ns();
  if (!strcmp(argv[1], "ws")) run_ws(runs);
  else if (!strcmp(argv[1], "amat")) run_amat(runs);
  else run_stride(runs);
  return 0;
}
