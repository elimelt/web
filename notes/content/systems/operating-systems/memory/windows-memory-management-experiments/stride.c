// stride.c: the 2013 exam's strided-write loop, timed per stride.
// Writes every element of an array of 2^LOG2N 4-byte ints once per stride,
// for strides 1, 2, 4, ... below N/2, in the loop order of the exam code.
// MODE: fresh    = malloc'd memory, first touched inside the stride-1 pass
//       prefault = every page written once before the first timed pass
//       huge     = like fresh, but the region is 2 MiB aligned and
//                  madvise(MADV_HUGEPAGE) asks for transparent huge pages
// Small pages are forced with MADV_NOHUGEPAGE in fresh and prefault modes.
// Output: one JSON line per stride with seconds and minor/major faults.
// Build: gcc -O2 -o stride stride.c
// Run:   ./stride MODE LOG2N RUN
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <time.h>

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: %s fresh|prefault|huge LOG2N RUN\n", argv[0]); return 2; }
  const char *mode = argv[1];
  int lg = atoi(argv[2]);
  int run = atoi(argv[3]);
  size_t size = (size_t)1 << lg;
  size_t bytes = size * sizeof(unsigned);
  size_t align = 2u << 20;
  char *raw = mmap(NULL, bytes + align, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (raw == MAP_FAILED) { perror("mmap"); return 1; }
  volatile unsigned *a = (unsigned *)(((unsigned long)raw + align - 1) & ~(align - 1));
  if (!strcmp(mode, "huge")) madvise((void *)a, bytes, MADV_HUGEPAGE);
  else madvise((void *)a, bytes, MADV_NOHUGEPAGE);
  if (!strcmp(mode, "prefault")) for (size_t k = 0; k < size; k += 1024) a[k] = 1;
  for (size_t i = 1; i < size / 2; i *= 2) {
    struct rusage r0, r1;
    getrusage(RUSAGE_SELF, &r0);
    double t0 = now();
    for (size_t j = 0; j < i; j++)
      for (size_t k = j; k < size; k += i) a[k] = (unsigned)k;
    double t1 = now();
    getrusage(RUSAGE_SELF, &r1);
    printf("{\"mode\":\"%s\",\"log2n\":%d,\"run\":%d,\"stride\":%zu,\"s\":%.4f,\"minflt\":%ld,\"majflt\":%ld}\n",
           mode, lg, run, i, t1 - t0, r1.ru_minflt - r0.ru_minflt, r1.ru_majflt - r0.ru_majflt);
    fflush(stdout);
  }
  FILE *f = fopen("/proc/self/smaps_rollup", "r");
  char line[256];
  while (f && fgets(line, sizeof line, f))
    if (!strncmp(line, "AnonHugePages", 13)) { line[strcspn(line, "\n")] = 0; fprintf(stderr, "%s %s\n", mode, line); }
  return 0;
}
