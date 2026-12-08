// linkem: a two-namespace link emulator built on TUN devices, with one
// targeted packet drop.
//
// The kernel in the test machine has no netem, so this program plays the
// link: every IP packet one namespace sends comes out of its TUN device, waits
// for its turn on a rate-limited "wire" (serialization at --rate-mbit), then
// for the one-way propagation delay (--delay-ms), and is written into the
// other namespace's TUN device. Both TCP endpoints are the real Linux stack;
// only the wire between them is emulated. A packet that would wait behind more
// than --queue-kb of earlier packets is dropped (drop-tail).
//
// Differences from ../http-experiments/linkem.c:
//   * namespaces are given as paths (/proc/<pid>/ns/net), and linkem itself
//     brings up lo and assigns the point-to-point addresses with ioctl(), so
//     neither iproute2 nor pyroute2 is needed;
//   * targeted loss: after the line "arm N" on stdin, linkem counts the b->a
//     (server to client) packets of at least 1000 bytes (data segments, not
//     pure ACKs) and drops the one numbered N (1-based), once; "disarm"
//     cancels it. Each drop is printed to stdout as
//     {"drop": n, "t_ns": CLOCK_MONOTONIC};
//   * --pcap FILE records every b->a packet as it leaves the wire into a's
//     TUN device (nanosecond pcap, raw IPv4, CLOCK_MONOTONIC timestamps), and
//     every queue drop in that direction is printed as {"qdrop": t_ns}.
//
// Build:  cc -O2 -Wall -o linkem linkem.c
// Run:    see run.py.

#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/if.h>
#include <linux/if_tun.h>
#include <linux/sockios.h>
#include <netinet/in.h>
#include <poll.h>
#include <sched.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#define MAXPKT 2048
#define RING 65536
#define DATA_MIN 1000

typedef struct {
  uint64_t due;   // ns, when the packet leaves the far end of the wire
  uint64_t start; // ns, when its first bit goes onto the wire
  uint16_t len;
  uint8_t data[MAXPKT];
} pkt_t;

typedef struct {
  int in, out;            // read from `in`, write to `out`
  pkt_t *ring;
  size_t head, tail;      // packets in [head, tail)
  uint64_t wire_free;     // ns, when the wire finishes the last queued packet
  uint64_t delay_ns;
  double ns_per_byte;
  uint64_t queue_bytes;
  uint64_t sent, dropped, bytes;
  int lossy;              // targeted drop applies to this direction
} dir_t;

static volatile sig_atomic_t stop;
static void on_signal(int s) { (void)s; stop = 1; }

static int armed;
static FILE *pcap;
static uint64_t data_count, drop_nth, injected;

static uint64_t now_ns(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (uint64_t)ts.tv_sec * 1000000000ull + ts.tv_nsec;
}

static void set_addr(int s, const char *dev, unsigned long req, const char *ip) {
  struct ifreq ifr;
  memset(&ifr, 0, sizeof ifr);
  strncpy(ifr.ifr_name, dev, IFNAMSIZ - 1);
  struct sockaddr_in *sin = (struct sockaddr_in *)&ifr.ifr_addr;
  sin->sin_family = AF_INET;
  inet_pton(AF_INET, ip, &sin->sin_addr);
  if (ioctl(s, req, &ifr) < 0) { perror("ioctl addr"); exit(1); }
}

static void set_up(int s, const char *dev, int mtu) {
  struct ifreq ifr;
  memset(&ifr, 0, sizeof ifr);
  strncpy(ifr.ifr_name, dev, IFNAMSIZ - 1);
  if (mtu) {
    ifr.ifr_mtu = mtu;
    if (ioctl(s, SIOCSIFMTU, &ifr) < 0) { perror("SIOCSIFMTU"); exit(1); }
    ifr.ifr_qlen = 20000;
    if (ioctl(s, SIOCSIFTXQLEN, &ifr) < 0) { perror("SIOCSIFTXQLEN"); exit(1); }
  }
  if (ioctl(s, SIOCGIFFLAGS, &ifr) < 0) { perror("SIOCGIFFLAGS"); exit(1); }
  ifr.ifr_flags |= IFF_UP | IFF_RUNNING;
  if (ioctl(s, SIOCSIFFLAGS, &ifr) < 0) { perror("SIOCSIFFLAGS"); exit(1); }
}

