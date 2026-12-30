// CPU time per packet for one way out of the receive path.
//   ladder <exit> <packets/s> [seconds]
// 0 packets/s gives the cost of polling an empty ring; "hold" attaches the exit and waits.
// CPU 1 (and 0 at high rates) sends; the veth sk1 is polled every 100 us by a
// NAPI kernel thread on CPU 2; the reading program, if any, runs on CPU 2 too, or on $READER_CPU.
// The time comes from the scheduler's own account of the two threads.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <dirent.h>
#include <err.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/if_link.h>
#include <linux/if_packet.h>
#include <linux/if_xdp.h>
#include <net/if.h>
#include <poll.h>
#include <pthread.h>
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

#define PORT 9000
#define BURST 32
struct shared { volatile unsigned long got, calls; volatile int ready; } *sh;

static void pin(pid_t p, int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); if (sched_setaffinity(p, sizeof s, &s)) err(1, "affinity"); }
static void enter(const char *ns) { char p[64]; snprintf(p, 64, "/run/netns/%s-%s", getenv("NS") ? getenv("NS") : "skip", ns); int f = open(p, O_RDONLY); if (f < 0 || setns(f, CLONE_NEWNET)) err(1, "%s", p); close(f); }
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static unsigned long ran(pid_t p) { char f[64]; unsigned long v = 0; snprintf(f, 64, "/proc/%d/schedstat", p); FILE *h = fopen(f, "r"); if (!h || fscanf(h, "%lu", &v) != 1) err(1, "%s", f); fclose(h); return v; }
static unsigned long wakes(pid_t p) { char f[64], l[128]; unsigned long v = 0; snprintf(f, 64, "/proc/%d/status", p); FILE *h = fopen(f, "r"); while (h && fgets(l, 128, h)) sscanf(l, "voluntary_ctxt_switches: %lu", &v); if (h) fclose(h); return v; }

static unsigned long rx_packets(void)
{
	char l[512]; unsigned long b, p = 0; FILE *h = fopen("/proc/thread-self/net/dev", "r");
	while (fgets(l, 512, h)) { char *s = strstr(l, "sk1:"); if (s) sscanf(s + 4, "%lu %lu", &b, &p); }
	fclose(h); return p;
}

static pid_t napi_thread(void)
{
	DIR *d = opendir("/proc"); struct dirent *e; char f[300], c[64];
	while ((e = readdir(d))) {
		if (e->d_name[0] < '0' || e->d_name[0] > '9') continue;
		snprintf(f, 300, "/proc/%s/comm", e->d_name); FILE *h = fopen(f, "r"); if (!h) continue;
		int ok = fgets(c, 64, h) && !strncmp(c, "napi/sk1-", 9); fclose(h);
		if (ok) { closedir(d); return atoi(e->d_name); }
	}
	errx(1, "no NAPI thread: is /sys/class/net/sk1/threaded 1?");
}

static int udp_socket(void)
{
	int s = socket(AF_INET, SOCK_DGRAM, 0), b = 16 << 20;
	struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(PORT) };
	setsockopt(s, SOL_SOCKET, SO_RCVBUFFORCE, &b, sizeof b);
	if (bind(s, (void *)&a, sizeof a)) err(1, "bind");
	return s;
}

static int awake;   // "_awake": the program naps for 20 us when it finds nothing, so the kernel never has to wake it
static void read_one(void)
{
	int s = udp_socket(); char buf[2048]; sh->ready = 1;
	for (;;) { if (recv(s, buf, sizeof buf, awake ? MSG_DONTWAIT : 0) > 0) sh->got++; else if (awake) usleep(20); sh->calls++; }
}

static void read_header(void)   // one packet a call as well, but with the message header that recvmmsg reads for each packet
{
	int s = udp_socket(); char buf[2048]; struct iovec v = { buf, sizeof buf }; struct msghdr m = { .msg_iov = &v, .msg_iovlen = 1 }; sh->ready = 1;
	for (;;) { if (recvmsg(s, &m, 0) > 0) sh->got++; sh->calls++; }
}

static void read_merged(void)   // one flow only: GRO glues its packets, and recv returns many at once
{
	int s = udp_socket(), on = 1; static char buf[65536]; if (setsockopt(s, IPPROTO_UDP, 104 /* UDP_GRO */, &on, sizeof on)) err(1, "UDP_GRO");
	sh->ready = 1;
	for (;;) { int n = recv(s, buf, sizeof buf, 0); if (n > 0) sh->got += n <= 64 * 18 ? n / 18 : 1; sh->calls++; }   // 18 bytes each; seen.py also sends long ones
}

