// The Chase-Lev deque in the C11 form of Le, Pop, Cohen and Zappa Nardelli
// (PPoPP 2013), as in ws.c, without growing the array. The program below hands
// out numbered tasks through it and counts how often each one was handed out.
//
//   gcc -O2 -pthread -o deque deque.c && ./deque 20000000
//   gcc -O2 -pthread -DNO_FENCE -o deque-nofence deque.c
//
// NO_FENCE takes the fence out of take() and nothing else. The compiler keeps
// the store before the load there (see the assembly), so what is left to
// reorder them is the processor. Results: deque-results.txt.

#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>

#define SIZE 1024
#define relaxed memory_order_relaxed
#define acquire memory_order_acquire
#define release memory_order_release
#define seq_cst memory_order_seq_cst
#define load atomic_load_explicit
#define store atomic_store_explicit
#define fence atomic_thread_fence
#define cas(p, old, new) \
  atomic_compare_exchange_strong_explicit(p, old, new, seq_cst, relaxed)

typedef struct { atomic_int handed; } Task;

typedef struct {
  _Alignas(64) atomic_long top;
  _Alignas(64) atomic_long bottom;
  _Alignas(64) _Atomic(Task *) slot[SIZE];
} Deque;

void push(Deque *q, Task *x) {
  long b = load(&q->bottom, relaxed);
  long t = load(&q->top, acquire);
  if (b - t >= SIZE) abort();
  store(&q->slot[b % SIZE], x, relaxed);
  fence(release);
  store(&q->bottom, b + 1, relaxed);
}

// The owner, at the newest end.
Task *take(Deque *q) {
  long b = load(&q->bottom, relaxed) - 1;
  store(&q->bottom, b, relaxed);
#ifndef NO_FENCE
  fence(seq_cst);
#endif
  long t = load(&q->top, relaxed);
  Task *x = NULL;
  if (t <= b)
    x = load(&q->slot[b % SIZE], relaxed);
  if (t < b)
    return x;  // more than one left
  // The last one: a thief may be taking it.
  if (t == b && !cas(&q->top, &t, t + 1))
    x = NULL;
  store(&q->bottom, b + 1, relaxed);
  return x;
}

// A thief, at the oldest end.
Task *steal(Deque *q) {
  long t = load(&q->top, acquire);
  fence(seq_cst);
  long b = load(&q->bottom, acquire);
  if (t >= b)
    return NULL;
  Task *x = load(&q->slot[t % SIZE], relaxed);
  if (!cas(&q->top, &t, t + 1))
    return NULL;  // another worker took it
  return x;
}

static Deque q;
static atomic_int over;

static void *thief(void *taken) {
  while (!load(&over, acquire)) {
    Task *x = steal(&q);
    if (x) { atomic_fetch_add(&x->handed, 1); ++*(long *)taken; }
  }
  return NULL;
}

int main(int argc, char **argv) {
  long n = argc > 1 ? atol(argv[1]) : 1000000, own = 0, stolen[2] = {0};
  int thieves = argc > 2 ? atoi(argv[2]) : 2;
  Task *tasks = calloc(n, sizeof *tasks);
  pthread_t th[2];
  for (int i = 0; i < thieves; i++) pthread_create(&th[i], NULL, thief, &stolen[i]);
  // Two to four tasks at a time, so that the owner is often near the thieves.
  for (long i = 0; i < n;) {
    long k = 2 + i % 3;
    for (long j = 0; j < k && i < n; j++) push(&q, &tasks[i++]);
    for (Task *x; (x = take(&q));) { atomic_fetch_add(&x->handed, 1); own++; }
  }
  store(&over, 1, release);
  for (int i = 0; i < thieves; i++) pthread_join(th[i], NULL);
  long lost = 0, twice = 0;
  for (long i = 0; i < n; i++) { lost += tasks[i].handed == 0; twice += tasks[i].handed > 1; }
  printf("tasks %ld  by the owner %ld  stolen %ld  handed out twice %ld  never %ld\n", n, own, stolen[0] + stolen[1], twice, lost);
  return lost || twice;
}
