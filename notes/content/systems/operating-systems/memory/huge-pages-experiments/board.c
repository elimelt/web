/* board KEEP OF PINS [SEED] [even]: fills free memory with a process's own 4 KB pages, gives some back, pins a few,
 * has the kernel compact all of memory and records every 2 MB block before and after.
 *   KEEP OF       the share of pages that stay, chosen at random (1 2 = half), or with "even" the first KEEP of every OF
 *   PINS          none | low | high | all | every:N | rand:N   which blocks get one page that can't move
 * A page is pinned by vmsplice(): a pipe holds a second reference to it, as a device doing DMA would. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/sysinfo.h>
#include <sys/uio.h>
#include <unistd.h>

enum { BLOCK = 512, FREE = 1 << 10, LRU = 1 << 5 };
static void die(const char *s) { perror(s); exit(1); }
static long free_pages(void) { struct sysinfo i; sysinfo(&i); return i.freeram / 4096; }
static void put(const char *path, const char *s) { int f = open(path, O_WRONLY); if (f < 0 || write(f, s, strlen(s)) < 0) perror(path); close(f); }
static long vmstat(const char *name) {
  char k[64]; long v, r = -1; FILE *f = fopen("/proc/vmstat", "r");
  while (fscanf(f, "%63s %ld", k, &v) == 2) if (!strcmp(k, name)) r = v;
  fclose(f); return r;
}
static long blocks; static char **at; static unsigned char *pinned;

/* One line: for each 2 MB block free/movable/other/pinned/parked. Parked pages are free too, but on a CPU's own
 * list: no flag, no user, and not in the buddy allocator, so they can't merge. */
static void dump(const char *title) {
  static uint64_t f[BLOCK], n[BLOCK]; int in = open("/proc/kpageflags", O_RDONLY), cn = open("/proc/kpagecount", O_RDONLY);
  printf("%s", title);
  for (long b = 0; b < blocks; b++) {
    int fr = 0, mv = 0, ot = 0, pk = 0;
    if (pread(in, f, sizeof f, b * sizeof f) != sizeof f || pread(cn, n, sizeof n, b * sizeof n) != sizeof n) break;
    for (int i = 0; i < BLOCK; i++) {
      if (f[i] >> 10 & 1) fr++;
      else if (at[b * BLOCK + i] || (f[i] >> 5 & 1)) mv++;
      else if (!f[i] && !n[i]) pk++;
      else ot++;
    }
    printf(" %d/%d/%d/%d/%d", fr, mv - pinned[b], ot, pinned[b], pk);
  }
  puts(""); fflush(stdout); close(in); close(cn);
}

int main(int c, char **v) {
  int keep = atoi(v[1]), of = atoi(v[2]); const char *how = v[3];
  struct rlimit rl = { 65536, 65536 }; setrlimit(RLIMIT_NOFILE, &rl);
  long leave = getenv("LEAVE") ? atol(getenv("LEAVE")) : 8192, total = free_pages() - leave, n = 0;
  struct sysinfo si; sysinfo(&si);
  char *m = mmap(0, total * 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (m == MAP_FAILED || madvise(m, total * 4096, MADV_NOHUGEPAGE)) die("mmap");
  for (; n < total && free_pages() > leave; n++) m[n * 4096] = 1;
  blocks = 1 << 11; at = calloc(blocks * BLOCK, sizeof *at); pinned = calloc(blocks, 1);
  int map = open("/proc/self/pagemap", O_RDONLY); long top = 0;
  for (long i = 0; i < n; i++) {
    uint64_t e; if (pread(map, &e, 8, (uintptr_t)(m + i * 4096) / 4096 * 8) != 8) die("pagemap");
    long pfn = e & ((1ULL << 55) - 1);
    if (pfn >= blocks * BLOCK) die("pfn");
    if (pfn > top) top = pfn;
    at[pfn] = m + i * 4096;
  }
  blocks = top / BLOCK + 1;
  /* Blocks that are all ours, in address order. */
  long *own = calloc(blocks, sizeof *own), k = 0;
  for (long b = 0; b < blocks; b++) { int o = 0; for (int i = 0; i < BLOCK; i++) o += at[b * BLOCK + i] != 0; if (o == BLOCK) own[k++] = b; }
  srand(c > 4 ? atoi(v[4]) : 1);
  int even = c > 5;
  int p[2] = { 0, 0 }, slots = 0; long pins = 0;
  for (long j = 0; j < k; j++) {
    int want = !strcmp(how, "low") ? j < k / 2 : !strcmp(how, "high") ? j >= k / 2 : !strcmp(how, "all") ? 1
      : !strncmp(how, "every:", 6) ? j % atoi(how + 6) == 0 : !strncmp(how, "rand:", 5) ? rand() % 1000 < atoi(how + 5) : 0;
    if (!want) continue;
    if (!slots) { if (pipe(p)) die("pipe"); slots = 16; }
    int i = rand() % BLOCK / of * of;
    struct iovec io = { at[own[j] * BLOCK + i], 4096 };
    if (vmsplice(p[1], &io, 1, 0) != 4096) die("vmsplice");
    *at[own[j] * BLOCK + i] = 2; slots--; pinned[own[j]] = 1; pins++;
  }
  for (long b = 0; b < blocks; b++) for (int i = 0; i < BLOCK; i++) {
    char *a = at[b * BLOCK + i];
    if (!a || *a == 2 || (even ? i % of < keep : rand() % of < keep)) continue;
    madvise(a, 4096, MADV_DONTNEED); at[b * BLOCK + i] = 0;
  }
  sleep(2);
  printf("run %s of %s pins=%s seed=%s%s: pages %ld own-blocks %ld pins %ld\n", v[1], v[2], how, c > 4 ? v[4] : "1", even ? " even" : "", n, k, pins);
  dump("BEFORE");
  long moved = vmstat("pgmigrate_success"), failed = vmstat("pgmigrate_fail"), iso = vmstat("compact_isolated");
  long ms = vmstat("compact_migrate_scanned");
  put("/proc/sys/vm/compact_memory", "1");
  printf("moved %ld failed %ld isolated %ld scanned %ld\n", vmstat("pgmigrate_success") - moved, vmstat("pgmigrate_fail") - failed, vmstat("compact_isolated") - iso, vmstat("compact_migrate_scanned") - ms);
  memset(at, 0, blocks * BLOCK * sizeof *at);                 /* the pages have moved: go by the kernel's flags */
  dump("AFTER");
  int in = open("/proc/buddyinfo", O_RDONLY); char b[4096]; ssize_t r = read(in, b, sizeof b); fflush(stdout); if (write(1, b, r) < 0) die("write");
  return 0;
}
