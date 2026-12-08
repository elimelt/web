// Small threaded programs run under the kernel's scheduler tracepoints, to
// record each thread's life cycle (see trace.sh, which sets up the ftrace
// instance and converts the trace). The program enables tracing for itself
// and its threads only, and writes a marker before each step it takes.
//
//   traced <instance-dir> lifecycle
//   traced <instance-dir> pingpong <cpuA> <cpuB> <round-trips>
#define _GNU_SOURCE
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static int marker_fd = -1;

static void mark(const char *fmt, ...) {
  char buf[128];
  va_list ap;
  va_start(ap, fmt);
  int n = vsnprintf(buf, sizeof buf, fmt, ap);
  va_end(ap);
  if (write(marker_fd, buf, n) < 0) perror("trace_marker");
}

static void put(const char *dir, const char *file, const char *text) {
  char path[256];
  snprintf(path, sizeof path, "%s/%s", dir, file);
  int fd = open(path, O_WRONLY | O_TRUNC);
  if (fd < 0 || write(fd, text, strlen(text)) < 0) { perror(path); exit(1); }
  close(fd);
}

static double now_ms(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static void compute(double ms) {
  double end = now_ms() + ms;
  volatile unsigned long x = 0;
  while (now_ms() < end) x++;
}

static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  sched_setaffinity(0, sizeof s, &s);
}

/* lifecycle: main starts three workers on a process restricted to two CPUs.
 * Each worker computes, blocks reading its pipe until main writes it,
 * computes again and exits; main sleeps, wakes each worker, then joins them. */
#define NW 3
static int pipes[NW][2];

static void *worker(void *arg) {
  long i = (long)arg;
  char c;
  mark("W%ld: compute 6 ms", i + 1);
  compute(6);
  mark("W%ld: read() on its empty pipe", i + 1);
  if (read(pipes[i][0], &c, 1) != 1) exit(2);
  mark("W%ld: compute 2 ms", i + 1);
  compute(2);
  mark("W%ld: return (thread exits)", i + 1);
  return NULL;
}

static void lifecycle(void) {
  pthread_t t[NW];
  for (long i = 0; i < NW; i++) {
    if (pipe(pipes[i])) exit(1);
    mark("main: pthread_create W%ld", i + 1);
    pthread_create(&t[i], NULL, worker, (void *)i);
  }
  mark("main: sleep 20 ms (stands in for I/O)");
  struct timespec d = {0, 20 * 1000 * 1000};
  nanosleep(&d, NULL);
  for (int i = 0; i < NW; i++) {
    mark("main: write W%d's pipe", i + 1);
    if (write(pipes[i][1], "x", 1) != 1) exit(2);
  }
  for (int i = 0; i < NW; i++) {
    mark("main: pthread_join W%d", i + 1);
    pthread_join(t[i], NULL);
  }
  mark("main: all joined");
}

/* pingpong: two threads pass one byte back and forth over two pipes. */
static int ab[2], ba[2], cpu_b, rounds;

static void *echo(void *arg) {
  (void)arg;
  char c;
  pin(cpu_b);
  for (int i = 0; i < rounds; i++) {
    if (read(ab[0], &c, 1) != 1) exit(2);
    if (write(ba[1], &c, 1) != 1) exit(2);
  }
  return NULL;
}

static void pingpong(int cpu_a) {
  pthread_t t;
  char c = 'x';
  if (pipe(ab) || pipe(ba)) exit(1);
  pin(cpu_a);
  mark("main: pthread_create B");
  pthread_create(&t, NULL, echo, NULL);
  struct timespec d = {0, 2 * 1000 * 1000};
  nanosleep(&d, NULL); /* let B reach its first read() */
  mark("main: start %d round trips", rounds);
  for (int i = 0; i < rounds; i++) {
    if (write(ab[1], &c, 1) != 1 || read(ba[0], &c, 1) != 1) exit(2);
  }
  mark("main: done, pthread_join B");
  pthread_join(t, NULL);
}

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: traced <instance-dir> lifecycle|pingpong ...\n"); return 1; }
  const char *dir = argv[1];
  char path[256], pid[32];
  snprintf(path, sizeof path, "%s/trace_marker", dir);
  marker_fd = open(path, O_WRONLY);
  if (marker_fd < 0) { perror(path); return 1; }
  snprintf(pid, sizeof pid, "%d", getpid());
  put(dir, "set_event_pid", pid);
  put(dir, "tracing_on", "1");
  mark("start");
  if (!strcmp(argv[2], "lifecycle")) {
    lifecycle();
  } else if (!strcmp(argv[2], "pingpong") && argc >= 6) {
    cpu_b = atoi(argv[4]);
    rounds = atoi(argv[5]);
    pingpong(atoi(argv[3]));
  }
  mark("end");
  put(dir, "tracing_on", "0");
  return 0;
}
