// accessed.c: what does an old copy hide after the accessed bit is cleared?
// Keeps 512 pages in use, clears their accessed bits through
// /proc/self/clear_refs, uses every page again at once, and asks smaps how
// many count as referenced. x86 Linux clears the bit without flushing, and
// the processor sets it only when it loads an entry from the table. "flush"
// writes "4" to clear_refs in between, which on a kernel without
// CONFIG_MEM_SOFT_DIRTY only empties the process's TLB entries.
//
// Build: gcc -O2 -o accessed accessed.c     Run: ./accessed RUN REPS
#define _GNU_SOURCE
#include <fcntl.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

enum { N = 512 };
#define PAGE 4096L

static long referenced_pages(uintptr_t addr) {
  FILE *f = fopen("/proc/self/smaps", "r");
  char line[512];
  int in = 0;
  long kb = -1;
  while (fgets(line, sizeof line, f)) {
    uintptr_t lo, hi;
    if (sscanf(line, "%" SCNxPTR "-%" SCNxPTR " ", &lo, &hi) == 2) in = addr >= lo && addr < hi;
    else if (in && sscanf(line, "Referenced: %ld", &kb) == 1) break;
  }
  fclose(f);
  return kb / 4;
}
static void clear_refs(const char *what) {
  int fd = open("/proc/self/clear_refs", O_WRONLY);
  if (fd < 0 || write(fd, what, 1) != 1) perror("clear_refs"), exit(1);
  close(fd);
}

int main(int argc, char **argv) {
  int run = argc > 1 ? atoi(argv[1]) : 0, reps = argc > 2 ? atoi(argv[2]) : 5;
  char *m = mmap(0, N * PAGE, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(m, N * PAGE, MADV_NOHUGEPAGE);
  memset(m, 1, N * PAGE);
  volatile char sink = 0;
  for (int r = 0; r < reps; r++)
    for (int flush = 0; flush < 2; flush++) {
      for (int k = 0; k < 100; k++)
        for (long i = 0; i < N; i++) sink += m[i * PAGE];
      clear_refs("1");
      if (flush) clear_refs("4");
      for (long i = 0; i < N; i++) sink += m[i * PAGE];
      printf("{\"run\":%d,\"rep\":%d,\"between\":\"%s\",\"pages\":%d,\"referenced\":%ld}\n", run, r, flush ? "flush" : "nothing", N, referenced_pages((uintptr_t)m));
    }
  return 0;
}
