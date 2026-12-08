// crossings: the cost of entering the kernel and of moving bytes through a
// pipe, and the capacity of a Linux pipe.
//
//   gcc -O2 -Wall -o crossings crossings.c
//   flock /tmp/locks/bench.lock taskset -c 2 ./crossings 10 > crossings_1cpu.jsonl
//   flock /tmp/locks/bench.lock taskset -c 2,3 ./crossings 10 > crossings_2cpu.jsonl
// (one JSON line per measurement and repetition)
//
// null_syscall: syscall(SYS_getppid), which does almost no work in the kernel.
// pipe_rt_1B: one process writes 1 byte into pipe A, a child reads it and
//   writes 1 byte back through pipe B; time per round trip.
// capacity: bytes written into an empty pipe with O_NONBLOCK until EAGAIN,
//   and the size fcntl(F_GETPIPE_SZ) reports.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

int main(int argc, char **argv) {
  int reps = argc > 1 ? atoi(argv[1]) : 5;
  for (int r = 0; r < reps; r++) {
    const long N = 2000000;
    double t0 = now_ns();
    for (long i = 0; i < N; i++) syscall(SYS_getppid);
    double sys = (now_ns() - t0) / N;
    printf("{\"rep\": %d, \"what\": \"null_syscall\", \"ns\": %.1f}\n", r, sys);

    int a[2], b[2];
    if (pipe(a) || pipe(b)) return 1;
    const long M = 100000;
    pid_t pid = fork();
    char c = 'x';
    if (pid == 0) {
      for (long i = 0; i < M; i++) { if (read(a[0], &c, 1) != 1 || write(b[1], &c, 1) != 1) _exit(1); }
      _exit(0);
    }
    t0 = now_ns();
    for (long i = 0; i < M; i++) { if (write(a[1], &c, 1) != 1 || read(b[0], &c, 1) != 1) return 1; }
    double rt = (now_ns() - t0) / M;
    waitpid(pid, NULL, 0);
    printf("{\"rep\": %d, \"what\": \"pipe_rt_1B\", \"ns\": %.0f}\n", r, rt);
    close(a[0]); close(a[1]); close(b[0]); close(b[1]);

    int p[2];
    if (pipe2(p, O_NONBLOCK)) return 1;
    char buf[512] = {0};
    long total = 0;
    for (;;) {
      ssize_t w = write(p[1], buf, 1);
      if (w < 0) { if (errno == EAGAIN) break; return 1; }
      total += w;
    }
    printf("{\"rep\": %d, \"what\": \"capacity\", \"bytes_1B_writes\": %ld, \"f_getpipe_sz\": %d}\n", r, total, fcntl(p[1], F_GETPIPE_SZ));
    close(p[0]); close(p[1]);
    fflush(stdout);
  }
  return 0;
}
