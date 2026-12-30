// How long one lookup takes when the next can't start before it ends.
// Same table, keys and code as lpm_bench.c; each key is made to depend on
// the last answer. Usage: gcc -O2 -march=x86-64-v2 -o lpm_chain lpm_chain.c
//   ./lpm_chain SEED WORKLOAD < table2014.txt
#define main bench_main
#include "lpm_bench.c"
#undef main

#define TIME(NAME, FN)                                                        \
  for (int chained = 0; chained < 2; chained++) {                             \
    double r[5];                                                              \
    for (int rep = -1; rep < 5; rep++) {                                      \
      uint32_t last = 0, on = chained ? zero : 0; double t0 = now();          \
      if (chained) for (size_t i = 0; i < NK; i++) last = FN(keys[i] ^ (last & on)); \
      else for (size_t i = 0; i < NK; i++) last += FN(keys[i]);               \
      sink = last;                                                            \
      if (rep >= 0) r[rep] = (now() - t0) / NK * 1e9;                         \
    }                                                                         \
    qsort(r, 5, sizeof(double), cmpd);                                        \
    printf("{\"struct\":\"%s\",\"workload\":\"%s\",\"seed\":%s,\"chained\":%d,\"ns_med\":%.1f,\"ns_min\":%.1f}\n", \
           NAME, argv[2], argv[1], chained, r[2], r[0]);                      \
  }

static volatile uint32_t zero = 0, sink;

int main(int argc, char **argv) {
  if (argc != 3) return 2;
  size_t n = 0; pfx_t *p = malloc((1 << 20) * sizeof *p);
  unsigned a, b, c, d, l;
  while (scanf("%u.%u.%u.%u/%u", &a, &b, &c, &d, &l) == 5) {
    p[n].net = (a << 24) | (b << 16) | (c << 8) | d; p[n++].len = l;
  }
  rng_s = strtoul(argv[1], 0, 10);
  const size_t NK = 1 << 22; uint32_t *keys = malloc(NK * 4);
  for (size_t i = 0; i < NK; i++) {
    if (!strcmp(argv[2], "uniform")) keys[i] = (uint32_t)rnd();
    else { const pfx_t *q = &p[rnd() % n]; keys[i] = q->net | ((uint32_t)rnd() & ~mask_of(q->len)); }
  }
  bt_build(p, n); dir_build(p, n);
  TIME("binary_trie", bt_lookup)
  TIME("dir_24_8", dir_lookup)
  return 0;
}
