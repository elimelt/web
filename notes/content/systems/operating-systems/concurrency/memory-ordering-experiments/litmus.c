// Litmus-test harness for x86-64 Linux.
//
// Each test runs N independent instances per batch. Before every instance the
// threads meet at a spin barrier (each thread publishes the index it reached
// and spins until every other thread has reached it), then run the test's
// instructions on that instance's own locations, which sit on separate 64-byte
// lines. After a batch, thread 0 tallies every instance's outcome and resets
// the locations. Hardware tests are written in inline asm so the compiler
// cannot reorder or merge the accesses; the C11 variants of SB are plain C
// with <stdatomic.h>, compiled as GCC chooses.
//
//   gcc -O2 -pthread -o litmus litmus.c
//   ./litmus <test> <iterations> [cpu list, e.g. 2,3]
//   tests: sb sb_mfence sb_xchg sb_c_seqcst sb_c_relacq sb_c_relaxed mp lb iriw 2+2w
//          peterson peterson_mfence peterson_flag (mfence after the flag only)
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define LINE 64
#define BATCH 1000
#define MAXT 4

typedef struct { _Alignas(LINE) volatile long v; } cell;

static cell X[BATCH], Y[BATCH];
static long R[MAXT][2][BATCH];          // registers per thread per instance
static _Alignas(LINE) _Atomic long reached[MAXT][LINE / sizeof(long)];
static int nthreads;
static long iterations;
static int cpus[MAXT];
static const char *test;
enum { SB, SB_MFENCE, SB_XCHG, SB_C_SEQCST, SB_C_RELACQ, SB_C_RELAXED, MP, LB, W22, IRIW, PETERSON, PETERSON_MFENCE, PETERSON_FLAG };
static const char *names[] = {"sb", "sb_mfence", "sb_xchg", "sb_c_seqcst", "sb_c_relacq", "sb_c_relaxed", "mp", "lb", "2+2w", "iriw", "peterson", "peterson_mfence", "peterson_flag"};
static int tid = -1;
static long counts[16];                  // outcome histogram, index = bit pattern
static long peterson_counter;

// Instance-level barrier: every thread publishes the instance index it has
// reached, then waits until all threads have reached it.
static inline void sync_at(int me, long k) {
  atomic_store_explicit(&reached[me][0], k, memory_order_release);
  for (int t = 0; t < nthreads; t++)
    while (atomic_load_explicit(&reached[t][0], memory_order_acquire) < k)
      __builtin_ia32_pause();
}

// ---- x86 inline-asm bodies -------------------------------------------------
#define ST(p, v) __asm__ volatile("movq %1, %0" : "=m"(*(p)) : "r"((long)(v)) : "memory")
#define LD(p, r) __asm__ volatile("movq %1, %0" : "=r"(r) : "m"(*(p)) : "memory")
#define MFENCE() __asm__ volatile("mfence" ::: "memory")
#define XCHG(p, v) do { long _t = (v); __asm__ volatile("xchgq %0, %1" : "+r"(_t), "+m"(*(p)) :: "memory"); } while (0)

// ---- C11 bodies for SB (no asm) ------------------------------------------
static _Alignas(LINE) _Atomic long CX[BATCH][LINE / sizeof(long)];
static _Alignas(LINE) _Atomic long CY[BATCH][LINE / sizeof(long)];

__attribute__((noinline)) long sb_seqcst_t0(_Atomic long *x, _Atomic long *y) {
  atomic_store_explicit(x, 1, memory_order_seq_cst);
  return atomic_load_explicit(y, memory_order_seq_cst);
}
__attribute__((noinline)) long sb_relacq_t0(_Atomic long *x, _Atomic long *y) {
  atomic_store_explicit(x, 1, memory_order_release);
  return atomic_load_explicit(y, memory_order_acquire);
}
__attribute__((noinline)) long sb_relaxed_t0(_Atomic long *x, _Atomic long *y) {
  atomic_store_explicit(x, 1, memory_order_relaxed);
  return atomic_load_explicit(y, memory_order_relaxed);
}

