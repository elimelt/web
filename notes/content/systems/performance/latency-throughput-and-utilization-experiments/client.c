// Open-loop load generator for the latency/throughput/utilization note.
//
// Precomputes a Poisson arrival schedule and sends each 16-byte request at its
// scheduled time over one TCP connection, whether or not earlier requests have
// been answered. Latency is measured from the scheduled time, so a late send
// counts against the server rather than hiding queueing delay (coordinated
// omission). One thread busy-polls the clock and a non-blocking socket, so
// the client adds no wakeup latency of its own; it needs a core to itself.
//
// Build: cc -O2 -o client client.c -lm
// Run:   ./client PORT SEED OUT.csv RATE:SECONDS [RATE:SECONDS ...]
//        Each RATE:SECONDS phase sends a Poisson stream at RATE req/s.
// Output CSV (ns, relative to the first scheduled send):
//        id,t_sched,t_sent,t_start,t_end,s_ns,t_recv
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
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

typedef struct { uint64_t id; int64_t t_send; } req_t;
typedef struct { uint64_t id; int64_t t_start, t_end, s_ns; } rep_t;

int main(int argc, char **argv) {
  if (argc < 5) {
    fprintf(stderr, "usage: %s PORT SEED OUT.csv RATE:SECONDS ...\n", argv[0]);
    return 2;
  }
  int port = atoi(argv[1]);
  rng_state = strtoull(argv[2], NULL, 10);

  // Poisson schedule, phase by phase.
  size_t cap = 1 << 16, total = 0;
  int64_t *sched = malloc(cap * sizeof *sched);
  double t = 0, phase_end = 0;
  for (int i = 4; i < argc; i++) {
    double rate = atof(argv[i]), secs = atof(strchr(argv[i], ':') + 1);
    phase_end += secs * 1e9;
    for (;;) {
      t += -log(rng_unit()) / rate * 1e9;
      if (t >= phase_end) { t = phase_end; break; }
      if (total == cap) sched = realloc(sched, (cap *= 2) * sizeof *sched);
      sched[total++] = (int64_t)t;
    }
  }
  int64_t *sent = calloc(total, 8), *start = calloc(total, 8), *end = calloc(total, 8),
          *svc = calloc(total, 8), *recvd = calloc(total, 8);

  int fd = socket(AF_INET, SOCK_STREAM, 0);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port)};
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (connect(fd, (struct sockaddr *)&a, sizeof a)) { perror("connect"); return 1; }
  int one = 1;
  setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
  fcntl(fd, F_SETFL, O_NONBLOCK);

  static char out[1 << 20], in[1 << 16];
  size_t out_len = 0, in_len = 0, next = 0, done = 0;
  int64_t t0 = now_ns() + 50000000;  // first schedule point 50 ms from now
  while (done < total) {
    int64_t now = now_ns();
    while (next < total && t0 + sched[next] <= now) {
      req_t q = {.id = next, .t_send = t0 + sched[next]};
      memcpy(out + out_len, &q, sizeof q);
      out_len += sizeof q;
      sent[next++] = now;
    }
    if (out_len) {
      ssize_t w = write(fd, out, out_len);
      if (w < 0 && errno != EAGAIN) { perror("write"); return 1; }
      if (w > 0) { memmove(out, out + w, out_len - w); out_len -= w; }
    }
    {
      ssize_t r;
      while ((r = read(fd, in + in_len, sizeof in - in_len)) > 0) {
        int64_t tr = now_ns();
        in_len += r;
        size_t off = 0;
        while (in_len - off >= sizeof(rep_t)) {
          rep_t rp;
          memcpy(&rp, in + off, sizeof rp);
          off += sizeof rp;
          start[rp.id] = rp.t_start;
          end[rp.id] = rp.t_end;
          svc[rp.id] = rp.s_ns;
          recvd[rp.id] = tr;
          done++;
        }
        memmove(in, in + off, in_len - off);
        in_len -= off;
      }
      if (r == 0) { fprintf(stderr, "server closed\n"); return 1; }
      if (r < 0 && errno != EAGAIN) { perror("read"); return 1; }
    }
  }
  close(fd);

  FILE *f = fopen(argv[3], "w");
  fprintf(f, "id,t_sched,t_sent,t_start,t_end,s_ns,t_recv\n");
  for (size_t i = 0; i < total; i++)
    fprintf(f, "%zu,%lld,%lld,%lld,%lld,%lld,%lld\n", i, (long long)sched[i],
            (long long)(sent[i] - t0), (long long)(start[i] - t0),
            (long long)(end[i] - t0), (long long)svc[i], (long long)(recvd[i] - t0));
  fclose(f);
  return 0;
}
