// Cost of the x86 instruction sequences that implement a C11 store, measured
// as nanoseconds per iteration of a single-threaded loop. Each iteration stores
// to one location and then loads another (the shape of one SB thread), using
// one of four store forms. The "burst" loops first issue 4 more plain stores to
// other L1-resident lines, so the store buffer holds 5 entries at the fence.
//
//   gcc -O2 -o fence_cost fence_cost.c
//   ./fence_cost <iterations> <runs>       (pin with taskset)
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static _Alignas(64) volatile long buf[64 * 8];
#define X (&buf[0])
#define Y (&buf[8])
#define B(k) (&buf[16 + 8 * (k)])

#define ST(p, v) __asm__ volatile("movq %1, %0" : "=m"(*(p)) : "r"((long)(v)) : "memory")
#define LD(p, r) __asm__ volatile("movq %1, %0" : "=r"(r) : "m"(*(p)) : "memory")

enum { MOV, XCHG, MOV_MFENCE, MOV_LOCKOR, NFORMS };
static const char *form_name[] = {"mov (release store)", "xchg (seq_cst, gcc default)",
                                  "mov + mfence (seq_cst, -mtune=intel)", "mov + lock or (rsp)"};

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

static long sink;

__attribute__((noinline)) static double loop(int form, int burst, long n) {
  long acc = 0, r;
  double t0 = now();
  for (long i = 0; i < n; i++) {
    if (burst) { ST(B(0), i); ST(B(1), i); ST(B(2), i); ST(B(3), i); }
    switch (form) {
    case MOV: ST(X, i); break;
    case XCHG: { long t = i; __asm__ volatile("xchgq %0, %1" : "+r"(t), "+m"(*X) :: "memory"); break; }
    case MOV_MFENCE: ST(X, i); __asm__ volatile("mfence" ::: "memory"); break;
    case MOV_LOCKOR: ST(X, i); __asm__ volatile("lock orq $0, (%%rsp)" ::: "memory", "cc"); break;
    }
    LD(Y, r);
    acc += r;
  }
  double t1 = now();
  sink += acc;
  return (t1 - t0) / n * 1e9;
}

int main(int argc, char **argv) {
  long n = argc > 1 ? atol(argv[1]) : 50000000;
  int runs = argc > 2 ? atoi(argv[2]) : 5;
  for (int run = 0; run < runs; run++)
    for (int k = 0; k < 2 * NFORMS; k++) {
      int idx = (k + run * 3) % (2 * NFORMS);   // rotate the order between runs
      int form = idx % NFORMS, burst = idx / NFORMS;
      loop(form, burst, n / 10);                  // warm-up
      double ns = loop(form, burst, n);
      printf("{\"run\":%d,\"form\":\"%s\",\"burst\":%d,\"ns_per_iter\":%.3f}\n", run, form_name[form], burst, ns);
    }
  return sink == 42;
}
