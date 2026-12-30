// Coherence-state latency and contended-atomic microbenchmarks.
//
//   gcc -O2 -pthread -o coherence_lat coherence_lat.c
//   ./coherence_lat state    <cpuA> <cpuB> <rounds>  # access latency by line state
//   ./coherence_lat counter  <cpuA> <cpuB> <iters>   # one shared counter, 1 and 2 threads
//   ./coherence_lat pingpong <cpuA> <cpuB> <rounds>  # one-way line handoff
//
// "state": thread A (the measurer, on cpuA) walks a random cyclic chain of
// NL = 128 cache lines, 256 bytes apart, with dependent accesses: plain loads
// or lock xadd of 0 (an RMW that needs ownership and returns the next
// pointer). Before every round, A and thread B (on cpuB) put each line in one
// state: local_M (A wrote it), demoted (A wrote it, then cldemote moved it
// toward the shared L3), remote_M (B wrote it), remote_E (clflush, then B
// read it), local_S (clflush, B read it, then A read it), memory (clflush).
// Output: one JSON line per configuration with percentiles of the per-round
// ns per access, after 50 warm-up rounds; configurations run in a random order.
//
// "counter": T threads increment one 64-byte-aligned counter, iters times
// each, with lock xadd (fetch_add) or a lock cmpxchg loop (CAS), in 200
// short trials (after 5 warm-up trials); output is percentiles over trials.
// With logging on, each thread records the value each increment returned;
// the values are a permutation of 0..total-1, so the global order of
// increments, and every change of the thread that performed consecutive
// increments (an ownership transfer of the line), is reconstructed exactly.
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <immintrin.h>

#define NL 128          // lines in the chain
#define STRIDE 256      // bytes between lines (defeats adjacent-line pairing)

static void pin(int c) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("sched_setaffinity"); exit(1); }
}
static double now(void) {
  struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}
static int cmpd(const void *a, const void *b) {
  double x = *(const double *)a, y = *(const double *)b;
  return (x > y) - (x < y);
}

/* ---------------- state ---------------- */
static char *buf;                       // NL lines at STRIDE
static int cpuA, cpuB;
static _Alignas(64) _Atomic int cmd;    // A -> B command
static _Alignas(64) _Atomic int ack;    // B -> A acknowledgement
enum { B_IDLE, B_WRITE, B_READ, B_QUIT };
#define LINE(i) ((void **)(buf + (size_t)(i) * STRIDE))

static void *thread_b(void *arg) {
  (void)arg; pin(cpuB);
  int seq = 0;
  for (;;) {
    int c;
    while ((c = atomic_load_explicit(&cmd, memory_order_acquire)) == B_IDLE) _mm_pause();
    if (c == B_QUIT) break;
    if (c == B_WRITE) {            // every line Modified in B
      for (int i = 0; i < NL; i++) { void *volatile *p = (void *volatile *)LINE(i); *p = *p; }
    } else if (c == B_READ) {      // every line loaded by B
      uintptr_t sink = 0;
      for (int i = 0; i < NL; i++) sink += (uintptr_t)*(void *volatile *)LINE(i);
      __asm__ volatile("" :: "r"(sink));
    }
    _mm_mfence();
    atomic_store_explicit(&cmd, B_IDLE, memory_order_relaxed);
    atomic_store_explicit(&ack, ++seq, memory_order_release);
  }
  return NULL;
}
static int bseq;
static void ask_b(int c) {
  atomic_store_explicit(&cmd, c, memory_order_release);
  ++bseq;
  while (atomic_load_explicit(&ack, memory_order_acquire) != bseq) _mm_pause();
}
static void flush_all(void) {
  for (int i = 0; i < NL; i++) _mm_clflush(LINE(i));
  _mm_mfence();
}
static void write_all_a(void) {
  for (int i = 0; i < NL; i++) { void *volatile *p = (void *volatile *)LINE(i); *p = *p; }
  _mm_mfence();
}
static void demote_all(void) {   // cldemote: hint to move each line to the shared L3
  for (int i = 0; i < NL; i++) __asm__ volatile("cldemote (%0)" :: "r"(LINE(i)) : "memory");
  _mm_mfence();
}
static void read_all_a(void) {
  uintptr_t sink = 0;
  for (int i = 0; i < NL; i++) sink += (uintptr_t)*(void *volatile *)LINE(i);
  __asm__ volatile("" :: "r"(sink));
  _mm_mfence();
}
static __attribute__((noinline)) void *chase_load(void *p) {
  for (int i = 0; i < NL; i++) p = *(void *volatile *)p;
  return p;
}
static __attribute__((noinline)) void *chase_rmw(void *p) {
  for (int i = 0; i < NL; i++) p = (void *)__atomic_fetch_add((uintptr_t *)p, 0, __ATOMIC_RELAXED);
  return p;
}

