// Nanoseconds for one switch: yield() in the library, and sched_yield()
// between two kernel threads on one CPU. Runs on the CPU given as argument.
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <time.h>
#include "uthread.c"

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static void spin(void *arg) { (void)arg; for (;;) yield(); }

static volatile int stop, others;
static void *kernel_spin(void *arg) {
  while (!stop) { sched_yield(); others++; }
  return arg;
}

int main(int argc, char **argv) {
  cpu_set_t cpu;
  CPU_ZERO(&cpu);
  CPU_SET(argc > 1 ? atoi(argv[1]) : 2, &cpu);
  sched_setaffinity(0, sizeof cpu, &cpu);
  spawn(spin, NULL);
  for (int run = 0; run < 7; run++) {
    enum { USER = 20000000, KERNEL = 1000000 };
    double t = now();
    for (int i = 0; i < USER; i++) yield();
    double user = (now() - t) / (2.0 * USER);

    t = now();
    for (int i = 0; i < KERNEL; i++) sched_yield();
    double alone = (now() - t) / KERNEL;

    pthread_t other;
    stop = others = 0;
    pthread_create(&other, NULL, kernel_spin, NULL);
    while (!others) sched_yield();
    others = 0;
    t = now();
    for (int i = 0; i < KERNEL; i++) sched_yield();
    double kernel = (now() - t) / (KERNEL + others);
    double share = (double)others / KERNEL;
    stop = 1;
    pthread_join(other, NULL);

    printf("{\"library_yield_ns\":%.2f,\"sched_yield_alone_ns\":%.1f,\"sched_yield_switch_ns\":%.1f,\"other_turns_per_turn\":%.3f}\n", user, alone, kernel, share);
  }
}
