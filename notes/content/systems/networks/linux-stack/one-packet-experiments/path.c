// Asks the resolver one DNS question at a time and stamps each answer's way
// through the kernel with path.bpf.o. Prints one JSON object per answer.
//
//   path <reader> <answers> <reader-cpu> <irq> <stamps> [resolver]
//
// reader: sleep  it sleeps in recv()
//         awake  the same, with a SCHED_IDLE task that keeps its CPU from
//                halting and gives way to it at once
//         busy   the same, with an ordinary program computing on its CPU
//         spin   it calls recv(MSG_DONTWAIT) until there is an answer
// stamps: "all", or only the interrupt's ("irq"), or "none"
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <err.h>
#include <errno.h>
#include <net/if.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include "path.h"

#define AS_NAME(id, name) name,
static const char *names[NMARKS] = { "", MARKS(AS_NAME) };

static struct stamp stamps[512];
static int nstamps;

static int on_stamp(void *ctx, void *data, size_t n)
{
	if (nstamps < 512)
		stamps[nstamps++] = *(struct stamp *)data;
	return 0;
}

static unsigned long long now(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec * 1000000000ull + t.tv_nsec;
}

static void pin(int cpu)
{
	cpu_set_t s;
	CPU_ZERO(&s);
	CPU_SET(cpu, &s);
	if (sched_setaffinity(0, sizeof s, &s))
		err(1, "affinity");
}

static volatile unsigned long long *beat;   // written by the neighbour

static pid_t neighbour(int cpu, int idle_class)
{
	pid_t kid = fork();
	if (kid)
		return kid;
	prctl(PR_SET_PDEATHSIG, SIGKILL);
	pin(cpu);
	struct sched_param p = { 0 };
	if (idle_class && sched_setscheduler(0, SCHED_IDLE, &p))
		err(1, "SCHED_IDLE");
	for (;;)
		*beat = now();  // when it last had the CPU
}

// The constants of path.bpf.c, in its order.
struct settings {
	__u32 reader, reader_cpu, ifindex, rx_irq;
	__u16 port;
};

static struct ring_buffer *load(struct settings set, int only_irq)
{
	struct bpf_object *o = bpf_object__open_file("path.bpf.o", NULL);
	if (!o)
		err(1, "path.bpf.o");
	size_t size;
	struct bpf_map *m = bpf_object__find_map_by_name(o, ".rodata");
	memcpy(bpf_map__initial_value(m, &size), &set, sizeof set);
	struct bpf_program *p;
	bpf_object__for_each_program(p, o)
		if (only_irq && strcmp(bpf_program__name(p), "irq_in"))
			bpf_program__set_autoload(p, false);
	if (bpf_object__load(o))
		errx(1, "load");
	bpf_object__for_each_program(p, o)
		if (bpf_program__autoload(p) && !bpf_program__attach(p))
			errx(1, "attach %s", bpf_program__name(p));
	int fd = bpf_object__find_map_fd_by_name(o, "rb");
	return ring_buffer__new(fd, on_stamp, NULL, NULL);
}

int main(int argc, char **argv)
{
	if (argc < 6)
		errx(1, "path <reader> <answers> <reader-cpu> <irq> <stamps> [resolver]");
	const char *mode = argv[1], *which = argv[5];
	int n = atoi(argv[2]), cpu = atoi(argv[3]), irq = atoi(argv[4]);
	const char *resolver = argc > 6 ? argv[6] : "203.0.113.53";
	int spin = !strcmp(mode, "spin");

	int s = socket(AF_INET, SOCK_DGRAM, 0);
	struct sockaddr_in to = { .sin_family = AF_INET, .sin_port = htons(53) }, me;
	socklen_t len = sizeof me;
	inet_pton(AF_INET, resolver, &to.sin_addr);
	if (connect(s, (void *)&to, sizeof to))
		err(1, "connect");
	getsockname(s, (void *)&me, &len);
	struct timeval tv = { .tv_usec = 50000 };   // then the answer is lost
	setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
	mlockall(MCL_CURRENT | MCL_FUTURE);

	beat = mmap(NULL, 4096, PROT_READ | PROT_WRITE,
		    MAP_SHARED | MAP_ANONYMOUS, -1, 0);
	if (beat == MAP_FAILED)
		err(1, "mmap");
	pid_t kid = 0;
	if (!strcmp(mode, "awake") || !strcmp(mode, "busy"))
		kid = neighbour(cpu, !strcmp(mode, "awake"));
	pin(cpu);

	struct ring_buffer *rb = NULL;
	if (strcmp(which, "none")) {
		struct settings set = { gettid(), cpu, if_nametoindex("eth0"), irq,
					ntohs(me.sin_port) };
		rb = load(set, !strcmp(which, "irq"));
	}

	// One question: the address of github.com. The first two bytes number it.
	unsigned char q[] = "\0\0\1\0\0\1\0\0\0\0\0\0\6github\3com\0\0\1\0\1";
	unsigned char buf[2048];
	int qlen = sizeof q - 1;

	for (int i = -5; i < n; i++) {   // the first five only warm up
		usleep(33000);  // 30 a second: the resolver drops more than 50
		if (rb)
			ring_buffer__consume(rb);
		while (recv(s, buf, sizeof buf, MSG_DONTWAIT) > 0)
			;       // an answer that came too late
		nstamps = 0;
		q[0] = i >> 8;
		q[1] = i;
		unsigned long long sent = now();
		if (send(s, q, qlen, 0) != qlen)
			err(1, "send");
		int r;
		do
			r = recv(s, buf, sizeof buf, spin ? MSG_DONTWAIT : 0);
		while (spin && r < 0 && errno == EAGAIN && now() - sent < 50000000ull);
		unsigned long long back = now(), other = *beat;

		if (r < 2 || buf[0] != q[0] || buf[1] != q[1]) {
			fprintf(stderr, "lost %d\n", i);
			continue;
		}
		usleep(300);            // CPU 2 may not have finished yet
		if (rb)
			ring_buffer__consume(rb);
		if (i < 0)
			continue;
		printf("{\"i\":%d,\"bytes\":%d,\"rtt\":%llu,\"beat\":%lld,\"stamps\":[",
		       i, r, back - sent, other ? (long long)(other - sent) : 0);
		for (int k = 0; k < nstamps; k++)
			printf("%s[\"%s\",%lld,%u,%llu,%llu]", k ? "," : "",
			       names[stamps[k].mark],
			       (long long)(stamps[k].ns - sent),
			       stamps[k].cpu, stamps[k].a, stamps[k].b);
		printf("]}\n");
	}
	if (kid) {
		kill(kid, SIGKILL);
		waitpid(kid, NULL, 0);
	}
	return 0;
}
