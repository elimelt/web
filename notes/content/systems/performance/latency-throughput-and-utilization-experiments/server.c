// Single-threaded FCFS server for the latency/throughput/utilization note.
//
// Accepts one TCP connection on 127.0.0.1:PORT. Each 16-byte request is
// served in arrival order: the server draws a service time from the chosen
// distribution and busy-waits on CLOCK_MONOTONIC until it has elapsed, then
// writes a 32-byte reply. Requests that arrive while it is busy wait in the
// kernel's socket receive buffer, which is the queue.
//
// The server also records the time it spends blocked in read() with nothing
// to do. Utilization is 1 - idle/wall, so U = X * S can be checked against
// the drawn service times.
//
// Build: cc -O2 -o server server.c -lm
// Run:   ./server PORT DIST MEAN_US SEED
//        DIST is const, exp or bimodal (0.9 at MEAN/2, 0.1 at 5.5*MEAN)
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <math.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static inline int64_t now_ns(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (int64_t)ts.tv_sec * 1000000000LL + ts.tv_nsec;
}

static uint64_t rng_state;
static inline uint64_t rng_next(void) {  // splitmix64
  uint64_t z = (rng_state += 0x9E3779B97F4A7C15ULL);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
  return z ^ (z >> 31);
}
static inline double rng_unit(void) {  // (0, 1]
  return ((rng_next() >> 11) + 1) * (1.0 / 9007199254740992.0);
}

enum { D_CONST, D_EXP, D_BIMODAL };

static int64_t draw_ns(int dist, double mean_ns) {
  switch (dist) {
    case D_CONST: return (int64_t)mean_ns;
    case D_EXP: return (int64_t)(-mean_ns * log(rng_unit()));
    default: return (int64_t)(rng_unit() <= 0.9 ? 0.5 * mean_ns : 5.5 * mean_ns);
  }
}

typedef struct { uint64_t id; int64_t t_send; } req_t;
typedef struct { uint64_t id; int64_t t_start, t_end, s_ns; } rep_t;

int main(int argc, char **argv) {
  if (argc != 5) {
    fprintf(stderr, "usage: %s PORT DIST MEAN_US SEED\n", argv[0]);
    return 2;
  }
  int port = atoi(argv[1]);
  int dist = !strcmp(argv[2], "const") ? D_CONST : !strcmp(argv[2], "exp") ? D_EXP : D_BIMODAL;
  double mean_ns = atof(argv[3]) * 1000.0;
  rng_state = strtoull(argv[4], NULL, 10);

  int ls = socket(AF_INET, SOCK_STREAM, 0);
  int one = 1;
  setsockopt(ls, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port)};
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind(ls, (struct sockaddr *)&a, sizeof a) || listen(ls, 1)) { perror("bind/listen"); return 1; }
  printf("ready\n");
  fflush(stdout);
  int fd = accept(ls, NULL, NULL);
  setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);

  static char buf[1 << 16];
  size_t have = 0;
  int64_t t0 = 0, idle = 0, spin = 0, n = 0;
  for (;;) {
    int64_t a0 = now_ns();
    ssize_t r = read(fd, buf + have, sizeof buf - have);
    int64_t a1 = now_ns();
    if (r <= 0) break;
    if (t0 == 0) t0 = a1;  // the clock starts at the first request
    else idle += a1 - a0;
    have += r;
    size_t off = 0;
    while (have - off >= sizeof(req_t)) {
      req_t q;
      memcpy(&q, buf + off, sizeof q);
      off += sizeof q;
      rep_t p = {.id = q.id, .t_start = now_ns()};
      p.s_ns = draw_ns(dist, mean_ns);
      int64_t until = p.t_start + p.s_ns;
      while ((p.t_end = now_ns()) < until) {}
      spin += p.t_end - p.t_start;
      n++;
      if (write(fd, &p, sizeof p) != sizeof p) { perror("write"); return 1; }
    }
    memmove(buf, buf + off, have - off);
    have -= off;
  }
  int64_t wall = now_ns() - t0;
  // One JSON line on stdout: request count, wall time from the first request
  // to EOF, time blocked in read() with nothing queued, and time spinning.
  printf("{\"n\":%lld,\"wall_ns\":%lld,\"idle_ns\":%lld,\"spin_ns\":%lld}\n",
         (long long)n, (long long)wall, (long long)idle, (long long)spin);
  return 0;
}
