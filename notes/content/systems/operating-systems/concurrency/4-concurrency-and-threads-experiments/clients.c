// Sends back each line that a client writes, in capitals, once the line is
// whole. Twice: with a thread per client, and with one loop over all of them.
#define _GNU_SOURCE
#include <ctype.h>
#include <errno.h>
#include <poll.h>
#include <string.h>
#include <unistd.h>
#include "uthread.c"

static ssize_t read_or_yield(int fd, void *to, size_t n) {
  for (;;) {
    ssize_t got = read(fd, to, n);
    if (got >= 0 || errno != EAGAIN) return got;
    yield();
  }
}

static void reply(int fd, char *line, int n) {
  for (int i = 0; i < n; i++) line[i] = toupper((unsigned char)line[i]);
  if (write(fd, line, n) != n) abort();
}

// One thread per client.
void serve(void *arg) {
  int fd = *(int *)arg;
  char line[80];
  int got = 0;
  while (read_or_yield(fd, &line[got], 1) == 1) {
    if (line[got++] == '\n' || got == 80) {
      reply(fd, line, got);
      got = 0;
    }
  }
  close(fd);
}

// One loop for all clients.
struct client {
  char line[80];
  int got;
};

void serve_all(struct pollfd *fds, struct client *c, int n) {
  for (int open = n; open > 0; ) {
    poll(fds, n, -1);
    for (int i = 0; i < n; i++) {
      if (!fds[i].revents) continue;
      char *line = c[i].line;
      int fd = fds[i].fd;
      if (read(fd, &line[c[i].got], 1) != 1) {
        close(fd);
        fds[i].fd = -1;
        open--;
      } else if (line[c[i].got++] == '\n' || c[i].got == 80) {
        reply(fd, line, c[i].got);
        c[i].got = 0;
      }
    }
  }
}

// ---- the test: 50 clients that each write a line in random pieces

#include <assert.h>
#include <fcntl.h>
#include <stdio.h>
#include <sys/socket.h>
#include <sys/wait.h>

enum { N = 50, LINES = 20 };

static void talk(int fds[N]) {
  char want[N][LINES * 40] = {0}, sent[N][LINES * 40] = {0};
  size_t at[N] = {0};
  for (int i = 0; i < N; i++)
    for (int l = 0, n = 0; l < LINES; l++) n += sprintf(sent[i] + n, "client %d, line %d\n", i, l);
  for (int left = N; left > 0; ) {
    int i = rand() % N;
    size_t n = strlen(sent[i] + at[i]), piece = 1 + rand() % 9;
    if (!n) continue;
    if (piece >= n) piece = n, left--;
    assert(write(fds[i], sent[i] + at[i], piece) == (ssize_t)piece);
    at[i] += piece;
  }
  for (int i = 0; i < N; i++) {
    shutdown(fds[i], SHUT_WR);
    for (ssize_t n, got = 0; (n = read(fds[i], want[i] + got, 100)) > 0; ) got += n;
    for (char *p = sent[i]; *p; p++) *p = toupper((unsigned char)*p);
    assert(!strcmp(want[i], sent[i]));
  }
}

int main(void) {
  for (int threads = 0; threads < 2; threads++) {
    int here[N], there[N];
    for (int i = 0; i < N; i++) {
      int pair[2];
      assert(!socketpair(AF_UNIX, SOCK_STREAM, 0, pair));
      here[i] = pair[0], there[i] = pair[1];
      assert(!fcntl(here[i], F_SETFL, O_NONBLOCK));
    }
    fflush(stdout);
    pid_t child = fork();
    if (!child) {
      for (int i = 0; i < N; i++) close(here[i]);
      talk(there);
      exit(0);
    }
    for (int i = 0; i < N; i++) close(there[i]);
    if (threads) {
      for (int i = 0; i < N; i++) spawn(serve, &here[i]);
      while (run->next != run) yield();
      reap();
    } else {
      struct pollfd fds[N];
      struct client clients[N] = {0};
      for (int i = 0; i < N; i++) fds[i] = (struct pollfd){here[i], POLLIN, 0};
      serve_all(fds, clients, N);
    }
    int status;
    waitpid(child, &status, 0);
    assert(status == 0);
    printf("%s: %d lines from %d clients came back whole\n", threads ? "a thread each" : "one loop", N * LINES, N);
  }
}
