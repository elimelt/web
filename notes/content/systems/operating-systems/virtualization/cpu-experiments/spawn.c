// spawn N PROGRAM...: starts each program N times in turn with vfork and exec, waits for it, and prints the mean time per start in microseconds.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
int main(int c, char **v) {
  int n = atoi(v[1]);
  for (int run = 0; run < 7; run++) for (int i = 2; i < c; i++) {
    struct timespec a, b; clock_gettime(CLOCK_MONOTONIC, &a);
    for (int k = 0; k < n; k++) { pid_t p = vfork(); if (!p) { execl(v[i], v[i], (char *)0); _exit(127); } int st; waitpid(p, &st, 0); }
    clock_gettime(CLOCK_MONOTONIC, &b); printf("{\"run\":%d,\"program\":\"%s\",\"us\":%.1f}\n", run, v[i], ((b.tv_sec - a.tv_sec) * 1e6 + (b.tv_nsec - a.tv_nsec) / 1e3) / n);
  }
}
