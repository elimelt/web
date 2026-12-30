// Runs drop.bpf.o on made-up packets with BPF_PROG_TEST_RUN and checks each verdict.
#include <arpa/inet.h>
#include <bpf/bpf.h>
#include <linux/bpf.h>
#include <stdio.h>
#include <string.h>
#include "drop.skel.h"

int main(void)
{
	struct { const char *what; int type, proto, words, frag, port, cut, want; } t[] = {
		{ "UDP to the port",                          0x0800, 17, 5, 0,      9000, 0, XDP_DROP },
		{ "UDP to another port",                      0x0800, 17, 5, 0,      9001, 0, XDP_PASS },
		{ "TCP to the same port number",              0x0800,  6, 5, 0,      9000, 0, XDP_PASS },
		{ "IP options before the UDP header",         0x0800, 17, 7, 0,      9000, 0, XDP_DROP },
		{ "first fragment",                           0x0800, 17, 5, 0x2000, 9000, 0, XDP_DROP },
		{ "later fragment whose data looks the part", 0x0800, 17, 5, 0x00b9, 9000, 0, XDP_PASS },
		{ "IPv6",                                     0x86dd, 17, 5, 0,      9000, 0, XDP_PASS },
		{ "VLAN tag",                                 0x8100, 17, 5, 0,      9000, 0, XDP_PASS },
		{ "cut short inside the UDP header",          0x0800, 17, 5, 0,      9000, 38, XDP_PASS },
	};
	struct drop_bpf *d = drop_bpf__open(); d->rodata->port = 9000; if (drop_bpf__load(d)) return 1;
	int bad = 0;
	for (unsigned i = 0; i < sizeof t / sizeof *t; i++) {
		unsigned char p[80] = {0}; int l4 = 14 + t[i].words * 4;
		*(unsigned short *)(p + 12) = htons(t[i].type); p[14] = 0x40 | t[i].words; p[23] = t[i].proto;
		*(unsigned short *)(p + 20) = htons(t[i].frag); *(unsigned short *)(p + l4 + 2) = htons(t[i].port);
		LIBBPF_OPTS(bpf_test_run_opts, o, .data_in = p, .data_size_in = t[i].cut ? t[i].cut : 80);
		int r = bpf_prog_test_run_opts(bpf_program__fd(d->progs.drop_udp_port), &o), ok = !r && (int)o.retval == t[i].want;
		printf("%s  %-42s %s\n", ok ? "ok " : "BAD", t[i].what, o.retval == XDP_DROP ? "dropped" : "passed"); bad += !ok;
	}
	drop_bpf__destroy(d); return bad;
}
