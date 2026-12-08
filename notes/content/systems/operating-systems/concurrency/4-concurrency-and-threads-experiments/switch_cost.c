// Context-switch cost by pipe ping-pong (the method of lmbench's lat_ctx).
// Two tasks pass one byte back and forth over two pipes. Each round trip is
// two write() calls, two read() calls and, when both tasks share a CPU, two
// context switches. Prints one JSON line per run.
//
//   switch_cost syscall <cpu> <iters> <runs>
//   switch_cost pipe thread|process <cpuA> <cpuB> <iters> <runs>
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) { perror("sched_setaffinity"); exit(1); }
}

static int ab[2], ba[2];
static long iters;
static int cpu_b;

static void echo_loop(void) {
  char c;
  for (long i = 0; i < iters; i++) {
    if (read(ab[0], &c, 1) != 1) exit(2);
    if (write(ba[1], &c, 1) != 1) exit(2);
  }
}

static void *echo_thread(void *arg) {
  (void)arg;
  pin(cpu_b);
  echo_loop();
  return NULL;
}

int main(int argc, char **argv) {
  if (argc >= 5 && !strcmp(argv[1], "syscall")) {
    int cpu = atoi(argv[2]);
    long n = atol(argv[3]);
    int runs = atoi(argv[4]);
    pin(cpu);
    for (int r = 0; r < runs; r++) {
      double t0 = now_ns();
      for (long i = 0; i < n; i++) syscall(SYS_getppid);
      double dt = now_ns() - t0;
      printf("{\"test\":\"syscall\",\"cpu\":%d,\"run\":%d,\"iters\":%ld,\"ns_per_op\":%.2f}\n", cpu, r, n, dt / n);
    }
    return 0;
  }
  if (argc < 7 || strcmp(argv[1], "pipe")) {
    fprintf(stderr, "usage: see header\n");
    return 1;
  }
  int process = !strcmp(argv[2], "process");
  int cpu_a = atoi(argv[3]);
  cpu_b = atoi(argv[4]);
  iters = atol(argv[5]);
  int runs = atoi(argv[6]);
  for (int r = 0; r < runs; r++) {
    if (pipe(ab) || pipe(ba)) { perror("pipe"); return 1; }
    pin(cpu_a);
    pthread_t th;
    pid_t child = -1;
    if (process) {
      child = fork();
      if (child == 0) { pin(cpu_b); echo_loop(); _exit(0); }
    } else {
      pthread_create(&th, NULL, echo_thread, NULL);
    }
    char c = 'x';
    // Warm up: 1000 round trips, then time the rest.
    long warm = 1000;
    for (long i = 0; i < warm; i++) {
      if (write(ab[1], &c, 1) != 1 || read(ba[0], &c, 1) != 1) return 2;
    }
    double t0 = now_ns();
    for (long i = warm; i < iters; i++) {
      if (write(ab[1], &c, 1) != 1 || read(ba[0], &c, 1) != 1) return 2;
    }
    double dt = now_ns() - t0;
    if (process) waitpid(child, NULL, 0); else pthread_join(th, NULL);
    close(ab[0]); close(ab[1]); close(ba[0]); close(ba[1]);
    long n = iters - warm;
    printf("{\"test\":\"pipe\",\"kind\":\"%s\",\"cpu_a\":%d,\"cpu_b\":%d,\"run\":%d,\"round_trips\":%ld,\"ns_per_round_trip\":%.1f}\n",
           process ? "process" : "thread", cpu_a, cpu_b, r, n, dt / n);
  }
  return 0;
}
