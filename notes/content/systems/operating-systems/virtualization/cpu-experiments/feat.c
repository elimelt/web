// Runs inside a guest of one vCPU. Each kind of work sits between two marks; the host's trace is cut there.
// A mark is cpuid with leaf 0x4d41524b, which the host's kvm_cpuid trace event records.
// gcc -O1 -static -pthread -o feat feat.c
#define _GNU_SOURCE
#include <cpuid.h>
#include <linux/futex.h>
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdio.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
static int id;
static void mark(void) { unsigned a, b, c, d; __cpuid_count(0x4d41524b, id, a, b, c, d); id++; }
static void pin(int c) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s); sched_setaffinity(0, sizeof s, &s); }
static _Atomic int flag;
static void waitfor(int v) { int x; while ((x = flag) != v) syscall(SYS_futex, &flag, FUTEX_WAIT_PRIVATE, x, 0, 0, 0); }
static void setto(int v) { flag = v; syscall(SYS_futex, &flag, FUTEX_WAKE_PRIVATE, 1, 0, 0, 0); }
#define TRIPS 500
static void *peer(void *a) { pin(0); for (int i = 0; i < TRIPS; i++) { waitfor(2 * i + 1); setto(2 * i + 2); } return 0; }
#define OP(name, n, body) do { printf("OP %d %s %d\n", id, name, n); fflush(stdout); usleep(200000); mark(); for (int i = 0; i < n; i++) { body; } mark(); } while (0)
int main(void) {
  struct timespec ts; unsigned a, b, c, d; pthread_t t;
  setvbuf(stdout, 0, _IOLBF, 0); pin(0); mark(); id = 0;
  OP("nothing", 1000, asm volatile(""));
  OP("clock", 1000, clock_gettime(CLOCK_MONOTONIC, &ts));
  OP("cpuid", 1000, __cpuid_count(4, 0, a, b, c, d));
  OP("sleep", 200, usleep(1000));
  pthread_create(&t, 0, peer, 0);
  OP("pingpong", 1, for (int k = 0; k < TRIPS; k++) { setto(2 * k + 1); waitfor(2 * k + 2); });
  pthread_join(t, 0); usleep(200000); return 0;
}
