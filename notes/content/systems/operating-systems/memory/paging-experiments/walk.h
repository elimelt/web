// Read this process's own page tables, entry by entry, as the processor would.
//
// Linux shows a process its frames (/proc/self/pagemap) but not its raw
// entries. A small BPF program, run on demand in this process and attached to
// nothing, copies one 4 KiB table at a time out of kernel memory. Needs root
// and x86-64 with 4-level paging. TASK_MM and MM_PGD come from offsets.py.
#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/bpf.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>

#define FRAME(e) ((e) >> 12 & 0xffffffffffULL)
#define PRESENT 1ULL
#define LARGE 0x80ULL

static struct { uint64_t from, pgd, failed; } job;
static uint64_t table[512];  // the last table copied
static int prog_fd = -1, map_fd;
static uint64_t direct_map;  // where the kernel sees physical address 0

static int copy_page(uint64_t from) {
  union bpf_attr a = {0}, m = {0};
  uint32_t zero = 0;
  job.from = from;
  a.test.prog_fd = prog_fd;
  a.test.ctx_in = (uintptr_t)&job;
  a.test.ctx_size_in = sizeof job;
  if (syscall(SYS_bpf, BPF_PROG_TEST_RUN, &a, sizeof a)) { perror("bpf run"); exit(1); }
  m.map_fd = map_fd, m.key = (uintptr_t)&zero, m.value = (uintptr_t)table;
  if (syscall(SYS_bpf, BPF_MAP_LOOKUP_ELEM, &m, sizeof m)) { perror("bpf map"); exit(1); }
  return job.failed == 0;
}

static void walk_init(void) {
#define I(op, d, s, o, i) {.code = (op), .dst_reg = (d), .src_reg = (s), .off = (o), .imm = (i)}
#define MOV(d, s) I(0xbf, d, s, 0, 0)
#define READ8(to) I(0xbf, 1, 10, 0, 0), I(0x07, 1, 0, 0, to), I(0xb7, 2, 0, 0, 8), I(0x85, 0, 0, 0, 113)
  union bpf_attr a = {.map_type = BPF_MAP_TYPE_ARRAY, .key_size = 4, .value_size = 4096, .max_entries = 1};
  map_fd = syscall(SYS_bpf, BPF_MAP_CREATE, &a, sizeof a);
  if (map_fd < 0) { perror("bpf map"); exit(1); }
  struct bpf_insn code[] = {
    MOV(6, 1),
    I(0x85, 0, 0, 0, 35),                                  // r0 = current task
    MOV(3, 0), I(0x07, 3, 0, 0, TASK_MM), READ8(-8),       // its mm
    I(0x79, 3, 10, -8, 0), I(0x07, 3, 0, 0, MM_PGD), READ8(-8),
    I(0x79, 0, 10, -8, 0), I(0x7b, 6, 0, 8, 0),            // job.pgd = mm->pgd
    I(0x79, 3, 6, 0, 0),                                   // copy 4 KiB at job.from
    I(0x18, 1, 2, 0, map_fd), I(0, 0, 0, 0, 0), I(0xb7, 2, 0, 0, 4096), I(0x85, 0, 0, 0, 113),
    I(0x7b, 6, 0, 16, 0),                                  // job.failed = result
    I(0xb7, 0, 0, 0, 0), I(0x95, 0, 0, 0, 0),
  };
  static char log[65536];
  memset(&a, 0, sizeof a);
  a.prog_type = BPF_PROG_TYPE_SYSCALL;
  a.prog_flags = BPF_F_SLEEPABLE;
  a.insns = (uintptr_t)code;
  a.insn_cnt = sizeof code / sizeof *code;
  a.license = (uintptr_t)"GPL";
  a.log_buf = (uintptr_t)log, a.log_size = sizeof log, a.log_level = 1;
  prog_fd = syscall(SYS_bpf, BPF_PROG_LOAD, &a, sizeof a);
  if (prog_fd < 0) { perror("bpf load"); fputs(log, stderr); exit(1); }

  // The kernel maps all of physical memory at one address, which starts on a
  // 1 GiB boundary chosen at boot. Find it by looking for a page of ours whose
  // frame pagemap gives.
  static uint64_t mark[512] __attribute__((aligned(4096)));
  mark[0] = 0x9e3779b97f4a7c15ULL ^ (uint64_t)getpid(), mark[511] = ~mark[0];
  uint64_t e = 0;
  int f = open("/proc/self/pagemap", O_RDONLY);
  if (pread(f, &e, 8, (uintptr_t)mark / 4096 * 8) != 8 || !(e << 9)) { fputs("no frame numbers: run as root\n", stderr); exit(1); }
  close(f);
  uint64_t frame = e & ((1ULL << 55) - 1), G = 1ULL << 30;
  copy_page(0);
  for (uint64_t base = job.pgd / G * G, n = 0; n < 1024; n++, base -= G) {
    if (copy_page(base + frame * 4096) && table[0] == mark[0] && table[511] == mark[511]) { direct_map = base; return; }
  }
  fputs("direct map not found\n", stderr);
  exit(1);
}

// Copies the table in a frame into table.
static void read_table(uint64_t frame) {
  if (!copy_page(direct_map + frame * 4096)) { fprintf(stderr, "frame %#lx not readable\n", frame); exit(1); }
}

static uint64_t top_frame(void) {
  if (prog_fd < 0) walk_init();
  copy_page(0);
  return (job.pgd - direct_map) / 4096;
}

// The entry that decides what p means: the last one a walk for p reads.
__attribute__((unused)) static uint64_t entry(volatile void *p) {
  uint64_t frame = top_frame(), e = 0;
  for (int shift = 39; shift >= 12; shift -= 9) {
    read_table(frame);
    e = table[(uintptr_t)p >> shift & 511];
    if (!(e & PRESENT) || (shift < 39 && shift > 12 && e & LARGE)) break;
    frame = FRAME(e);
  }
  return e;
}
