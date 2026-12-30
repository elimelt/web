/* What does SO_RCVLOWAT save when a 64 KiB message comes in pieces?
 *   ./lowat <bytes> <messages> [gap_us]
 * The sender, on processor 1, writes 1448 bytes every <gap_us> (12, about
 * 1 Gbit/s) until 65536 are out, and rests 1 ms between messages. The reader,
 * on processor 2, sleeps in epoll_wait, reads all there is and goes back. Prints
 * a JSON line: epoll_wait returns and the reader's processor time a message,
 * the median time from the last write to the reader having it all, and the
 * part of that which is the last read itself, copying what had piled up. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <err.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

enum { MESSAGE = 65536, PIECE = 1448 };
static int fd, lowat;
static atomic_long returns, whole, ended, copied;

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
  static char buf[MESSAGE];
  pin(2);
  int ep = epoll_create1(0), have = 0, is = lowat;
  struct epoll_event ev = {.events = EPOLLIN};
  epoll_ctl(ep, EPOLL_CTL_ADD, fd, &ev);
  for (;;) {
    if (epoll_wait(ep, &ev, 1, -1) != 1) continue;
    returns++;
    long t = now();
    ssize_t n = read(fd, buf, MESSAGE - have);
    if (n <= 0) return arg;
    have += n;
    if (have == MESSAGE) { have = 0; ended = now(); copied = ended - t; whole++; }
    /* never ask for more than the rest of this message, or nobody wakes us */
    int want = MESSAGE - have < lowat ? MESSAGE - have : lowat;
    if (is != want) setsockopt(fd, SOL_SOCKET, SO_RCVLOWAT, &want, sizeof want);
    is = want;
  }
}
static int by_size(const void *a, const void *b) { return *(long *)a < *(long *)b ? -1 : 1; }

int main(int argc, char **argv) {
  if (argc < 3) errx(1, "usage");
  lowat = atoi(argv[1]);
  int messages = atoi(argv[2]), gap = argc > 3 ? atoi(argv[3]) : 12;
  int l = socket(AF_INET, SOCK_STREAM, 0), one = 1, c = socket(AF_INET, SOCK_STREAM, 0);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  socklen_t len = sizeof a;
  if (bind(l, (void *)&a, len) || listen(l, 8)) err(1, "listen");
  getsockname(l, (void *)&a, &len);
  setsockopt(c, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
  if (connect(c, (void *)&a, sizeof a)) err(1, "connect");
  fd = accept(l, NULL, NULL);
  setsockopt(fd, SOL_SOCKET, SO_RCVLOWAT, &lowat, sizeof lowat);
  pthread_t t;
  clockid_t clock;
  pthread_create(&t, NULL, reader, NULL);
  pthread_getcpuclockid(t, &clock);
  pin(1);
  static char buf[PIECE];
  long *late = calloc(messages, sizeof *late), *copy = calloc(messages, sizeof *copy), r0 = 0;
  struct timespec c0, c1;
  for (int i = -20; i < messages; i++) {
    if (i == 0) { r0 = returns; clock_gettime(clock, &c0); }
    usleep(1000);
    long before = whole, next = now();
    for (int left = MESSAGE; left > 0; left -= PIECE) {
      while (now() < next) ;
      next = now() + gap * 1000;
      int n = left < PIECE ? left : PIECE;
      if (write(c, buf, n) != n) err(1, "write");
    }
    long last = now();
    for (int k = 0; whole == before; k++) {
      usleep(20);
      if (k > 20000) errx(1, "the reader sleeps on an unfinished message");
    }
    if (i >= 0) { late[i] = ended - last; copy[i] = copied; }
  }
  clock_gettime(clock, &c1);
  qsort(late, messages, sizeof *late, by_size);
  qsort(copy, messages, sizeof *copy, by_size);
  printf("{\"lowat\":%d,\"messages\":%d,\"returns\":%.2f,\"cpu_us\":%.1f,\"after_last_us\":%.1f,\"last_read_us\":%.1f}\n", lowat, messages,
         (double)(returns - r0) / messages, ((c1.tv_sec - c0.tv_sec) * 1e6 + (c1.tv_nsec - c0.tv_nsec) / 1e3) / messages, late[messages / 2] / 1e3, copy[messages / 2] / 1e3);
  fflush(stdout);
  _exit(0);
}
