/* What does receiving the same bytes cost, in one buffer or in many?
 *
 * A TCP connection between a real listening socket and this program, which
 * plays the sender through a TAP device. It writes 45 packets of 1,448 bytes,
 * waits until the reader has them all, and repeats. Everything the receiving
 * kernel does runs in two threads on one CPU: the device's NAPI thread
 * (GRO, IP, TCP, acknowledgements) and the reader (recv, copying, freeing).
 * The sum of their CPU time is the result (cpu, in ns a packet). It is
 * checked against the clock: from the last packet written until the reader has
 * everything (wall). Don't trust the shares of the two threads: they add up,
 * but a profile put part of the reader's share into the NAPI thread.
 *
 * To end a buffer every k packets, the IP identification skips a number
 * there. GRO minds, and nothing after it looks at that field.
 *
 * Usage: price <tap> <cpu> <k> <batches> [swap=<n>] [off] [sum] [trunc]
 *   swap  exchange two neighbours in n of the 15 threes of each 45 instead,
 *         so that 1, 3, 5, 15 swaps make 4, 10, 16, 45 buffers
 *   off   switch GRO off
 *   sum   leave the TCP checksums for the kernel to verify, as if the card hadn't
 *   trunc the reader calls recv with MSG_TRUNC, which discards the bytes uncopied
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dirent.h>
#include <err.h>
#include <fcntl.h>
#include <linux/ethtool.h>
#include <linux/if_ether.h>
#include <linux/if_tun.h>
#include <linux/sockios.h>
#include <linux/virtio_net.h>
#include <net/if.h>
#include <poll.h>
#include <pthread.h>
#include <sched.h>
#include <semaphore.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#define MSS 1448
#define BATCH 45
#define HEADERS (14 + 20 + 32)
#define VNET 10
#define ISN 1000

static unsigned char mac[6];
static unsigned ack_of, tsval;
static unsigned short id, port;
static int checked = 1, trunc, tap;
static long long total, reader_ns;
static sem_t all_read;

static unsigned sum(const void *p, int n, unsigned long s)
{
	const unsigned char *b = p;

	for (int i = 0; i < n; i += 2)
		s += b[i] << 8 | (i + 1 < n ? b[i + 1] : 0);
	while (s >> 16)
		s = (s & 0xffff) + (s >> 16);
	return s;
}
static void put16(unsigned char *p, unsigned v) { p[0] = v >> 8; p[1] = v; }
static void put32(unsigned char *p, unsigned v) { put16(p, v >> 16); put16(p + 2, v); }
static unsigned get32(const unsigned char *p) { return (unsigned)p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }

static int packet(unsigned char *b, unsigned seq, unsigned ack, int flags, int len, unsigned short ident)
{
	unsigned char *f = b + VNET, *ip = f + 14, *tcp = ip + 20;
	struct virtio_net_hdr *v = (void *)b;
	int syn = flags & 2, opt = syn ? 20 : 12;

	memset(b, 0, VNET + HEADERS + 8);
	if (checked) *v = (struct virtio_net_hdr){ .flags = VIRTIO_NET_HDR_F_NEEDS_CSUM, .csum_start = 34, .csum_offset = 16 };
	memcpy(f, mac, 6); f[6] = 2; f[11] = 9; put16(f + 12, ETH_P_IP);
	ip[0] = 0x45; put16(ip + 2, 40 + opt + len); put16(ip + 4, ident); put16(ip + 6, 0x4000);
	ip[8] = 64; ip[9] = 6; put32(ip + 12, 0x0a4d0002); put32(ip + 16, 0x0a4d0001);
	put16(ip + 10, ~sum(ip, 20, 0) & 0xffff);
	put16(tcp, port); put16(tcp + 2, 5001); put32(tcp + 4, seq); put32(tcp + 8, ack);
	tcp[12] = (20 + opt) / 4 << 4; tcp[13] = flags; put16(tcp + 14, 65535);
	unsigned char *o = tcp + 20;
	if (syn) { o[0] = 2; o[1] = 4; put16(o + 2, 1460); o[4] = 4; o[5] = 2; o[6] = 8; o[7] = 10; put32(o + 8, tsval); o[16] = 1; o[17] = 3; o[18] = 3; o[19] = 7; }
	else { o[0] = o[1] = 1; o[2] = 8; o[3] = 10; put32(o + 4, tsval); }
	unsigned s = sum(ip + 12, 8, 6 + 20 + opt + len);
	put16(tcp + 16, checked ? s : ~sum(tcp, 20 + opt + len, s) & 0xffff);
	return VNET + 34 + 20 + opt + len;
}

static int napi_thread(const char *dev)
{
	char want[32], name[64], path[300];
	struct dirent *e;
	DIR *d = opendir("/proc");

	snprintf(want, sizeof want, "napi/%s-", dev);
	while ((e = readdir(d))) {
		snprintf(path, sizeof path, "/proc/%s/comm", e->d_name);
		FILE *f = fopen(path, "r");
		if (!f) continue;
		if (fgets(name, sizeof name, f) && !strncmp(name, want, strlen(want))) { fclose(f); return atoi(e->d_name); }
		fclose(f);
	}
	errx(1, "no NAPI thread for %s", dev);
}
static long long cpu_time(int tid)
{
	char path[64];
	long long ns = 0;
	snprintf(path, sizeof path, "/proc/%d/schedstat", tid);
	FILE *f = fopen(path, "r");
	if (!f || fscanf(f, "%lld", &ns) != 1) err(1, "%s", path);
	fclose(f);
	return ns;
}
static long long mine(void)
{
	struct timespec t;
	clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t);
	return t.tv_sec * 1000000000LL + t.tv_nsec;
}

static long long now(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec * 1000000000LL + t.tv_nsec;
}

static void *reader(void *arg)
{
	static char buf[1 << 17];
	int s = accept(*(int *)arg, NULL, NULL);
	long long got = 0, start;

	sem_post(&all_read);
	start = mine();
	while (got < total) {
		int n = recv(s, buf, sizeof buf, trunc);
		if (n <= 0) err(1, "recv");
		got += n;
		if (got % (BATCH * MSS) == 0) { reader_ns = mine() - start; sem_post(&all_read); }
	}
	return NULL;
}

/* Reads what the kernel sent; returns the number of packets. */
static int answers(int wait_ms, unsigned *seq)
{
	static unsigned char b[4096];
	struct pollfd p = { tap, POLLIN };
	int n = 0;

	while (poll(&p, 1, wait_ms) == 1) {
		int got = read(tap, b, sizeof b);
		if (got < VNET + 54 || b[VNET + 23] != 6) continue;
		if (seq) {
			/* The last run's connection may still be saying goodbye. */
			if ((b[VNET + 36] << 8 | b[VNET + 37]) != port || b[VNET + 47] != 0x12) continue;
			*seq = get32(b + VNET + 38);
		}
		n++;
		wait_ms = 0;
	}
	return n;
}

