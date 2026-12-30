/* Which buffers does this kernel's GRO make of a given row of packets?
 *
 * Reads one row per line (see sequences.mjs), writes its packets into a TAP
 * device whose NAPI runs in a thread, and prints the buffers that a packet
 * socket behind GRO sees: "0,1,2 3 4,5". The writer has a real-time priority
 * on the same CPU as the NAPI thread, so a whole row waits in the device's
 * queue before one poll takes it.  Usage: gro <tap> <cpu> [out] < rows > buffers
 *
 * With [out], a second TAP device to which the kernel routes the packets, it
 * also compares what leaves with what came. Forwarding may change the time to
 * live and the IP checksum. Every other byte has to be the same.
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dirent.h>
#include <err.h>
#include <fcntl.h>
#include <linux/if_ether.h>
#include <linux/if_packet.h>
#include <linux/if_tun.h>
#include <net/if.h>
#include <poll.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <unistd.h>

#define HEADERS (14 + 20 + 32)
#define MAX_ROW 64

static unsigned char mac[6];

static unsigned sum(const void *p, int n, unsigned s)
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

/* The packet's place in the row goes into the first two payload bytes. An
 * empty packet has it in the urgent pointer, which means nothing without URG. */
static int frame(unsigned char *f, int at, const unsigned *v)
{
	unsigned flow = v[0], seq = v[1], len = v[2], flags = v[3];
	unsigned char *ip = f + 14, *tcp = ip + 20;

	memset(f, 0, HEADERS);
	memcpy(f, mac, 6);
	f[6] = 2; f[11] = 9;
	put16(f + 12, ETH_P_IP);
	ip[0] = 0x45; put16(ip + 2, 52 + len); put16(ip + 4, v[5]); put16(ip + 6, 0x4000);
	ip[8] = v[6]; ip[9] = 6;
	put32(ip + 12, 0x0a4d0002); put32(ip + 16, 0x0a4d0909);
	put16(ip + 10, ~sum(ip, 20, 0) & 0xffff);
	put16(tcp, 40000 + flow); put16(tcp + 2, 80); put32(tcp + 4, seq); put32(tcp + 8, v[4]);
	tcp[12] = 8 << 4; tcp[13] = 0x10 | flags; put16(tcp + 14, 500); 
	if (!len) put16(tcp + 18, at);
	tcp[20] = tcp[21] = 1; tcp[22] = 8; tcp[23] = 10; put32(tcp + 24, v[7]); put32(tcp + 28, 1);
	memset(tcp + 32, 0x5a, len);
	if (len >= 2) put16(tcp + 32, at);
	put16(tcp + 16, ~sum(tcp, 32 + len, sum(ip + 12, 8, 6 + 32 + len)) & 0xffff);
	return HEADERS + len;
}

static pid_t napi_thread(const char *dev)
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

static int place(const unsigned char *f, int size)
{
	return size > HEADERS ? f[HEADERS] << 8 | f[HEADERS + 1] : f[52] << 8 | f[53];
}

static int open_tap(const char *name, int flags, struct ifreq *r)
{
	int fd = open("/dev/net/tun", O_RDWR | O_NONBLOCK), ctl = socket(AF_INET, SOCK_DGRAM, 0);

	memset(r, 0, sizeof *r);
	r->ifr_flags = IFF_TAP | IFF_NO_PI | flags;
	strcpy(r->ifr_name, name);
	if (fd < 0 || ioctl(fd, TUNSETIFF, r)) err(1, "tap %s", name);
	close(ctl);
	return fd;
}

