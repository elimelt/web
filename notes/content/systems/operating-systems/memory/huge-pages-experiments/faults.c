/* faults MB small|huge|hugetlb|64k|plain [STEP_KB] [WAIT]: writes one byte per STEP_KB (4 by default) and times every write.
 * "plain" says nothing to madvise. With WAIT, looks again after that many seconds.
 * A first write to a page is a page fault. Prints the writes that took one, sorted into percentiles. */
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>
#ifndef MAP_HUGETLB
#define MAP_HUGETLB 0x40000
#endif
static inline uint64_t now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000ULL + t.tv_nsec; }
static long huge_mb(void) {
  char l[256]; long v = 0; FILE *f = fopen("/proc/self/smaps_rollup", "r");
  while (fgets(l, sizeof l, f)) if (sscanf(l, "AnonHugePages: %ld", &v) == 1) break;
  fclose(f); return v / 1024;
}
static int cmp(const void *a, const void *b) { uint32_t x = *(uint32_t *)a, y = *(uint32_t *)b; return (x > y) - (x < y); }
static long vmstat(const char *name) {
  char k[64]; long v, r = 0; FILE *f = fopen("/proc/vmstat", "r");
  while (fscanf(f, "%63s %ld", k, &v) == 2) if (!strcmp(k, name)) r = v;
  fclose(f); return r;
}
int main(int c, char **v) {
  size_t mb = atol(v[1]), size = mb << 20, two = 2 << 20, step = (c > 3 ? atol(v[3]) : 4) << 10, n = size / step;
  int tlb = !strcmp(v[2], "hugetlb"), small = !strcmp(v[2], "small");
  char *raw = mmap(0, size + (tlb ? 0 : two), PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | (tlb ? MAP_HUGETLB : 0), -1, 0);
  if (raw == MAP_FAILED) { perror("mmap"); return 1; }
  char *m = tlb ? raw : (char *)(((uintptr_t)raw + two - 1) & ~(two - 1));
  if (!tlb && strcmp(v[2], "plain") && madvise(m, size, small ? MADV_NOHUGEPAGE : MADV_HUGEPAGE)) perror("madvise");
  uint32_t *t = malloc(n * 4); memset(t, 0, n * 4);
  struct rusage a, b; getrusage(RUSAGE_SELF, &a);
  long stall = vmstat("compact_stall"), got = vmstat("thp_fault_alloc"), fell = vmstat("thp_fault_fallback"), moved = vmstat("pgmigrate_success");
  uint64_t start = now(), last = start;
  for (size_t i = 0; i < n; i++) { m[i * step] = 1; uint64_t e = now(); t[i] = e - last; last = e; }
  uint64_t total = last - start; getrusage(RUSAGE_SELF, &b);
  long faults = b.ru_minflt - a.ru_minflt;
  qsort(t, n, 4, cmp);
  uint32_t *f = t + n - (faults < (long)n ? faults : (long)n);     /* the slowest writes are the ones that faulted */
  long k = t + n - f;
  printf("{\"mb\": %zu, \"pages\": \"%s\", \"step_kb\": %zu, \"faults\": %ld, \"total_us\": %.0f, \"p50_us\": %.2f, \"p99_us\": %.2f, \"max_us\": %.1f, "
         "\"stalls\": %ld, \"huge\": %ld, \"fell_back\": %ld, \"moved\": %ld, \"huge_mb\": %ld", mb, v[2], step >> 10, faults, total / 1e3, f[k / 2] / 1e3, f[k * 99 / 100] / 1e3, f[k - 1] / 1e3,
         vmstat("compact_stall") - stall, vmstat("thp_fault_alloc") - got, vmstat("thp_fault_fallback") - fell, vmstat("pgmigrate_success") - moved, huge_mb());
  if (c > 4) { sleep(atoi(v[4])); printf(", \"huge_mb_later\": %ld, \"moved_later\": %ld", huge_mb(), vmstat("pgmigrate_success") - moved); }
  puts("}");
  return 0;
}
