/* connect() and accept() latency over loopback.
 *
 *   gcc -O2 -o latency latency.c
 *   unshare -n ./latency N > raw/latency-RUN.tsv     (lo must be up: see run_all.py)
 *
 * A server process pinned to CPU 3 sits in accept() on 127.0.0.1:18622
 * (listen backlog 128). A client process pinned to CPU 2 runs N iterations of
 * socket(), connect(), close(), pausing 200 us between iterations so the
 * server is back in accept() before the next SYN. The client logs when
 * connect() was called and when it returned; the server logs when each
 * accept() returned. All times are CLOCK_MONOTONIC in ns. Output, one line
 * per connection: client port, connect call, connect return, accept return.
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define PORT 18622

static uint64_t now(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (uint64_t)ts.tv_sec * 1000000000ull + ts.tv_nsec;
}

static void pin(int cpu) {
  cpu_set_t set;
  CPU_ZERO(&set);
  CPU_SET(cpu, &set);
  if (sched_setaffinity(0, sizeof(set), &set) < 0) perror("sched_setaffinity");
}

int main(int argc, char **argv) {
  int n = argc > 1 ? atoi(argv[1]) : 2000;
  struct sockaddr_in sin = {.sin_family = AF_INET, .sin_port = htons(PORT)};
  sin.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  int l = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
  if (bind(l, (struct sockaddr *)&sin, sizeof(sin)) < 0 || listen(l, 128) < 0) {
    perror("bind/listen");
    return 1;
  }
  int p[2];
  if (pipe(p) < 0) return 1;
  uint64_t *acc = calloc(n, sizeof(uint64_t));
  unsigned short *aport = calloc(n, sizeof(unsigned short));
  pid_t pid = fork();
  if (pid == 0) { /* server */
    pin(3);
    close(p[0]);
    for (int i = 0; i < n; i++) {
      struct sockaddr_in peer;
      socklen_t len = sizeof(peer);
      int c = accept(l, (struct sockaddr *)&peer, &len);
      uint64_t t = now();
      if (c < 0) { perror("accept"); _exit(1); }
      acc[i] = t;
      aport[i] = ntohs(peer.sin_port);
      close(c);
    }
    for (int i = 0; i < n; i++)
      dprintf(p[1], "%u %llu\n", aport[i], (unsigned long long)acc[i]);
    close(p[1]);
    _exit(0);
  }
  close(p[1]);
  pin(2);
  usleep(100000);
  uint64_t *t0 = calloc(n, 8), *t1 = calloc(n, 8);
  unsigned short *port = calloc(n, sizeof(unsigned short));
  for (int i = 0; i < n; i++) {
    int s = socket(AF_INET, SOCK_STREAM, 0);
    t0[i] = now();
    if (connect(s, (struct sockaddr *)&sin, sizeof(sin)) < 0) { perror("connect"); return 1; }
    t1[i] = now();
    struct sockaddr_in me;
    socklen_t len = sizeof(me);
    getsockname(s, (struct sockaddr *)&me, &len);
    port[i] = ntohs(me.sin_port);
    close(s);
    struct timespec d = {0, 200000};
    nanosleep(&d, NULL);
  }
  FILE *f = fdopen(p[0], "r");
  unsigned int ap;
  unsigned long long at;
  /* accept order equals connect order: one connection is in flight at a time */
  printf("port\tconnect_call_ns\tconnect_return_ns\taccept_return_ns\n");
  for (int i = 0; i < n; i++) {
    if (fscanf(f, "%u %llu", &ap, &at) != 2) return 1;
    if (ap != port[i]) { fprintf(stderr, "order mismatch at %d\n", i); return 1; }
    printf("%u\t%llu\t%llu\t%llu\n", port[i], (unsigned long long)t0[i],
           (unsigned long long)t1[i], at);
  }
  waitpid(pid, NULL, 0);
  return 0;
}
