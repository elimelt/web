// One run of a receiver under a chosen load, between two network namespaces.
//   rx key=value ...
//   rate=100000   packets per second offered, all senders together
//   tx=0,1        the senders' CPUs
//   rx=2          the reading program's CPU
//   work=0        loop turns the reader does for each packet (see `ns_per_turn`)
//   spin=0        1: the reader asks again and again and never sleeps
//   poll=0        1: the reader waits in epoll_wait, which polls the device's
//                 NAPI itself (64 packets at most) and suspends its interrupts
//   usecs=0       how long epoll_wait goes on polling when it finds nothing
//   steal=-1      a CPU on which a loop reads the clock and adds up the gaps
//   dev=          count this device's NAPI polls (default: the CPU's own backlog)
//   secs=1  trace=1  poisson=1
// Prints one JSON line.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <err.h>
#include <errno.h>
#include <linux/genetlink.h>
#include <linux/netlink.h>
#include <fcntl.h>
#include <math.h>
#include <net/if.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include <x86intrin.h>

// From include/uapi/linux/{netdev,eventpoll}.h of 6.18; older headers lack them.
enum { NETDEV_A_NAPI_ID = 2, NETDEV_A_NAPI_DEFER_HARD_IRQS = 5, NETDEV_A_NAPI_GRO_FLUSH_TIMEOUT, NETDEV_A_NAPI_IRQ_SUSPEND_TIMEOUT };
enum { NETDEV_CMD_NAPI_SET = 14 };
struct poll_params { __u32 busy_poll_usecs; __u16 busy_poll_budget; __u8 prefer_busy_poll, pad; };
#ifndef EPIOCSPARAMS
#define EPIOCSPARAMS _IOW(0x8A, 0x01, struct poll_params)
#endif

#define MAXLAT (1 << 20)
struct shared {
	volatile int go, stop;
	volatile unsigned long sent[4], got, turns, nlat;
	volatile unsigned long gaps, gap_ns, spun_ns, hist[1001];   // gaps by length, in steps of 100 ns
	unsigned lat[MAXLAT];
};
static struct shared *S;

static double rate = 1e5, secs = 1;
static int txs[4], ntx, rxcpu = 2, spin, poll, usecs, steal = -1, trace = 1, poisson = 1;
static unsigned long work;
static char dev[16] = "";

static unsigned long now(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec * 1000000000ul + t.tv_nsec;
}
static void pin(int cpu)
{
	cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s);
	if (sched_setaffinity(0, sizeof s, &s)) err(1, "affinity");
}
static void enter(const char *ns)
{
	char p[64]; snprintf(p, sizeof p, "/run/netns/%s", ns);
	int fd = open(p, O_RDONLY);
	if (fd < 0 || setns(fd, CLONE_NEWNET)) err(1, "setns %s", ns);
	close(fd);
}
// The program's work: a chain of multiplications, so that its speed doesn't depend on where the loop lands.
static __attribute__((noinline)) unsigned long turns(unsigned long n)
{
	unsigned long x = n;
	for (unsigned long i = 0; i < n; i++) { x = x * 6364136223846793005ul + 1; __asm__ volatile("" : "+r"(x)); }
	return x;
}

static void sender(int k)
{
	enter("iap-tx"); pin(txs[k]);
	int s = socket(AF_INET, SOCK_DGRAM, 0);
	struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(9000) };
	inet_pton(AF_INET, "10.77.0.2", &a.sin_addr);
	if (connect(s, (void *)&a, sizeof a)) err(1, "connect");
	unsigned long buf[4] = { 0 }, n = 0;
	double gap = 1e9 / (rate / ntx);
	unsigned short seed[3] = { k + 1, getpid(), 7 };
	while (!S->go) ;
	double next = now() + gap * erand48(seed);
	while (!S->stop) {
		unsigned long t;
		while ((t = now()) < next) if (S->stop) goto out;
		buf[0] = t;
		if (send(s, buf, sizeof buf, 0) == sizeof buf) n++;
		next += poisson ? -gap * log(1 - erand48(seed)) : gap;
		if (t - next > 1e6 && t > next) next = t;      // can't keep up: offer what we can
	}
