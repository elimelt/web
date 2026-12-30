// every SECONDS: an empty uprobe on each instruction of add() in turn.
// Prints the instruction's bytes, what add(2, 2) returned and ns per call.
// With NOP set to the 10-byte nop it also runs as the first process of a guest.
#define _GNU_SOURCE
#include <sched.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include "add.h"

extern char __executable_start[];
static struct { int size; const char *text; } insn[] = {
	{4, "endbr64"}, {5, "mov %rdi,-0x10(%rsp)"}, {5, "mov %rsi,-0x8(%rsp)"}, {NOP_SIZE, "nop"},
	{5, "mov -0x10(%rsp),%rax"}, {5, "mov -0x8(%rsp),%rdx"}, {3, "add %rdx,%rax"}, {1, "ret"},
};

static int quiet(enum libbpf_print_level l, const char *f, va_list a) { return 0; }

static double now(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec + t.tv_nsec * 1e-9;
}

static void hex(const char *name, const char *at, int n)
{
	unsigned char b[16];
	memcpy(b, at, n);
	printf(",\"%s\":\"", name);
	for (int i = 0; i < n; i++)
		printf("%02x%s", b[i], i < n - 1 ? " " : "");
	printf("\"");
}

/* Calls add(2, 2) with rcx cleared: the wrong sum has rcx added to it. */
static long sum(void)
{
	asm volatile("xor %%ecx, %%ecx" ::: "rcx");
	return add(2, 2);
}

/* The words below add()'s stack pointer, as a program on the nop sees them. */
static void stack(const char *at)
{
	struct bpf_object *o = bpf_object__open_file("stack.bpf.o", 0);
	if (!o || bpf_object__load(o))
		return;
	struct bpf_link *link = bpf_program__attach_uprobe(bpf_object__find_program_by_name(o, "look"), false, getpid(), "/proc/self/exe", at - __executable_start);
	int map = bpf_map__fd(bpf_object__find_map_by_name(o, ".bss")), zero = 0;
	for (int call = 1; call <= 2; call++) {
		unsigned long v[20];
		long r = sum();
		bpf_map_lookup_elem(map, &zero, v);
		printf("{\"stack\":%d,\"sum\":%ld,\"next\":%ld,\"below\":[", call, r, (long)at + NOP_SIZE);
		for (int i = 19; i >= (NOP_SIZE == 10 ? 0 : 16); i--)
			printf("%lu%s", v[i], i == (NOP_SIZE == 10 ? 0 : 16) ? "]}\n" : ",");
	}
	bpf_link__destroy(link);
	bpf_object__close(o);
}

int main(int argc, char **argv)
{
	double seconds = atof(argv[1]);
	cpu_set_t cpu;
	CPU_ZERO(&cpu);
	CPU_SET(1, &cpu);
	sched_setaffinity(0, sizeof(cpu), &cpu);
	libbpf_set_print(quiet);

	struct bpf_object *o = bpf_object__open_file("empty.bpf.o", 0);
	if (!o || bpf_object__load(o))
		return 1;
	struct bpf_program *p = bpf_object__find_program_by_name(o, "nothing");
	const char *at = (const char *)add;

	for (int i = -1; i < 8; i++) {
		struct bpf_link *link = NULL;
		int n = i < 0 ? 0 : insn[i].size;
		printf("{\"insn\":\"%s\"", i < 0 ? "no probe" : insn[i].text);
		if (i >= 0) {
			hex("before", at, n);
			link = bpf_program__attach_uprobe(p, false, getpid(), "/proc/self/exe", at - __executable_start);
			if (!link) {
				printf(",\"attached\":null}\n");
				at += n;
				continue;
			}
			hex("attached", at, n);
		}
		long first = sum(), second = sum();
		if (link)
			hex("after", at, n);

		long calls = 0;
		double t0 = now(), t1;
		do {
			for (int k = 0; k < 500; k++)
				add(2, 2);
			calls += 500;
			t1 = now();
		} while (t1 - t0 < seconds);
		if (link)
			bpf_link__destroy(link);
		printf(",\"first\":%ld,\"second\":%ld,\"next\":%ld,\"detached\":%ld,\"ns\":%.1f}\n",
		       first, second, (long)at + n, sum(), (t1 - t0) * 1e9 / calls);
		if (i == 3)
			stack(at);
		at += n;
	}
	return 0;
}