int main(int argc, char **argv)
{
	const char *dev = argv[1];
	int cpu = atoi(argv[2]), k = atoi(argv[3]), swap = 0, off = 0, on = 1, buf = 4 << 20;
	long batches = atol(argv[4]), acks = 0;
	struct ifreq r = { .ifr_flags = IFF_TAP | IFF_NO_PI | IFF_NAPI | IFF_VNET_HDR };
	int ctl = socket(AF_INET, SOCK_DGRAM, 0), l = socket(AF_INET, SOCK_STREAM, 0);

	for (int i = 5; i < argc; i++) {
		if (!strcmp(argv[i], "off")) off = 1;
	 	if (!strncmp(argv[i], "swap=", 5)) swap = atoi(argv[i] + 5);
		if (!strcmp(argv[i], "sum")) checked = 0;
		if (!strcmp(argv[i], "trunc")) trunc = MSG_TRUNC;
	}
	tap = open("/dev/net/tun", O_RDWR | O_NONBLOCK);
	strcpy(r.ifr_name, dev);
	if (tap < 0 || ioctl(tap, TUNSETIFF, &r)) err(1, "tap");
	ioctl(ctl, SIOCGIFHWADDR, &r); memcpy(mac, r.ifr_hwaddr.sa_data, 6);

	char path[128];
	snprintf(path, sizeof path, "/sys/class/net/%s/threaded", dev);
	int th = open(path, O_WRONLY);
	if (th < 0 || write(th, "1", 1) != 1) err(1, "%s", path);
	struct ethtool_value gro = { ETHTOOL_SGRO, !off };
	r.ifr_data = (void *)&gro;
	if (ioctl(ctl, SIOCETHTOOL, &r)) err(1, "ethtool");

	struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(5001), .sin_addr.s_addr = htonl(0x0a4d0001) };
	setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
	setsockopt(l, SOL_SOCKET, SO_RCVBUFFORCE, &buf, sizeof buf);
	if (bind(l, (void *)&a, sizeof a) || listen(l, 1)) err(1, "listen");

	int napi = napi_thread(dev);
	cpu_set_t set; CPU_ZERO(&set); CPU_SET(cpu, &set);
	struct sched_param fifo = { .sched_priority = 50 };
	pthread_t t;
	total = (long long)batches * BATCH * MSS;
	sem_init(&all_read, 0, 0);
	if (sched_setaffinity(napi, sizeof set, &set) || sched_setaffinity(0, sizeof set, &set)) err(1, "affinity");
	pthread_create(&t, NULL, reader, &l);
	if (sched_setscheduler(0, SCHED_FIFO, &fifo)) err(1, "fifo");

	static unsigned char f[BATCH][2048];
	port = 20000 + getpid() % 40000;
	unsigned theirs = 0, seq = ISN + 1;
	tsval = 1;
	if (write(tap, f[0], packet(f[0], ISN, 0, 2, 0, id++)) < 0) err(1, "write");
	if (!answers(4000, &theirs)) errx(1, "no SYN, ACK");
	if (write(tap, f[0], packet(f[0], seq, ack_of = theirs + 1, 16, 0, id++)) < 0) err(1, "write");
	sem_wait(&all_read);

	/* The first fifth warms up, and isn't counted. */
	long long n0 = 0, r0 = 0, wall = 0;
	long warm = batches / 5;
	for (long b = 0; b < batches; b++) {
		if (b == warm) { n0 = cpu_time(napi); r0 = reader_ns; acks = 0; wall = 0; }
		int size = 0;
		for (int i = 0; i < BATCH; i++, seq += MSS) {
			if (!swap && i % k == 0) id++;
			size = packet(f[i], seq, ack_of, 16, MSS, id++);
		}
		int order[BATCH];
		for (int i = 0; i < BATCH; i++) order[i] = i;
		for (int g = 0; g < swap; g++) {
			int at = g * 15 / swap * 3;
			order[at + 1] = at + 2; order[at + 2] = at + 1;
		}
		for (int i = 0; i < BATCH; i++) {
			int j = order[i];
			if (write(tap, f[j], size) != size) err(1, "write");
		}
		long long from = now();
		sem_wait(&all_read);
		wall += now() - from;
		acks += answers(0, NULL);
	}
	double packets = (double)(batches - warm) * BATCH;
	printf("{\"k\":%d,\"swap\":%d,\"off\":%d,\"sum\":%d,\"trunc\":%d,\"cpu\":%.1f,\"wall\":%.1f,\"acks\":%.2f}\n", k, swap, off, !checked, !!trunc,
	       (cpu_time(napi) - n0 + reader_ns - r0) / packets, wall / packets, acks / (packets / BATCH));
	return 0;
}
