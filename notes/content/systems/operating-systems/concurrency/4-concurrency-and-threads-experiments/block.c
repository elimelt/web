// One thread reads a pipe that stays empty for 200 ms. How long does the
// other one stop? "block": a plain read. "yield": read_or_yield.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include "uthread.c"

// For a descriptor opened with O_NONBLOCK.
ssize_t read_or_yield(int fd, void *to, size_t n) {
  for (;;) {
    ssize_t got = read(fd, to, n);
    if (got >= 0 || errno != EAGAIN) return got;
    yield();
  }
}

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static double longest;

static void beat(void *arg) {
  (void)arg;
  for (double last = now();;) {
    yield();
    double t = now();
    if (t - last > longest) longest = t - last;
    last = t;
  }
}

int main(int argc, char **argv) {
  int polite = argc > 1 && !strcmp(argv[1], "yield"), ends[2];
  if (pipe2(ends, polite ? O_NONBLOCK : 0)) return 1;
  if (fork() == 0) {
    usleep(200000);
    _exit(write(ends[1], "x", 1) != 1);
  }
  spawn(beat, NULL);
  yield();
  char c;
  ssize_t got = polite ? read_or_yield(ends[0], &c, 1) : read(ends[0], &c, 1);
  yield();
  printf("read %zd byte, the other thread's longest pause was %.2f ms\n", got, longest);
}
