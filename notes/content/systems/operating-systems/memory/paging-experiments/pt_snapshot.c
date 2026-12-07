// pt_snapshot.c: set up a small process whose address space holds every kind
// of leaf the paging note's page-walk figure shows (4 KiB file and anonymous
// pages, the shared zero page, a 2 MiB transparent huge page, a 1 GiB hugetlb
// page if the pool has one, and a mapped but untouched region), then print its
// mappings and every present leaf as JSON. Run as root: pagemap PFNs are zero
// otherwise. Format: https://docs.kernel.org/admin-guide/mm/pagemap.html
//
// Build: gcc -O2 -o pt_snapshot pt_snapshot.c
// Run:   ./pt_snapshot > pt_snapshot.json
#define _GNU_SOURCE
#include <fcntl.h>
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

#define PAGE 4096UL
#define PM_PRESENT (1ULL << 63)
#define PM_FILE (1ULL << 61)
#define PM_EXCL (1ULL << 56)
#define PM_PFN ((1ULL << 55) - 1)

static int pm_fd, kf_fd;
static uint64_t pm(uintptr_t va) {
  uint64_t e = 0;
  if (pread(pm_fd, &e, 8, (off_t)(va / PAGE) * 8) != 8) return 0;
  return e;
}
static uint64_t kflags(uint64_t pfn) {
  uint64_t f = 0;
  if (pread(kf_fd, &f, 8, (off_t)pfn * 8) != 8) return 0;
  return f;
}

struct vma { uintptr_t lo, hi; char perms[5]; char name[64]; long kps_kb, anon_huge_kb; };

