// pagemap_probe.c: read this process's page table entries through
// /proc/self/pagemap and the frames' flags through /proc/kpageflags and
// /proc/kpagecount, before and after the events the paging note describes.
// Needs root (PFNs read as zero otherwise). Linux pagemap format:
// https://docs.kernel.org/admin-guide/mm/pagemap.html
//
// Build: gcc -O2 -o pagemap_probe pagemap_probe.c
// Run:   ./pagemap_probe RUN_ID        (prints one JSON object per case)
#define _GNU_SOURCE
#include <fcntl.h>
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <unistd.h>

#define PAGE 4096UL
#define PM_PRESENT (1ULL << 63)
#define PM_SWAP (1ULL << 62)
#define PM_FILE (1ULL << 61)
#define PM_EXCL (1ULL << 56)
#define PM_PFN ((1ULL << 55) - 1)
#define KPF_THP 22
#define KPF_ZERO 24
#define KPF_HUGE 17
#define KPF_HEAD 15

static int pm_fd, kf_fd, kc_fd;
static int run_id;

static uint64_t pm_read_fd(int fd, uintptr_t va) {
  uint64_t e = 0;
  if (pread(fd, &e, 8, (off_t)(va / PAGE) * 8) != 8) return 0;
  return e;
}
static uint64_t pm(uintptr_t va) { return pm_read_fd(pm_fd, va); }
static uint64_t kflags(uint64_t pfn) {
  uint64_t f = 0;
  pread(kf_fd, &f, 8, (off_t)pfn * 8);
  return f;
}
static uint64_t kcount(uint64_t pfn) {
  uint64_t c = 0;
  pread(kc_fd, &c, 8, (off_t)pfn * 8);
  return c;
}

// Summary of n pages from base: how many present, how many distinct frames,
// how many maximal runs of consecutive frame numbers, flags seen.
struct summary {
  long present, exclusive, file, zero_page, thp, distinct, runs, mapcount2;
  uint64_t first_pfn;
};
static int cmp64(const void *a, const void *b) {
  uint64_t x = *(const uint64_t *)a, y = *(const uint64_t *)b;
  return x < y ? -1 : x > y;
}
static struct summary summarize_fd(int fd, uintptr_t base, long n) {
  struct summary s = {0};
  uint64_t *pfns = calloc(n, 8);
  long np = 0;
  uint64_t prev = 0;
  for (long i = 0; i < n; i++) {
    uint64_t e = pm_read_fd(fd, base + i * PAGE);
    if (!(e & PM_PRESENT)) { prev = 0; continue; }
    uint64_t pfn = e & PM_PFN;
    if (i == 0) s.first_pfn = pfn;
    s.present++;
    if (e & PM_EXCL) s.exclusive++;
    if (e & PM_FILE) s.file++;
    uint64_t f = kflags(pfn);
    if (f & (1ULL << KPF_ZERO)) s.zero_page++;
    if (f & (1ULL << KPF_THP)) s.thp++;
    if (kcount(pfn) >= 2) s.mapcount2++;
    if (prev == 0 || pfn != prev + 1) s.runs++;
    prev = pfn;
    pfns[np++] = pfn;
  }
  qsort(pfns, np, 8, cmp64);
  for (long i = 0; i < np; i++)
    if (i == 0 || pfns[i] != pfns[i - 1]) s.distinct++;
  free(pfns);
  return s;
}
static struct summary summarize(uintptr_t base, long n) { return summarize_fd(pm_fd, base, n); }

static void emit(const char *name, long n, struct summary s, const char *extra) {
  printf("{\"run\":%d,\"case\":\"%s\",\"pages\":%ld,\"present\":%ld,\"distinct_frames\":%ld,"
         "\"pfn_runs\":%ld,\"exclusive\":%ld,\"file_or_shared\":%ld,\"zero_page\":%ld,"
         "\"thp\":%ld,\"mapcount_ge2\":%ld%s%s}\n",
         run_id, name, n, s.present, s.distinct, s.runs, s.exclusive, s.file, s.zero_page,
         s.thp, s.mapcount2, extra ? "," : "", extra ? extra : "");
  fflush(stdout);
}

