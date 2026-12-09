// pool_bench: a UDP request server with c worker threads behind either one
// shared socket queue, c per-worker socket queues (SO_REUSEPORT with a cBPF
// program that picks a socket uniformly at random), or one worker whose
// service time is divided by c. Workers model an I/O-bound handler: each
// request carries its own service time and the worker sleeps for it.
//
//   pool_bench server <shared|separate|fast> <c> <port>
//   pool_bench client <port> <c> <rho> <mean_us> <exp|bimodal> <n> <seed> <fast:0|1> <out.bin>
//
// Build: gcc -O2 -pthread -o pool_bench pool_bench.c -lm
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <linux/filter.h>
#include <math.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

typedef struct { uint64_t seq, svc_ns, start_ns, end_ns; uint32_t worker, pad; } msg_t;

static uint64_t now_ns(void) {
  struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint64_t)t.tv_sec * 1000000000ull + t.tv_nsec;
}
// Sleep until SPIN_NS before the deadline, then spin, so a wait ends within
// about a microsecond of its deadline instead of a timer wakeup later.
#define SPIN_NS 60000ull
static void sleep_until(uint64_t ns) {
  if (ns > SPIN_NS) {
    uint64_t w = ns - SPIN_NS;
    struct timespec t = { w / 1000000000ull, w % 1000000000ull };
    if (now_ns() < w)
      while (clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &t, NULL) == EINTR) {}
  }
  while (now_ns() < ns) {}
}
static int make_sock(int port, int reuse) {
  int s = socket(AF_INET, SOCK_DGRAM, 0);
  int one = 1, buf = 4 << 20;
  if (reuse) setsockopt(s, SOL_SOCKET, SO_REUSEPORT, &one, sizeof one);
  setsockopt(s, SOL_SOCKET, SO_RCVBUF, &buf, sizeof buf);
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(port) };
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind(s, (struct sockaddr *)&a, sizeof a)) { perror("bind"); exit(1); }
  return s;
}

typedef struct { int sock; uint32_t id; uint64_t div; } worker_arg;
static void *worker(void *p) {
  worker_arg *w = p; msg_t m; struct sockaddr_in from; socklen_t fl;
  prctl(PR_SET_TIMERSLACK, 1, 0, 0, 0);
  for (;;) {
    fl = sizeof from;
    ssize_t r = recvfrom(w->sock, &m, sizeof m, 0, (struct sockaddr *)&from, &fl);
    if (r != sizeof m) continue;
    m.start_ns = now_ns();
    sleep_until(m.start_ns + m.svc_ns / w->div);
    m.end_ns = now_ns();
    m.worker = w->id;
    sendto(w->sock, &m, sizeof m, 0, (struct sockaddr *)&from, fl);
  }
  return NULL;
}

static int server(const char *mode, int c, int port) {
  int nw = c; pthread_t th[64]; worker_arg wa[64];
  if (!strcmp(mode, "shared")) {
    int s = make_sock(port, 0);
    for (int i = 0; i < c; i++) wa[i] = (worker_arg){ s, i, 1 };
  } else if (!strcmp(mode, "separate")) {
    for (int i = 0; i < c; i++) wa[i] = (worker_arg){ make_sock(port, 1), i, 1 };
    struct sock_filter code[] = {
      { BPF_LD | BPF_W | BPF_ABS, 0, 0, SKF_AD_OFF + SKF_AD_RANDOM },
      { BPF_ALU | BPF_MOD | BPF_K, 0, 0, (uint32_t)c },
      { BPF_RET | BPF_A, 0, 0, 0 },
    };
    struct sock_fprog prog = { 3, code };
    if (setsockopt(wa[0].sock, SOL_SOCKET, SO_ATTACH_REUSEPORT_CBPF, &prog, sizeof prog)) {
      perror("SO_ATTACH_REUSEPORT_CBPF"); return 1;
    }
  } else if (!strcmp(mode, "fast")) {
    nw = 1; wa[0] = (worker_arg){ make_sock(port, 0), 0, (uint64_t)c };
  } else { fprintf(stderr, "bad mode\n"); return 1; }
  for (int i = 0; i < nw; i++) pthread_create(&th[i], NULL, worker, &wa[i]);
  printf("ready\n"); fflush(stdout);
  pthread_join(th[0], NULL);
  return 0;
}

