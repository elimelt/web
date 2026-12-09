// lackey_epochs.c: reduce a Valgrind Lackey memory trace to per-epoch page sets.
// Reads `valgrind --tool=lackey --trace-mem=yes` output on stdin. Every
// EPOCH accesses (instruction fetches, loads, stores and modifies all count)
// it prints, for each distinct 4 KiB page touched in that epoch, one line
//   epoch page_hex flags
// where flags bit 0 = touched by an instruction fetch, bit 1 = written
// (S or M). An access that crosses a page boundary touches both pages.
// Build: gcc -O2 -o lackey_epochs lackey_epochs.c
// Run:   valgrind --tool=lackey --trace-mem=yes --log-fd=3 CMD 3>&1 >/dev/null 2>/dev/null | ./lackey_epochs EPOCH
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

#define HSIZE (1u << 20)
static uint64_t keys[HSIZE];
static unsigned char flg[HSIZE];
static uint32_t used[HSIZE];
static uint32_t nused;

static void touch(uint64_t page, int f) {
  uint32_t h = (uint32_t)((page * 0x9E3779B97F4A7C15ull) >> 44) & (HSIZE - 1);
  while (keys[h] && keys[h] != page + 1) h = (h + 1) & (HSIZE - 1);
  if (!keys[h]) { keys[h] = page + 1; flg[h] = 0; used[nused++] = h; }
  flg[h] |= f;
}
static void flush(long epoch) {
  for (uint32_t i = 0; i < nused; i++) {
    uint32_t h = used[i];
    printf("%ld %llx %d\n", epoch, (unsigned long long)(keys[h] - 1), flg[h]);
    keys[h] = 0;
  }
  nused = 0;
}
int main(int argc, char **argv) {
  long epoch_len = argc > 1 ? atol(argv[1]) : 100000;
  char line[256];
  long n = 0, epoch = 0, total = 0;
  while (fgets(line, sizeof line, stdin)) {
    char k = 0; int f = 0;
    if (line[0] == 'I' && line[1] == ' ') { k = 'I'; f = 1; }
    else if (line[0] == ' ' && (line[1] == 'L' || line[1] == 'S' || line[1] == 'M')) {
      k = line[1]; f = (k == 'L') ? 0 : 2;
    } else continue;
    char *p = line + 2;
    while (*p == ' ') p++;
    char *end;
    uint64_t addr = strtoull(p, &end, 16);
    long size = (*end == ',') ? atol(end + 1) : 1;
    if (size < 1) size = 1;
    uint64_t a = addr >> 12, b = (addr + size - 1) >> 12;
    for (uint64_t pg = a; pg <= b; pg++) touch(pg, f);
    total++;
    if (++n == epoch_len) { flush(epoch++); n = 0; }
  }
  if (n) flush(epoch++);
  fprintf(stderr, "{\"accesses\": %ld, \"epochs\": %ld, \"epoch_len\": %ld}\n", total, epoch, epoch_len);
  return 0;
}
