// kinds SECONDS: ns per call with an empty uprobe on one instruction of each
// kind, and the time of CPUID, which always leaves a virtual machine.
#define _GNU_SOURCE
#include <cpuid.h>
#include <sched.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
#include <bpf/libbpf.h>

#define F(name, first) \
	asm(".text\n.balign 64\n" #name ": " first "\n lea 1(%rdi),%rax\n ret\n"); long name(long);
F(f_nop, "nop")
F(f_nop5, ".byte 0x0f,0x1f,0x44,0,0")
F(f_jmp, "jmp 1f\n1:")
F(f_push, "push %rbp\n pop %rbp")
F(f_endbr, "endbr64")
F(f_mov, "mov %rsp,%rax")
static struct { const char *text; long (*f)(long); } kind[] = {
	{"nop", f_nop}, {"5-byte nop", f_nop5}, {"jmp", f_jmp}, {"push %rbp", f_push}, {"endbr64", f_endbr}, {"mov %rsp,%rax", f_mov},
};
extern char __executable_start[];
static int quiet(enum libbpf_print_level l, const char *f, va_list a) { return 0; }

static double now(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec + t.tv_nsec * 1e-9;
}

int main(int argc, char **argv)
{
	double seconds = atof(argv[1]), t0, t1;
	cpu_set_t cpu;
	CPU_ZERO(&cpu);
	CPU_SET(1, &cpu);
	sched_setaffinity(0, sizeof(cpu), &cpu);
	libbpf_set_print(quiet);
	struct bpf_object *o = bpf_object__open_file("empty.bpf.o", 0);
	if (!o || bpf_object__load(o))
		return 1;
	struct bpf_program *p = bpf_object__find_program_by_name(o, "nothing");

	for (unsigned i = 0; i < sizeof(kind) / sizeof(*kind); i++) {
		struct bpf_link *l = bpf_program__attach_uprobe(p, false, getpid(), "/proc/self/exe", (char *)kind[i].f - __executable_start);
		if (!l)
			return 1;
		long calls = 0, x = 0;
		t0 = now();
		do {
			for (int k = 0; k < 500; k++)
				x = kind[i].f(x);
			calls += 500;
			t1 = now();
		} while (t1 - t0 < seconds);
		printf("{\"on\":\"%s\",\"ns\":%.1f}\n", kind[i].text, (t1 - t0) * 1e9 / calls);
		bpf_link__destroy(l);
	}
	unsigned a, b, c, d;
	t0 = now();
	for (int i = 0; i < 20000; i++)
		__cpuid(0, a, b, c, d);
	printf("{\"cpuid\":%.0f}\n", (now() - t0) * 1e9 / 20000);
	return 0;
}