// ---- Peterson's algorithm for two threads ---------------------------------
static _Alignas(LINE) volatile long pflag[2][LINE / sizeof(long)];
static _Alignas(LINE) volatile long pturn[LINE / sizeof(long)];
static _Alignas(LINE) volatile long pcount[LINE / sizeof(long)];

static void peterson(int me, long n, int fence) {
  int other = 1 - me;
  for (long i = 0; i < n; i++) {
    ST(&pflag[me][0], 1);
    if (fence == 2) MFENCE();
    ST(&pturn[0], other);
    if (fence == 1) MFENCE();
    long f, t;
    for (;;) {
      LD(&pflag[other][0], f);
      LD(&pturn[0], t);
      if (!(f && t == other)) break;
      __builtin_ia32_pause();
    }
    long c;
    LD(&pcount[0], c);          // critical section: a non-atomic increment
    ST(&pcount[0], c + 1);
    ST(&pflag[me][0], 0);
  }
}

static int is(const char *s) { return strcmp(test, s) == 0; }

static void run_instance(int me, int i) {
  volatile long *x = &X[i].v, *y = &Y[i].v;
  long r0 = 0, r1 = 0;
  switch (tid) {
  case SB: case SB_MFENCE: case SB_XCHG: {
    volatile long *mine = me ? y : x, *theirs = me ? x : y;
    if (tid == SB_XCHG) XCHG(mine, 1); else ST(mine, 1);
    if (tid == SB_MFENCE) MFENCE();
    LD(theirs, r0);
    break;
  }
  case SB_C_SEQCST: case SB_C_RELACQ: case SB_C_RELAXED: {
    _Atomic long *mine = me ? CY[i] : CX[i], *theirs = me ? CX[i] : CY[i];
    r0 = tid == SB_C_SEQCST ? sb_seqcst_t0(mine, theirs)
       : tid == SB_C_RELACQ ? sb_relacq_t0(mine, theirs)
                            : sb_relaxed_t0(mine, theirs);
    break;
  }
  case MP:                           // T0: x=1; y=1   T1: r0=y; r1=x
    if (me == 0) { ST(x, 1); ST(y, 1); }
    else { LD(y, r0); LD(x, r1); }
    break;
  case LB:                           // T0: r0=x; y=1  T1: r0=y; x=1
    if (me == 0) { LD(x, r0); ST(y, 1); }
    else { LD(y, r0); ST(x, 1); }
    break;
  case W22:                          // T0: x=1; y=2   T1: y=1; x=2
    if (me == 0) { ST(x, 1); ST(y, 2); }
    else { ST(y, 1); ST(x, 2); }
    break;
  case IRIW:                         // T0: x=1 T1: y=1 T2: r0=x;r1=y T3: r0=y;r1=x
    if (me == 0) ST(x, 1);
    else if (me == 1) ST(y, 1);
    else if (me == 2) { LD(x, r0); LD(y, r1); }
    else { LD(y, r0); LD(x, r1); }
    break;
  }
  R[me][0][i] = r0;
  R[me][1][i] = r1;
}

