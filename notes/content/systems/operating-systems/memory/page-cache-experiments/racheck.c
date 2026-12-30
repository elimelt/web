// racheck FILE PROGRAMS: carries out programs of reads on a cold file and prints what the kernel read from the disk
// for each read, taken from its own trace events. A program is one line of reads: "12" is block 12, "4-7" one call for
// blocks 4 to 7. Output: for each read, the runs of blocks added to the page cache as first+count, "*" and the block
// that got the readahead mark, and "S" or "A" for the entry point the kernel took.
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>
#ifndef SYS_cachestat
#define SYS_cachestat 451
#endif
#define TR "/sys/kernel/tracing/"
static void put(const char *path, const char *s) {
  int fd = open(path, O_WRONLY | O_TRUNC);
  if (fd < 0 || write(fd, s, strlen(s)) < 0) perror(path);
  close(fd);
}
struct cs { unsigned long long cache, dirty, writeback, evicted, recently; };
static long cached(int fd) {
  struct { unsigned long long off, len; } r = {0, 0};
  struct cs c = {0};
  if (syscall(SYS_cachestat, fd, &r, &c, 0)) return -1;
  return c.cache;
}
static long num(const char *l, const char *key) { char *p = strstr(l, key); return p ? atol(p + strlen(key)) : -1; }
static char tr[1 << 20], buf[4 << 20];
int main(int argc, char **argv) {
  FILE *f = fopen(argv[2], "r");
  char line[4096];
  int mk;
  put(TR "events/readahead/enable", "1");
  put(TR "events/filemap/mm_filemap_add_to_page_cache/enable", "1");
  while (fgets(line, sizeof line, f)) {
    int fd = open(argv[1], O_RDONLY);
    for (int i = 0; i < 1000; i++) {
      posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED);
      long n = cached(fd);
      if (n == 0) break;
      if (n < 0) { usleep(3000); posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED); break; }
      usleep(1000);
    }
    put(TR "trace", "");
    mk = open(TR "trace_marker", O_WRONLY);
    line[strcspn(line, "\n")] = 0;
    char copy[4096]; strcpy(copy, line);
    for (char *p = strtok(copy, " "); p; p = strtok(0, " ")) {
      long a = atol(p), b = strchr(p, '-') ? atol(strchr(p, '-') + 1) : a;
      if (write(mk, "NEXT", 4) < 0) perror("marker");
      if (pread(fd, buf, (b - a + 1) * 4096, a * 4096) < 0) perror("read");
    }
    int t = open(TR "trace", O_RDONLY), n = 0, k;
    while ((k = read(t, tr + n, sizeof tr - 1 - n)) > 0) n += k;
    tr[n] = 0; close(t); close(mk); close(fd);
    printf("P %s", line);
    long at = -1, cnt = 0, mark = -1;
#define FLUSH() do { if (cnt) printf(" %ld+%ld", at, cnt); cnt = 0; } while (0)
    for (char *l = strtok(tr, "\n"); l; l = strtok(0, "\n")) {
      if (strstr(l, "NEXT")) { FLUSH(); printf(" |"); }
      else if (strstr(l, "page_cache_sync_ra")) { FLUSH(); printf(" S"); }
      else if (strstr(l, "page_cache_async_ra")) { FLUSH(); printf(" A"); }
      else if (strstr(l, "page_cache_ra_order")) { FLUSH(); mark = num(l, "index=") + num(l, " size=") - num(l, "async_size="); printf(" o%ld,%ld,%ld,%ld*%ld", num(l, "index="), num(l, "order="), num(l, " size="), num(l, "async_size="), mark); }
      else if (strstr(l, "add_to_page_cache")) {
        long i = num(l, "ofs=") / 4096, c = 1L << num(l, "order=");
        if (cnt && at + cnt == i) cnt += c; else { FLUSH(); at = i; cnt = c; }
        if (c > 1) printf(" f%ld", c);
      }
    }
    FLUSH();
    printf("\n");
  }
  put(TR "events/enable", "0");
  return 0;
}
