// wait <questions> <resolver>: three ways for a program to wait for an answer, in turn. One line of JSON each.
// One DNS question at a time goes out over eth0, whose card really interrupts. Nothing on eth0 is changed: SO_BUSY_POLL
// belongs to this program's socket. The program is pinned to CPU 1; the card's interrupt goes to another CPU.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <err.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static double at(clockid_t c) { struct timespec t; clock_gettime(c, &t); return t.tv_sec * 1e6 + t.tv_nsec / 1e3; }

static long interrupts(void)   // of eth0's receive queue, all CPUs
{
	char l[512]; long sum = 0; FILE *f = fopen("/proc/interrupts", "r");
	while (fgets(l, sizeof l, f))
		if (strstr(l, "virtio9-input.0")) for (char *t = strtok(strchr(l, ':') + 1, " "); t && *t >= '0' && *t <= '9'; t = strtok(0, " ")) sum += atol(t);
	fclose(f); return sum;
}

static int ask(const char *resolver, int busy_us)   // a socket of its own for each way to wait
{
	int s = socket(AF_INET, SOCK_DGRAM, 0); struct timeval tv = { .tv_sec = 1 };
	struct sockaddr_in to = { .sin_family = AF_INET, .sin_port = htons(53) };
	inet_pton(AF_INET, resolver, &to.sin_addr);
	if (connect(s, (void *)&to, sizeof to)) err(1, "connect");
	setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
	if (busy_us && setsockopt(s, SOL_SOCKET, SO_BUSY_POLL, &busy_us, sizeof busy_us)) err(1, "SO_BUSY_POLL");
	return s;
}

int main(int argc, char **argv)
{
	if (argc < 3) errx(1, "usage: wait <questions> <resolver>");
	int n = atoi(argv[1]); const char *resolver = argv[2];
	enum { SLEEP, POLL, SPIN, WAYS }; const char *name[] = { "sleep", "busy_poll", "spin" };
	int s[] = { ask(resolver, 0), ask(resolver, 1000), ask(resolver, 0) };
	cpu_set_t set; CPU_ZERO(&set); CPU_SET(1, &set); sched_setaffinity(0, sizeof set, &set); mlockall(MCL_CURRENT | MCL_FUTURE);
	unsigned char q[] = "\0\0\1\0\0\1\0\0\0\0\0\0\6github\3com\0\0\1\0\1", b[2048];
	for (int i = -20 * WAYS; i < n * WAYS; i++) {   // in turn; the first 20 warm up, and teach each socket its NAPI
		int w = (i + 20 * WAYS) % WAYS, r;
		usleep(4000); q[0]++; q[1] = i;
		long irq = interrupts(); double t = at(CLOCK_MONOTONIC), c = at(CLOCK_THREAD_CPUTIME_ID);
		if (send(s[w], q, sizeof q - 1, 0) < 0) err(1, "send");
		do r = recv(s[w], b, sizeof b, w == SPIN ? MSG_DONTWAIT : 0);
		while ((r < 0 && w == SPIN && at(CLOCK_MONOTONIC) - t < 1e6) || (r > 1 && memcmp(b, q, 2)));
		double t1 = at(CLOCK_MONOTONIC), c1 = at(CLOCK_THREAD_CPUTIME_ID);
		if (i >= 0) printf("{\"wait\":\"%s\",\"answered\":%d,\"us\":%.1f,\"cpu_us\":%.1f,\"irqs\":%ld}\n", name[w], r > 0, t1 - t, c1 - c, interrupts() - irq);
	}
}
