/* frag KEEP OF SEED [MB] [LEAVE]: fills free memory down to LEAVE pages (or MB of it) with 4 KB pages, gives back all but KEEP in OF at random, says so and waits. */
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/sysinfo.h>
#include <unistd.h>
static long free_pages(void) { struct sysinfo i; sysinfo(&i); return i.freeram / 4096; }
int main(int c, char **v) {
  int keep = atoi(v[1]), of = atoi(v[2]); srand(atoi(v[3]));
  long leave = c > 5 ? atol(v[5]) : 8192, total = c > 4 && atol(v[4]) ? atol(v[4]) * 256 : free_pages(), n = 0;
  char *m = mmap(0, total * 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
  if (m == MAP_FAILED || madvise(m, total * 4096, MADV_NOHUGEPAGE)) { perror("mmap"); return 1; }
  for (; n < total && free_pages() > leave; n++) m[n * 4096] = 1;
  for (long i = 0; i < n; i++) if (rand() % of >= keep) madvise(m + i * 4096, 4096, MADV_DONTNEED);
  puts("ready"); fflush(stdout);
  pause(); return 0;
}
