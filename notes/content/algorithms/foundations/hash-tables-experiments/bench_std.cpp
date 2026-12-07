// bench_std.cpp: the same measurement as bench.c for std::unordered_map
// (libstdc++), with the same keys and the same hash (fmix64(key ^ seed)).
//
//   g++ -O2 -o bench_std bench_std.cpp
//   flock /tmp/locks/bench.lock taskset -c 2,3 ./bench_std <lg> <seed>
//
// The map is given max_load_factor(1) and rehash(2^lg) before filling, so
// it never rehashes; libstdc++ rounds the bucket count up to a prime, and
// alpha is reported as size / bucket_count. A user-supplied hasher makes
// libstdc++ cache the hash code in each node.
#include <cstdio>
#include <cstdlib>
#include <unordered_map>
#include "mix.h"
#include <time.h>
#include <vector>
#include <algorithm>

static const double ALPHAS[] = {0.1, 0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.875, 0.9, 0.95};
static const unsigned NA = sizeof ALPHAS / sizeof ALPHAS[0];
static const uint32_t Q = 1u << 20;
static double now() { timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts); return ts.tv_sec + 1e-9 * ts.tv_nsec; }
volatile uint64_t sink, vzero = 0;
struct Fmix { uint64_t seed; size_t operator()(uint64_t k) const { return fmix64(k ^ seed); } };

template <class F> static double time3(F f) {
  double tt[4];
  for (int rep = 0; rep < 4; rep++) { double t0 = now(); f(); tt[rep] = (now() - t0) * 1e9 / Q; }
  std::sort(tt + 1, tt + 4);
  return tt[2];
}

int main(int argc, char **argv) {
  if (argc < 3) return 1;
  unsigned lg = atoi(argv[1]);
  uint64_t seed = strtoull(argv[2], 0, 10);
  uint64_t m = 1ULL << lg;
  uint64_t kseed = splitmix_at(seed, 1000), hseed = splitmix_at(seed, 2000);
  std::vector<uint64_t> hit(Q), miss(Q);
  rng_t g = {splitmix_at(seed, 3000)};
  std::unordered_map<uint64_t, uint64_t, Fmix> um(0, Fmix{hseed});
  um.max_load_factor(1.0f);
  um.rehash(m);
  size_t buckets = um.bucket_count();
  uint64_t n = 0;
  for (unsigned a = 0; a < NA; a++) {
    uint64_t target = (uint64_t)(ALPHAS[a] * m);
    for (; n < target; n++) um.emplace(splitmix_at(kseed, n) | 2, n);
    if (um.bucket_count() != buckets) { fprintf(stderr, "rehashed\n"); return 1; }
    for (uint32_t i = 0; i < Q; i++) {
      hit[i] = splitmix_at(kseed, rng_next(&g) % n) | 2;
      miss[i] = splitmix_at(kseed, (1ULL << 40) + (uint64_t)a * Q + i) | 2;
    }
    double alpha = (double)n / buckets;
    uint64_t zero = vzero;
    double th = time3([&] { uint64_t s = 0; for (uint32_t i = 0; i < Q; i++) s += um.find(hit[i])->second; sink = s; });
    double tm = time3([&] { uint64_t s = 0; for (uint32_t i = 0; i < Q; i++) s += um.find(miss[i]) != um.end(); sink = s; });
    double td = time3([&] { uint64_t r = 0; for (uint32_t i = 0; i < Q; i++) r = um.find(hit[i] ^ (r & zero))->second; sink = r; });
    printf("std,%u,%lu,%.4f,hit,%.3f\n", lg, (unsigned long)seed, alpha, th);
    printf("std,%u,%lu,%.4f,miss,%.3f\n", lg, (unsigned long)seed, alpha, tm);
    printf("std,%u,%lu,%.4f,hit-dep,%.3f\n", lg, (unsigned long)seed, alpha, td);
    fflush(stdout);
  }
  return 0;
}
