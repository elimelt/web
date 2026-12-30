// send probe <addr> <n> <interval us> <priority>  n 60-byte frames, stamped, evenly spaced
// send bulk <addr> <seconds> <sndbuf bytes>       full-size UDP packets as fast as the socket takes them
// send tcp <addr> <seconds> <flows> <cc>          bulk TCP connections, prints bytes sent
// send sink                                       accepts and drains TCP connections
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static uint64_t now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000ull + t.tv_nsec; }
static struct sockaddr_in to(const char *a, int port) { struct sockaddr_in s = { AF_INET, htons(port) }; inet_pton(AF_INET, a, &s.sin_addr); return s; }
static void *drain(void *p) { int s = (long)p; static __thread char b[1 << 18]; while (recv(s, b, sizeof b, 0) > 0); close(s); return 0; }

int main(int argc, char **argv)
{
	static char buf[1 << 18];
	if (!strcmp(argv[1], "sink")) {
		alarm(150);   // never outlive the experiment
		int l = socket(AF_INET, SOCK_STREAM, 0), one = 1; struct sockaddr_in a = to("0.0.0.0", 7003);
		setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &one, 4);
		if (bind(l, (void *)&a, sizeof a) || listen(l, 512)) return perror("sink"), 1;
		for (;;) { int s = accept(l, 0, 0); pthread_t t; pthread_create(&t, 0, drain, (void *)(long)s); pthread_detach(t); }
	}
	if (!strcmp(argv[1], "probe")) {
		int s = socket(AF_INET, SOCK_DGRAM, 0), n = atoi(argv[3]), prio = atoi(argv[5]);
		struct sockaddr_in a = to(argv[2], 7001); connect(s, (void *)&a, sizeof a);
		if (setsockopt(s, SOL_SOCKET, SO_PRIORITY, &prio, 4)) return perror("prio"), 1;
		struct { uint64_t sent; uint32_t seq; char pad[6]; } __attribute__((packed)) m = {0};
		uint64_t next = now();
		for (int i = 0; i < n; i++) {
			next += atoi(argv[4]) * 1000ull * (500 + rand() % 1000) / 1000;   // uneven, so as not to beat with the link
			struct timespec t = { next / 1000000000, next % 1000000000 };
			clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &t, 0);
			m.seq = i; m.sent = now(); send(s, &m, sizeof m, 0);
		}
		return 0;
	}
	double secs = atof(argv[3]); uint64_t end = now() + secs * 1e9, sent = 0;
	if (!strcmp(argv[1], "bulk")) {
		int s = socket(AF_INET, SOCK_DGRAM, 0), sb = atoi(argv[4]) / 2;
		struct sockaddr_in a = to(argv[2], 7002); connect(s, (void *)&a, sizeof a);
		setsockopt(s, SOL_SOCKET, SO_SNDBUFFORCE, &sb, 4);
		while (now() < end) if (send(s, buf, 1472, 0) > 0) sent += 1472;
	} else {
		int n = atoi(argv[4]); struct pollfd p[1024];
		struct sockaddr_in a = to(argv[2], 7003);
		for (int i = 0; i < n; i++) {
			p[i].fd = socket(AF_INET, SOCK_STREAM, 0); p[i].events = POLLOUT;
			setsockopt(p[i].fd, IPPROTO_TCP, TCP_CONGESTION, argv[5], strlen(argv[5]));
			if (connect(p[i].fd, (void *)&a, sizeof a)) return perror("connect"), 1;
		}
		while (now() < end) {
			poll(p, n, 100);
			for (int i = 0; i < n; i++) if (p[i].revents & POLLOUT) { ssize_t r = send(p[i].fd, buf, sizeof buf, MSG_DONTWAIT); if (r > 0) sent += r; }
		}
	}
	printf("%lu\n", sent);
}
