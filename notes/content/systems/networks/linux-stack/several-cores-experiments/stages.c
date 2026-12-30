// One TCP connection between two namespaces, with each stage of the receiver
// on a CPU of its choice. The sender, in the first namespace, has CPU 0.
// Usage: stages <cpu of the reader> <seconds>     (prints one JSON object)
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <fcntl.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <signal.h>
#include <time.h>
#include <unistd.h>

static char buf[1 << 17];
static void must(int bad, const char *what) { if (bad) { perror(what); exit(1); } }
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static void pin(int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); must(sched_setaffinity(0, sizeof s, &s), "pin"); }
static void enter(const char *ns)
{
	char path[128];
	snprintf(path, sizeof path, "/run/netns/%s", ns);
	int fd = open(path, O_RDONLY);
	must(fd < 0 || setns(fd, CLONE_NEWNET), ns);
}

static void busy(double *out)
{
	FILE *f = fopen("/proc/stat", "r");
	char line[512];
	for (int c = -1; c < 4 && fgets(line, sizeof line, f); c++) {
		unsigned long long v[8];
		if (c < 0) continue;
		sscanf(line, "%*s %llu %llu %llu %llu %llu %llu %llu %llu", v, v + 1, v + 2, v + 3, v + 4, v + 5, v + 6, v + 7);
		out[c] = (v[0] + v[1] + v[2] + v[5] + v[6] + v[7]) / 100.0;
	}
	fclose(f);
}

int main(int argc, char **argv)
{
	int one = 1;
	double secs = atof(argv[2]), b0[4], b1[4];
	struct sockaddr_in at = { .sin_family = AF_INET, .sin_port = htons(5001), .sin_addr.s_addr = inet_addr("10.0.9.2") };
	enter("several-cores-b");
	int l = socket(AF_INET, SOCK_STREAM, 0);
	setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
	must(bind(l, (void *)&at, sizeof at) || listen(l, 1), "listen");
	pid_t kid = fork();
	if (!kid) {
		pin(0);
		enter("several-cores");
		int s = socket(AF_INET, SOCK_STREAM, 0);
		must(connect(s, (void *)&at, sizeof at), "connect");
		while (write(s, buf, sizeof buf) > 0) ;
		_exit(0);
	}
	pin(atoi(argv[1]));
	int c = accept(l, 0, 0);
	double start = now(), t;
	while (now() - start < 0.3) must(read(c, buf, sizeof buf) <= 0, "read");
	unsigned long long bytes = 0, reads = 0;
	busy(b0);
	start = now();
	while ((t = now() - start) < secs) {
		int n = read(c, buf, sizeof buf);
		must(n <= 0, "read");
		bytes += n;
		reads++;
	}
	busy(b1);
	kill(kid, SIGKILL);
	waitpid(kid, 0, 0);
	printf("{\"gbit\":%.3f,\"bytes_per_read\":%.0f,\"busy\":[", bytes * 8 / t / 1e9, (double)bytes / reads);
	for (int i = 0; i < 4; i++) printf("%s%.2f", i ? "," : "", (b1[i] - b0[i]) / t);
	printf("]}\n");
	return 0;
}
