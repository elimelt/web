// Runs inside the guest. Does one kind of thing N times between two marks; the host's trace is cut at the marks.
// A mark is cpuid with leaf 0x4d41524b, which the host's kvm_cpuid trace event records with its subleaf.
// usage: ops        gcc -O1 -static -pthread
#define _GNU_SOURCE
#include <cpuid.h>
#include <linux/futex.h>
#include <pthread.h>
#include <sched.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/io.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <ucontext.h>
#include <unistd.h>
static int id;
static void mark(void) { unsigned a, b, c, d; __cpuid_count(0x4d41524b, id, a, b, c, d); id++; }
static void pin(int c) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s); sched_setaffinity(0, sizeof s, &s); }
static void skip2(int s, siginfo_t *i, void *u) { ((ucontext_t *)u)->uc_mcontext.gregs[REG_RIP] += 2; }
static void nop(int s) {}
static _Atomic int flag; static int iters, peercpu;
static void waitfor(int v) { int x; while ((x = flag) != v) syscall(SYS_futex, &flag, FUTEX_WAIT_PRIVATE, x, 0, 0, 0); }
static void setto(int v) { flag = v; syscall(SYS_futex, &flag, FUTEX_WAKE_PRIVATE, 1, 0, 0, 0); }
static void *peer(void *a) { pin(peercpu); for (int i = 0; i < iters; i++) { waitfor(2 * i + 1); setto(2 * i + 2); } return 0; }
static void pingpong(int cpu, int n) { pthread_t t; peercpu = cpu; iters = n; flag = 0; pthread_create(&t, 0, peer, 0); usleep(20000);
  mark(); for (int i = 0; i < n; i++) { setto(2 * i + 1); waitfor(2 * i + 2); } mark(); pthread_join(t, 0); }
#define OP(name, n, body) do { printf("OP %d %s %d\n", id, name, n); fflush(stdout); usleep(100000); mark(); for (long i = 0; i < n; i++) { body; } mark(); } while (0)
int main(void) {
  struct sigaction sa = {0}; sa.sa_sigaction = skip2; sa.sa_flags = SA_SIGINFO; sigaction(SIGILL, &sa, 0); signal(SIGTRAP, nop);
  pin(0); volatile uint64_t s = 0; struct timespec ts; long pg = 4096; unsigned a, b, c, d;
  mark(); mark(); id = 0;
  OP("nothing", 1000, asm volatile(""));
  OP("rdtsc", 1000, s += __builtin_ia32_rdtsc());
  OP("getpid", 1000, s += syscall(SYS_getpid));
  OP("clock_gettime", 1000, clock_gettime(CLOCK_MONOTONIC, &ts));
  OP("cpuid", 1000, __cpuid_count(0, 0, a, b, c, d));
  OP("int3", 1000, asm volatile("int3"));
  OP("ud2", 1000, asm volatile("ud2"));
  size_t len = 1000 * pg; char *p = mmap(0, len, 3, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0); madvise(p, len, MADV_NOHUGEPAGE);
  for (size_t i = 0; i < len; i += pg) p[i] = 1;
  madvise(p, len, MADV_DONTNEED);
  OP("page-fault-recycled", 1000, p[i * pg] = 1);
  OP("mprotect", 1000, mprotect(p, pg, i & 1 ? 3 : 1));
  OP("fork-exit-wait", 100, { pid_t k = vfork(); if (!k) _exit(0); waitpid(k, 0, 0); });
  OP("fork-touch", 100, { pid_t k = fork(); if (!k) _exit(0); waitpid(k, 0, 0); });
  if (!iopl(3)) OP("outb", 1000, outb(0, 0x80));
  OP("sleep-1ms", 100, usleep(1000));
  printf("OP %d futex-same-cpu 500\n", id); fflush(stdout); usleep(100000); pingpong(0, 500);
  printf("OP %d futex-cross-cpu 500\n", id); fflush(stdout); usleep(100000); pingpong(1, 500);
  { cpu_set_t all; CPU_ZERO(&all); CPU_SET(0, &all); CPU_SET(1, &all); sched_setaffinity(0, sizeof all, &all); }
  usleep(100000); return 0;
}
