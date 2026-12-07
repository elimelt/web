/* Union-find against BFS labelling on one edge stream.
 *
 * cc -O2 -o uf uf.c
 * ./uf GRAPH.bin REPS [LAST_SEED [NAIVE_REPS]] > out.tsv
 *
 * For the natural edge order and five shuffles (seeds 1..5), and for each
 * linking rule (naive, rank, size) and each find rule (plain, full path
 * compression, path halving), the program processes every edge (u, v) as
 * ru = find(u); rv = find(v); if (ru != rv) link(ru, rv), then labels every
 * vertex with find(v). It prints one row per (order, variant) with the total
 * find path length (parent pointers between the argument and its root at the
 * time of the call, summed over the 2m edge finds), the longest such path,
 * the forest height after the last edge, the summed path length of the n
 * labelling finds that follow, the component count, and the
 * median, minimum and maximum time over REPS repetitions. A separate row
 * times BFS labelling: building the adjacency arrays (CSR) from the same
 * edge list, then BFS from each unlabelled vertex. Every run's partition is
 * checked against BFS.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

typedef uint32_t u32;
static u32 n, m, *E;          /* edges as E[2i], E[2i+1] */
static u32 *parent, *rnk, *label, *bfs_label;
static uint64_t hops, longest, hops_edges, longest_edges;
static u32 height;

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

enum { NAIVE, RANK, SIZE };
enum { PLAIN, COMPRESS, HALVE };
static const char *LINK[] = {"naive", "rank", "size"};
static const char *FIND[] = {"plain", "compression", "halving"};

/* depth of x (parent pointers from x to its root) */
static inline u32 depth(u32 x) {
  u32 d = 0;
  while (parent[x] != x) x = parent[x], d++;
  return d;
}

/* The counting versions add up the same path length each find walks. */
#define NOTE(d) do { hops += (d); if ((d) > longest) longest = (d); } while (0)
#define DEFINE_FIND(NAME, COUNT)                                   \
  static inline u32 NAME##_plain(u32 x) {                          \
    u32 d = 0;                                                     \
    while (parent[x] != x) x = parent[x], d++;                     \
    if (COUNT) NOTE(d);                                            \
    return x;                                                      \
  }                                                                \
  static inline u32 NAME##_compress(u32 x) {                       \
    u32 r = x, d = 0;                                              \
    while (parent[r] != r) r = parent[r], d++;                     \
    if (COUNT) NOTE(d);                                            \
    while (parent[x] != r) { u32 nx = parent[x]; parent[x] = r; x = nx; } \
    return r;                                                      \
  }                                                                \
  static inline u32 NAME##_halve(u32 x) {                          \
    u32 d = 0;                                                     \
    while (parent[x] != x) {                                       \
      u32 p = parent[x], g = parent[p];                            \
      d += (g == p) ? 1 : 2;                                       \
      parent[x] = g; x = g;                                        \
    }                                                              \
    if (COUNT) NOTE(d);                                            \
    return x;                                                      \
  }

DEFINE_FIND(cnt, 1)
DEFINE_FIND(fast, 0)

static inline void link(int rule, u32 a, u32 b) {
  /* a and b are distinct roots; ties put a under b (CLRS LINK) */
  if (rule == NAIVE) { parent[a] = b; return; }
  if (rnk[a] > rnk[b]) { u32 t = a; a = b; b = t; }
  parent[a] = b;
  if (rule == RANK) { if (rnk[a] == rnk[b]) rnk[b]++; }
  else rnk[b] += rnk[a];
}

static u32 forest_height(void) {
  u32 h = 0;
  for (u32 v = 0; v < n; v++) { u32 d = depth(v); if (d > h) h = d; }
  return h;
}

#define RUN(FINDFN)                                                \
  for (u32 i = 0; i < m; i++) {                                    \
    u32 a = FINDFN(E[2 * i]), b = FINDFN(E[2 * i + 1]);            \
    if (a != b) { link(lrule, a, b); comps--; }                    \
  }                                                                \
  if (counting) { hops_edges = hops; longest_edges = longest; height = forest_height(); }   \
  for (u32 v = 0; v < n; v++) label[v] = FINDFN(v);

static u32 run(int lrule, int frule, int counting) {
  for (u32 v = 0; v < n; v++) parent[v] = v, rnk[v] = (lrule == SIZE);
  hops = longest = 0;
  u32 comps = n;
  if (counting) {
    if (frule == PLAIN) { RUN(cnt_plain) } else if (frule == COMPRESS) { RUN(cnt_compress) } else { RUN(cnt_halve) }
  } else {
    if (frule == PLAIN) { RUN(fast_plain) } else if (frule == COMPRESS) { RUN(fast_compress) } else { RUN(fast_halve) }
  }
  return comps;
}

static u32 *off, *adj, *queue;
static double t_csr, t_bfs;
static u32 bfs(void) {
  double t0 = now();
  memset(off, 0, (n + 1) * sizeof *off);
  for (u32 i = 0; i < 2 * m; i++) off[E[i] + 1]++;
  for (u32 v = 0; v < n; v++) off[v + 1] += off[v];
  for (u32 v = 0; v < n; v++) queue[v] = off[v]; /* queue doubles as fill cursor */
  for (u32 i = 0; i < m; i++) {
    u32 a = E[2 * i], b = E[2 * i + 1];
    adj[queue[a]++] = b;
    adj[queue[b]++] = a;
  }
  double t1 = now();
  for (u32 v = 0; v < n; v++) bfs_label[v] = UINT32_MAX;
  u32 c = 0;
  for (u32 s = 0; s < n; s++) {
    if (bfs_label[s] != UINT32_MAX) continue;
    u32 head = 0, tail = 0;
    queue[tail++] = s;
    bfs_label[s] = c;
    while (head < tail) {
      u32 x = queue[head++];
      for (u32 j = off[x]; j < off[x + 1]; j++)
        if (bfs_label[adj[j]] == UINT32_MAX) bfs_label[adj[j]] = c, queue[tail++] = adj[j];
    }
    c++;
  }
  t_csr = t1 - t0;
  t_bfs = now() - t1;
  return c;
}

