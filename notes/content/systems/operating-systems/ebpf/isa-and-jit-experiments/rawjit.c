// rawjit FILE: load raw BPF programs and print what the kernel made of each.
// Output, one line a program: NAME XLATED JITED (both hex, and only the second for
// the many grid programs), or NAME error N.
// Started as process 1 of a virtual machine it reads /programs.bin and ends the machine by a reboot.
#include <errno.h>
#include <linux/bpf.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/reboot.h>
#include <sys/syscall.h>
#include <unistd.h>

struct head { char name[40]; unsigned type, entries, value, count; };

static int bpf(int cmd, union bpf_attr *a) { return syscall(__NR_bpf, cmd, a, sizeof *a); }

static void hex(const unsigned char *p, unsigned n)
{
	putchar(' ');
	while (n--) printf("%02x", *p++);
}

int main(int argc, char **argv)
{
	static unsigned char xlated[1 << 20], jited[1 << 20];
	static char log[1 << 20];
	FILE *in = fopen(argc > 1 ? argv[1] : "/programs.bin", "rb");
	struct head h;

	if (getpid() == 1) putchar('\n');
	while (in && fread(&h, sizeof h, 1, in) == 1) {
		struct bpf_insn *code = calloc(h.count, 8);
		union bpf_attr a;
		int map = -1;

		if (fread(code, 8, h.count, in) != h.count) break;
		if (h.entries) {
			memset(&a, 0, sizeof a);
			a.map_type = BPF_MAP_TYPE_ARRAY;
			a.key_size = 4;
			a.value_size = h.value;
			a.max_entries = h.entries;
			map = bpf(BPF_MAP_CREATE, &a);
			for (unsigned i = 0; i < h.count; i++)
				if (code[i].code == 0x18 && code[i].src_reg == 1) code[i].imm = map;
		}
		memset(&a, 0, sizeof a);
		a.prog_type = h.type;
		a.insns = (unsigned long)code;
		a.insn_cnt = h.count;
		a.license = (unsigned long)"GPL";
		a.log_level = 1;
		a.log_buf = (unsigned long)log;
		a.log_size = sizeof log;
		int fd = bpf(BPF_PROG_LOAD, &a);
		printf("%s", h.name);
		if (fd < 0) {
			printf(" error %d\n", errno);
			if (argc > 2) fputs(log, stderr);
		} else {
			struct bpf_prog_info info = {
				.xlated_prog_len = sizeof xlated, .xlated_prog_insns = (unsigned long)xlated,
				.jited_prog_len = sizeof jited, .jited_prog_insns = (unsigned long)jited,
			};
			memset(&a, 0, sizeof a);
			a.info.bpf_fd = fd;
			a.info.info_len = sizeof info;
			a.info.info = (unsigned long)&info;
			bpf(BPF_OBJ_GET_INFO_BY_FD, &a);
			if (strncmp(h.name, "grid", 4)) hex(xlated, info.xlated_prog_len);
			hex(jited, info.jited_prog_len);
			putchar('\n');
			close(fd);
		}
		if (map >= 0) close(map);
		free(code);
	}
	puts("end");
	fflush(stdout);
	if (getpid() == 1) reboot(RB_AUTOBOOT);
	return 0;
}
