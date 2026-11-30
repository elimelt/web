// A small fork-join runtime with two schedulers, for comparing work stealing
// against one shared locked queue on the same workloads.
//
//   ws      : one Chase-Lev deque per worker (C11 version of Le, Pop, Cohen and
//             Zappa Nardelli, PPoPP 2013). The owner pushes and pops at the
//             bottom; an idle worker steals from the top of a random victim.
//   central : one array-backed LIFO stack shared by every worker, guarded by a
//             pthread mutex. Every spawn and every pop takes the lock.
//
// Both use the same join (rayon-style "help while waiting"): join(a, b) makes
// b stealable, runs a inline, then runs b inline if nobody took it, and
// otherwise runs other tasks until b is done.
//
// Build: gcc -O2 -pthread -o ws ws.c
// Run:   ./ws <ws|central|seq> <fib|skew> <workers> <n> <cutoff>
// Output: one JSON line with wall time, result, spawns, steals and attempts.

#define _GNU_SOURCE
#include <pthread.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <immintrin.h>

#define MAXW 8
#define CAP (1 << 16) /* deque capacity; depth of nesting never comes close */

typedef struct Task Task;
struct Task {
  void (*fn)(Task *);
  int64_t arg, arg2, cutoff;
  int64_t result;
  atomic_int done;
};

/* ---------- Chase-Lev deque, fixed capacity (no resize) ---------- */
typedef struct {
  _Alignas(64) atomic_long top;
  _Alignas(64) atomic_long bottom;
  _Alignas(64) _Atomic(Task *) buf[CAP];
} Deque;

static void dq_push(Deque *q, Task *x) {
  long b = atomic_load_explicit(&q->bottom, memory_order_relaxed);
  long t = atomic_load_explicit(&q->top, memory_order_acquire);
  if (b - t >= CAP) { fprintf(stderr, "deque full\n"); abort(); }
  atomic_store_explicit(&q->buf[b & (CAP - 1)], x, memory_order_relaxed);
  atomic_thread_fence(memory_order_release);
  atomic_store_explicit(&q->bottom, b + 1, memory_order_relaxed);
}

static Task *dq_take(Deque *q) { /* owner, bottom */
  long b = atomic_load_explicit(&q->bottom, memory_order_relaxed) - 1;
  atomic_store_explicit(&q->bottom, b, memory_order_relaxed);
  atomic_thread_fence(memory_order_seq_cst); /* the store-load fence */
  long t = atomic_load_explicit(&q->top, memory_order_relaxed);
  Task *x = NULL;
  if (t <= b) {
    x = atomic_load_explicit(&q->buf[b & (CAP - 1)], memory_order_relaxed);
    if (t == b) { /* last element: race the thieves for it */
      if (!atomic_compare_exchange_strong_explicit(&q->top, &t, t + 1, memory_order_seq_cst, memory_order_relaxed))
        x = NULL;
      atomic_store_explicit(&q->bottom, b + 1, memory_order_relaxed);
    }
  } else {
    atomic_store_explicit(&q->bottom, b + 1, memory_order_relaxed);
  }
  return x;
}

static Task *dq_steal(Deque *q) { /* thief, top; every steal is a CAS */
  long t = atomic_load_explicit(&q->top, memory_order_acquire);
  atomic_thread_fence(memory_order_seq_cst);
  long b = atomic_load_explicit(&q->bottom, memory_order_acquire);
  if (t < b) {
    Task *x = atomic_load_explicit(&q->buf[t & (CAP - 1)], memory_order_relaxed);
    if (!atomic_compare_exchange_strong_explicit(&q->top, &t, t + 1, memory_order_seq_cst, memory_order_relaxed))
      return NULL; /* lost the race */
    return x;
  }
  return NULL;
}

/* ---------- central locked stack ---------- */
static pthread_mutex_t cq_lock = PTHREAD_MUTEX_INITIALIZER;
static Task **cq_buf;
static long cq_len;

/* ---------- workers ---------- */
typedef struct {
  _Alignas(64) int id;
  uint64_t rng;
  long spawns, steals, attempts;
} Worker;

static int mode_central; /* 0 = ws, 1 = central */
static int nworkers;
static Deque *deques;
static Worker workers[MAXW];
static atomic_int finished;
static atomic_int ready; /* workers that have started; timing starts when all are in */
static __thread Worker *self;

static inline uint64_t xorshift(uint64_t *s) { uint64_t x = *s; x ^= x << 13; x ^= x >> 7; x ^= x << 17; return *s = x; }

/* Try once to get some other task to run; returns NULL if none. */
static Task *find_work(void) {
  if (mode_central) {
    Task *x = NULL;
    pthread_mutex_lock(&cq_lock);
    if (cq_len > 0) x = cq_buf[--cq_len];
    pthread_mutex_unlock(&cq_lock);
    self->attempts++;
    if (x) self->steals++;
    return x;
  }
  if (nworkers == 1) return NULL;
  int v = (int)(xorshift(&self->rng) % (uint64_t)(nworkers - 1));
  if (v >= self->id) v++;
  self->attempts++;
  Task *x = dq_steal(&deques[v]);
  if (x) self->steals++;
  return x;
}

static inline void run(Task *t) { t->fn(t); atomic_store_explicit(&t->done, 1, memory_order_release); }