/* label[] (union-find roots) and bfs_label[] must induce the same partition */
static int same_partition(void) {
  u32 *map = malloc(n * sizeof *map);
  for (u32 v = 0; v < n; v++) map[v] = UINT32_MAX;
  int ok = 1;
  for (u32 v = 0; v < n && ok; v++) {
    u32 c = bfs_label[v];
    if (map[c] == UINT32_MAX) map[c] = label[v];
    else if (map[c] != label[v]) ok = 0;
  }
  /* injectivity: distinct BFS labels map to distinct roots */
  u32 *seen = calloc(n, sizeof *seen);
  for (u32 c = 0; c < n && ok; c++)
    if (map[c] != UINT32_MAX) { if (seen[map[c]]) ok = 0; seen[map[c]] = 1; }
  free(map);
  free(seen);
  return ok;
}

static uint64_t sm;
static uint64_t splitmix(void) {
  uint64_t z = (sm += 0x9E3779B97F4A7C15ull);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
  return z ^ (z >> 31);
}

static int cmpd(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return (x > y) - (x < y);
}

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: uf GRAPH.bin REPS [LAST_SEED [NAIVE_REPS]]\n"); return 2; }
  int last_seed = argc > 3 ? atoi(argv[3]) : 5;
  int naive_reps = argc > 4 ? atoi(argv[4]) : -1; /* cap on timed repetitions of naive linking with plain find */
  FILE *f = fopen(argv[1], "rb");
  int reps = atoi(argv[2]);
  if (!f || fread(&n, 4, 1, f) != 1 || fread(&m, 4, 1, f) != 1) return 1;
  u32 *E0 = malloc(2ull * m * sizeof *E0);
  E = malloc(2ull * m * sizeof *E);
  if (fread(E0, 4, 2ull * m, f) != 2ull * m) return 1;
  fclose(f);
  parent = malloc(n * 4); rnk = malloc(n * 4); label = malloc(n * 4); bfs_label = malloc(n * 4);
  off = malloc((n + 1) * 4); adj = malloc(2ull * m * 4); queue = malloc(n * 4);
  double *ts = malloc(reps * sizeof *ts), *tc = malloc(reps * sizeof *tc);
  printf("order\tlink\tfind\tcomponents\ttotal_path\tmean_path\tlongest_path\theight\tlabel_path\tmed_ms\tmin_ms\tmax_ms\n");
  for (int seed = 0; seed <= last_seed; seed++) {
    memcpy(E, E0, 2ull * m * sizeof *E);
    if (seed) { /* Fisher-Yates over edges, keeping each edge's orientation */
      sm = seed;
      for (u32 i = m - 1; i > 0; i--) {
        u32 j = splitmix() % (i + 1);
        u32 a = E[2 * i], b = E[2 * i + 1];
        E[2 * i] = E[2 * j]; E[2 * i + 1] = E[2 * j + 1];
        E[2 * j] = a; E[2 * j + 1] = b;
      }
    }
    u32 cb = 0;
    for (int r = 0; r < reps; r++) { cb = bfs(); ts[r] = (t_csr + t_bfs) * 1e3; tc[r] = t_csr * 1e3; }
    qsort(ts, reps, sizeof *ts, cmpd);
    qsort(tc, reps, sizeof *tc, cmpd);
    printf("%d\tBFS\tCSR+BFS\t%u\t-\t-\t-\t-\t-\t%.3f\t%.3f\t%.3f\n", seed, cb, ts[reps / 2], ts[0], ts[reps - 1]);
    printf("%d\tBFS\tCSR only\t%u\t-\t-\t-\t-\t-\t%.3f\t%.3f\t%.3f\n", seed, cb, tc[reps / 2], tc[0], tc[reps - 1]);
    fflush(stdout);
    for (int l = 0; l < 3; l++)
      for (int fr = 0; fr < 3; fr++) {
        u32 c = run(l, fr, 1);
        uint64_t th = hops_edges, tl = hops - hops_edges, lp = longest_edges;
        u32 h = height;
        int nr = (l == NAIVE && fr == PLAIN && naive_reps >= 0 && naive_reps < reps) ? naive_reps : reps;
        for (int r = 0; r < nr; r++) {
          double t0 = now();
          run(l, fr, 0);
          ts[r] = (now() - t0) * 1e3;
          if (!same_partition()) { fprintf(stderr, "partition mismatch %s/%s seed %d\n", LINK[l], FIND[fr], seed); return 1; }
        }
        qsort(ts, nr, sizeof *ts, cmpd);
        if (c != cb) { fprintf(stderr, "component count mismatch\n"); return 1; }
        printf("%d\t%s\t%s\t%u\t%llu\t%.4f\t%llu\t%u\t%llu\t%.3f\t%.3f\t%.3f\n", seed, LINK[l], FIND[fr], c,
               (unsigned long long)th, (double)th / (2.0 * m), (unsigned long long)lp, h, (unsigned long long)tl,
               nr ? ts[nr / 2] : -1.0, nr ? ts[0] : -1.0, nr ? ts[nr - 1] : -1.0);
        fflush(stdout);
      }
  }
  return 0;
}
