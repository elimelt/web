// First process of a Linux 7.4 guest under QEMU with -icount shift=0, where
// the time stamp counter advances by one for each instruction executed.
// Puts an empty program on every instruction of the kernel's getpid(), and
// on each other hook that call passes, and prints the bytes and the count.
#include <fcntl.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <x86intrin.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>

#include "getpid.h" /* offset and text of each instruction, from vmlinux */

static struct bpf_object *o;
static unsigned long where;
static int quiet(enum libbpf_print_level l, const char *f, va_list a) { return 0; }

/* The fewest instructions 100 calls took, of 200 tries, per call. */
static double cost(void)
{
	unsigned long best = ~0ul;
	for (int i = 0; i < 200; i++) {
		unsigned long t = __rdtsc();
		for (int k = 0; k < 100; k++)
			syscall(SYS_getpid);
		t = __rdtsc() - t;
		if (t < best)
			best = t;
	}
	return best / 100.0;
}

/* Prints the function's bytes as they stand now. */
static void text(const char *when)
{
	struct { unsigned long from; unsigned char byte[128]; } r = {.from = where};
	int last = sizeof(insn) / sizeof(*insn) - 1, n = insn[last].offset + insn[last].size;
	LIBBPF_OPTS(bpf_test_run_opts, t, .ctx_in = &r, .ctx_size_in = sizeof(r));
	bpf_prog_test_run_opts(bpf_program__fd(bpf_object__find_program_by_name(o, "read_text")), &t);
	printf(",\"%s\":\"", when);
	for (int i = 0; i < n; i++)
		printf("%02x%s", r.byte[i], i < n - 1 ? " " : "");
	printf("\"");
}

static struct bpf_link *kprobe(const char *program, int offset, int ret)
{
	LIBBPF_OPTS(bpf_kprobe_opts, opts, .offset = offset, .retprobe = ret);
	return bpf_program__attach_kprobe_opts(bpf_object__find_program_by_name(o, program), "__do_sys_getpid", &opts);
}

static void optimize(int on)
{
	int f = open("/proc/sys/debug/kprobes-optimization", O_WRONLY);
	if (write(f, on ? "1" : "0", 1) != 1)
		perror("kprobes-optimization");
	close(f);
}

int main(void)
{
	if (getpid() == 1) {
		mount("proc", "/proc", "proc", 0, 0);
		mount("sys", "/sys", "sysfs", 0, 0);
		mount("t", "/sys/kernel/tracing", "tracefs", 0, 0);
	}
	setbuf(stdout, NULL);
	printf("\n");
	printf("@@\n");
	if (!fork()) {
		execl("/every", "every", "0.02", NULL);
		_exit(1);
	}
	wait(NULL);
	if (!fork()) {
		execl("/every10", "every10", "0.02", NULL);
		_exit(1);
	}
	wait(NULL);

	libbpf_set_print(quiet);
	o = bpf_object__open_file("kernel.bpf.o", 0);
	int e = bpf_object__load(o);
	if (e)
		printf("load: %d\n", e);

	char line[256], name[128];
	FILE *f = fopen("/proc/kallsyms", "r");
	unsigned long a;
	while (fgets(line, sizeof(line), f))
		if (sscanf(line, "%lx %*c %127s", &a, name) == 2 && !strcmp(name, "__do_sys_getpid"))
			where = a;
	fclose(f);

	double none = cost();
	printf("{\"hook\":\"none\",\"instructions\":%.2f", none);
	text("text");
	printf("}\n");
	static const char *other[] = {"on_raw_tp", "on_tp", "on_tp_other", "on_fentry", "on_fexit"};
	for (int i = 0; i < 5; i++) {
		struct bpf_link *l = bpf_program__attach(bpf_object__find_program_by_name(o, other[i]));
		if (!l) {
			printf("{\"hook\":\"%s\",\"attached\":false}\n", other[i] + 3);
			continue;
		}
		printf("{\"hook\":\"%s\",\"instructions\":%.2f", other[i] + 3, cost() - none);
		text("text");
		printf("}\n");
		bpf_link__destroy(l);
	}
	struct bpf_link *l = kprobe("on_kretprobe", 0, 1);
	if (l)
		printf("{\"hook\":\"kretprobe\",\"instructions\":%.2f}\n", cost() - none);
	bpf_link__destroy(l);

	for (int on = 0; on < 2; on++) {
		optimize(on);
		for (unsigned i = 0; i < sizeof(insn) / sizeof(*insn); i++) {
			printf("{\"offset\":%d,\"insn\":\"%s\",\"optimize\":%d", insn[i].offset, insn[i].text, on);
			l = kprobe("on_kprobe", insn[i].offset, 0);
			if (l) {
				text("attached");
				usleep(5000000); /* the optimizer works in the background */
				text("later");
				printf(",\"instructions\":%.2f", cost() - none);
			}
			printf("}\n");
			bpf_link__destroy(l);
			usleep(2000000);
		}
	}
	printf("@@\n");
	if (getpid() == 1)
		reboot(RB_AUTOBOOT);
	return 0;
}
