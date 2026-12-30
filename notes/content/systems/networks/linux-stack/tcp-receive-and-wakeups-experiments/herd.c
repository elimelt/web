/* Who wakes when one connection arrives?
 *   ./herd <setup> <workers> <connections> [burst] [work_us]
 * setups: accept         every worker sleeps in accept
 *         own-level      every worker has an epoll instance of its own
 *         own-exclusive  the same, registered with EPOLLEXCLUSIVE
 *         shared-level   all workers sleep on one epoll instance
 *         shared-edge    the same, registered with EPOLLET, and accept until EAGAIN
 *         shared-edge-once  the same with one accept an event: hangs on a burst
 * <burst> connections at a time (1), each keeping its worker busy for
 * <work_us> (0), and then 1 ms for everybody to fall asleep again.
 * Prints a JSON line with, for each worker in the order in which it was
 * started: woke (how often it went back to sleep), returned (from epoll_wait),
 * got (connections), and all workers' processor time per connection. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <err.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

enum { MAX = 64 };
static int l, shared = -1, blocking, work_us;
static uint32_t events;
static int once; /* the bug: EPOLLET and one accept an event */
static atomic_int accepted, ready;
static struct worker {
  pthread_t t;
  clockid_t clock;
  pid_t tid;
  int ep;
  long woke, returned, got;
} w[MAX];

/* How often the worker has gone to sleep, which is how often it was woken. */
static long switches(pid_t tid) {
  char path[64], line[128];
  long n = -1;
  snprintf(path, sizeof path, "/proc/self/task/%d/status", tid);
  FILE *f = fopen(path, "r");
  while (f && fgets(line, sizeof line, f)) sscanf(line, "voluntary_ctxt_switches: %ld", &n);
  fclose(f);
  return n;
}
static void spin(int us) {
  struct timespec a, b;
  clock_gettime(CLOCK_MONOTONIC, &a);
  do clock_gettime(CLOCK_MONOTONIC, &b);
  while ((b.tv_sec - a.tv_sec) * 1000000 + (b.tv_nsec - a.tv_nsec) / 1000 < us);
}
static void *work(void *arg) {
  struct worker *me = arg;
  struct epoll_event ev = {.events = events};
  if (!blocking && shared < 0) {
    me->ep = epoll_create1(0);
    if (epoll_ctl(me->ep, EPOLL_CTL_ADD, l, &ev)) err(1, "epoll_ctl");
  } else me->ep = shared;
  me->tid = gettid();
  ready++;
  for (;;) {
    if (!blocking) {
      if (epoll_wait(me->ep, &ev, 1, -1) < 1) continue;
      me->returned++;
    }
    int s;
    do { /* one connection an event, or with EPOLLET all there are */
      s = accept4(l, NULL, NULL, 0);
      if (s >= 0) { me->got++; spin(work_us); accepted++; close(s); }
    } while (s >= 0 && (events & EPOLLET) && !once);
  }
  return NULL;
}
static double cpu(int n) {
  double s = 0;
  struct timespec t;
  for (int i = 0; i < n; i++) { clock_gettime(w[i].clock, &t); s += t.tv_sec * 1e6 + t.tv_nsec / 1e3; }
  return s;
}
int main(int argc, char **argv) {
  if (argc < 4) errx(1, "usage");
  const char *setup = argv[1];
  int n = atoi(argv[2]), conns = atoi(argv[3]), burst = argc > 4 ? atoi(argv[4]) : 1;
  work_us = argc > 5 ? atoi(argv[5]) : 0;
  blocking = !strcmp(setup, "accept");
  events = EPOLLIN | (strstr(setup, "edge") ? EPOLLET : 0) | (strstr(setup, "exclusive") ? EPOLLEXCLUSIVE : 0);
  once = strstr(setup, "once") != NULL;
  l = socket(AF_INET, SOCK_STREAM | (blocking ? 0 : SOCK_NONBLOCK), 0);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  socklen_t len = sizeof a;
  if (bind(l, (void *)&a, len) || listen(l, 128)) err(1, "listen");
  getsockname(l, (void *)&a, &len);
  if (!strncmp(setup, "shared", 6)) {
    struct epoll_event ev = {.events = events};
    shared = epoll_create1(0);
    epoll_ctl(shared, EPOLL_CTL_ADD, l, &ev);
  }
  for (int i = 0; i < n; i++) { /* one after the other, so that the order is known */
    pthread_create(&w[i].t, NULL, work, &w[i]);
    pthread_getcpuclockid(w[i].t, &w[i].clock);
    while (ready <= i) usleep(100);
    usleep(2000);
  }
  long before[MAX];
  for (int i = 0; i < n; i++) before[i] = switches(w[i].tid);
  double t0 = cpu(n);
  for (int c = 0; c < conns; c += burst) {
    int s[burst];
    struct linger lg = {1, 0}; /* no TIME_WAIT left behind */
    for (int i = 0; i < burst; i++) {
      s[i] = socket(AF_INET, SOCK_STREAM, 0);
      setsockopt(s[i], SOL_SOCKET, SO_LINGER, &lg, sizeof lg);
      if (connect(s[i], (void *)&a, sizeof a)) err(1, "connect");
    }
    for (int i = 0; accepted < c + burst; i++) {
      usleep(20);
      if (i > 20000) { printf("{\"setup\":\"%s\",\"burst\":%d,\"hung_with\":%d}\n", setup, burst, c + burst - accepted); fflush(stdout); _exit(1); }
    }
    usleep(1000);
    for (int i = 0; i < burst; i++) close(s[i]);
  }
  double used = (cpu(n) - t0) / conns;
  printf("{\"setup\":\"%s\",\"workers\":%d,\"connections\":%d,\"burst\":%d,\"work_us\":%d,\"cpu_us\":%.2f", setup, n, conns, burst, work_us, used);
  printf(",\"woke\":["); for (int i = 0; i < n; i++) printf("%s%ld", i ? "," : "", switches(w[i].tid) - before[i]);
  printf("],\"returned\":["); for (int i = 0; i < n; i++) printf("%s%ld", i ? "," : "", w[i].returned);
  printf("],\"got\":["); for (int i = 0; i < n; i++) printf("%s%ld", i ? "," : "", w[i].got);
  printf("]}\n");
  fflush(stdout);
  _exit(0);
}
