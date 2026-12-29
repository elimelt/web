// fork copies a locked mutex, but not the thread that would unlock it.
//   gcc -pthread -o locked locked.c && ./locked
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

static void *holder(void *unused) {
  pthread_mutex_lock(&lock);
  sleep(1);
  pthread_mutex_unlock(&lock);
  return unused;
}

static void try(const char *who) {
  struct timespec from, to, limit;
  clock_gettime(CLOCK_REALTIME, &from);
  limit = from;
  limit.tv_sec += 5;
  int r = pthread_mutex_timedlock(&lock, &limit);
  clock_gettime(CLOCK_REALTIME, &to);
  double s = (to.tv_sec - from.tv_sec) + (to.tv_nsec - from.tv_nsec) / 1e9;
  printf("%s: %s after %.1f s\n", who, r ? "gave up" : "got the lock", s);
}

int main(void) {
  pthread_t t;
  pthread_create(&t, NULL, holder, NULL);
  usleep(100000);  // the other thread has the lock now
  if (fork() == 0) {
    try("child");
    return 0;
  }
  try("parent");
  wait(NULL);
}
