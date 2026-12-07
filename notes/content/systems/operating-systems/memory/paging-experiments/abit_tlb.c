// abit_tlb.c: does clearing the accessed bits through /proc/self/clear_refs
// make the next access to a page set its bit again, when the page's
// translation may still be cached in the TLB? x86 Linux clears the bit
// without a TLB flush (ptep_test_and_clear_young; arch/x86/mm/pgtable.c),
// and the processor sets A only when it walks the table (Intel SDM 4.8).
// Touches N pages in a loop, clears the bits, touches them again at once,
// and reports smaps Referenced for the region. Mode 0 touches them right
// after the clear; mode 1 first writes "4" to clear_refs, which on this
// kernel (no CONFIG_MEM_SOFT_DIRTY) only flushes the process's TLB entries;
// mode 2 first sweeps 64 MiB of other pages.
//
// Build: gcc -O2 -o abit_tlb abit_tlb.c     Run: ./abit_tlb N REPS
#define _GNU_SOURCE
#include <fcntl.h>
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

static long referenced_kb(uintptr_t addr) {
  FILE *f = fopen("/proc/self/smaps", "r");
  char line[512];
  int in = 0;
  long val = -1;
  while (fgets(line, sizeof line, f)) {
    uintptr_t lo, hi;
    if (sscanf(line, "%" SCNxPTR "-%" SCNxPTR " ", &lo, &hi) == 2 && strchr(line, '-') < strchr(line, ' ')) {
      in = addr >= lo && addr < hi;
      continue;
    }
    if (in && !strncmp(line, "Referenced:", 11)) { val = atol(line + 11); break; }
  }
  fclose(f);
  return val;
}
static void clear_refs(const char *what) {
  int fd = open("/proc/self/clear_refs", O_WRONLY);
  if (fd < 0 || write(fd, what, 1) != 1) perror("clear_refs");
  close(fd);
}

int main(int argc, char **argv) {
  long n = argc > 1 ? atol(argv[1]) : 32;
  int reps = argc > 2 ? atoi(argv[2]) : 5;
  long other_n = 16384;  // 64 MiB of other pages
  char *a = mmap(NULL, n * 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  char *o = mmap(NULL, other_n * 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(a, n * 4096, MADV_NOHUGEPAGE);
  madvise(o, other_n * 4096, MADV_NOHUGEPAGE);
  madvise(o, other_n * 4096, MADV_RANDOM);  // keeps o a separate mapping from a
  memset(a, 1, n * 4096);
  memset(o, 1, other_n * 4096);
  volatile char sink = 0;
  for (int r = 0; r < reps; r++) {
    for (int mode = 0; mode < 3; mode++) {
      for (int k = 0; k < 100; k++)
        for (long i = 0; i < n; i++) sink += a[i * 4096];  // translations now in the TLB
      clear_refs("1");
      if (mode == 1) clear_refs("4");
      if (mode == 2)
        for (long i = 0; i < other_n; i++) sink += o[i * 4096];  // evict them
      for (long i = 0; i < n; i++) sink += a[i * 4096];
      static const char *names[] = {"none", "flush", "sweep"};
      printf("{\"pages\":%ld,\"rep\":%d,\"between\":\"%s\",\"referenced_pages\":%ld}\n", n, r, names[mode],
             referenced_kb((uintptr_t)a) / 4);
    }
  }
  (void)sink;
  return 0;
}