out:
	S->sent[k] = n; exit(0);
}
// One generic netlink request with u32 attributes; returns the answer's first u16 attribute `want`.
static int ask(int fd, int type, int cmd, struct nlattr *at, int len, int want)
{
	struct { struct nlmsghdr n; struct genlmsghdr g; char b[4096]; } m = {
		.n = { .nlmsg_len = NLMSG_LENGTH(GENL_HDRLEN) + len, .nlmsg_type = type, .nlmsg_flags = NLM_F_REQUEST | (want ? 0 : NLM_F_ACK) },
		.g = { .cmd = cmd, .version = 1 } };
	memcpy(m.b, at, len);
	if (send(fd, &m, m.n.nlmsg_len, 0) < 0) err(1, "netlink");
	int n = recv(fd, &m, sizeof m, 0);
	if (m.n.nlmsg_type == NLMSG_ERROR) return ((struct nlmsgerr *)&m.g)->error;
	for (char *p = m.b; p < (char *)&m + n; p += NLA_ALIGN(((struct nlattr *)p)->nla_len))
		if (((struct nlattr *)p)->nla_type == want) return *(unsigned short *)(p + NLA_HDRLEN);
	return -1;
}
// What `ynl --family netdev --do napi-set` does.
static void napi_set(unsigned id, unsigned defer, unsigned flush_ns, unsigned suspend_ns)
{
	int fd = socket(AF_NETLINK, SOCK_RAW, NETLINK_GENERIC);
	struct { struct nlattr a; char name[8]; } f = { { NLA_HDRLEN + 7, CTRL_ATTR_FAMILY_NAME }, "netdev" };
	int family = ask(fd, GENL_ID_CTRL, CTRL_CMD_GETFAMILY, &f.a, sizeof f, CTRL_ATTR_FAMILY_ID);
	struct { struct nlattr a; unsigned v; } w[] = { { { 8, NETDEV_A_NAPI_ID }, id }, { { 8, NETDEV_A_NAPI_DEFER_HARD_IRQS }, defer },
		{ { 8, NETDEV_A_NAPI_GRO_FLUSH_TIMEOUT }, flush_ns }, { { 8, NETDEV_A_NAPI_IRQ_SUSPEND_TIMEOUT }, suspend_ns } };
	int r = ask(fd, family, NETDEV_CMD_NAPI_SET, &w[0].a, sizeof w, 0);
	if (r) errx(1, "napi-set: %s", strerror(-r));
	close(fd);
}
static void polling_reader(int s)
{
	unsigned long buf[4], n = 0; unsigned id; socklen_t l = sizeof id;
	int ep = epoll_create1(0);
	struct epoll_event e = { .events = EPOLLIN };
	epoll_ctl(ep, EPOLL_CTL_ADD, s, &e);
	struct poll_params p = { .busy_poll_usecs = usecs, .busy_poll_budget = 64, .prefer_busy_poll = 1 };
	if (ioctl(ep, EPIOCSPARAMS, &p)) err(1, "EPIOCSPARAMS");
	S->turns = 1;
	if (recv(s, buf, sizeof buf, 0) < 0) err(1, "recv");
	getsockopt(s, SOL_SOCKET, SO_INCOMING_NAPI_ID, &id, &l);
	napi_set(id, 2, 20000, 20000000);
	for (;;) {
		epoll_wait(ep, &e, 1, -1);
		for (int i = 0; i < 64 && recv(s, buf, sizeof buf, MSG_DONTWAIT) > 0; i++) {   // then ask epoll again
			if (!S->stop) {
				unsigned long d = now() - buf[0];
				if (n < MAXLAT) { S->lat[n] = d; S->nlat = n + 1; }
				S->got = ++n;
			}
			turns(work);
		}
	}
}
static void reader(void)
{
	enter("iap-rx"); pin(rxcpu);
	int s = socket(AF_INET, SOCK_DGRAM, 0);
	struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(9000) };
	if (bind(s, (void *)&a, sizeof a)) err(1, "bind");
	if (poll) polling_reader(s);
	unsigned long buf[4], n = 0;
	S->turns = 1;
	for (;;) {
		int r = recv(s, buf, sizeof buf, spin ? MSG_DONTWAIT : 0);
		if (r < 0) { if (errno == EAGAIN) continue; break; }
		if (!S->stop) {
			unsigned long d = now() - buf[0];
			if (n < MAXLAT) { S->lat[n] = d; S->nlat = n + 1; }
			S->got = ++n;
		}
		turns(work);
	}
	exit(0);
}
static void stealer(double ns)
{
	pin(steal);
	unsigned long gaps = 0, sum = 0, t0, last, t;
	while (!S->go) ;
	t0 = last = __rdtsc();
	while (!S->stop) {
		t = __rdtsc();
		if (t - last > 200) {                              // a turn of this loop takes about 30 cycles
			unsigned long b = (t - last) * ns / 100;
			gaps++; sum += t - last; S->hist[b > 1000 ? 1000 : b]++;
		}
		last = t;
	}
	S->gaps = gaps; S->gap_ns = sum * ns; S->spun_ns = (last - t0) * ns; exit(0);
}
static void softnet(int cpu, unsigned long *v)     // processed, dropped, time_squeeze, received_rps
{
	FILE *f = fopen("/proc/net/softnet_stat", "r"); char l[512];
	unsigned c[13];
	while (fgets(l, sizeof l, f)) {
		sscanf(l, "%x %x %x %x %x %x %x %x %x %x %x %x %x", c, c+1, c+2, c+3, c+4, c+5, c+6, c+7, c+8, c+9, c+10, c+11, c+12);
		if (c[12] == cpu) { v[0] = c[0]; v[1] = c[1]; v[2] = c[2]; v[3] = c[9]; }
	}
	fclose(f);
}
static void udp(unsigned long *v)                  // InDatagrams, RcvbufErrors, in iap-rx
{
	FILE *f = popen("ip netns exec iap-rx cat /proc/net/snmp", "r"); char l[512]; unsigned long a, b, c, d, e;
	while (fgets(l, sizeof l, f)) if (sscanf(l, "Udp: %lu %lu %lu %lu %lu", &a, &b, &c, &d, &e) == 5) { v[0] = a; v[1] = e; }
	pclose(f);
}
static unsigned long ring_drops(void)              // packets the veth ring had no room for
{
	unsigned long x = 0; FILE *f = popen("ip netns exec iap-tx cat /sys/class/net/iap0/statistics/tx_dropped", "r");
	if (fscanf(f, "%lu", &x) != 1) x = 0;
	pclose(f); return x;
}
static unsigned long ksoft_ns(int cpu)
{
	char p[64], l[128] = ""; unsigned long x = 0;
	for (int pid = 2; pid < 400; pid++) {
		snprintf(p, sizeof p, "/proc/%d/comm", pid);
		FILE *f = fopen(p, "r"); if (!f) continue;
		char want[32]; snprintf(want, sizeof want, "ksoftirqd/%d\n", cpu);
		fgets(l, sizeof l, f); fclose(f);
		if (strcmp(l, want)) continue;
		snprintf(p, sizeof p, "/proc/%d/schedstat", pid);
		f = fopen(p, "r"); if (f) { if (fscanf(f, "%lu", &x) != 1) x = 0; fclose(f); }
	}
	return x;
}
static unsigned long idle_ticks(int cpu)           // hundredths of a second
{
	char l[256], want[16]; unsigned long v[5] = { 0 };
	FILE *f = fopen("/proc/stat", "r"); int n = snprintf(want, sizeof want, "cpu%d ", cpu);
	while (fgets(l, sizeof l, f)) if (!strncmp(l, want, n)) sscanf(l + n, "%lu %lu %lu %lu %lu", v, v+1, v+2, v+3, v+4);
	fclose(f); return v[3] + v[4];
}
static int cmp(const void *a, const void *b) { return *(unsigned *)a < *(unsigned *)b ? -1 : *(unsigned *)a > *(unsigned *)b; }