int main(void) {
  pm_fd = open("/proc/self/pagemap", O_RDONLY);
  kf_fd = open("/proc/kpageflags", O_RDONLY);
  if (pm_fd < 0 || kf_fd < 0) { perror("open"); return 1; }

  // Heap: 64 KiB written.
  char *heap = malloc(64 * 1024);
  memset(heap, 1, 64 * 1024);
  // 2 MiB-aligned 4 MiB region with MADV_HUGEPAGE, first 2 MiB written.
  char *raw = mmap(NULL, 6UL << 20, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  char *thp = (char *)(((uintptr_t)raw + (2UL << 20) - 1) & ~((2UL << 20) - 1));
  madvise(thp, 4UL << 20, MADV_HUGEPAGE);
  memset(thp, 1, 2UL << 20);
  // 64 KiB anonymous, read only: every page maps the zero page.
  char *zr = mmap(NULL, 64 * 1024, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(zr, 64 * 1024, MADV_NOHUGEPAGE);
  volatile char sink = 0;
  for (int i = 0; i < 16; i++) sink += zr[i * PAGE];
  // 64 KiB anonymous, never touched: a mapping with no page table entries.
  char *un = mmap(NULL, 64 * 1024, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(un, 64 * 1024, MADV_RANDOM);  // different VMA flags: not merged with zr
  // 1 GiB hugetlb page, if available.
  char *g = mmap(NULL, 1UL << 30, PROT_READ | PROT_WRITE,
                 MAP_PRIVATE | MAP_ANONYMOUS | MAP_HUGETLB | (30 << MAP_HUGE_SHIFT), -1, 0);
  if (g != MAP_FAILED) g[0] = 1;
  (void)sink;

  // Read the mappings and their page sizes from smaps.
  static struct vma v[256];
  int nv = 0;
  FILE *f = fopen("/proc/self/smaps", "r");
  char line[512];
  while (fgets(line, sizeof line, f)) {
    uintptr_t lo, hi;
    char perms[8], path[400] = "";
    unsigned long off, inode;
    char dev[16];
    if (sscanf(line, "%" SCNxPTR "-%" SCNxPTR " %7s %lx %15s %lu %399[^\n]", &lo, &hi, perms, &off, dev, &inode, path) >= 6 &&
        strchr(line, '-') < strchr(line, ' ')) {
      struct vma *x = &v[nv++];
      x->lo = lo; x->hi = hi;
      memcpy(x->perms, perms, 4); x->perms[4] = 0;
      char *p = path;
      while (*p == ' ') p++;
      char *base = strrchr(p, '/');
      snprintf(x->name, sizeof x->name, "%s", base ? base + 1 : p);
      x->kps_kb = 4;
      continue;
    }
    if (nv && !strncmp(line, "KernelPageSize:", 15)) v[nv - 1].kps_kb = atol(line + 15);
    if (nv && !strncmp(line, "AnonHugePages:", 14)) v[nv - 1].anon_huge_kb = atol(line + 14);
  }
  fclose(f);

  printf("{\"vmas\":[\n");
  for (int i = 0; i < nv; i++) {
    const char *nm = v[i].name;
    if ((uintptr_t)v[i].lo == (uintptr_t)thp - 0 || (v[i].lo <= (uintptr_t)thp && (uintptr_t)thp < v[i].hi)) nm = "thp region (MADV_HUGEPAGE)";
    else if (v[i].lo <= (uintptr_t)zr && (uintptr_t)zr < v[i].hi) nm = "anonymous, read only";
    else if (v[i].lo <= (uintptr_t)un && (uintptr_t)un < v[i].hi) nm = "anonymous, untouched";
    else if (g != MAP_FAILED && v[i].lo == (uintptr_t)g) nm = "hugetlb 1 GiB";
    else if (!*nm) nm = "anonymous";
    printf("%s{\"start\":%" PRIuPTR ",\"end\":%" PRIuPTR ",\"perms\":\"%s\",\"name\":\"%s\",\"pageKiB\":%ld,\"anonHugeKiB\":%ld}\n",
           i ? "," : "", v[i].lo, v[i].hi, v[i].perms, nm, v[i].kps_kb, v[i].anon_huge_kb);
  }
  printf("],\"leaves\":[\n");
  // Leaves: one record per run of pages with consecutive VA and PFN and the same kind.
  int first = 1;
  for (int i = 0; i < nv; i++) {
    if (v[i].lo >= (1ULL << 47)) continue;  // vsyscall: emulated, not in the page table
    uintptr_t step = v[i].kps_kb * 1024;
    int writable = v[i].perms[1] == 'w';
    int exec = v[i].perms[2] == 'x';
    long huge_left = v[i].anon_huge_kb / 2048;
    uintptr_t va = v[i].lo;
    while (va < v[i].hi) {
      uint64_t e = pm(va);
      if (!(e & PM_PRESENT)) { va += step; continue; }
      uint64_t pfn = e & PM_PFN;
      uint64_t kf = kflags(pfn);
      const char *kind;
      uintptr_t size = step;
      int rw;
      if (step == PAGE && huge_left > 0 && (va & ((2UL << 20) - 1)) == 0 && (pfn & 511) == 0 && (kf >> 22 & 1)) {
        // A PMD-mapped transparent huge page: check all 512 frames are contiguous.
        int ok = 1;
        for (int k = 1; k < 512 && ok; k++) ok = (pm(va + k * PAGE) & PM_PFN) == pfn + k;
        if (ok) { size = 2UL << 20; huge_left--; }
      }
      if (kf >> 24 & 1) { kind = "zero"; rw = 0; }
      else if (e & PM_FILE) { kind = "file"; rw = writable && v[i].perms[3] == 's'; }
      else { kind = "anon"; rw = writable; }
      if (size != step || step != PAGE) {
        printf("%s{\"va\":%" PRIuPTR ",\"n\":1,\"pfn\":%" PRIu64 ",\"size\":%" PRIuPTR ",\"kind\":\"%s\",\"rw\":%d,\"nx\":%d}\n",
               first ? "" : ",", va, pfn, size, kind, rw, !exec);
        first = 0;
        va += size;
        continue;
      }
      // Extend a run of 4 KiB pages.
      long n = 1;
      while (va + n * PAGE < v[i].hi) {
        uint64_t e2 = pm(va + n * PAGE);
        if (!(e2 & PM_PRESENT) || (e2 & PM_PFN) != pfn + n || (e2 & PM_FILE) != (e & PM_FILE)) break;
        if ((kflags(pfn + n) >> 24 & 1) != (kf >> 24 & 1)) break;
        n++;
      }
      // Zero-page runs repeat one frame; collapse them by frame instead.
      if (!strcmp(kind, "zero")) {
        while (va + n * PAGE < v[i].hi && (pm(va + n * PAGE) & PM_PFN) == pfn && (pm(va + n * PAGE) & PM_PRESENT)) n++;
        printf("%s{\"va\":%" PRIuPTR ",\"n\":%ld,\"pfn\":%" PRIu64 ",\"same\":1,\"size\":4096,\"kind\":\"zero\",\"rw\":0,\"nx\":%d}\n",
               first ? "" : ",", va, n, pfn, !exec);
      } else {
        printf("%s{\"va\":%" PRIuPTR ",\"n\":%ld,\"pfn\":%" PRIu64 ",\"size\":4096,\"kind\":\"%s\",\"rw\":%d,\"nx\":%d}\n",
               first ? "" : ",", va, n, pfn, kind, rw, !exec);
      }
      first = 0;
      va += n * PAGE;
    }
  }
  printf("]}\n");
  return 0;
}
