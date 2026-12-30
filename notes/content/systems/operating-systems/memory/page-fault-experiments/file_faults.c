// How many faults does it take to read a cached, mapped file of 64 MiB?
// It depends on how the file came into the page cache.
//   gcc -O2 file_faults.c -o file_faults && ./file_faults FILE
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <unistd.h>

enum { PAGES = 16384, PAGE = 4096 };
static char block[1 << 20];

static long faults(void) {
  struct rusage r;
  getrusage(RUSAGE_SELF, &r);
  return r.ru_minflt + r.ru_majflt;
}

/** Maps the file, reads one byte of every page and returns the faults. */
static long scan(int fd, int advice) {
  char *p = mmap(0, (long)PAGES * PAGE, PROT_READ, MAP_PRIVATE, fd, 0);
  madvise(p, (long)PAGES * PAGE, advice);
  volatile char sink = 0;
  long before = faults();
  for (long i = 0; i < PAGES; i++) sink += p[i * PAGE];
  long n = faults() - before;
  munmap(p, (long)PAGES * PAGE);
  return n;
}

static int write_file(const char *path, long piece) {
  int fd = open(path, O_RDWR | O_CREAT | O_TRUNC, 0644);
  for (long n = 0; n < (long)PAGES * PAGE; n += piece)
    if (write(fd, block, piece) != piece) return -1;
  fsync(fd);
  return fd;
}

int main(int argc, char **argv) {
  if (argc != 2) return 2;
  memset(block, 1, sizeof block);
  for (long piece = PAGE; piece <= 1 << 20; piece <<= 8) {
    int fd = write_file(argv[1], piece);
    if (fd < 0) return 1;
    printf("{\"cached_by\":\"write calls of %ld KiB\",\"pages\":%d,\"faults\":%ld}\n", piece >> 10, PAGES, scan(fd, MADV_NORMAL));
    if (piece > PAGE) {
      posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED);
      scan(fd, MADV_NORMAL);
      printf("{\"cached_by\":\"readahead\",\"pages\":%d,\"faults\":%ld}\n", PAGES, scan(fd, MADV_NORMAL));
      posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED);
      scan(fd, MADV_RANDOM);
      printf("{\"cached_by\":\"single page reads\",\"pages\":%d,\"faults\":%ld}\n", PAGES, scan(fd, MADV_NORMAL));
    }
    close(fd);
  }
  unlink(argv[1]);
  return 0;
}
