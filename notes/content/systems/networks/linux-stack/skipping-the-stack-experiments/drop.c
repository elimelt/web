// drop <interface> <udp port>: loads drop.bpf.o, attaches it, and detaches it on Ctrl-C.
#include <bpf/libbpf.h>
#include <net/if.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include "drop.skel.h"

static void quit(int s) { (void)s; }

int main(int argc, char **argv)
{
	if (argc != 3) return 2;
	struct drop_bpf *d = drop_bpf__open();
	d->rodata->port = atoi(argv[2]);
	if (drop_bpf__load(d)) return 1;
	struct bpf_link *link = bpf_program__attach_xdp(d->progs.drop_udp_port, if_nametoindex(argv[1]));
	if (!link) { perror("attach"); return 1; }
	signal(SIGINT, quit); signal(SIGTERM, quit);
	puts("ready"); fflush(stdout); pause();
	bpf_link__destroy(link);
	drop_bpf__destroy(d);
}
