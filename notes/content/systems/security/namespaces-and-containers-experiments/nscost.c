// Time of unshare(2) for each namespace type, measured in a fresh child so
// every call creates a new namespace. Prints one JSON line per configuration
// with every sample in microseconds.
//   nscost N
#define _GNU_SOURCE
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#ifndef CLONE_NEWTIME
#define CLONE_NEWTIME 0x00000080
#endif
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e6 + t.tv_nsec / 1e3; }
int main(int argc, char **argv) {
  int n = argc > 1 ? atoi(argv[1]) : 200;
  struct { const char *name; int flags; } cfg[] = {
    {"none", 0}, {"user", CLONE_NEWUSER}, {"uts", CLONE_NEWUTS}, {"ipc", CLONE_NEWIPC}, {"mnt", CLONE_NEWNS},
    {"pid", CLONE_NEWPID}, {"net", CLONE_NEWNET}, {"cgroup", CLONE_NEWCGROUP}, {"time", CLONE_NEWTIME},
    {"container", CLONE_NEWUSER | CLONE_NEWNS | CLONE_NEWPID | CLONE_NEWNET | CLONE_NEWUTS | CLONE_NEWIPC | CLONE_NEWCGROUP}};
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(1, &s); sched_setaffinity(0, sizeof s, &s);
  for (unsigned c = 0; c < sizeof cfg / sizeof cfg[0]; c++) {
    printf("{\"ns\":\"%s\",\"us\":[", cfg[c].name);
    for (int i = 0; i < n; i++) {
      int p[2]; if (pipe(p)) return 1;
      pid_t k = fork();
      if (k == 0) { close(p[0]); double t0 = now(); int r = cfg[c].flags ? unshare(cfg[c].flags) : 0; double t1 = now();
        double d = r ? -1 : t1 - t0; if (write(p[1], &d, sizeof d) < 0) {} _exit(0); }
      close(p[1]); double d; if (read(p[0], &d, sizeof d) < 0) {} close(p[0]); waitpid(k, NULL, 0);
      printf("%s%.2f", i ? "," : "", d);
    }
    printf("]}\n"); fflush(stdout);
  }
  return 0;
}