typedef struct { const char *name; int rmw; } Cfg;
static const Cfg cfgs[] = {
  {"load_local_M", 0}, {"load_demoted", 0}, {"load_remote_M", 0}, {"load_remote_E", 0}, {"load_memory", 0},
  {"rmw_local_M", 1}, {"rmw_local_S", 1}, {"rmw_remote_M", 1}, {"rmw_remote_E", 1}, {"rmw_memory", 1},
};
#define NCFG (int)(sizeof cfgs / sizeof cfgs[0])

static void prepare(const char *name) {
  const char *st = strchr(name, '_') + 1;   // local_M, remote_M, ...
  if (!strcmp(st, "local_M")) write_all_a();
  else if (!strcmp(st, "remote_M")) { ask_b(B_WRITE); }
  else if (!strcmp(st, "remote_E")) { flush_all(); ask_b(B_READ); }
  else if (!strcmp(st, "local_S")) { flush_all(); ask_b(B_READ); read_all_a(); }
  else if (!strcmp(st, "memory")) { flush_all(); }
  else if (!strcmp(st, "demoted")) { write_all_a(); demote_all(); }
  else { fprintf(stderr, "bad cfg %s\n", name); exit(1); }
}

static void run_state(int rounds) {
  buf = aligned_alloc(4096, (size_t)NL * STRIDE);
  memset(buf, 0, (size_t)NL * STRIDE);
  // Sattolo's algorithm: a single random cycle through all NL lines.
  int perm[NL]; for (int i = 0; i < NL; i++) perm[i] = i;
  srand(12345);
  for (int i = NL - 1; i > 0; i--) { int j = rand() % i; int t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (int i = 0; i < NL; i++) *LINE(i) = LINE(perm[i]);
  pin(cpuA);
  pthread_t tb; pthread_create(&tb, NULL, thread_b, NULL);
  double *ns = malloc(sizeof(double) * rounds);
  // Configurations in a random order per process (seeded by time).
  int order[NCFG]; for (int i = 0; i < NCFG; i++) order[i] = i;
  srand((unsigned)time(NULL) ^ getpid());
  for (int i = NCFG - 1; i > 0; i--) { int j = rand() % (i + 1); int t = order[i]; order[i] = order[j]; order[j] = t; }
  for (int k = 0; k < NCFG; k++) {
    const Cfg *c = &cfgs[order[k]];
    for (int r = -50; r < rounds; r++) {     // 50 warm-up rounds
      prepare(c->name);
      double t0 = now();
      void *p = c->rmw ? chase_rmw(LINE(0)) : chase_load(LINE(0));
      double t1 = now();
      __asm__ volatile("" :: "r"(p));
      if (r >= 0) ns[r] = (t1 - t0) / NL;
    }
    qsort(ns, rounds, sizeof *ns, cmpd);
    printf("{\"exp\":\"state\",\"cfg\":\"%s\",\"cpus\":[%d,%d],\"rounds\":%d,\"lines\":%d,"
           "\"p10\":%.2f,\"p50\":%.2f,\"p90\":%.2f,\"min\":%.2f}\n",
           c->name, cpuA, cpuB, rounds, NL, ns[rounds / 10], ns[rounds / 2], ns[rounds * 9 / 10], ns[0]);
    fflush(stdout);
  }
  atomic_store_explicit(&cmd, B_QUIT, memory_order_release);
  pthread_join(tb, NULL);
}

/* ---------------- counter ---------------- */
static _Alignas(64) _Atomic uint64_t counter;
static _Alignas(64) _Atomic int go;
static _Alignas(64) _Atomic int ready;
typedef struct { int cpu; long iters; int mode; int log; uint32_t *vals; long fails; double t0, t1; } Worker;
enum { M_FA, M_CAS, M_CAS_KEEP, M_CAS_PFW };
static const char *MODE[] = {"fetch_add", "cas", "cas_keep", "cas_prefetchw"};

static void *worker(void *arg) {
  Worker *w = arg; pin(w->cpu);
  atomic_fetch_add(&ready, 1);
  while (!atomic_load_explicit(&go, memory_order_acquire)) _mm_pause();
  w->t0 = now();
  long fails = 0;
  if (w->mode == M_FA) {
    if (w->log) for (long i = 0; i < w->iters; i++) w->vals[i] = (uint32_t)atomic_fetch_add_explicit(&counter, 1, memory_order_relaxed);
    else for (long i = 0; i < w->iters; i++) atomic_fetch_add_explicit(&counter, 1, memory_order_relaxed);
  } else if (w->mode == M_CAS_KEEP) {
    // Never loads first: each attempt expects one more than the last value seen.
    uint64_t v = 0;
    for (long i = 0; i < w->iters; i++) {
      while (!atomic_compare_exchange_weak_explicit(&counter, &v, v + 1, memory_order_relaxed, memory_order_relaxed)) fails++;
      if (w->log) w->vals[i] = (uint32_t)v;
      v++;
    }
  } else {
    for (long i = 0; i < w->iters; i++) {
      if (w->mode == M_CAS_PFW) __asm__ volatile("prefetchw %0" : : "m"(counter));   // ask for the line to write it, before the load
      uint64_t v = atomic_load_explicit(&counter, memory_order_relaxed);
      while (!atomic_compare_exchange_weak_explicit(&counter, &v, v + 1, memory_order_relaxed, memory_order_relaxed)) fails++;
      if (w->log) w->vals[i] = (uint32_t)v;
    }
  }
  w->t1 = now();
  w->fails = fails;
  return NULL;
}

typedef struct { double ns_per_inc, fail_per_inc, mean_run, ns_per_transfer; long hist[9]; } Trial;

static Trial counter_trial(int nthreads, int mode, int log, long iters) {
  Worker w[2]; pthread_t t[2];
  int cpus[2] = {cpuA, cpuB};
  Trial tr = {0};
  atomic_store(&counter, 0); atomic_store(&go, 0); atomic_store(&ready, 0);
  for (int i = 0; i < nthreads; i++) {
    w[i] = (Worker){cpus[i], iters, mode, log, log ? malloc(sizeof(uint32_t) * iters) : NULL, 0, 0, 0};
    if (log) memset(w[i].vals, 0, sizeof(uint32_t) * iters);   // fault pages in first
    pthread_create(&t[i], NULL, worker, &w[i]);
  }
  while (atomic_load(&ready) < nthreads) _mm_pause();
  atomic_store_explicit(&go, 1, memory_order_release);
  for (int i = 0; i < nthreads; i++) pthread_join(t[i], NULL);
  double t0 = w[0].t0, t1 = w[0].t1;
  for (int i = 1; i < nthreads; i++) { if (w[i].t0 < t0) t0 = w[i].t0; if (w[i].t1 > t1) t1 = w[i].t1; }
  long total = iters * nthreads;
  if (atomic_load(&counter) != (uint64_t)total) { fprintf(stderr, "counter mismatch\n"); exit(1); }
  long fails = 0; for (int i = 0; i < nthreads; i++) fails += w[i].fails;
  tr.ns_per_inc = (t1 - t0) / total;
  tr.fail_per_inc = (double)fails / total;
  if (log && nthreads == 2) {
    // owner[v] = thread whose increment produced value v.
    uint8_t *owner = calloc(total, 1);
    for (int i = 0; i < nthreads; i++) for (long k = 0; k < iters; k++) owner[w[i].vals[k]] = (uint8_t)(i + 1);
    for (long v = 0; v < total; v++) if (!owner[v]) { fprintf(stderr, "missing value\n"); exit(1); }
    long transfers = 0, runs = 1, run = 1;
    for (long v = 1; v < total; v++) {
      if (owner[v] != owner[v - 1]) { transfers++; runs++; tr.hist[run < 9 ? run - 1 : 8]++; run = 1; }
      else run++;
    }
    tr.hist[run < 9 ? run - 1 : 8]++;
    tr.mean_run = (double)total / runs;
    tr.ns_per_transfer = transfers ? (t1 - t0) / transfers : 0;
    free(owner);
  }
  for (int i = 0; i < nthreads; i++) free(w[i].vals);
  return tr;
}

static void pct(const char *name, double *v, int n) {
  qsort(v, n, sizeof *v, cmpd);
  printf(",\"%s\":{\"p10\":%.3f,\"p50\":%.3f,\"p90\":%.3f}", name, v[n / 10], v[n / 2], v[n * 9 / 10]);
}

static void run_counter(int nthreads, int mode, int log, long iters, int trials) {
  double *a = malloc(sizeof(double) * trials), *b = malloc(sizeof(double) * trials),
         *c = malloc(sizeof(double) * trials), *d = malloc(sizeof(double) * trials);
  long hist[9] = {0};
  for (int k = -5; k < trials; k++) {           // 5 warm-up trials
    Trial tr = counter_trial(nthreads, mode, log, iters);
    if (k < 0) continue;
    a[k] = tr.ns_per_inc; b[k] = tr.fail_per_inc; c[k] = tr.mean_run; d[k] = tr.ns_per_transfer;
    for (int i = 0; i < 9; i++) hist[i] += tr.hist[i];
  }
  printf("{\"exp\":\"counter\",\"mode\":\"%s\",\"threads\":%d,\"log\":%d,\"iters\":%ld,\"trials\":%d",
         MODE[mode], nthreads, log, iters, trials);
  pct("ns_per_inc", a, trials);
  if (mode != M_FA) pct("cas_fail_per_inc", b, trials);
  if (log && nthreads == 2) {
    pct("mean_run", c, trials);
    pct("ns_per_transfer", d, trials);
    printf(",\"run_hist_1_to_9plus\":[");
    for (int i = 0; i < 9; i++) printf("%s%ld", i ? "," : "", hist[i]);
    printf("]");
  }
  printf("}\n"); fflush(stdout);
  free(a); free(b); free(c); free(d);
}

/* ---------------- pingpong ---------------- */
static _Alignas(64) _Atomic long word;
static long pp_rounds;
static void *pp_side(void *arg) {
  long me = (long)arg; pin(me ? cpuB : cpuA);
  for (long i = 0; i < 2 * pp_rounds + 2000; i += 2) {
    long want = i + me;
    while (atomic_load_explicit(&word, memory_order_acquire) != want) ;
    atomic_store_explicit(&word, want + 1, memory_order_release);
  }
  return NULL;
}

int main(int argc, char **argv) {
  if (argc < 5) { fprintf(stderr, "usage: %s state|counter|pingpong cpuA cpuB n\n", argv[0]); return 2; }
  cpuA = atoi(argv[2]); cpuB = atoi(argv[3]);
  long n = atol(argv[4]);
  if (!strcmp(argv[1], "state")) run_state((int)n);
  else if (!strcmp(argv[1], "counter")) {
    int trials = 200;
    run_counter(1, M_FA, 0, n, trials);
    run_counter(2, M_FA, 0, n, trials);
    run_counter(2, M_FA, 1, n, trials);
    run_counter(1, M_CAS, 0, n, trials);
    run_counter(2, M_CAS, 0, n, trials);
    run_counter(2, M_CAS, 1, n, trials);
    run_counter(2, M_CAS_KEEP, 1, n, trials);
    run_counter(2, M_CAS_PFW, 1, n, trials);
  } else if (!strcmp(argv[1], "pingpong")) {
    int trials = 200; double *v = malloc(sizeof(double) * trials);
    pp_rounds = n;
    for (int k = -5; k < trials; k++) {
      atomic_store(&word, 0);
      pthread_t a, b; double t0 = now();
      pthread_create(&a, NULL, pp_side, (void *)0); pthread_create(&b, NULL, pp_side, (void *)1);
      pthread_join(a, NULL); pthread_join(b, NULL);
      double t1 = now();
      if (k >= 0) v[k] = (t1 - t0) / (2.0 * n + 2000);
    }
    printf("{\"exp\":\"pingpong\",\"cpus\":[%d,%d],\"rounds\":%ld,\"trials\":%d", cpuA, cpuB, n, trials);
    pct("ns_per_handoff", v, trials);
    printf("}\n");
  } else { fprintf(stderr, "unknown experiment\n"); return 2; }
  return 0;
}
