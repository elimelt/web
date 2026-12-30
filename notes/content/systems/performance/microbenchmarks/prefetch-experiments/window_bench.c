// Which structure limits misses in flight when a gather does work: the reorder
// buffer or the scheduler? Two loops with the same work per element.
//   dep   : W rounds of mix() on the loaded value (waits in the scheduler)
//   indep : W rounds of mix() on the loop counter  (runs at once, holds only
//           reorder-buffer entries until the load ahead of it commits)
// indep has two instructions more. See analyze_window_bench.py for the results.
// Build: gcc -O2 -std=gnu11 -Wall -Wextra window_bench.c -o window_bench
// Run (idle machine, 4.1 GB free): for s in 1 2 3 4; do
//        taskset -c 1 ./window_bench 4096 4000000 5 $s; done
#define _GNU_SOURCE
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <time.h>
static uint64_t st;
static uint64_t rnd(void) {
    uint64_t z = (st += 0x9e3779b97f4a7c15ull);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
    return z ^ (z >> 31);
}
static double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC_RAW, &t);
    return t.tv_sec * 1e9 + t.tv_nsec;
}
static inline uint64_t mix(uint64_t x, int w) {
    for (int r = 0; r < w; r++) x = (x ^ (x >> 31)) * 0x9e3779b97f4a7c15ull;
    return x;
}
static __attribute__((noinline)) uint64_t dep(const uint64_t *a, const uint32_t *ix, size_t n, int w) {
    uint64_t s = 0;
    for (size_t i = 0; i < n; i++) s += mix(a[ix[i]], w);
    return s;
}
static __attribute__((noinline)) uint64_t indep(const uint64_t *a, const uint32_t *ix, size_t n, int w) {
    uint64_t s = 0;
    for (size_t i = 0; i < n; i++) s += a[ix[i]] + mix(i, w);
    return s;
}
int main(int c, char **v) {
    if (c != 5) return fprintf(stderr, "usage: %s mib n blocks seed\n", v[0]), 2;
    size_t bytes = strtoull(v[1], 0, 10) << 20, m = bytes / 8, n = strtoull(v[2], 0, 10);
    int blocks = atoi(v[3]);
    st = strtoull(v[4], 0, 10);
    uint64_t *a = mmap(0, bytes, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    uint32_t *ix = malloc(n * sizeof *ix);
    if (a == MAP_FAILED || !ix || m > UINT32_MAX) return perror("alloc"), 1;
    madvise(a, bytes, MADV_HUGEPAGE);
    for (size_t i = 0; i < m; i++) a[i] = rnd();
    for (size_t i = 0; i < n; i++) ix[i] = (uint32_t)(rnd() % m);
    // Checks: both loops against a plain recomputation.
    uint64_t want_d = 0, want_i = 0;
    for (size_t i = 0; i < n; i++) { want_d += mix(a[ix[i]], 16); want_i += a[ix[i]] + mix(i, 16); }
    if (dep(a, ix, n, 16) != want_d || indep(a, ix, n, 16) != want_i) return fputs("wrong sum\n", stderr), 1;
    static const int W[] = {0, 2, 4, 8, 16, 32, 64};
    uint64_t sink = 0;
    puts("block,kind,W,ns_per_element");
    for (int b = 0; b < blocks; b++) {
        int o[14];
        for (int i = 0; i < 14; i++) o[i] = i;
        for (int i = 13; i > 0; i--) { int j = rnd() % (i + 1), t = o[i]; o[i] = o[j]; o[j] = t; }
        for (int k = 0; k < 14; k++) {
            int w = W[o[k] / 2], d = o[k] % 2;
            double t0 = now();
            sink += (d ? dep : indep)(a, ix, n, w);
            printf("%d,%s,%d,%.3f\n", b, d ? "dep" : "indep", w, (now() - t0) / n);
        }
    }
    printf("sink=%" PRIu64 "\n", sink);
}
