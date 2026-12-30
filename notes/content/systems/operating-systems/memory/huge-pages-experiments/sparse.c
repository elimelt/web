/* sparse give MB SECONDS:  touches all of MB, then gives back 12 KB of every 16 as an allocator does, and watches
 * sparse touch MB SECONDS: writes one byte in every 2 MB, and watches
 * One line a second: seconds, resident MB of the process, free MB of the machine, MB in huge pages. */
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
static long field(const char *path, const char *key) {
  char l[256]; long v = -1; FILE *f = fopen(path, "r"); size_t n = strlen(key);
  while (fgets(l, sizeof l, f)) if (!strncmp(l, key, n)) { v = atol(l + n); break; }
  fclose(f); return v;
}
static void look(int s) {
  printf("%d %.1f %ld %ld\n", s, field("/proc/self/smaps_rollup", "Rss:") / 1024.0, field("/proc/meminfo", "MemFree:") / 1024, field("/proc/self/smaps_rollup", "AnonHugePages:") / 1024);
  fflush(stdout);
}
int main(int c, char **v) {
  size_t size = (size_t)atol(v[2]) << 20, two = 2 << 20; int give = !strcmp(v[1], "give");
  char *raw = mmap(0, size + two, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (raw == MAP_FAILED) { perror("mmap"); return 1; }
  char *m = (char *)(((uintptr_t)raw + two - 1) & ~(two - 1));
  look(-2);
  for (size_t i = 0; i < size; i += give ? 4096 : two) { m[i] = 1; if (!give && i % (64 * two) == 0) look(-1); }
  look(-1);
  if (give) for (size_t i = 0; i < size; i += 16384) madvise(m + i + 4096, 12288, MADV_DONTNEED);
  for (int s = 0; s <= atoi(v[3]); s++) { look(s); sleep(1); }
  return 0;
}
