/* How long does a 64-byte message take to reach a program that sleeps?
 *   ./wake <reader> <messages>
 * The sender is on processor 1. A message goes over a TCP connection on the
 * loopback device every 3 ms. Time runs from just before the sender's write
 * to just after the reader's read. The reader, in epoll_wait, is
 *   spin       on processor 2 and never sleeps (time limit 0)
 *   awake      asleep on processor 2, which runs a SCHED_IDLE loop meanwhile
 *   halted     asleep on processor 2, which has nothing else to do and halts
 *   same       asleep on processor 1, the sender's own
 *   busy       asleep on processor 2, where an ordinary program computes
 * Prints one time in nanoseconds a line. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <err.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <pthread.h>
#include <sched.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static int messages, cpu, spin, fd;
static _Atomic long sent, got;

static long now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000000000L + t.tv_nsec;
}
static void pin(int c) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(c, &s);
  if (sched_setaffinity(0, sizeof s, &s)) err(1, "affinity");
}
static void *reader(void *arg) {
  char buf[64];
  pin(cpu);
  int ep = epoll_create1(0);
  struct epoll_event ev = {.events = EPOLLIN};
  epoll_ctl(ep, EPOLL_CTL_ADD, fd, &ev);
  for (;;) {
    while (epoll_wait(ep, &ev, 1, spin ? 0 : -1) == 0) ;
    if (read(fd, buf, sizeof buf) != sizeof buf) return arg;
    got = now();
  }
}
int main(int argc, char **argv) {
  if (argc < 3) errx(1, "usage");
  const char *mode = argv[1];
  messages = atoi(argv[2]);
  spin = !strcmp(mode, "spin");
  cpu = strcmp(mode, "same") ? 2 : 1;
  mlockall(MCL_CURRENT | MCL_FUTURE);
  if (!strcmp(mode, "awake") || !strcmp(mode, "busy")) {
    if (!fork()) {
      prctl(PR_SET_PDEATHSIG, SIGKILL);
      pin(2);
      struct sched_param p = {0};
      if (!strcmp(mode, "awake") && sched_setscheduler(0, SCHED_IDLE, &p)) err(1, "idle");
      for (volatile unsigned long x = 0;; x++) ;
    }
  }
  int l = socket(AF_INET, SOCK_STREAM, 0), one = 1, c = socket(AF_INET, SOCK_STREAM, 0);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  socklen_t len = sizeof a;
  if (bind(l, (void *)&a, len) || listen(l, 8)) err(1, "listen");
  getsockname(l, (void *)&a, &len);
  setsockopt(c, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
  if (connect(c, (void *)&a, sizeof a)) err(1, "connect");
  fd = accept(l, NULL, NULL);
  pthread_t t;
  pthread_create(&t, NULL, reader, NULL);
  pin(1);
  char buf[64] = {0};
  for (int i = -50; i < messages; i++) {
    usleep(2000);
    got = 0;
    sent = now();
    if (write(c, buf, sizeof buf) != sizeof buf) err(1, "write");
    usleep(1000); /* the sender sleeps too, or "same" would never run */
    while (!got) usleep(100);
    if (i >= 0) printf("%ld\n", got - sent);
  }
  fflush(stdout);
  _exit(0);
}