/* join: make b available to others, run a here, then finish b. */
static void join(Task *a, Task *b) {
  self->spawns++;
  if (mode_central) {
    pthread_mutex_lock(&cq_lock);
    cq_buf[cq_len++] = b;
    pthread_mutex_unlock(&cq_lock);
  } else {
    dq_push(&deques[self->id], b);
  }
  a->fn(a);
  if (mode_central) {
    int mine = 0;
    pthread_mutex_lock(&cq_lock);
    if (cq_len > 0 && cq_buf[cq_len - 1] == b) { cq_len--; mine = 1; }
    pthread_mutex_unlock(&cq_lock);
    if (mine) { b->fn(b); return; }
  } else {
    Task *x = dq_take(&deques[self->id]);
    if (x == b) { b->fn(b); return; }
    if (x) { fprintf(stderr, "deque discipline broken\n"); abort(); }
  }
  /* b was taken by another worker: help until it finishes. */
  while (!atomic_load_explicit(&b->done, memory_order_acquire)) {
    Task *y = find_work();
    if (y) run(y); else _mm_pause();
  }
}

/* ---------- workloads ---------- */
static int64_t fib_seq(int64_t n) { return n < 2 ? n : fib_seq(n - 1) + fib_seq(n - 2); }

static void fib_task(Task *t) {
  int64_t n = t->arg;
  if (n < t->cutoff || n < 2) { t->result = fib_seq(n); return; }
  Task a = {fib_task, n - 2, 0, t->cutoff, 0, 0}; /* run inline */
  Task b = {fib_task, n - 1, 0, t->cutoff, 0, 0}; /* stealable: the larger subtree */
  join(&a, &b);
  t->result = a.result + b.result;
}

/* skew: sum of a cheap hash over [lo, hi), split at 10% so the tree is lopsided. */
static int64_t skew_seq(int64_t lo, int64_t hi) {
  uint64_t s = 0;
  for (int64_t i = lo; i < hi; i++) { uint64_t x = (uint64_t)i * 0x9E3779B97F4A7C15ull; x ^= x >> 29; s += x & 0xff; }
  return (int64_t)s;
}
static void skew_task(Task *t) {
  int64_t lo = t->arg, hi = t->arg2;
  if (hi - lo <= t->cutoff) { t->result = skew_seq(lo, hi); return; }
  int64_t mid = lo + (hi - lo) / 10; if (mid == lo) mid = lo + 1;
  Task a = {skew_task, lo, mid, t->cutoff, 0, 0};
  Task b = {skew_task, mid, hi, t->cutoff, 0, 0};
  join(&a, &b);
  t->result = a.result + b.result;
}

static void *worker_main(void *p) {
  self = (Worker *)p;
  atomic_fetch_add(&ready, 1);
  while (!atomic_load_explicit(&finished, memory_order_acquire)) {
    Task *y = find_work();
    if (y) run(y); else _mm_pause();
  }
  return NULL;
}

static void *root_main(void *p) {
  self = &workers[0];
  Task *root = (Task *)p;
  root->fn(root);
  return NULL;
}

static double now(void) { struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts); return ts.tv_sec + ts.tv_nsec * 1e-9; }

int main(int argc, char **argv) {
  if (argc != 6) { fprintf(stderr, "usage: %s <ws|central|seq> <fib|skew> <workers> <n> <cutoff>\n", argv[0]); return 2; }
  const char *mode = argv[1], *wl = argv[2];
  nworkers = atoi(argv[3]);
  int64_t n = atoll(argv[4]), cutoff = atoll(argv[5]);
  if (nworkers < 1 || nworkers > MAXW) return 2;
  int is_fib = strcmp(wl, "fib") == 0;
  double t0, t1; int64_t result;
  if (strcmp(mode, "seq") == 0) {
    t0 = now(); result = is_fib ? fib_seq(n) : skew_seq(0, n); t1 = now();
    printf("{\"mode\":\"seq\",\"workload\":\"%s\",\"workers\":1,\"n\":%ld,\"cutoff\":0,\"seconds\":%.6f,\"result\":%ld}\n", wl, (long)n, t1 - t0, (long)result);
    return 0;
  }
  mode_central = strcmp(mode, "central") == 0;
  deques = aligned_alloc(64, sizeof(Deque) * MAXW); memset(deques, 0, sizeof(Deque) * MAXW);
  cq_buf = malloc(sizeof(Task *) * CAP * 4);
  for (int i = 0; i < nworkers; i++) { workers[i].id = i; workers[i].rng = 0x9E3779B97F4A7C15ull * (i + 1); }
  pthread_attr_t at; pthread_attr_init(&at); pthread_attr_setstacksize(&at, 256u << 20);
  pthread_t th[MAXW];
  for (int i = 1; i < nworkers; i++) pthread_create(&th[i], &at, worker_main, &workers[i]);
  while (atomic_load(&ready) < nworkers - 1) _mm_pause();
  /* Worker 0 runs the root on its own thread, so that it gets the same large
     stack as the others (a worker that waits on a stolen task runs other
     tasks on top of its stack, so nesting can grow deep). */
  Task root = is_fib ? (Task){fib_task, n, 0, cutoff, 0, 0} : (Task){skew_task, 0, n, cutoff, 0, 0};
  t0 = now();
  pthread_create(&th[0], &at, root_main, &root);
  pthread_join(th[0], NULL);
  t1 = now();
  atomic_store(&finished, 1);
  for (int i = 1; i < nworkers; i++) pthread_join(th[i], NULL);
  long sp = 0, st = 0, at_ = 0;
  for (int i = 0; i < nworkers; i++) { sp += workers[i].spawns; st += workers[i].steals; at_ += workers[i].attempts; }
  printf("{\"mode\":\"%s\",\"workload\":\"%s\",\"workers\":%d,\"n\":%ld,\"cutoff\":%ld,\"seconds\":%.6f,\"result\":%ld,\"spawns\":%ld,\"steals\":%ld,\"attempts\":%ld}\n",
         mode, wl, nworkers, (long)n, (long)cutoff, t1 - t0, (long)root.result, sp, st, at_);
  return 0;
}
