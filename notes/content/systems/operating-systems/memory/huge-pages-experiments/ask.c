/* ask [MB]: two ways to get huge pages for one buffer without touching a system setting. */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>

static long huge_kb(void) {
  char line[256]; long kb = 0; FILE *f = fopen("/proc/self/smaps_rollup", "r");
  while (fgets(line, sizeof line, f)) sscanf(line, "AnonHugePages: %ld", &kb);
  fclose(f); return kb;
}

/* The buffer gets huge pages from its first write on. */
static char *huge_alloc(size_t size) {
  size_t two = 2 << 20;
  size = (size + two - 1) / two * two;
  char *p = aligned_alloc(two, size);
  if (p) madvise(p, size, MADV_HUGEPAGE);
  return p;
}

/* The buffer is full already: copy it into huge pages now.
 * 0 if all of it was. */
static int make_huge(char *p, size_t size) {
  return madvise(p, size, MADV_COLLAPSE);
}

int main(int argc, char **argv) {
  size_t size = (argc > 1 ? strtoul(argv[1], 0, 10) : 64) << 20;
  char *a = huge_alloc(size);
  if (!a) return 1;
  memset(a, 1, size);
  printf("asked before the first write: %ld MB of %zu in huge pages\n", huge_kb() >> 10, size >> 20);
  free(a);
  char *b = aligned_alloc(2 << 20, size);
  if (!b) return 1;
  memset(b, 1, size);
  long before = huge_kb() >> 10;
  int r = make_huge(b, size);
  printf("asked afterwards: %ld MB before, %ld MB after, returned %d\n", before, huge_kb() >> 10, r);
  for (size_t i = 0; i < size; i++) if (b[i] != 1) return 1;
  return 0;
}