// Enter the namespace at `nspath`, create the TUN device `dev` there, bring up
// lo and `dev`, and give `dev` the point-to-point pair local -> peer.
static int open_tun_in_ns(const char *nspath, const char *dev, const char *local, const char *peer) {
  int nsfd = open(nspath, O_RDONLY);
  if (nsfd < 0 || setns(nsfd, CLONE_NEWNET) < 0) { perror(nspath); exit(1); }
  close(nsfd);
  int fd = open("/dev/net/tun", O_RDWR | O_NONBLOCK);
  if (fd < 0) { perror("/dev/net/tun"); exit(1); }
  struct ifreq ifr;
  memset(&ifr, 0, sizeof ifr);
  ifr.ifr_flags = IFF_TUN | IFF_NO_PI;
  strncpy(ifr.ifr_name, dev, IFNAMSIZ - 1);
  if (ioctl(fd, TUNSETIFF, &ifr) < 0) { perror("TUNSETIFF"); exit(1); }
  int s = socket(AF_INET, SOCK_DGRAM, 0);
  set_up(s, "lo", 0);
  set_addr(s, dev, SIOCSIFADDR, local);
  set_addr(s, dev, SIOCSIFDSTADDR, peer);
  set_up(s, dev, 1500);
  close(s);
  return fd;
}

// Bytes queued ahead of a packet arriving now: everything not yet on the wire.
static uint64_t backlog_bytes(dir_t *d, uint64_t t) {
  if (d->wire_free <= t) return 0;
  return (uint64_t)((d->wire_free - t) / d->ns_per_byte);
}

static void ingest(dir_t *d) {
  for (;;) {
    size_t used = d->tail - d->head;
    if (used >= RING) { // ring full: drain the device and count drops
      uint8_t junk[MAXPKT];
      if (read(d->in, junk, sizeof junk) < 0) return;
      d->dropped++;
      continue;
    }
    pkt_t *p = &d->ring[d->tail % RING];
    ssize_t n = read(d->in, p->data, MAXPKT);
    if (n <= 0) return;
    uint64_t t = now_ns();
    if (d->lossy && n >= DATA_MIN) {
      data_count++;
      if (armed && data_count == drop_nth) {
        armed = 0;
        injected++;
        printf("{\"drop\": %llu, \"len\": %zd, \"t_ns\": %llu}\n", (unsigned long long)data_count, n,
               (unsigned long long)t);
        fflush(stdout);
        continue;
      }
    }
    if (backlog_bytes(d, t) + (uint64_t)n > d->queue_bytes) {
      d->dropped++;
      if (d->lossy) { printf("{\"qdrop\": %llu}\n", (unsigned long long)t); fflush(stdout); }
      continue;
    }
    p->len = (uint16_t)n;
    p->start = d->wire_free > t ? d->wire_free : t;
    d->wire_free = p->start + (uint64_t)(n * d->ns_per_byte);
    p->due = d->wire_free + d->delay_ns;
    d->tail++;
  }
}

static uint64_t deliver(dir_t *d) { // returns next due time, or 0 if empty
  uint64_t t = now_ns();
  while (d->head < d->tail) {
    pkt_t *p = &d->ring[d->head % RING];
    if (p->due > t) return p->due;
    if (write(d->out, p->data, p->len) < 0 && errno != EAGAIN) perror("write");
    if (pcap && d->lossy) {
      uint32_t rec[4] = {(uint32_t)(t / 1000000000ull), (uint32_t)(t % 1000000000ull), p->len, p->len};
      fwrite(rec, sizeof rec, 1, pcap);
      fwrite(p->data, 1, p->len, pcap);
    }
    d->sent++;
    d->bytes += p->len;
    d->head++;
  }
  return 0;
}