// Outcome encoding (bit pattern, low bit first), documented per test:
//   sb*: bit0 = T0's r (y), bit1 = T1's r (x)
//   mp : bit0 = r0 (y), bit1 = r1 (x)
//   lb : bit0 = T0's r0 (x), bit1 = T1's r0 (y)
//   2+2w: bit0 = (final x == 2), bit1 = (final y == 2)
//   iriw: bit0 = T2 x, bit1 = T2 y, bit2 = T3 y, bit3 = T3 x
static void tally(void) {
  for (int i = 0; i < BATCH; i++) {
    int o = 0;
    if (!strncmp(test, "sb", 2)) o = (int)R[0][0][i] | (int)R[1][0][i] << 1;
    else if (is("mp")) o = (int)R[1][0][i] | (int)R[1][1][i] << 1;
    else if (is("lb")) o = (int)R[0][0][i] | (int)R[1][0][i] << 1;
    else if (is("2+2w")) o = (X[i].v == 2) | (Y[i].v == 2) << 1;
    else if (is("iriw")) o = (int)R[2][0][i] | (int)R[2][1][i] << 1 | (int)R[3][0][i] << 2 | (int)R[3][1][i] << 3;
    counts[o]++;
    X[i].v = Y[i].v = 0;
    atomic_store_explicit(&CX[i][0], 0, memory_order_relaxed);
    atomic_store_explicit(&CY[i][0], 0, memory_order_relaxed);
  }
}

static pthread_barrier_t batch_barrier;

static void *worker(void *arg) {
  int me = (int)(intptr_t)arg;
  cpu_set_t set;
  CPU_ZERO(&set);
  CPU_SET(cpus[me], &set);
  if (sched_setaffinity(0, sizeof set, &set)) { perror("sched_setaffinity"); exit(1); }
  if (!strncmp(test, "peterson", 8)) {
    pthread_barrier_wait(&batch_barrier);
    peterson(me, iterations, is("peterson_flag") ? 2 : is("peterson_mfence"));
    return NULL;
  }
  long k = 0;
  for (long b = 0; b < iterations / BATCH; b++) {
    for (int i = 0; i < BATCH; i++) {
      sync_at(me, ++k);
      run_instance(me, i);
    }
    pthread_barrier_wait(&batch_barrier);
    if (me == 0) tally();
    pthread_barrier_wait(&batch_barrier);
  }
  return NULL;
}

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: %s test iterations [cpus]\n", argv[0]); return 1; }
  test = argv[1];
  for (int k = 0; k < (int)(sizeof names / sizeof *names); k++)
    if (!strcmp(test, names[k])) tid = k;
  if (tid < 0) { fprintf(stderr, "unknown test %s\n", test); return 1; }
  iterations = atol(argv[2]);
  nthreads = is("iriw") ? 4 : 2;
  const char *list = argc > 3 ? argv[3] : (nthreads == 4 ? "0,1,2,3" : "2,3");
  for (int t = 0; t < nthreads; t++) {
    cpus[t] = atoi(list);
    const char *c = strchr(list, ',');
    if (c) list = c + 1;
  }
  pthread_barrier_init(&batch_barrier, NULL, nthreads);
  struct timespec t0, t1;
  clock_gettime(CLOCK_MONOTONIC, &t0);
  pthread_t th[MAXT];
  for (int t = 0; t < nthreads; t++) pthread_create(&th[t], NULL, worker, (void *)(intptr_t)t);
  for (int t = 0; t < nthreads; t++) pthread_join(th[t], NULL);
  clock_gettime(CLOCK_MONOTONIC, &t1);
  double secs = (t1.tv_sec - t0.tv_sec) + (t1.tv_nsec - t0.tv_nsec) / 1e9;
  printf("{\"test\":\"%s\",\"iterations\":%ld,\"seconds\":%.3f", test, iterations, secs);
  if (!strncmp(test, "peterson", 8)) {
    printf(",\"expected\":%ld,\"counter\":%ld", 2 * iterations, pcount[0]);
  } else {
    int nbits = is("iriw") ? 4 : 2;
    printf(",\"counts\":{");
    int first = 1;
    for (int o = 0; o < (1 << nbits); o++) {
      if (!counts[o]) continue;
      printf("%s\"", first ? "" : ",");
      for (int b = 0; b < nbits; b++) putchar('0' + ((o >> b) & 1));
      printf("\":%ld", counts[o]);
      first = 0;
    }
    printf("}");
  }
  printf("}\n");
  (void)peterson_counter;
  return 0;
}
