// Exact figures for the benchmark table: how the day's views are spread over pages.
// Same key as prep.c (murmur64a of "domain title"), but in about 100 MB of memory: the
// records are first dealt into 256 files by hash, and each file is then sorted.
//   gcc -O2 -o shares shares.c -lm
//   for f in pageviews-20260304-*.gz; do zcat $f; done | ./shares workdir
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint64_t murmur64a(const void *key, size_t len, uint64_t seed) {
  const uint64_t m = 0xc6a4a7935bd1e995ULL; const int r = 47;
  uint64_t h = seed ^ (len * m);
  const unsigned char *p = key; size_t nb = len / 8;
  for (size_t i = 0; i < nb; i++) { uint64_t k; memcpy(&k, p + 8*i, 8);
    k *= m; k ^= k >> r; k *= m; h ^= k; h *= m; }
  const unsigned char *t = p + 8*nb; uint64_t tail = 0;
  for (size_t i = len & 7; i > 0; i--) tail = tail << 8 | t[i - 1];
  if (len & 7) { h ^= tail; h *= m; }
  h ^= h >> r; h *= m; h ^= h >> r; return h;
}

typedef struct { uint64_t k, c; } rec;
static int by_key(const void *a, const void *b) {
  uint64_t x = ((const rec *)a)->k, y = ((const rec *)b)->k; return (x > y) - (x < y); }

#define PARTS 256
#define SMALL 10000000            // pages with fewer views are kept as a histogram
static uint32_t hist[SMALL];

int main(int argc, char **argv) {
  FILE *f[PARTS]; char name[4096];
  for (int i = 0; i < PARTS; i++) {
    snprintf(name, sizeof name, "%s/part%03d", argc > 1 ? argv[1] : ".", i);
    if (!(f[i] = fopen(name, "w+b"))) { perror(name); return 1; } }
  char *line = NULL; size_t cap = 0; ssize_t len;
  uint64_t lines = 0, views = 0, one_records = 0;
  uint64_t main_desktop = murmur64a("en Main_Page", 12, 0x9747b28cULL);
  uint64_t main_mobile = murmur64a("en.m Main_Page", 14, 0x9747b28cULL);
  while ((len = getline(&line, &cap, stdin)) > 0) {
    char *s1 = memchr(line, ' ', len); if (!s1) continue;
    char *s2 = memchr(s1 + 1, ' ', len - (s1 + 1 - line)); if (!s2) continue;
    rec r = { murmur64a(line, s2 - line, 0x9747b28cULL), strtoul(s2 + 1, NULL, 10) };
    if (!r.c) continue;
    lines++; views += r.c; one_records += r.c == 1;
    fwrite(&r, sizeof r, 1, f[r.k >> 56]);
  }
  uint64_t distinct = 0; double squares = 0;
  for (int i = 0; i < PARTS; i++) {
    long n = ftell(f[i]) / (long)sizeof(rec); rewind(f[i]);
    rec *a = malloc((n + 1) * sizeof(rec));
    if (fread(a, sizeof(rec), n, f[i]) != (size_t)n) return 1;
    qsort(a, n, sizeof(rec), by_key);
    for (long j = 0; j < n;) {
      uint64_t k = a[j].k, c = 0;
      while (j < n && a[j].k == k) c += a[j++].c;
      distinct++; squares += (double)c * c;
      if (c >= SMALL) { fprintf(stderr, "raise SMALL\n"); return 1; }
      hist[c]++;
      if (k == main_desktop) printf("en Main_Page %llu\n", (unsigned long long)c);
      if (k == main_mobile) printf("en.m Main_Page %llu\n", (unsigned long long)c);
    }
    free(a); fclose(f[i]);
  }
  printf("records %llu, of them with one view %llu\n", (unsigned long long)lines, (unsigned long long)one_records);
  printf("distinct %llu views %llu\n", (unsigned long long)distinct, (unsigned long long)views);
  printf("one view all day: %.2f%% of keys, %.2f%% of views\n", 100.0 * hist[1] / distinct, 100.0 * hist[1] / views);
  printf("l2/l1 %.5f\n", sqrt(squares) / views);
  uint64_t rank = 0, sum = 0, want = 1;
  for (long c = SMALL - 1; c > 0; c--) for (uint32_t j = 0; j < hist[c]; j++) {
    rank++; sum += c;
    if (rank == want) { printf("top %8llu: %6.2f%% of views, last has %ld\n",
      (unsigned long long)rank, 100.0 * sum / views, c); want *= 10; } }
  return 0;
}