int main(int argc, char **argv)
{
	const char *dev = argv[1];
	int cpu = atoi(argv[2]), big = 1 << 26, on = 1;
	struct ifreq r;
	int leaves = argc > 3 ? open_tap(argv[3], 0, &r) : -1, same = 0, changed = 0;
	int tap = open_tap(dev, IFF_NAPI, &r), ctl = socket(AF_INET, SOCK_DGRAM, 0);
	char path[128];
	FILE *f;

	ioctl(ctl, SIOCGIFHWADDR, &r); memcpy(mac, r.ifr_hwaddr.sa_data, 6);
	r.ifr_flags = IFF_UP; ioctl(ctl, SIOCSIFFLAGS, &r);
	ioctl(ctl, SIOCGIFINDEX, &r);
	snprintf(path, sizeof path, "/sys/class/net/%s/threaded", dev);
	if (!(f = fopen(path, "w")) || fputs("1", f) < 0 || fclose(f)) err(1, "%s", path);

	int in = socket(AF_PACKET, SOCK_RAW, htons(ETH_P_IP));
	struct sockaddr_ll at = { .sll_family = AF_PACKET, .sll_protocol = htons(ETH_P_IP), .sll_ifindex = r.ifr_ifindex };
	setsockopt(in, SOL_SOCKET, SO_RCVBUFFORCE, &big, sizeof big);
	setsockopt(in, SOL_PACKET, PACKET_IGNORE_OUTGOING, &on, sizeof on);
	if (bind(in, (void *)&at, sizeof at)) err(1, "bind");

	cpu_set_t set; CPU_ZERO(&set); CPU_SET(cpu, &set);
	struct sched_param fifo = { .sched_priority = 50 };
	if (sched_setaffinity(napi_thread(dev), sizeof set, &set) || sched_setaffinity(0, sizeof set, &set) ||
	    sched_setscheduler(0, SCHED_FIFO, &fifo)) err(1, "sched");

	static char line[1 << 16];
	static unsigned char out[MAX_ROW * 2][2048], buf[1 << 17];
	unsigned len[MAX_ROW * 2];
	while (fgets(line, sizeof line, stdin)) {
		int n = 0, waiting = 0, first = 1;
		for (char *t = strtok(line, " \n"), *next; ; t = next) {
			next = t ? strtok(NULL, " \n") : NULL;
			if (t && *t != '|') {
				unsigned v[8];
				if (sscanf(t, "%u:%u:%u:%u:%u:%u:%u:%u", v, v+1, v+2, v+3, v+4, v+5, v+6, v+7) != 8) errx(1, "bad packet %s", t);
				len[n] = v[2];
				int size = frame(out[n], n, v);
				if (write(tap, out[n++], size) != size) err(1, "write");
				waiting++;
			}
			/* End of a poll, or of the row: read until every packet is accounted for. */
			while ((!t || *t == '|') && waiting > 0) {
				struct pollfd p = { in, POLLIN };
				if (poll(&p, 1, 2000) != 1) errx(1, "%d packets missing", waiting);
				int got = recv(in, buf, sizeof buf, 0), off = HEADERS;
				if (got < HEADERS) err(1, "recv");
				int port = buf[34] << 8 | buf[35], k = place(buf, got);
				if (port < 40000 || port > 40100) continue;
				printf("%s%d", first ? "" : " ", k); first = 0; waiting--;
				for (off += len[k]; off < got; off += len[k]) {
					k = buf[off] << 8 | buf[off + 1];
					printf(",%d", k); waiting--;
				}
			}
			if (!t) break;
		}
		putchar('\n');
		for (int left = leaves < 0 ? 0 : n; left > 0; ) {
			struct pollfd p = { leaves, POLLIN };
			if (poll(&p, 1, 2000) != 1) errx(1, "%d packets never left", left);
			int got = read(leaves, buf, sizeof buf), port = buf[34] << 8 | buf[35];
			if (buf[23] != 6 || port < 40000 || port > 40100) continue;
			int k = place(buf, got);
			buf[22]++; memcpy(buf + 24, out[k] + 24, 2);
			got == (int)(HEADERS + len[k]) && !memcmp(buf + 14, out[k] + 14, got - 14) ? same++ : changed++;
			left--;
		}
	}
	if (leaves >= 0) fprintf(stderr, "%d packets left as they came, %d changed\n", same, changed);
	return 0;
}