int main(int argc, char **argv) {
  const char *ns_a = NULL, *ns_b = NULL;
  double delay_ms = 25, rate_mbit = 100, queue_kb = 1024;
  for (int i = 1; i + 1 < argc; i += 2) {
    if (!strcmp(argv[i], "--delay-ms")) delay_ms = atof(argv[i + 1]);
    else if (!strcmp(argv[i], "--rate-mbit")) rate_mbit = atof(argv[i + 1]);
    else if (!strcmp(argv[i], "--queue-kb")) queue_kb = atof(argv[i + 1]);
    else if (!strcmp(argv[i], "--ns-a")) ns_a = argv[i + 1];
    else if (!strcmp(argv[i], "--ns-b")) ns_b = argv[i + 1];
    else if (!strcmp(argv[i], "--pcap")) {
      pcap = fopen(argv[i + 1], "wb");
      if (!pcap) { perror(argv[i + 1]); return 1; }
      // nanosecond-resolution pcap header, LINKTYPE_RAW (101)
      uint32_t hdr[6] = {0xa1b23c4d, 0x00040002, 0, 0, 65535, 101};
      fwrite(hdr, sizeof hdr, 1, pcap);
    }
    else { fprintf(stderr, "unknown option %s\n", argv[i]); return 2; }
  }
  if (!ns_a || !ns_b) { fprintf(stderr, "need --ns-a and --ns-b\n"); return 2; }
  // a is the client (10.30.0.1), b the server (10.30.0.2).
  int fa = open_tun_in_ns(ns_a, "tun0", "10.30.0.1", "10.30.0.2");
  int fb = open_tun_in_ns(ns_b, "tun1", "10.30.0.2", "10.30.0.1");
  dir_t d[2];
  for (int k = 0; k < 2; k++) {
    memset(&d[k], 0, sizeof d[k]);
    d[k].ring = calloc(RING, sizeof(pkt_t));
    d[k].delay_ns = (uint64_t)(delay_ms * 1e6);
    d[k].ns_per_byte = 8e3 / rate_mbit; // 8 bits per byte, rate in Mbit/s -> ns
    d[k].queue_bytes = (uint64_t)(queue_kb * 1024);
  }
  d[0].in = fa; d[0].out = fb; // a -> b
  d[1].in = fb; d[1].out = fa; // b -> a
  d[1].lossy = 1;
  struct sigaction sa;
  memset(&sa, 0, sizeof sa);
  sa.sa_handler = on_signal;
  sigaction(SIGTERM, &sa, NULL);
  sigaction(SIGINT, &sa, NULL);
  fprintf(stderr, "linkem: one-way delay %.3f ms, %.1f Mbit/s, queue %.0f KiB\n", delay_ms, rate_mbit, queue_kb);
  printf("{\"ready\": true}\n");
  fflush(stdout);
  struct pollfd pfd[3] = {{.fd = fa, .events = POLLIN}, {.fd = fb, .events = POLLIN}, {.fd = 0, .events = POLLIN}};
  char cmd[64];
  size_t cmdlen = 0;
  while (!stop) {
    uint64_t n0 = deliver(&d[0]), n1 = deliver(&d[1]);
    uint64_t next = n0 && n1 ? (n0 < n1 ? n0 : n1) : (n0 ? n0 : n1);
    struct timespec ts, *tp = NULL;
    if (next) {
      uint64_t t = now_ns();
      uint64_t wait = next > t ? next - t : 0;
      ts.tv_sec = wait / 1000000000ull;
      ts.tv_nsec = wait % 1000000000ull;
      tp = &ts;
    }
    if (ppoll(pfd, 3, tp, NULL) < 0 && errno != EINTR) { perror("ppoll"); break; }
    if (pfd[0].revents & POLLIN) ingest(&d[0]);
    if (pfd[1].revents & POLLIN) ingest(&d[1]);
    if (pfd[2].revents & (POLLIN | POLLHUP)) { // control commands, one per line
      char c;
      if (read(0, &c, 1) <= 0) { pfd[2].fd = -1; continue; }
      if (c != '\n') { if (cmdlen < sizeof cmd - 1) cmd[cmdlen++] = c; continue; }
      cmd[cmdlen] = 0;
      cmdlen = 0;
      unsigned long long nth;
      if (sscanf(cmd, "arm %llu", &nth) == 1) { armed = 1; drop_nth = nth; data_count = 0; }
      else { armed = 0; data_count = 0; }
      printf("{\"armed\": %s, \"nth\": %llu}\n", armed ? "true" : "false", (unsigned long long)drop_nth);
      fflush(stdout);
    }
  }
  if (pcap) fclose(pcap);
  fprintf(stderr, "linkem: a->b %llu pkts (%llu dropped), b->a %llu pkts (%llu queue drops, %llu injected)\n",
          (unsigned long long)d[0].sent, (unsigned long long)d[0].dropped,
          (unsigned long long)d[1].sent, (unsigned long long)d[1].dropped, (unsigned long long)injected);
  return 0;
}
