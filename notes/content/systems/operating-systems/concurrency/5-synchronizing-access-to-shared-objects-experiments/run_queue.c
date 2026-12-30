// Runs QUEUE (queue.c, or a corrected copy) until a take returns an item that another take already had.
// or until no take happens for a whole second (everyone is asleep).
// run_queue PRODUCERS CONSUMERS SECONDS   prints: takes, and how it ended: fine, wrong or stuck
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifndef MAX
#define MAX 10
#endif
#include QUEUE

#define ITEMS (1 << 26)
static atomic_uchar *had;          // had[i]: item i has been taken
static atomic_int made, wrong;
static atomic_long takes;

static void *producer(void *x) {
  for (int i; (i = atomic_fetch_add(&made, 1) + 1) < ITEMS;) put(i);
  return x;
}
static void *consumer(void *x) {
  for (;;) {
    int i = take();
    if (atomic_load_explicit(&wrong, memory_order_relaxed)) return x;
    long n = atomic_fetch_add(&takes, 1) + 1;
    // Item 0 was never put: an unused slot. A second take of any other item is wrong too.
    if (i == 0 || atomic_exchange(&had[i], 1)) {
      if (!atomic_exchange(&wrong, 1)) { printf("%ld wrong\n", n); fflush(stdout); _Exit(0); }
      return x;
    }
  }
}
int main(int c, char **v) {
  (void)c;
  int p = atoi(v[1]), q = atoi(v[2]);
  double s = atof(v[3]);
  had = calloc(ITEMS, 1);
  pthread_t t;
  for (int i = 0; i < p; i++) pthread_create(&t, 0, producer, 0);
  for (int i = 0; i < q; i++) pthread_create(&t, 0, consumer, 0);
  long before = -1, n = 0;
  int quiet = 0;
  for (double t = 0; t < s && quiet < 10; t += 0.1) {
    nanosleep(&(struct timespec){0, 100000000}, 0);
    n = atomic_load(&takes);
    quiet = n == before ? quiet + 1 : 0;
    before = n;
  }
  if (!atomic_load(&wrong)) printf("%ld %s\n", n, quiet == 10 ? "stuck" : "fine");
  fflush(stdout);
  _Exit(0);
}