static void read_many(void)
{
	int s = udp_socket(); static char buf[64][2048 + 64]; struct iovec v[64]; struct mmsghdr m[64] = {0};
	for (int i = 0; i < 64; i++) { v[i] = (struct iovec){ buf[i], 2048 }; m[i].msg_hdr.msg_iov = &v[i]; m[i].msg_hdr.msg_iovlen = 1; }
	sh->ready = 1;
	for (;;) { int n = recvmmsg(s, m, 64, MSG_WAITFORONE, 0); if (n > 0) sh->got += n; sh->calls++; }
}

struct ring { unsigned *prod, *cons, *flags; void *desc; unsigned mask; };
static struct ring map_ring(int fd, struct xdp_ring_offset o, unsigned n, size_t each, off_t pg)
{
	char *p = mmap(0, o.desc + n * each, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_POPULATE, fd, pg);
	if (p == MAP_FAILED) err(1, "ring");
	return (struct ring){ (void *)(p + o.producer), (void *)(p + o.consumer), (void *)(p + o.flags), p + o.desc, n - 1 };
}

static int xsk_socket(struct ring *rx, struct ring *fill, char **umem)
{
	enum { N = 4096, SZ = 2048 }; int s = socket(AF_XDP, SOCK_RAW, 0), n = N;
	*umem = mmap(0, N * SZ, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_POPULATE, -1, 0);
	struct xdp_umem_reg r = { .addr = (unsigned long)*umem, .len = N * SZ, .chunk_size = SZ };
	if (setsockopt(s, SOL_XDP, XDP_UMEM_REG, &r, sizeof r)) err(1, "umem");
	if (setsockopt(s, SOL_XDP, XDP_UMEM_FILL_RING, &n, sizeof n) || setsockopt(s, SOL_XDP, XDP_UMEM_COMPLETION_RING, &n, sizeof n) ||
	    setsockopt(s, SOL_XDP, XDP_RX_RING, &n, sizeof n)) err(1, "rings");
	struct xdp_mmap_offsets o; socklen_t l = sizeof o; getsockopt(s, SOL_XDP, XDP_MMAP_OFFSETS, &o, &l);
	*rx = map_ring(s, o.rx, N, sizeof(struct xdp_desc), XDP_PGOFF_RX_RING);
	*fill = map_ring(s, o.fr, N, 8, XDP_UMEM_PGOFF_FILL_RING);
	for (unsigned i = 0; i < N; i++) ((__u64 *)fill->desc)[i] = (__u64)i * SZ;
	__atomic_store_n(fill->prod, N, __ATOMIC_RELEASE);
	struct sockaddr_xdp a = { .sxdp_family = AF_XDP, .sxdp_ifindex = if_nametoindex("sk1"), .sxdp_flags = XDP_COPY };
	if (bind(s, (void *)&a, sizeof a)) err(1, "bind xsk");
	return s;
}

static void read_xsk(int map)
{
	struct ring rx, fill; char *umem; int s = xsk_socket(&rx, &fill, &umem), zero = 0; unsigned long sum = 0;
	if (bpf_map_update_elem(map, &zero, &s, 0)) err(1, "xskmap");
	sh->ready = 1;
	for (;;) {
		unsigned c = *rx.cons, n = __atomic_load_n(rx.prod, __ATOMIC_ACQUIRE) - c, f = *fill.prod;
		if (!n && awake) { usleep(20); continue; }
		if (!n) { struct pollfd p = { s, POLLIN }; poll(&p, 1, -1); sh->calls++; continue; }
		for (unsigned i = 0; i < n; i++) {
			struct xdp_desc *d = (struct xdp_desc *)rx.desc + ((c + i) & rx.mask);
			sum += *(volatile unsigned short *)(umem + d->addr + 36);   // look at the packet
			((__u64 *)fill.desc)[(f + i) & fill.mask] = d->addr & ~2047ull;
		}
		__atomic_store_n(fill.prod, f + n, __ATOMIC_RELEASE);
		__atomic_store_n(rx.cons, c + n, __ATOMIC_RELEASE);
		sh->got += n;
	}
}

