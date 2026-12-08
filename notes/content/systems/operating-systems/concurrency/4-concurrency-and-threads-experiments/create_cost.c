// Cost of creating and reaping an execution context that does nothing:
// pthread_create + pthread_join, and fork + waitpid. Prints one JSON line per run.
//
//   create_cost thread|fork <iters> <runs>
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static void *nothing(void *arg) { return arg; }

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: create_cost thread|fork <iters> <runs>\n"); return 1; }
  int fork_mode = !strcmp(argv[1], "fork");
  long n = atol(argv[2]);
  int runs = atoi(argv[3]);
  for (int r = 0; r < runs; r++) {
    double t0 = now_ns();
    for (long i = 0; i < n; i++) {
      if (fork_mode) {
        pid_t p = fork();
        if (p == 0) _exit(0);
        waitpid(p, NULL, 0);
      } else {
        pthread_t t;
        if (pthread_create(&t, NULL, nothing, NULL)) { perror("pthread_create"); return 1; }
        pthread_join(t, NULL);
      }
    }
    double dt = now_ns() - t0;
    printf("{\"test\":\"create\",\"kind\":\"%s\",\"run\":%d,\"iters\":%ld,\"us_per_op\":%.3f}\n",
           fork_mode ? "fork" : "thread", r, n, dt / n / 1e3);
  }
  return 0;
}
