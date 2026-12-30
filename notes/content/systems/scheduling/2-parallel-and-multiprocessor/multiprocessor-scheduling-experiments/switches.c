// switches.c: when do two CPUs switch between threads that never sleep?
// Two spinning threads on each of two CPUs read the clock all the time. A
// thread that finds a gap of more than 1 ms has just got its CPU back. Threads
// 0 and 1 stand for program A, 2 and 3 for program B, one on each CPU, as in
// bsp.c. Prints program, CPU and time in microseconds, for switches.py.
// usage: switches <cpuA> <cpuB> <seconds>
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

#define MAX 100000
static double end;
typedef struct { int cpu, n; double at[MAX]; } log_t;

static double now(void) {
  struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec * 1e6 + ts.tv_nsec / 1e3;
}

static void *spin(void *arg) {
  log_t *l = arg;
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(l->cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("affinity"); exit(1); }
  double last = now();
  while (last < end) {
    double t = now();
    if (t - last > 1000 && l->n < MAX) l->at[l->n++] = t;
    last = t;
  }
  return 0;
}

int main(int argc, char **argv) {
  if (argc != 4) { fprintf(stderr, "usage: switches cpuA cpuB seconds\n"); return 2; }
  static log_t logs[4];
  pthread_t th[4];
  end = now() + atof(argv[3]) * 1e6;
  for (int i = 0; i < 4; i++) {
    logs[i].cpu = atoi(argv[1 + i % 2]);
    pthread_create(&th[i], 0, spin, &logs[i]);
  }
  for (int i = 0; i < 4; i++) {
    pthread_join(th[i], 0);
    for (int k = 0; k < logs[i].n; k++) printf("%c %d %.1f\n", i < 2 ? 'A' : 'B', logs[i].cpu, logs[i].at[k]);
  }
}
