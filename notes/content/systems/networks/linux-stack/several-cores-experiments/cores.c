// Usage: cores <flows> <share of flow 0 in 1000> <packets/s, 0 = as fast as possible> <seconds> <cpus of rps, hex> [move-to hex every-ms log-file]
// Runs inside the namespace that run.sh makes. The card's part runs on CPU 0.
#define _GNU_SOURCE
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/if_ether.h>
#include <linux/if_packet.h>
#include <linux/ip.h>
#include <linux/udp.h>
#include <net/if.h>
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

#define LOG (1 << 20)
struct packet { struct ethhdr eth; struct iphdr ip; struct udphdr udp; __u32 flow; __u32 seq; } __attribute__((packed));
struct event { __u64 ns; __u32 seq; __u16 flow; __u16 cpu; };
#include "spray.skel.h"

static void must(int bad, const char *what) { if (bad) { perror(what); exit(1); } }
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static void pin(int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); must(sched_setaffinity(0, sizeof s, &s), "pin"); }

static void rps(const char *mask)
{
	int fd = open("/sys/class/net/in0/queues/rx-0/rps_cpus", O_WRONLY);
	must(fd < 0 || write(fd, mask, strlen(mask)) < 0, "rps_cpus");
	close(fd);
}

static const char *masks[2];
static int every_ms, moves;
static volatile int done;
static double moved[1024];

static void *mover(void *unused)
{
	pin(3);
	for (int i = 1; !done && i < 1024; i++) {
		usleep(every_ms * 1000);
		if (done) break;
		rps(masks[i & 1]);
		moved[moves++] = now();
	}
	return 0;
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

// How often another CPU has had to interrupt one to hand it packets: received_rps in /proc/net/softnet_stat.
static double woken(void)
{
	FILE *f = fopen("/proc/net/softnet_stat", "r");
	char line[256];
	unsigned v[10];
	double n = 0;
	while (fgets(line, sizeof line, f))
		if (sscanf(line, "%x %x %x %x %x %x %x %x %x %x", v, v + 1, v + 2, v + 3, v + 4, v + 5, v + 6, v + 7, v + 8, v + 9) == 10)
			n += v[9];
	fclose(f);
	return n;
}

static unsigned short sum(void *p, int n)
{
	unsigned s = 0;
	for (unsigned short *w = p; n > 0; n -= 2) s += *w++;
	s = (s >> 16) + (s & 0xffff);
	return ~(s + (s >> 16));
}

static void mac(const char *dev, unsigned char *out)
{
	struct ifreq r = {};
	int s = socket(AF_INET, SOCK_DGRAM, 0);
	strcpy(r.ifr_name, dev);
	must(ioctl(s, SIOCGIFHWADDR, &r), dev);
	memcpy(out, r.ifr_hwaddr.sa_data, 6);
	close(s);
}

int main(int argc, char **argv)
{
	must(argc < 6, "arguments");
	struct spray *bpf = spray__open_and_load();
	must(!bpf, "load");
	struct { struct bpf_program *prog; const char *dev; int point; } at[] = { { bpf->progs.spray, "in1", BPF_TC_EGRESS }, { bpf->progs.seen, "in0", BPF_TC_INGRESS }, { bpf->progs.gone, "out0", BPF_TC_EGRESS } };
	for (int i = 0; i < 3; i++) {
		LIBBPF_OPTS(bpf_tc_hook, hook, .ifindex = if_nametoindex(at[i].dev), .attach_point = at[i].point);
		LIBBPF_OPTS(bpf_tc_opts, opts, .prog_fd = bpf_program__fd(at[i].prog), .handle = 1, .priority = 1, .flags = BPF_TC_F_REPLACE);
		int e = bpf_tc_hook_create(&hook);
		must(e && e != -EEXIST, "tc hook");
		must(bpf_tc_attach(&hook, &opts), "tc attach");
	}

	struct packet p = {};
	mac("in0", p.eth.h_dest);
	mac("in1", p.eth.h_source);
	p.eth.h_proto = htons(ETH_P_IP);
	p.ip = (struct iphdr){ .version = 4, .ihl = 5, .ttl = 64, .protocol = 17, .tot_len = htons(sizeof p - 14), .saddr = inet_addr("10.0.1.2"), .daddr = inet_addr("10.0.2.2") };
	p.ip.check = sum(&p.ip, 20);
	p.udp = (struct udphdr){ .dest = htons(9999), .len = htons(16) };

	double rate = atof(argv[3]), secs = atof(argv[4]);
	bpf->bss->in0 = if_nametoindex("in0");
	bpf->data->flows = atoi(argv[1]);
	bpf->bss->big_in_1000 = atoi(argv[2]);
	bpf->bss->log_on = argc > 8;
	int count = bpf_map__fd(bpf->maps.count), events = bpf_map__fd(bpf->maps.events);
	masks[0] = argv[5];
	rps(argv[5]);
	pthread_t t;
	if (argc > 7) { masks[1] = argv[6]; every_ms = atoi(argv[7]); pthread_create(&t, 0, mover, 0); }
	pin(0);

	int out = socket(AF_PACKET, SOCK_RAW, 0);
	struct sockaddr_ll to = { .sll_family = AF_PACKET, .sll_protocol = htons(ETH_P_IP), .sll_ifindex = if_nametoindex("in1") };
	must(bind(out, (void *)&to, sizeof to), "bind");
	int burst = bpf->data->burst;
	unsigned long long made = 0;
	double b0[4], b1[4], w0 = woken(), start = now(), next = start, took;
	busy(b0);
	while ((took = now() - start) < secs) {
		if (rate) {
			while (now() < next) ;
			next += burst / rate;
		}
		must(send(out, &p, sizeof p, 0) < 0 && errno != ENOBUFS, "send");
		made += burst;
	}
	busy(b1);
	w0 = woken() - w0;
	done = 1;
	usleep(100000);
	if (argc > 7) pthread_join(t, 0);
	rps("0");

	unsigned long long n[2][4], got = 0;
	for (unsigned k = 0; k < 2; k++) bpf_map_lookup_elem(count, &k, n[k]);
	for (int c = 0; c < 4; c++) got += n[1][c];
	printf("{\"flows\":%s,\"big\":%s,\"offered\":%.0f,\"routed\":%.0f,\"rps\":\"%s\",\"woken\":%.0f,\"per_cpu\":[", argv[1], argv[2], made / took, got / took, argv[5], w0 / took);
	for (int c = 0; c < 4; c++) printf("%s%.0f", c ? "," : "", n[1][c] / took);
	printf("],\"busy\":[");
	for (int c = 0; c < 4; c++) printf("%s%.2f", c ? "," : "", (b1[c] - b0[c]) / took);
	printf("]}\n");

	if (argc > 8) {
		struct event *e = mmap(0, (size_t)LOG * sizeof *e, PROT_READ, MAP_SHARED, events, 0);
		must(e == MAP_FAILED, "mmap");
		FILE *f = fopen(argv[8], "w");
		for (int i = 0; i < moves; i++) fprintf(f, "move %.0f\n", moved[i] * 1e9);
		for (int i = 0; i < LOG && e[i].ns; i++) fprintf(f, "%llu %u %u %u\n", (unsigned long long)e[i].ns, e[i].flow, e[i].seq, e[i].cpu);
		fclose(f);
	}
	return 0;
}
