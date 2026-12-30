/* reads MB small|huge: random dependent reads over MB of memory; prints ns per read and what the region is mapped with. */
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static long huge_kb(void) {
  char l[256]; long v, s = 0; FILE *f = fopen("/proc/self/smaps_rollup", "r");
  while (fgets(l, sizeof l, f)) if (sscanf(l, "AnonHugePages: %ld", &v) == 1) s = v;
  fclose(f); return s;
}
int main(int c, char **v) {
  size_t mb = atol(v[1]), size = mb << 20, lines = size / 64, two = 2 << 20;
  int huge = !strcmp(v[2], "huge");
  char *raw = mmap(0, size + two, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  uint64_t *m = (uint64_t *)(((uintptr_t)raw + two - 1) & ~(two - 1));
  if (raw == MAP_FAILED || madvise(m, size, huge ? MADV_HUGEPAGE : MADV_NOHUGEPAGE)) { perror("mmap"); return 1; }
  memset(m, 0, size);
  /* Every slot holds 0, so the next address is known only once the read has finished. */
  uint64_t x = 1, n = 20000000, warm = lines < 4000000 ? lines : 4000000;
  for (uint64_t i = 0; i < warm; i++) x = (x * 6364136223846793005ULL + 1442695040888963407ULL) + m[(x >> 33) % lines * 8];
  double t = now();
  for (uint64_t i = 0; i < n; i++) x = (x * 6364136223846793005ULL + 1442695040888963407ULL) + m[(x >> 33) % lines * 8];
  t = now() - t;
  printf("{\"mb\": %zu, \"pages\": \"%s\", \"ns\": %.2f, \"huge_mb\": %ld}\n", mb, v[2], t / n, huge_kb() >> 10);
  volatile uint64_t used = x; (void)used;
  return 0;
}
