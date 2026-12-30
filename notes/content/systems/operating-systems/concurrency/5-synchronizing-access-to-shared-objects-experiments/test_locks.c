// gcc -O2 -pthread test_locks.c -o test_locks && ./test_locks
// Tests mutex.c and rwlock.c with real threads: no update lost, and never a writer beside anyone else.
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include "mutex.c"
#include "rwlock.c"

enum { EACH = 300000, RW_EACH = 60000 };
static atomic_int word;
static long counter;
static rwlock rw = {.m = PTHREAD_MUTEX_INITIALIZER, .readGo = PTHREAD_COND_INITIALIZER, .writeGo = PTHREAD_COND_INITIALIZER};
static atomic_int in_r, in_w, bad;

static void *count(void *x) {
  for (int i = 0; i < EACH; i++) { lock(&word); counter = counter + 1; unlock(&word); }
  return x;
}
static void *reader(void *x) {
  for (int i = 0; i < RW_EACH; i++) {
    startRead(&rw);
    atomic_fetch_add(&in_r, 1);
    if (in_w) bad = 1;
    atomic_fetch_sub(&in_r, 1);
    doneRead(&rw);
  }
  return x;
}
static void *writer(void *x) {
  for (int i = 0; i < RW_EACH; i++) {
    startWrite(&rw);
    if (atomic_fetch_add(&in_w, 1) > 0 || in_r) bad = 1;
    atomic_fetch_sub(&in_w, 1);
    doneWrite(&rw);
  }
  return x;
}
static void all(int n, void *(*f)(void *), int w) {
  pthread_t t[16];
  for (int i = 0; i < n; i++) pthread_create(t + i, 0, i < w ? writer : f, 0);
  for (int i = 0; i < n; i++) pthread_join(t[i], 0);
}
int main(void) {
  for (int n = 1; n <= 16; n *= 2) {
    counter = 0;
    all(n, count, 0);
    printf("mutex.c, %d threads: %ld of %ld\n", n, counter, (long)n * EACH);
    if (counter != (long)n * EACH || word) return 1;
  }
  startRead(&rw);
  startRead(&rw);  // would hang here if two readers couldn't be inside at once
  doneRead(&rw);
  doneRead(&rw);
  all(6, reader, 2);
  printf("rwlock.c, 4 readers and 2 writers: %s\n", bad ? "BROKEN" : "never a writer beside another thread");
  return bad;
}
