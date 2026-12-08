// trapcost.c: cost of the user/kernel mode transfers discussed in
// "The Kernel Abstraction", measured from user space on x86-64 Linux.
//
//   gcc -O2 -o trapcost trapcost.c
//   flock /tmp/locks/bench.lock taskset -c 2 ./trapcost 15 > trapcost.tsv
//
// Each case runs RUNS times; the cases are interleaved round robin so slow
// drift on a shared VM spreads over all of them. One run times a fixed
// number of operations with CLOCK_MONOTONIC and reports ns per operation.
#define _GNU_SOURCE
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <time.h>
#include <ucontext.h>
#include <unistd.h>

static double now_ns(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec * 1e9 + ts.tv_nsec;
}

// An empty function the compiler cannot inline or delete.
__attribute__((noinline)) static long empty_fn(long x) {
  __asm__ volatile("" : "+r"(x));
  return x;
}
static long (*volatile fn_ptr)(long) = empty_fn;

static inline long raw_getpid(void) {
  long ret;
  __asm__ volatile("syscall" : "=a"(ret) : "a"(SYS_getpid) : "rcx", "r11", "memory");
  return ret;
}

// 32-bit getpid (number 20) through the int $0x80 interrupt gate. The kernel
// takes it from a 64-bit process via entry_INT80_compat and returns with IRET.
static inline long int80_getpid(void) {
  long ret;
  __asm__ volatile("int $0x80" : "=a"(ret) : "a"(20) : "memory");
  return ret;
}

static int zero_fd;
static char buf[1];

// int3 raises #BP (vector 3), a trap: the saved RIP already points past it.
// The kernel delivers SIGTRAP to an empty handler, which returns through
// rt_sigreturn.
static void on_sigtrap(int sig) { (void)sig; }

// A write to a read-only page raises #PF (vector 14); the kernel delivers
// SIGSEGV; the handler makes the page writable and returns, and the faulting
// store executes again and succeeds.
static char *ro_page;
static void on_sigsegv(int sig, siginfo_t *si, void *ctx) {
  (void)sig; (void)si; (void)ctx;
  mprotect(ro_page, 4096, PROT_READ | PROT_WRITE);
}

typedef double (*bench_fn)(long n);

static double b_call(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++) fn_ptr(i);
  return (now_ns() - t) / n;
}
static double b_getpid(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++) raw_getpid();
  return (now_ns() - t) / n;
}
static double b_int80(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++) int80_getpid();
  return (now_ns() - t) / n;
}
static double b_read1(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++)
    if (read(zero_fd, buf, 1) != 1) abort();
  return (now_ns() - t) / n;
}
static double b_vdso_clock(long n) {
  struct timespec ts;
  double t = now_ns();
  for (long i = 0; i < n; i++) clock_gettime(CLOCK_MONOTONIC, &ts);
  return (now_ns() - t) / n;
}
static double b_sys_clock(long n) {
  struct timespec ts;
  double t = now_ns();
  for (long i = 0; i < n; i++) syscall(SYS_clock_gettime, CLOCK_MONOTONIC, &ts);
  return (now_ns() - t) / n;
}
static double b_int3(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++) __asm__ volatile("int3" ::: "memory");
  return (now_ns() - t) / n;
}
// One iteration: mprotect the page read-only, then store to it (fault,
// SIGSEGV, handler's mprotect back to read-write, re-executed store).
static double b_segv(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++) {
    mprotect(ro_page, 4096, PROT_READ);
    *(volatile char *)ro_page = (char)i;
  }
  return (now_ns() - t) / n;
}
// The same pair of mprotect calls with no fault, to subtract from b_segv.
static double b_mprotect2(long n) {
  double t = now_ns();
  for (long i = 0; i < n; i++) {
    mprotect(ro_page, 4096, PROT_READ);
    mprotect(ro_page, 4096, PROT_READ | PROT_WRITE);
    *(volatile char *)ro_page = (char)i;
  }
  return (now_ns() - t) / n;
}
// CPUID always causes a VM exit under Intel VT-x, so in a guest it times one
// round trip to the hypervisor.
static double b_cpuid(long n) {
  unsigned a, b, c, d;
  double t = now_ns();
  for (long i = 0; i < n; i++)
    __asm__ volatile("cpuid" : "=a"(a), "=b"(b), "=c"(c), "=d"(d) : "a"(0), "c"(0));
  return (now_ns() - t) / n;
}
// First read of an untouched anonymous page: a page fault that maps the
// shared zero page (no allocation, no zeroing). n pages per run.
static double b_fault(long n) {
  size_t len = (size_t)n * 4096;
  char *p = mmap(NULL, len, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (p == MAP_FAILED) abort();
  madvise(p, len, MADV_NOHUGEPAGE);
  volatile char sink;
  double t = now_ns();
  for (long i = 0; i < n; i++) sink = p[(size_t)i * 4096];
  double per = (now_ns() - t) / n;
  (void)sink;
  munmap(p, len);
  return per;
}

struct bench { const char *name; bench_fn fn; long n; };
static struct bench benches[] = {
  {"call", b_call, 20000000},
  {"getpid", b_getpid, 2000000},
  {"int80", b_int80, 50000},
  {"read1", b_read1, 1000000},
  {"vdso_clock", b_vdso_clock, 5000000},
  {"sys_clock", b_sys_clock, 1000000},
  {"fault", b_fault, 65536},
  {"int3_sigtrap", b_int3, 200000},
  {"segv_retry", b_segv, 100000},
  {"mprotect2", b_mprotect2, 100000},
  {"cpuid", b_cpuid, 20000},
};

int main(int argc, char **argv) {
  int runs = argc > 1 ? atoi(argv[1]) : 15;
  zero_fd = open("/dev/zero", O_RDONLY);
  ro_page = mmap(NULL, 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  ro_page[0] = 1;
  struct sigaction sa = {0};
  sa.sa_handler = on_sigtrap;
  sigaction(SIGTRAP, &sa, NULL);
  sa.sa_sigaction = on_sigsegv;
  sa.sa_flags = SA_SIGINFO;
  sigaction(SIGSEGV, &sa, NULL);
  size_t nb = sizeof benches / sizeof benches[0];
  for (size_t b = 0; b < nb; b++) benches[b].fn(benches[b].n / 10);  // warm-up
  printf("run\tcase\tns_per_op\n");
  for (int r = 0; r < runs; r++)
    for (size_t b = 0; b < nb; b++)
      printf("%d\t%s\t%.3f\n", r, benches[b].name, benches[b].fn(benches[b].n));
  return 0;
}
