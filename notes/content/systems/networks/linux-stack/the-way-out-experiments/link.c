// link attach <dev> <Mbit/s>   put the link on a device (stays until the device goes)
// link clear                   forget all probe times and counters
// link read <n>                print the first n probe times in ns
// link stats                   busy-until time, frames, bytes, idle ns
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <net/if.h>
#include <linux/if_link.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define DIR "/tmp/the-way-out-bpf"

int main(int argc, char **argv)
{
	if (argc == 4 && !strcmp(argv[1], "attach")) {
		struct bpf_object *o = bpf_object__open("link.bpf.o");
		if (!o || bpf_object__load(o)) return 1;
		struct bpf_program *p = bpf_object__find_program_by_name(o, "wire");
		if (bpf_xdp_attach(if_nametoindex(argv[2]), bpf_program__fd(p), XDP_FLAGS_DRV_MODE, 0)) return perror("attach"), 1;
		system("mkdir -p " DIR "; mount -t bpf bpf " DIR);
		struct bpf_map *m;
		bpf_object__for_each_map(m, o) {
			const char *n = bpf_map__name(m);
			char path[128];
			snprintf(path, sizeof path, DIR "/%s", !strcmp(n, "delay") ? "delay" : strstr(n, ".data") ? "data" : strstr(n, ".bss") ? "bss" : "other");
			bpf_obj_pin(bpf_map__fd(m), path);
		}
		__u32 k = 0; __u64 ps = 8000000 / atoi(argv[3]);
		return bpf_map_update_elem(bpf_obj_get(DIR "/data"), &k, &ps, 0);
	}
	int d = bpf_obj_get(DIR "/delay"), b = bpf_obj_get(DIR "/bss");
	__u32 k = 0; __u64 v = 0, c[4];
	if (d < 0 || b < 0) return perror("maps"), 1;
	bpf_map_lookup_elem(b, &k, c);
	if (argc == 2 && !strcmp(argv[1], "clear")) {
		for (k = 0; k < 1 << 16; k++) bpf_map_update_elem(d, &k, &v, 0);
		return 0;
	}
	if (argc == 3 && !strcmp(argv[1], "read")) {
		for (k = 0; k < atoi(argv[2]); k++) { bpf_map_lookup_elem(d, &k, &v); printf("%llu%s", v, k + 1 < atoi(argv[2]) ? " " : "\n"); }
	}
	if (!strcmp(argv[1], "stats")) printf("%llu,%llu,%llu,%llu\n", c[0], c[1], c[2], c[3]);   // busy until, frames, bytes, idle ns
}