// xorshift64* and inverse-CDF draws, so a seed fixes the whole workload.
static uint64_t rs;
static double urand(void) {
  rs ^= rs >> 12; rs ^= rs << 25; rs ^= rs >> 27;
  return ((rs * 2685821657736338717ull) >> 11) * (1.0 / 9007199254740992.0);
}
static double expo(double mean) { return -mean * log(1.0 - urand()); }

typedef struct { int sock; long n; msg_t *got; uint64_t *recv_ns; long count; } rx_arg;
static void *receiver(void *p) {
  rx_arg *a = p; msg_t m;
  while (a->count < a->n) {
    ssize_t r = recv(a->sock, &m, sizeof m, 0);
    if (r < 0) break;  // SO_RCVTIMEO expired: stop and report losses
    if (r != sizeof m || m.seq >= (uint64_t)a->n) continue;
    a->recv_ns[m.seq] = now_ns(); a->got[m.seq] = m; a->count++;
  }
  return NULL;
}

static int client(int argc, char **argv) {
  int port = atoi(argv[2]), c = atoi(argv[3]);
  double rho = atof(argv[4]), mean_us = atof(argv[5]);
  int bimodal = !strcmp(argv[6], "bimodal");
  long n = atol(argv[7]); rs = 0x9E3779B97F4A7C15ull * (uint64_t)(atol(argv[8]) + 1);
  const char *out = argv[10];
  double mean_ns = mean_us * 1000.0, gap_ns = mean_ns / (rho * c);
  uint64_t *arr = calloc(n, 8), *svc = calloc(n, 8), *sent = calloc(n, 8), *recvd = calloc(n, 8);
  msg_t *got = calloc(n, sizeof(msg_t));
  double t = 0;
  for (long i = 0; i < n; i++) {
    t += expo(gap_ns); arr[i] = (uint64_t)t;
    double s;
    if (bimodal) { double fast = (1 - 0.05 * 10) / 0.95; s = urand() < 0.05 ? 10.0 : fast; }
    else s = expo(1.0);
    svc[i] = (uint64_t)(s * mean_ns);
  }
  int sk = socket(AF_INET, SOCK_DGRAM, 0), buf = 4 << 20;
  setsockopt(sk, SOL_SOCKET, SO_RCVBUF, &buf, sizeof buf);
  setsockopt(sk, SOL_SOCKET, SO_SNDBUF, &buf, sizeof buf);
  struct timeval tv = { 3, 0 }; setsockopt(sk, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(port) };
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  connect(sk, (struct sockaddr *)&a, sizeof a);
  prctl(PR_SET_TIMERSLACK, 1, 0, 0, 0);
  rx_arg ra = { sk, n, got, recvd, 0 }; pthread_t rt;
  pthread_create(&rt, NULL, receiver, &ra);
  uint64_t t0 = now_ns() + 50000000ull;
  for (long i = 0; i < n; i++) {
    sleep_until(t0 + arr[i]);
    msg_t m = { .seq = i, .svc_ns = svc[i] };
    sent[i] = now_ns();
    send(sk, &m, sizeof m, 0);
  }
  pthread_join(rt, NULL);
  FILE *f = fopen(out, "wb");
  // per request: scheduled, sent, server start, server end, received (ns), service asked, worker
  for (long i = 0; i < n; i++) {
    uint64_t row[7] = { t0 + arr[i], sent[i], got[i].start_ns, got[i].end_ns, recvd[i], svc[i], got[i].worker };
    fwrite(row, 8, 7, f);
  }
  fclose(f);
  fprintf(stderr, "received %ld of %ld\n", ra.count, n);
  return ra.count == n ? 0 : 2;
}

int main(int argc, char **argv) {
  if (argc >= 5 && !strcmp(argv[1], "server")) return server(argv[2], atoi(argv[3]), atoi(argv[4]));
  if (argc >= 11 && !strcmp(argv[1], "client")) return client(argc, argv);
  fprintf(stderr, "usage: see header\n"); return 1;
}