static volatile int stop; static double gap;   // seconds between bursts of one sender
static unsigned short sum16(const void *p, int n, unsigned s) { const unsigned char *b = p; for (int i = 0; i < n; i += 2) s += b[i] << 8 | (i + 1 < n ? b[i + 1] : 0); while (s >> 16) s = (s & 0xffff) + (s >> 16); return s; }
static void frame(unsigned char *f, const unsigned char *dst)
{
	static const unsigned char h[] = { 0,0,0,0,0,0, 2,0,0,0,0,1, 8,0, 0x45,0,0,46, 0,0,0x40,0, 64,17,0,0, 10,7,0,1, 10,7,0,2, 0x30,0x39,PORT>>8,PORT&255, 0,26,0,0 };
	memset(f, 'x', 60); memcpy(f, h, sizeof h); memcpy(f, dst, 6);
	unsigned c = 0xffff & ~sum16(f + 14, 20, 0); f[24] = c >> 8; f[25] = c;
	c = 0xffff & ~sum16(f + 34, 26, sum16(f + 26, 8, 17 + 26)); f[40] = c >> 8; f[41] = c;
}
static unsigned char dst_mac[6] = { 2, 0, 0, 0, 0, 2 };
static void *sender(void *cpu)
{
	enter("tx"); pin(0, (long)cpu); unsigned char f[60]; frame(f, dst_mac);
	int s = socket(AF_PACKET, SOCK_RAW, 0), one = 1; setsockopt(s, SOL_PACKET, PACKET_QDISC_BYPASS, &one, sizeof one);
	struct sockaddr_ll a = { .sll_family = AF_PACKET, .sll_ifindex = if_nametoindex("relay0"), .sll_halen = 6 };
	struct iovec v = { f, 60 }; struct mmsghdr m[BURST];
	for (int i = 0; i < BURST; i++) m[i].msg_hdr = (struct msghdr){ .msg_name = &a, .msg_namelen = sizeof a, .msg_iov = &v, .msg_iovlen = 1 };
	for (double next = now(); !stop; next += gap) {
		while (now() < next && !stop) ;
		if (sendmmsg(s, m, BURST, 0) < 0 && errno != ENOBUFS) err(1, "send");   // ENOBUFS: the relay is full
		if (now() - next > 0.01) next = now();   // too slow for the rate asked: don't catch up
	}
	return 0;
}

static struct bpf_object *load(const char *f, int out)
{
	struct bpf_object *o = bpf_object__open_file(f, 0); if (!o) err(1, "%s", f);
	struct bpf_map *m; bpf_object__for_each_map(m, o) if (strstr(bpf_map__name(m), ".rodata")) {
		size_t n; void *v = (void *)bpf_map__initial_value(m, &n); if (n == 2) *(__u16 *)v = PORT + out; else { ((__u32 *)v)[0] = PORT; ((__u32 *)v)[1] = out; }
	}
	if (bpf_object__load(o)) errx(1, "load %s", f);
	return o;
}
static int prog(struct bpf_object *o, const char *n) { return bpf_program__fd(bpf_object__find_program_by_name(o, n)); }

