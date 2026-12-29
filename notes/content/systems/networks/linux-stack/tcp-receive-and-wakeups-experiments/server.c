/* A server that answers a request of 3000 bytes, in two versions.
 *   ./server once|drain edge|level [port]
 * "once" with "edge" is the server that hangs. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <err.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/socket.h>
#include <unistd.h>

enum { REQUEST = 3000 };

struct conn {
  int fd;
  int have;
};

/* Called each time epoll_wait names this connection. */
void read_once(struct conn *c) {
  char buf[1000];
  ssize_t n = read(c->fd, buf, sizeof buf);
  if (n <= 0)
    return;
  c->have += n;
  if (c->have == REQUEST)
    write(c->fd, "ok", 2);
}

void drain(struct conn *c) {
  char buf[1000];
  ssize_t n;
  while ((n = read(c->fd, buf, sizeof buf)) > 0) {
    c->have += n;
    if (c->have == REQUEST)
      write(c->fd, "ok", 2);
  }
  if (n < 0 && errno == EAGAIN)
    return;     /* the queue is empty: epoll will tell */
  close(c->fd); /* 0 is the end, anything else an error */
  free(c);
}

int main(int argc, char **argv) {
  if (argc < 3)
    errx(1, "usage: server once|drain edge|level [port]");
  void (*on_event)(struct conn *) =
      strcmp(argv[1], "once") ? drain : read_once;
  uint32_t flags = strcmp(argv[2], "edge") ? 0 : EPOLLET;
  int l = socket(AF_INET, SOCK_STREAM, 0), on = 1;
  setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
  struct sockaddr_in a = {.sin_family = AF_INET};
  a.sin_port = htons(argc > 3 ? atoi(argv[3]) : 7000);
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind(l, (struct sockaddr *)&a, sizeof a) || listen(l, 16))
    err(1, "listen");

  int ep = epoll_create1(0);
  struct epoll_event ev = {EPOLLIN, {.ptr = NULL}};
  epoll_ctl(ep, EPOLL_CTL_ADD, l, &ev);
  while (epoll_wait(ep, &ev, 1, -1) == 1) {
    if (ev.data.ptr) {
      on_event(ev.data.ptr);
      continue;
    }
    struct conn *c = calloc(1, sizeof *c);
    c->fd = accept4(l, NULL, NULL, SOCK_NONBLOCK);
    ev.events = EPOLLIN | flags;
    ev.data.ptr = c;
    epoll_ctl(ep, EPOLL_CTL_ADD, c->fd, &ev);
  }
}
