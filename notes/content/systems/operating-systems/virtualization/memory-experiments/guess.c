// Which of these programs is a neighbour running? guess SECONDS FILE...
// Fills pages of its own with pieces of each file, waits for the host to merge
// equal pages, then times one write to each page. Prints file, page, ns.
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#define PAGE 4096
#define SAMPLE 64

static long ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC_RAW, &t);
  return t.tv_sec * 1000000000L + t.tv_nsec;
}

static int copy_pieces(char *to, const char *file) {
  int fd = open(file, O_RDONLY);
  struct stat st;
  if (fd < 0 || fstat(fd, &st)) return -1;
  long step = st.st_size / PAGE / SAMPLE;
  for (long i = 0; i < SAMPLE; i++)
    if (pread(fd, to + i * PAGE, PAGE, i * step * PAGE) != PAGE) return -1;
  return close(fd);
}

int main(int argc, char **argv) {
  int n = (argc - 2) * SAMPLE;
  char *mine = mmap(0, n * PAGE, PROT_READ | PROT_WRITE,
                    MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(mine, n * PAGE, MADV_NOHUGEPAGE);
  for (int f = 0; f < argc - 2; f++)
    if (copy_pieces(mine + f * SAMPLE * PAGE, argv[f + 2])) return 1;

  // Let the host merge these pages with equal ones, and wait.
  madvise(mine, n * PAGE, MADV_MERGEABLE);
  sleep(atoi(argv[1]));

  for (int i = 0; i < n; i++) {
    volatile char *p = mine + i * PAGE;
    char same = *p;     // now the page is in the TLB
    long t = ns();
    *p = same;          // private: a store. merged: a copy
    t = ns() - t;
    printf("%s %d %ld\n", argv[2 + i / SAMPLE], i % SAMPLE, t);
  }
}