int main(int argc, char **argv)
{
	if (argc < 3) errx(1, "usage: ladder <exit> <pps> [seconds]");
	const char *x = argv[1]; double pps = atof(argv[2]), secs = argc > 3 ? atof(argv[3]) : 1;
	int reader_cpu = getenv("READER_CPU") ? atoi(getenv("READER_CPU")) : 2;
	libbpf_set_print(0);
	sh = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
	pin(0, 0);
	enter("tx"); int out = if_nametoindex("sk0"); enter("rx"); int in = if_nametoindex("sk1");
	struct bpf_object *lab = load("lab.bpf.o", out), *drop = load("drop.bpf.o", !strcmp(x, "recv_xdp")); int xdp = -1;
	if (!strcmp(x, "xdp_drop") || !strcmp(x, "recv_xdp")) xdp = prog(drop, "drop_udp_port");
	if (!strncmp(x, "xsk", 3)) xdp = prog(lab, "to_xsk");
	if (xdp >= 0 && bpf_xdp_attach(in, xdp, XDP_FLAGS_DRV_MODE, 0)) err(1, "attach xdp");
	LIBBPF_OPTS(bpf_tc_hook, hook, .ifindex = in, .attach_point = BPF_TC_INGRESS);
	if (!strcmp(x, "tc_drop")) { LIBBPF_OPTS(bpf_tc_opts, t, .prog_fd = prog(lab, "tc_drop")); if (bpf_tc_hook_create(&hook) || bpf_tc_attach(&hook, &t)) errx(1, "attach tc"); }
	if (!strcmp(x, "raw_drop") && system("nft delete table ip skip 2>/dev/null; nft 'table ip skip { chain c { type filter hook prerouting priority raw; udp dport 9000 drop; }; }'")) errx(1, "nft");
	if (!strcmp(x, "input_drop") && system("nft delete table ip skip 2>/dev/null; nft 'table ip skip { chain c { type filter hook input priority 0; udp dport 9000 drop; }; }'")) errx(1, "nft");
	pid_t kid = 0; awake = !!strstr(x, "_awake");
	if (!strncmp(x, "recv", 4) || !strncmp(x, "xsk", 3)) {
		if (!(kid = fork())) { prctl(PR_SET_PDEATHSIG, SIGKILL); pin(0, reader_cpu); if (*x == 'x') read_xsk(bpf_object__find_map_fd_by_name(lab, "xsks")); else if (!strcmp(x, "recvmmsg")) read_many(); else if (!strcmp(x, "recvmsg")) read_header(); else if (!strcmp(x, "recv_gro")) read_merged(); else read_one(); }
		while (!sh->ready) usleep(1000);
	}
	if (!strcmp(x, "sock_filter") || !strcmp(x, "sock_full")) {
		int s = udp_socket(), f = prog(lab, "sock_drop"), one = 1;
		if (x[5] == 'f' && x[6] == 'i' && setsockopt(s, SOL_SOCKET, SO_ATTACH_BPF, &f, sizeof f)) err(1, "filter");
		if (x[6] == 'u') setsockopt(s, SOL_SOCKET, SO_RCVBUFFORCE, &one, sizeof one);   // full after a packet or two
	}
	if (!strcmp(argv[2], "hold")) {   // leave the exit in place until stdin closes (seen.py uses this)
		puts("ready"); fflush(stdout); while (getchar() != EOF) ;
		printf("%lu\n", sh->got); goto out;
	}
	pid_t k = napi_thread(); pin(k, 2);
	enter("tx"); int relay = if_nametoindex("relay1");
	if (bpf_xdp_attach(relay, prog(lab, "relay"), XDP_FLAGS_DRV_MODE, 0)) err(1, "attach relay");
	enter("rx");
	int senders = pps > 900000 ? 2 : 1; pthread_t t[2]; gap = pps ? BURST * senders / pps : 3600;   // for 0: one burst, which starts the timer
	for (long i = 0; i < senders; i++) pthread_create(&t[i], 0, sender, (void *)(1 - i));
	usleep(300000);
	double t0 = now(); unsigned long p0 = rx_packets(), k0 = ran(k), w0 = wakes(k), g0 = sh->got, c0 = sh->calls, a0 = kid ? ran(kid) : 0, aw0 = kid ? wakes(kid) : 0;
	usleep(secs * 1e6);
	double t1 = now(); unsigned long p1 = rx_packets(), k1 = ran(k), w1 = wakes(k), g1 = sh->got, c1 = sh->calls, a1 = kid ? ran(kid) : 0, aw1 = kid ? wakes(kid) : 0;
	stop = 1; for (int i = 0; i < senders; i++) pthread_join(t[i], 0);
	double n = p1 - p0; unsigned long got = g1 - g0;
	printf("{\"exit\":\"%s\",\"asked\":%.0f,\"pps\":%.0f,\"kernel_ns\":%.1f,\"kernel_busy\":%.4f,\"wakes\":%.0f", x, pps, n / (t1 - t0), n ? (k1 - k0) / n : 0, (k1 - k0) / 1e9 / (t1 - t0), (w1 - w0) / (t1 - t0));
	if (kid) printf(",\"app_ns\":%.1f,\"app_busy\":%.4f,\"delivered\":%.4f,\"per_call\":%.1f,\"reader_cpu\":%d,\"app_wakes\":%.0f", got ? (a1 - a0) / (double)got : 0, (a1 - a0) / 1e9 / (t1 - t0), n ? got / n : 0, got / (double)(c1 - c0 ? c1 - c0 : 1), reader_cpu, (aw1 - aw0) / (t1 - t0));
	puts("}");
out:
	if (kid) { kill(kid, SIGKILL); waitpid(kid, 0, 0); }
	if (xdp >= 0) bpf_xdp_detach(in, XDP_FLAGS_DRV_MODE, 0);
	if (!strcmp(x, "tc_drop")) { hook.attach_point = BPF_TC_INGRESS | BPF_TC_EGRESS; bpf_tc_hook_destroy(&hook); }
	if (strstr(x, "_drop") && (*x == 'r' || *x == 'i') && system("nft delete table ip skip")) warnx("nft cleanup");
	return 0;
}
