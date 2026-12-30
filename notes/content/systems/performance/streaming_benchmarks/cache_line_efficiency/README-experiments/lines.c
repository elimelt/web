// lines.c: what does one more loaded byte per cache line cost?
// Replaces the kernels of benchmark.c, whose "seq64" loads one byte per 64.
//   cc -O3 -std=c11 -Wall -o lines lines.c && ./lines [MiB=1024] [rounds=9]
// macOS and Linux. Prints a machine record, then one CSV row per timed run.
#define _GNU_SOURCE
#define _DARWIN_C_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifdef __APPLE__
#include <sys/sysctl.h>
#endif

typedef uint64_t u64;

// Keeps every scalar load: the compiler can't merge, widen or drop the adds.
#define KEEP(s) __asm__ volatile("" : "+r"(s))

// One 8-byte load every `step` words.
#define STRIDE(name, step)                                   \
  static u64 name(const u64 *a, size_t n) {                  \
    u64 s = 0;                                               \
    for (size_t i = 0; i < n; i += (step)) { s += a[i]; KEEP(s); } \
    return s;                                                \
  }
STRIDE(load_all, 1)       // 8 loads per 64 B: every byte is used
STRIDE(load_16, 2)
STRIDE(load_32, 4)
STRIDE(load_64, 8)        // 1 load per 64 B: what seq8 and seq64 both do
STRIDE(load_128, 16)
STRIDE(load_256, 32)
STRIDE(load_512, 64)

// The counter of benchmark.c, kept in memory by `volatile`.
static u64 load_64_volatile(const u64 *a, size_t n) {
  volatile u64 s = 0;
  for (size_t i = 0; i < n; i += 8) s += a[i];
  return s;
}

// The next address is stored in the slot itself, so nothing else is fetched.
static u64 chase(const u64 *a, size_t steps) {
  u64 p = 0;
  for (size_t i = 0; i < steps; i++) p = a[p];
  return p;
}

typedef struct { const char *name; u64 (*fn)(const u64 *, size_t); size_t step; } kernel;
static const kernel K[] = {
  {"load_all", load_all, 1}, {"load_16", load_16, 2}, {"load_32", load_32, 4},
  {"load_64", load_64, 8}, {"load_64_volatile", load_64_volatile, 8},
  {"load_128", load_128, 16}, {"load_256", load_256, 32}, {"load_512", load_512, 64},
};
enum { NK = sizeof K / sizeof K[0] };

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

static u64 seed = 0x9e3779b97f4a7c15u;
static u64 rnd(void) { seed ^= seed << 13; seed ^= seed >> 7; return seed ^= seed << 17; }

// One random cycle through every slot of `w` words (Sattolo's algorithm).
static void link_cycle(u64 *a, size_t n, size_t w) {
  size_t m = n / w;
  for (size_t i = 0; i < m; i++) a[i * w] = i * w;
  for (size_t i = m - 1; i > 0; i--) {
    size_t j = rnd() % i;
    u64 t = a[i * w]; a[i * w] = a[j * w]; a[j * w] = t;
  }
}

static void die(const char *m) { fprintf(stderr, "FAILED: %s\n", m); exit(1); }

static void record(size_t mib, int rounds) {
  time_t t = time(NULL);
  char when[32];
  strftime(when, sizeof when, "%Y-%m-%dT%H:%M:%SZ", gmtime(&t));
  printf("# measured_at=%s MiB=%zu rounds=%d compiler=%s\n", when, mib, rounds, __VERSION__);
#ifdef __APPLE__
  const char *text[] = {"machdep.cpu.brand_string", "hw.model", "kern.osproductversion"};
  for (int i = 0; i < 3; i++) {
    char b[128] = ""; size_t z = sizeof b;
    sysctlbyname(text[i], b, &z, NULL, 0);
    printf("# %s=%s\n", text[i], b);
  }
  const char *num[] = {"hw.cachelinesize", "hw.pagesize", "hw.memsize", "hw.perflevel0.l2cachesize"};
  for (int i = 0; i < 4; i++) {
    u64 v = 0; size_t z = sizeof v;
    sysctlbyname(num[i], &v, &z, NULL, 0);
    printf("# %s=%llu\n", num[i], (unsigned long long)v);
  }
#else
  fflush(stdout);
  if (system("uname -sr | sed 's/^/# kernel=/'; grep -m1 'model name' /proc/cpuinfo | sed 's/^/# /';"
             "echo \"# cachelinesize=$(getconf LEVEL1_DCACHE_LINESIZE) pagesize=$(getconf PAGESIZE)\"")) {}
#endif
}

int main(int argc, char **argv) {
  size_t mib = argc > 1 ? strtoul(argv[1], NULL, 10) : 1024;
  int rounds = argc > 2 ? atoi(argv[2]) : 9;
  size_t n = mib << 17;
  u64 *a;
  if (!mib || rounds < 1 || posix_memalign((void **)&a, 16384, n * 8)) die("arguments or memory");
  record(mib, rounds);
  puts("round,kernel,loads,ns_per_load,ns_per_64B,span_GB_per_s,loaded_GB_per_s");

  for (size_t i = 0; i < n; i++) a[i] = i;
  for (int k = 0; k < NK; k++) { // every load must have happened: check each sum
    u64 m = n / K[k].step;
    if (K[k].fn(a, n) != K[k].step * (m * (m - 1) / 2)) die(K[k].name);
  }
  for (int r = 0; r < rounds; r++) {
    int o[NK];
    for (int i = 0; i < NK; i++) o[i] = i;
    for (int i = NK - 1; i > 0; i--) { int j = rnd() % (i + 1), t = o[i]; o[i] = o[j]; o[j] = t; }
    for (int i = 0; i < NK; i++) {
      const kernel *q = &K[o[i]];
      double t0 = now();
      volatile u64 sink = q->fn(a, n);
      double s = now() - t0;
      (void)sink;
      size_t loads = n / q->step;
      printf("%d,%s,%zu,%.4f,%.4f,%.2f,%.2f\n", r, q->name, loads, s / loads * 1e9,
             s / (n / 8) * 1e9, n * 8 / s / 1e9, loads * 8 / s / 1e9);
    }
  }
  // Slots of 64, 128 and 256 B, and a chase over each.
  for (size_t w = 8; w <= 32; w *= 2) {
    memset(a, 0, n * 8);
    link_cycle(a, n, w);
    size_t m = n / w, seen = 0;
    u64 p = 0;
    do { p = a[p]; seen++; } while (p && seen <= m);
    if (seen != m) die("chase is not one cycle");
    size_t steps = m < 8000000 ? m : 8000000;
    for (int r = 0; r < rounds; r++) {
      double t0 = now();
      volatile u64 sink = chase(a, steps);
      double s = now() - t0;
      (void)sink;
      printf("%d,chase_%zu,%zu,%.4f,,,%.4f\n", r, w * 8, steps, s / steps * 1e9, steps * 8 / s / 1e9);
    }
  }
  free(a);
}
