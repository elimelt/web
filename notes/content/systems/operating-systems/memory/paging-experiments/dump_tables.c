// A small process that holds one of each kind of entry, and its complete page
// tables, recorded while it waits. Prints JSON.
//
// The process sets up its memory, then starts a second copy of this program
// that reads the tables from outside, so the reading doesn't disturb them.
//
//     gcc -O2 $(python3 offsets.py) -o dump_tables dump_tables.c
//     sudo ./dump_tables > tables.json
#include "walk.h"
#include <spawn.h>
#include <sys/mman.h>
#include <sys/wait.h>

#define MIB (1UL << 20)
#define KIB64 65536

static int first = 1, pagemap, agree, differ;

// Compares an entry for n small pages with the frames /proc/PID/pagemap gives.
static void compare(uint64_t e, uint64_t at, int n) {
  for (int i = 0; i < n; i++) {
    uint64_t seen = 0;
    if (pread(pagemap, &seen, 8, (at / 4096 + i) * 8) != 8) { perror("pagemap"); exit(1); }
    if ((seen & ((1ULL << 55) - 1)) == FRAME(e) + i) agree++;
    else differ++;
  }
}

// Prints a table and everything under it. Level 4 is the top.
static void dump(uint64_t frame, int level, uint64_t base) {
  uint64_t e[512];
  read_table(frame);
  memcpy(e, table, sizeof e);
  int until = level == 4 ? 256 : 512;  // the upper half is the kernel's
  printf("%s{\"level\":%d,\"frame\":%lu,\"base\":\"%#lx\",\"entries\":[", first ? "" : ",\n", level, frame, base);
  first = 0;
  for (int i = 0, n = 0; i < until; i++)
    if (e[i]) printf("%s[%d,\"%#lx\"]", n++ ? "," : "", i, e[i]);
  printf("]}");
  for (int i = 0; i < until; i++) {
    uint64_t at = base + ((uint64_t)i << (12 + 9 * (level - 1)));
    if (!(e[i] & PRESENT)) continue;
    if (level == 1) compare(e[i], at, 1);
    else if (level == 2 && e[i] & LARGE) compare(e[i] & ~0x1000ULL, at, 512);
    else dump(FRAME(e[i]), level - 1, at);
  }
}

static void field(int pid, const char *key) {
  char path[64], line[256];
  snprintf(path, sizeof path, "/proc/%d/status", pid);
  FILE *f = fopen(path, "r");
  while (fgets(line, sizeof line, f))
    if (!strncmp(line, key, strlen(key))) printf("\"%s\":%ld,\n", key, atol(line + strlen(key) + 1));
  fclose(f);
}

static void record(int pid, uint64_t top, char **region) {
  static const char *NAME[] = {"huge page", "never touched", "only read", "no access"};
  walk_init();
  printf("{");
  field(pid, "VmRSS"), field(pid, "VmPTE");
  printf("\"mappings\":[");
  char path[64], line[512];
  snprintf(path, sizeof path, "/proc/%d/pagemap", pid);
  pagemap = open(path, O_RDONLY);
  snprintf(path, sizeof path, "/proc/%d/maps", pid);
  FILE *f = fopen(path, "r");
  for (int n = 0; fgets(line, sizeof line, f);) {
    unsigned long lo, hi;
    char perms[8], file[256] = "";
    sscanf(line, "%lx-%lx %7s %*s %*s %*s %255[^\n]", &lo, &hi, perms, file);
    if (lo >> 47) continue;
    const char *name = strrchr(file, '/') ? strrchr(file, '/') + 1 : file;
    for (int i = 0; i < 4; i++) {
      uint64_t at = strtoul(region[i], NULL, 16);
      if (lo <= at && at < hi) name = NAME[i];
    }
    printf("%s[\"%#lx\",\"%#lx\",\"%s\",\"%s\"]", n++ ? ",\n" : "\n", lo, hi, perms, name);
  }
  fclose(f);
  printf("],\n\"tables\":[\n");
  dump(top, 4, 0);
  printf("],\n\"pagemap\":{\"agree\":%d,\"differ\":%d}}\n", agree, differ);
}

static char *anon(size_t size, int advice) {
  char *p = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (p == MAP_FAILED || madvise(p, size, advice)) { perror("mmap"); exit(1); }
  return p;
}

int main(int argc, char **argv) {
  if (argc == 7) {
    record(atoi(argv[1]), strtoul(argv[2], NULL, 16), argv + 3);
    return 0;
  }
  char *raw = anon(6 * MIB, MADV_NORMAL);
  char *huge = (char *)(((uintptr_t)raw + 2 * MIB - 1) & -(2 * MIB));
  madvise(huge, 2 * MIB, MADV_HUGEPAGE);
  memset(huge, 1, 2 * MIB);

  char *untouched = anon(KIB64, MADV_RANDOM);
  char *only_read = anon(KIB64, MADV_NOHUGEPAGE);
  for (int i = 0; i < KIB64; i += 4096) (void)*(volatile char *)(only_read + i);

  char *none = anon(4096, MADV_NORMAL);
  none[0] = 1;
  mprotect(none, 4096, PROT_NONE);

  char *heap = malloc(KIB64);
  memset(heap, 1, KIB64);

  char arg[6][24], *args[8] = {argv[0], arg[0], arg[1], arg[2], arg[3], arg[4], arg[5], NULL};
  snprintf(arg[0], 24, "%d", getpid());
  snprintf(arg[1], 24, "%#lx", top_frame());
  char *region[] = {huge, untouched, only_read, none};
  for (int i = 0; i < 4; i++) snprintf(arg[2 + i], 24, "%p", (void *)region[i]);
  pid_t child;
  if (posix_spawn(&child, "/proc/self/exe", NULL, NULL, args, environ)) { perror("spawn"); return 1; }
  waitpid(child, NULL, 0);
}