int main(int argc, char **argv)
{
	for (int i = 1; i < argc; i++) {
		char *v = strchr(argv[i], '='); if (!v) errx(1, "key=value"); *v++ = 0;
		if (!strcmp(argv[i], "rate")) rate = atof(v);
		else if (!strcmp(argv[i], "secs")) secs = atof(v);
		else if (!strcmp(argv[i], "tx")) for (char *p = strtok(v, ","); p; p = strtok(NULL, ",")) txs[ntx++] = atoi(p);
		else if (!strcmp(argv[i], "rx")) rxcpu = atoi(v);
		else if (!strcmp(argv[i], "work")) work = atol(v);
		else if (!strcmp(argv[i], "spin")) spin = atoi(v);
		else if (!strcmp(argv[i], "poll")) poll = atoi(v);
		else if (!strcmp(argv[i], "usecs")) usecs = atoi(v);
		else if (!strcmp(argv[i], "steal")) steal = atoi(v);
		else if (!strcmp(argv[i], "trace")) trace = atoi(v);
		else if (!strcmp(argv[i], "poisson")) poisson = atoi(v);
		else if (!strcmp(argv[i], "dev")) strncpy(dev, v, 15);
		else errx(1, "unknown %s", argv[i]);
	}
	if (!ntx) txs[ntx++] = 0;
	S = mmap(NULL, sizeof *S, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS | MAP_POPULATE, -1, 0);
	int napicpu = steal >= 0 ? steal : rxcpu, map = -1;
	unsigned long c0 = __rdtsc(), n0 = now(); usleep(50000);
	double nsper = (double)(now() - n0) / (__rdtsc() - c0);
	unsigned long w0 = now(); turns(2000000); double turn_ns = (now() - w0) / 2e6;

	if (trace) {
		int idx = 0, back = open("/proc/self/ns/net", O_RDONLY);
		if (*dev) { enter("iap-rx"); idx = if_nametoindex(dev); setns(back, CLONE_NEWNET); if (!idx) errx(1, "no %s", dev); }
		struct bpf_object *o = bpf_object__open_file("polls.bpf.o", NULL);
		size_t sz; int *ro = bpf_map__initial_value(bpf_object__find_map_by_name(o, ".rodata"), &sz);
		ro[0] = napicpu; ro[1] = idx;
		if (bpf_object__load(o)) errx(1, "load");
		struct bpf_program *p;
		bpf_object__for_each_program(p, o) if (!bpf_program__attach(p)) errx(1, "attach");
		map = bpf_object__find_map_fd_by_name(o, "hist");
	}
	pid_t kid[8]; int nk = 0;
	if (!(kid[nk++] = fork())) { prctl(PR_SET_PDEATHSIG, SIGKILL); reader(); }
	while (!S->turns) { usleep(1000); if (waitpid(kid[0], NULL, WNOHANG)) errx(1, "no reader"); }
	for (int k = 0; k < ntx; k++) if (!(kid[nk++] = fork())) { prctl(PR_SET_PDEATHSIG, SIGKILL); sender(k); }
	if (steal >= 0 && !(kid[nk++] = fork())) { prctl(PR_SET_PDEATHSIG, SIGKILL); stealer(nsper); }
	usleep(20000);
	unsigned long a[4], b[4], ua[2], ub[2], ka = ksoft_ns(napicpu), kb, ra = ring_drops(), rb, ia, ib;
	udp(ua); softnet(napicpu, a);
	ia = idle_ticks(napicpu);
	unsigned long t0 = now(); S->go = 1;
	usleep(secs * 1e6);
	S->stop = 1; double el = (now() - t0) / 1e9; ib = idle_ticks(napicpu);
	for (int i = 1; i < nk; i++) waitpid(kid[i], NULL, 0);
	usleep(20000);
	kb = ksoft_ns(napicpu); rb = ring_drops(); softnet(napicpu, b); udp(ub);
	kill(kid[0], SIGKILL); waitpid(kid[0], NULL, 0);
	unsigned long sent = 0; for (int k = 0; k < ntx; k++) sent += S->sent[k];
	qsort(S->lat, S->nlat, 4, cmp);
	printf("{\"asked\":%.0f,\"secs\":%.4f,\"sent\":%lu,\"got\":%lu,\"work\":%lu,\"turn_ns\":%.3f,\"lat_p50\":%u,\"lat_p90\":%u,\"lat_p99\":%u,"
	       "\"processed\":%lu,\"backlog_drop\":%lu,\"ring_drop\":%lu,\"squeeze\":%lu,\"ipi\":%lu,\"rcvbuf_drop\":%lu,\"ksoftirqd_ms\":%.1f,\"idle\":%.3f",
	       rate, el, sent, S->got, work, turn_ns, S->lat[S->nlat / 2], S->lat[S->nlat * 9 / 10], S->lat[S->nlat * 99 / 100],
	       b[0] - a[0], (b[1] - a[1]) & 0xffffffff, rb - ra, b[2] - a[2], b[3] - a[3], ub[1] - ua[1], (kb - ka) / 1e6, (ib - ia) / 100. / el);
	if (steal >= 0) {
		printf(",\"gaps\":%lu,\"gap_ns\":%lu,\"spun_ns\":%lu,\"gap_hist\":{", S->gaps, S->gap_ns, S->spun_ns);
		for (int i = 0, c = 0; i <= 1000; i++) if (S->hist[i]) printf("%s\"%d\":%lu", c++ ? "," : "", i, S->hist[i]);
		printf("}");
	}
	if (map >= 0) {
		int nc = libbpf_num_possible_cpus(); unsigned long v[nc], polls = 0, pk = 0; printf(",\"hist\":[");
		for (__u32 k = 0; k <= 64; k++) {
			unsigned long s = 0; bpf_map_lookup_elem(map, &k, v); for (int c = 0; c < nc; c++) s += v[c];
			polls += s; pk += s * k; printf("%s%lu", k ? "," : "", s);
		}
		printf("],\"polls\":%lu,\"polled\":%lu", polls, pk);
	}
	puts("}");
	return 0;
}
