// The timing loop of the 2013 exam question, runnable.
//   ./exam SIZE_MB STRIDE_TIMES STRIDE_PLUS [MODE [FIRST]]
//   ./exam 1024 2 0                         strides 1, 2, 4, ... 2^26
//   ./exam 64 1 1 fresh 700 | head -n 78    strides 700, 701, ... 777
// MODE fresh:   4 KiB pages, first touched by the pass with stride 1
//      touched: 4 KiB pages, each written once before the first pass
//      huge:    2 MiB pages, first touched by the pass with stride 1
// The exam starts at stride 1. When FIRST is larger, every page is
// written once before the first pass.
// Build: gcc -O2 -o exam exam.c
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>

int main(int argc, char **argv) {
  if (argc < 4) return fprintf(stderr, "see the comment\n"), 2;
  size_t StrideTimes = strtoul(argv[2], 0, 0);
  size_t StridePlus = strtoul(argv[3], 0, 0);
  const char *mode = argc > 4 ? argv[4] : "fresh";
  size_t First = argc > 5 ? strtoul(argv[5], 0, 0) : 1;
  size_t bytes = strtoul(argv[1], 0, 0) << 20, two = 2u << 20;
  size_t Size = bytes / sizeof(unsigned), i, j, k;
  clock_t StartTime, EndTime;
  char *raw = mmap(0, bytes + two, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (raw == MAP_FAILED) return perror("mmap"), 1;
  volatile unsigned *Array =
      (void *)(((size_t)raw + two - 1) & ~(two - 1));
  madvise((void *)Array, bytes,
          strcmp(mode, "huge") ? MADV_NOHUGEPAGE : MADV_HUGEPAGE);
  if (!strcmp(mode, "touched") || First > 1)
    for (k = 0; k < Size; k += 1024) Array[k] = 1;
  setvbuf(stdout, 0, _IOLBF, 0);

  for (i = First; i < Size/2; i = (i*StrideTimes)+StridePlus) {
    printf("%8lu", i);
    StartTime = clock();
    for (j = 0; j < i; j++) {
      for (k = j; k < Size; k += i) {
        Array[k] = k;
      }
    }
    EndTime = clock();
    printf(", %8.3f\n",
      ((double)(EndTime - StartTime)/CLOCKS_PER_SEC));
  }
}
