// What do 4 KiB pages cost at one size? The chase of
// tlb_sweep.c, cut down to a single region.
//
//   gcc -O2 -o chase chase.c && ./chase 32
//
// prints ns per load over 32 MiB, with 4 KiB and with
// 2 MiB pages: medians of five runs. Needs transparent
// huge pages set to madvise or always.
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

#define HUGE_PAGE (2L << 20)

// The node of a page sits on one of its 64 lines, picked
// by a hash, the same line whatever the page size.
static long spot(long page) {
  uint64_t h = page * 0x9E3779B97F4A7C15ull;
  return page * 4096 + (long)(h >> 58) * 64;
}

// Join one node per 4 KiB into a single random cycle.
static void join(char *a, const int *order, long n) {
  for (long i = 0; i < n; i++) {
    char *next = a + spot(order[(i + 1) % n]);
    *(char **)(a + spot(order[i])) = next;
  }
}

// Every address comes out of the load before it.
static char *follow(char *p, long loads) {
  while (loads--) p = *(char **)p;
  return p;
}

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static void shuffle(int *order, long n) {
  static uint64_t x = 0x9E3779B97F4A7C15ull;
  for (long i = 0; i < n; i++) order[i] = i;
  for (long i = n - 1; i > 0; i--) {
    x ^= x << 13; x ^= x >> 7; x ^= x << 17;
    long j = x % (i + 1);
    int t = order[i]; order[i] = order[j]; order[j] = t;
  }
}

// How much of this process sits on 2 MiB pages, in KiB.
static long on_huge_pages(void) {
  FILE *f = fopen("/proc/self/smaps_rollup", "r");
  char line[256];
  long kb = 0;
  while (f && fgets(line, sizeof line, f))
    if (!strncmp(line, "AnonHugePages:", 14)) kb = atol(line + 14);
  if (f) fclose(f);
  return kb;
}

static double run(const int *order, long n, int huge) {
  long size = (n * 4096 + HUGE_PAGE - 1) / HUGE_PAGE * HUGE_PAGE;
  char *raw = mmap(NULL, size + HUGE_PAGE, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (raw == MAP_FAILED) { perror("mmap"); exit(1); }
  char *a = (char *)(((uintptr_t)raw + HUGE_PAGE - 1) & -HUGE_PAGE);
  madvise(a, size, huge ? MADV_HUGEPAGE : MADV_NOHUGEPAGE);
  join(a, order, n);
  if (huge && on_huge_pages() < size / 1024)
    fprintf(stderr, "warning: not all of it is on 2 MiB pages\n");
  long loads = 10000000;
  char *p = follow(a + spot(order[0]), 2 * n);  // warm up
  double t = now_ns();
  p = follow(p, loads);
  t = (now_ns() - t) / loads;
  if (!p) puts("");  // so the compiler keeps the loads
  munmap(raw, size + HUGE_PAGE);
  return t;
}

static int up(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return (x > y) - (x < y);
}

int main(int argc, char **argv) {
  long n = (argc > 1 ? atol(argv[1]) : 32) * 256;
  if (n < 1) return 1;
  int *order = malloc(n * sizeof *order);
  double ns[2][5];
  for (int r = 0; r < 5; r++) {
    shuffle(order, n);
    for (int huge = 0; huge < 2; huge++)
      ns[huge][r] = run(order, n, huge);
  }
  for (int huge = 0; huge < 2; huge++) qsort(ns[huge], 5, sizeof(double), up);
  printf("4 KiB pages %.1f ns, 2 MiB pages %.1f ns, difference %.1f ns\n",
         ns[0][2], ns[1][2], ns[0][2] - ns[1][2]);
  free(order);
  return 0;
}
