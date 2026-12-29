/* Plays orders of moves on real sockets and prints what each move returned.
 * Each input line is "<mode> <moves>", mode one of level, edge, oneshot:
 *   a  3000 bytes arrive          f  the peer closes its side
 *   w  epoll_wait(ep, .., -1)     r  read(fd, buf, 1000)
 *   d  read until EAGAIN or 0     m  epoll_ctl(EPOLL_CTL_MOD)
 * One result a move: "z" epoll_wait sleeps, "in" it returned, "in+hup" it
 * returned with EPOLLRDHUP too, "x" the program is asleep and can't make it,
 * "-" nothing. An arrival that ends a sleeping epoll_wait reads "in" as well.
 * The program is a thread of its own. Whether it sleeps is read from
 * /proc/self/task/<tid>/syscall, so no time limit decides anything. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <err.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <unistd.h>

static int ep, fd, peer;
static uint32_t flags;
static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t cv = PTHREAD_COND_INITIALIZER;
static char todo, result[64];
static int done;
static volatile pid_t tid;

static void run(char op, char *out) {
  char buf[1000];
  struct epoll_event ev;
  if (op == 'w') {
    if (epoll_wait(ep, &ev, 1, -1) != 1) err(1, "epoll_wait");
    strcpy(out, ev.events & EPOLLRDHUP ? "in+hup" : "in");
  } else if (op == 'r') {
    ssize_t n = read(fd, buf, sizeof buf);
    if (n < 0) strcpy(out, errno == EAGAIN ? "EAGAIN" : "error");
    else sprintf(out, "%zd", n);
  } else if (op == 'd') {
    ssize_t n;
    int sum = 0;
    while ((n = read(fd, buf, sizeof buf)) > 0) sum += n;
    sprintf(out, "%d+%s", sum, n == 0 ? "0" : errno == EAGAIN ? "EAGAIN" : "error");
  } else {
    ev.events = EPOLLIN | EPOLLRDHUP | flags;
    if (epoll_ctl(ep, EPOLL_CTL_MOD, fd, &ev)) err(1, "mod");
    strcpy(out, "-");
  }
}
static void *program(void *arg) {
  tid = gettid();
  pthread_mutex_lock(&mu);
  for (;;) {
    while (!todo) pthread_cond_wait(&cv, &mu);
    char op = todo, out[64];
    todo = 0;
    pthread_mutex_unlock(&mu);
    run(op, out);
    pthread_mutex_lock(&mu);
    strcpy(result, out);
    done = 1;
  }
  return arg;
}
/* Waits until the program's call has returned (1) or sleeps in epoll_wait (0). */
static int settle(void) {
  char path[64], line[64] = "";
  snprintf(path, sizeof path, "/proc/self/task/%d/syscall", tid);
  for (;;) {
    pthread_mutex_lock(&mu);
    int d = done;
    pthread_mutex_unlock(&mu);
    if (d) return 1;
    FILE *f = fopen(path, "r");
    if (fgets(line, sizeof line, f) && atoi(line) == SYS_epoll_wait) {
      fclose(f);
      return 0;
    }
    fclose(f);
    sched_yield();
  }
}

int main(void) {
  cpu_set_t c; /* one processor, so that an arrival is over before the program wakes */
  CPU_ZERO(&c); CPU_SET(1, &c); sched_setaffinity(0, sizeof c, &c);
  int l = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  socklen_t len = sizeof a;
  if (bind(l, (void *)&a, len) || listen(l, 8)) err(1, "listen");
  getsockname(l, (void *)&a, &len);
  pthread_t t;
  pthread_create(&t, NULL, program, NULL);
  while (!tid) sched_yield();
  char mode[16], moves[128];
  static char bytes[3000];
  while (scanf("%15s %127s", mode, moves) == 2) {
    flags = !strcmp(mode, "edge") ? EPOLLET : !strcmp(mode, "oneshot") ? EPOLLONESHOT : 0;
    peer = socket(AF_INET, SOCK_STREAM, 0);
    setsockopt(peer, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
    if (connect(peer, (void *)&a, sizeof a)) err(1, "connect");
    fd = accept4(l, NULL, NULL, SOCK_NONBLOCK);
    ep = epoll_create1(0);
    struct epoll_event ev = {.events = EPOLLIN | EPOLLRDHUP | flags};
    epoll_ctl(ep, EPOLL_CTL_ADD, fd, &ev);
    int asleep = 0;
    printf("%s %s", mode, moves);
    for (char *m = moves; *m; m++) {
      const char *r = "-";
      if (*m == 'a' || *m == 'f') {
        if (*m == 'a' ? write(peer, bytes, 3000) != 3000 : shutdown(peer, SHUT_WR)) err(1, "peer");
        if (asleep && settle()) { asleep = 0; r = result; }
      } else if (asleep) {
        r = "x";
      } else {
        pthread_mutex_lock(&mu);
        done = 0; todo = *m;
        pthread_cond_signal(&cv);
        pthread_mutex_unlock(&mu);
        if (settle()) r = result;
        else { asleep = 1; r = "z"; }
      }
      printf(" %s", r);
    }
    int unread = 0;
    ioctl(fd, FIONREAD, &unread);
    printf(" | %d\n", unread);
    if (asleep) { /* a reset ends the sleep: re-arm first if one-shot did */
      ev.events = EPOLLIN; epoll_ctl(ep, EPOLL_CTL_MOD, fd, &ev);
      struct linger lg = {1, 0};
      setsockopt(peer, SOL_SOCKET, SO_LINGER, &lg, sizeof lg);
      close(peer); settle();
    } else close(peer);
    close(fd); close(ep);
  }
}