static char *anon(size_t len, int huge) {
  // Over-allocate and align to 2 MiB so the THP case can be backed by huge pages.
  size_t al = 2UL << 20;
  char *p = mmap(NULL, len + al, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (p == MAP_FAILED) { perror("mmap"); exit(1); }
  char *a = (char *)(((uintptr_t)p + al - 1) & ~(al - 1));
  madvise(a, len, huge ? MADV_HUGEPAGE : MADV_NOHUGEPAGE);
  return a;
}

// A field (AnonHugePages, ...) of the mapping that contains addr, from /proc/self/smaps (kB).
static long smaps_field(uintptr_t addr, const char *field) {
  FILE *f = fopen("/proc/self/smaps", "r");
  char line[512];
  int in = 0;
  long val = -1;
  size_t fl = strlen(field);
  while (fgets(line, sizeof line, f)) {
    uintptr_t lo, hi;
    if (sscanf(line, "%" SCNxPTR "-%" SCNxPTR " ", &lo, &hi) == 2 && strchr(line, '-') < strchr(line, ' ')) {
      in = (addr >= lo && addr < hi);
      continue;
    }
    if (in && !strncmp(line, field, fl) && line[fl] == ':') { val = atol(line + fl + 1); break; }
  }
  fclose(f);
  return val;
}

int main(int argc, char **argv) {
  pm_fd = open("/proc/self/pagemap", O_RDONLY);
  kf_fd = open("/proc/kpageflags", O_RDONLY);
  kc_fd = open("/proc/kpagecount", O_RDONLY);
  if (argc > 1 && !strcmp(argv[1], "--libc")) {  // helper mode for case 7
    FILE *f = fopen("/proc/self/maps", "r");
    char line[512];
    uintptr_t lo = 0;
    while (fgets(line, sizeof line, f))
      if (strstr(line, "libc.so") && strstr(line, "r-xp")) { sscanf(line, "%" SCNxPTR, &lo); break; }
    printf("%llu\n", (unsigned long long)(pm(lo) & PM_PFN));
    return 0;
  }
  run_id = argc > 1 ? atoi(argv[1]) : 0;
  if (pm_fd < 0 || kf_fd < 0 || kc_fd < 0) { perror("open"); return 1; }
  const long N = 1024;  // 4 MiB of 4 KiB pages
  char extra[256];

  // 0. Address 0 and the 5-level question.
  {
    struct summary s = summarize(0, 1);
    void *hint = mmap((void *)(1ULL << 50), PAGE, PROT_READ, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    snprintf(extra, sizeof extra, "\"hint_2_50_returned\":\"%p\",\"above_2_47\":%s", hint,
             (uintptr_t)hint >= (1ULL << 47) ? "true" : "false");
    emit("null_page", 1, s, extra);
    munmap(hint, PAGE);
  }

  // 1. Demand paging: a fresh anonymous mapping has no frames.
  char *a = anon(N * PAGE, 0);
  emit("anon_untouched", N, summarize((uintptr_t)a, N), NULL);

  // 2. First read of each page maps the shared zero page.
  volatile char sink = 0;
  for (long i = 0; i < N; i++) sink += a[i * PAGE];
  emit("anon_after_read", N, summarize((uintptr_t)a, N), NULL);

  // 3. First write allocates a private frame per page.
  for (long i = 0; i < N; i++) a[i * PAGE] = (char)i;
  struct summary written = summarize((uintptr_t)a, N);
  emit("anon_after_write", N, written, NULL);

  // 4. fork: child shares every frame read-only; a write copies one page.
  int up[2], down[2];  // child -> parent, parent -> child
  if (pipe(up) || pipe(down)) return 1;
  pid_t c = fork();
  if (c == 0) {
    for (long i = 0; i < N / 2; i++) a[i * PAGE] = 1;  // write the first half
    if (write(up[1], "x", 1) != 1) _exit(1);
    char b;
    if (read(down[0], &b, 1) != 1) _exit(1);  // wait while the parent reads our pagemap
    _exit(0);
  }
  // Parent: read the child's pagemap directly while it waits.
  char path[64];
  char buf[1];
  if (read(up[0], buf, 1) != 1) return 1;
  snprintf(path, sizeof path, "/proc/%d/pagemap", c);
  int cfd = open(path, O_RDONLY);
  long same_as_parent = 0, child_present = 0;
  for (long i = 0; i < N; i++) {
    uint64_t pe = pm((uintptr_t)a + i * PAGE), ce = pm_read_fd(cfd, (uintptr_t)a + i * PAGE);
    if (ce & PM_PRESENT) child_present++;
    if ((pe & PM_PFN) == (ce & PM_PFN) && (ce & PM_PRESENT)) same_as_parent++;
  }
  struct summary cs = summarize_fd(cfd, (uintptr_t)a, N);
  struct summary ps = summarize((uintptr_t)a, N);
  close(cfd);
  if (write(down[1], "x", 1) != 1) return 1;
  waitpid(c, NULL, 0);
  snprintf(extra, sizeof extra, "\"child_wrote_pages\":%ld,\"child_frames_same_as_parent\":%ld,\"parent_mapcount_ge2\":%ld,\"parent_exclusive\":%ld",
           N / 2, same_as_parent, ps.mapcount2, ps.exclusive);
  emit("fork_child_after_writing_half", N, cs, extra);

  // 5. Transparent huge pages: one 2 MiB fault maps 512 contiguous frames.
  char *h = anon(N * PAGE, 1);
  for (long i = 0; i < N; i++) h[i * PAGE] = 1;
  struct summary hs = summarize((uintptr_t)h, N);
  snprintf(extra, sizeof extra, "\"first_pfn_mod_512\":%" PRIu64 ",\"anon_huge_kb\":%ld", hs.first_pfn % 512,
           smaps_field((uintptr_t)h, "AnonHugePages"));
  emit("thp_after_write", N, hs, extra);

  // 6. 1 GiB hugetlb page, if the pool has one (echo 1 > .../hugepages-1048576kB/nr_hugepages).
  {
    size_t G = 1UL << 30;
    char *g = mmap(NULL, G, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_HUGETLB | (30 << MAP_HUGE_SHIFT), -1, 0);
    if (g != MAP_FAILED) {
      g[0] = 1;
      g[G - 1] = 1;
      uint64_t e0 = pm((uintptr_t)g), e1 = pm((uintptr_t)g + G - PAGE);
      uint64_t p0 = e0 & PM_PFN, p1 = e1 & PM_PFN;
      snprintf(extra, sizeof extra, "\"va_mod_1g\":%" PRIuPTR ",\"first_pfn_mod_262144\":%" PRIu64 ",\"last_minus_first\":%" PRIu64 ",\"huge_flag\":%d",
               (uintptr_t)g % G, p0 % 262144, p1 - p0, (int)((kflags(p0) >> KPF_HUGE) & 1));
      struct summary z = {0};
      z.present = (e0 & PM_PRESENT) ? 1 : 0;
      emit("hugetlb_1g", 262144, z, extra);
      munmap(g, G);
    } else {
      emit("hugetlb_1g_unavailable", 0, (struct summary){0}, NULL);
    }
  }

  // 7. Shared library text: the same frame in this process and in a fresh exec.
  {
    FILE *f = fopen("/proc/self/maps", "r");
    char line[512];
    uintptr_t lo = 0, hi = 0;
    while (fgets(line, sizeof line, f))
      if (strstr(line, "libc.so") && strstr(line, "r-xp")) { sscanf(line, "%" SCNxPTR "-%" SCNxPTR, &lo, &hi); break; }
    fclose(f);
    long n = (hi - lo) / PAGE;
    struct summary s = summarize(lo, n);
    uint64_t mine = pm(lo) & PM_PFN;
    // Run `cat /proc/self/maps` equivalent in another process: a child that execs this binary in --libc mode.
    int pp[2];
    pipe(pp);
    pid_t k = fork();
    if (k == 0) {
      dup2(pp[1], 1);
      execl("/proc/self/exe", "pagemap_probe", "--libc", NULL);
      _exit(1);
    }
    close(pp[1]);
    char out[64] = {0};
    read(pp[0], out, sizeof out - 1);
    waitpid(k, NULL, 0);
    uint64_t theirs = strtoull(out, NULL, 10);
    snprintf(extra, sizeof extra, "\"first_text_frame_same_in_other_process\":%s", mine == theirs && mine ? "true" : "false");
    emit("libc_text", n, s, extra);
  }
  (void)sink;
  return 0;
}
