// One-way cache-line handoff latency between two cores, per cache line.
//
//   gcc -O2 -Wall -pthread -o line_handoff line_handoff.c
//   ./line_handoff <cpuA> <cpuB> <lines> <passes> <roundtrips> <seed>
//
// Thread A (on cpuA) and thread B (on cpuB) pass one 64-byte line back and
// forth: A stores an odd value, B spins until it sees it and stores the next
// even value, A spins until it sees that. Each round trip therefore moves the
// line's ownership twice, from B's L1/L2 to A's and back, through the line's
// home agent (the L3 slice and snoop filter the physical address hashes to).
// The one-way handoff time is (elapsed / round trips) / 2.
//
// The <lines> lines are consecutive 64-byte lines of one buffer. Every pass
// visits all of them once, in a fresh random order, so slow drift of the
// machine affects every line alike. If the latency of a line depends on its
// address (on where its home agent sits on the die's mesh), the per-line
// values of different passes are correlated; if all lines cost the same, the
// correlation is near zero. Output: one line per (pass, line):
//   pass line ns_one_way
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <immintrin.h>

static void pin(int c) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("sched_setaffinity"); exit(1); }
}
static double now(void) {
  struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

typedef struct { _Alignas(64) _Atomic uint64_t v; char pad[56]; } line_t;
static line_t *L;
// A -> B: token = (sample number << 24) | line; -2 = quit. B -> A: echo.
static _Alignas(64) _Atomic long cur = -1;
static _Alignas(64) _Atomic long ack = -1;
static long K;                                // round trips per sample
static int cpuB;

static void *thread_b(void *arg) {
  (void)arg;
  pin(cpuB);
  long last = -1;
  for (;;) {
    long tok = atomic_load_explicit(&cur, memory_order_acquire);
    if (tok == -2) return NULL;
    if (tok < 0 || tok == last) { _mm_pause(); continue; }
    last = tok;
    atomic_store_explicit(&ack, tok, memory_order_release);
    _Atomic uint64_t *p = &L[tok & 0xFFFFFF].v;
    for (long k = 0; k < K; k++) {
      uint64_t want = 2 * (uint64_t)k + 1;
      while (atomic_load_explicit(p, memory_order_acquire) != want) _mm_pause();
      atomic_store_explicit(p, want + 1, memory_order_release);
    }
  }
}

static uint64_t rng;
static uint64_t next(void) { rng ^= rng << 13; rng ^= rng >> 7; rng ^= rng << 17; return rng; }

int main(int argc, char **argv) {
  if (argc != 7) { fprintf(stderr, "usage: %s cpuA cpuB lines passes roundtrips seed\n", argv[0]); return 1; }
  int cpuA = atoi(argv[1]); cpuB = atoi(argv[2]);
  long nl = atol(argv[3]), passes = atol(argv[4]); K = atol(argv[5]);
  rng = 0x9E3779B97F4A7C15ull ^ (uint64_t)atol(argv[6]);
  if (posix_memalign((void **)&L, 1 << 21, nl * sizeof(line_t))) return 1;
  for (long j = 0; j < nl; j++) atomic_store(&L[j].v, 0);
  pin(cpuA);
  pthread_t tb; pthread_create(&tb, NULL, thread_b, NULL);
  long *order = malloc(nl * sizeof(long));
  for (long j = 0; j < nl; j++) order[j] = j;
  long sample = 0;
  for (long pass = -1; pass < passes; pass++) {   // pass -1 is warm-up, not printed
    for (long i = nl - 1; i > 0; i--) { long r = next() % (i + 1); long t = order[i]; order[i] = order[r]; order[r] = t; }
    for (long i = 0; i < nl; i++) {
      long j = order[i];
      _Atomic uint64_t *p = &L[j].v;
      atomic_store(p, 0);
      long tok = (++sample << 24) | j;
      atomic_store_explicit(&cur, tok, memory_order_release);
      while (atomic_load_explicit(&ack, memory_order_acquire) != tok) _mm_pause();
      double t0 = now();
      for (long k = 0; k < K; k++) {
        uint64_t odd = 2 * (uint64_t)k + 1;
        atomic_store_explicit(p, odd, memory_order_release);
        while (atomic_load_explicit(p, memory_order_acquire) != odd + 1) _mm_pause();
      }
      double dt = now() - t0;
      if (pass >= 0) printf("%ld %ld %.2f\n", pass, j, dt / K / 2);
    }
  }
  atomic_store(&cur, -2);
  pthread_join(tb, NULL);
  return 0;
}
