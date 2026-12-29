// Peterson's lock in C11. gcc -O2 -pthread peterson.c && ./a.out
#include <pthread.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>

atomic_int flag[2], turn;

void enter(int me) {
  int other = 1 - me;
  atomic_store(&flag[me], 1);
  atomic_store(&turn, other);
  while (atomic_load(&flag[other]) &&
         atomic_load(&turn) == other) { }
}

void leave(int me) {
  atomic_store_explicit(&flag[me], 0,
                        memory_order_release);
}

enum { TIMES = 1000000 };
static long counter; // plain on purpose: only the lock protects it

static void *work(void *me) {
  for (int i = 0; i < TIMES; i++) {
    enter((int)(intptr_t)me);
    counter++;
    leave((int)(intptr_t)me);
  }
  return NULL;
}

int main(void) {
  pthread_t t[2];
  for (intptr_t i = 0; i < 2; i++) pthread_create(&t[i], NULL, work, (void *)i);
  for (int i = 0; i < 2; i++) pthread_join(t[i], NULL);
  printf("%ld of %d\n", counter, 2 * TIMES);
  return counter != 2 * TIMES;
}
