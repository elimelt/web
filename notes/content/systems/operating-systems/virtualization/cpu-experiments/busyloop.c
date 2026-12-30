// busyloop SECONDS: one thread per processor that does nothing at the lowest priority (SCHED_IDLE), so that no processor halts.
// gcc -O1 -pthread -o busyloop busyloop.c
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdlib.h>
#include <unistd.h>
static void *spin(void *cpu) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET((long)cpu, &s);
  sched_setaffinity(0, sizeof s, &s);
  struct sched_param p = {0};
  if (sched_setscheduler(0, SCHED_IDLE, &p)) exit(1);
  for (;;) __asm__ volatile("pause");
}
int main(int c, char **v) {
  pthread_t t;
  for (long i = 0; i < sysconf(_SC_NPROCESSORS_ONLN); i++) pthread_create(&t, 0, spin, (void *)i);
  sleep(atoi(v[1]));
}
