// Checks atime.bpf.c twice: on this kernel, against stat(2) of this program's
// own file; and on an inode of each of the three shapes, whose BTF is in
// atime-shapes.c compiled with -DSHAPE=6, 7 or 11. Needs root.
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>

#define SHAPE 6
#define inode inode6
#include "atime-shapes.c"
#undef inode
#undef SHAPE
#define SHAPE 7
#define inode inode7
#include "atime-shapes.c"
#undef inode
#undef SHAPE
#define SHAPE 11
#define inode inode11
#include "atime-shapes.c"

static int quiet(enum libbpf_print_level level, const char *fmt, va_list args) { return 0; }

static long long run(const char *btf, const char *name, const void *object, size_t size)
{
	LIBBPF_OPTS(bpf_object_open_opts, open, .btf_custom_path = btf);
	LIBBPF_OPTS(bpf_test_run_opts, opts);
	struct bpf_object *o = bpf_object__open_file("atime.bpf.o", &open);
	struct bpf_program *p;
	struct { long long sec; char object[8192]; } *mem;

	bpf_object__for_each_program(p, o)
		bpf_program__set_autoload(p, !strcmp(bpf_program__name(p), name));
	if (bpf_object__load(o))
		return -1;
	mem = bpf_map__initial_value(bpf_object__find_map_by_name(o, ".bss"), &(size_t){0});
	if (object)
		memcpy(mem->object, object, size);
	bpf_prog_test_run_opts(bpf_program__fd(bpf_object__find_program_by_name(o, name)), &opts);
	return mem->sec;
}

int main(void)
{
	struct inode6 a = { .i_ino = 1, .i_atime = { 1700000006, 5 } };
	struct inode7 b = { .i_ino = 1, .__i_atime = { 1700000007, 5 } };
	struct inode11 c = { .i_ino = 1, .i_atime_sec = 1700000011, .i_atime_nsec = 5 };
	struct stat st;

	libbpf_set_print(quiet);
	printf("this kernel  %lld\n", run(NULL, "own_exe", NULL, 0));
	stat("/proc/self/exe", &st);
	printf("stat says    %lld\n", (long long)st.st_atime);
	printf("to v6.6      %lld (1700000006)\n", run("shape6.o", "given", &a, sizeof(a)));
	printf("v6.7-v6.10   %lld (1700000007)\n", run("shape7.o", "given", &b, sizeof(b)));
	printf("from v6.11   %lld (1700000011)\n", run("shape11.o", "given", &c, sizeof(c)));
	return 0;
}
