// out stamps <server> <n>   n DNS queries, one at a time: ns from send()'s entry to each stage, and the CPU
// out count <dev> <seconds> buffers and bytes entering the way out of dev, and handed to its driver
#include <arpa/inet.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <net/if.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/mman.h>
#include <sys/socket.h>

struct bss { __u64 stamps[6], cpus[6], count[4]; };

int main(int argc, char **argv)
{
	int counting = !strcmp(argv[1], "count"), n = atoi(argv[3]);
	struct bpf_object *o = bpf_object__open("out.bpf.o");
	size_t sz; __u32 *ro = bpf_map__initial_value(bpf_object__find_map_by_name(o, ".rodata"), &sz);
	ro[0] = counting ? 0 : gettid(); ro[1] = if_nametoindex(counting ? argv[2] : "eth0");
	if (bpf_object__load(o)) return 1;
	struct bpf_program *p;
	bpf_object__for_each_program(p, o) if (!bpf_program__attach(p)) return 1;
	struct bss *b = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_SHARED, bpf_map__fd(bpf_object__find_map_by_name(o, ".bss")), 0);
	if (b == MAP_FAILED) return perror("mmap"), 1;
	if (counting) {
		struct bss x = *b; sleep(n); struct bss y = *b;
		printf("%llu,%llu,%llu,%llu\n", y.count[0] - x.count[0], y.count[1] - x.count[1], y.count[2] - x.count[2], y.count[3] - x.count[3]);
		return 0;
	}
	cpu_set_t c; CPU_ZERO(&c); CPU_SET(1, &c); sched_setaffinity(0, sizeof c, &c);
	int s = socket(AF_INET, SOCK_DGRAM, 0);
	struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(53) };
	inet_pton(AF_INET, argv[2], &a.sin_addr); connect(s, (void *)&a, sizeof a);
	unsigned char q[] = "\0\0\1\0\0\1\0\0\0\0\0\0\6github\3com\0\0\1\0\1", buf[2048];
	for (int i = -20; i < n; i++) {
		usleep(4000); while (recv(s, buf, sizeof buf, MSG_DONTWAIT) > 0);
		memset(b, 0, sizeof b->stamps + sizeof b->cpus);
		q[0] = i >> 8; q[1] = i;
		send(s, q, 28, 0);
		usleep(4000);
		if (i < 0) continue;
		printf("{\"t\":[");
		for (int k = 1; k < 6; k++) printf("%lld%s", (long long)(b->stamps[k] ? b->stamps[k] - b->stamps[0] : 0), k < 5 ? "," : "],\"cpu\":[");
		for (int k = 0; k < 6; k++) printf("%llu%s", b->cpus[k], k < 5 ? "," : "]}\n");
	}
}
