// For each line "BTF BYTES" on stdin: load reader.bpf.o with BTF as the kernel's
// types, put BYTES in its object, run each program once, and print what libbpf
// patched, whether it loaded, and what it read. Needs root.
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>

static char patched[512], why[1024];

static int log_line(enum libbpf_print_level level, const char *fmt, va_list args)
{
	static char s[1 << 16];
	char *p, *e;

	vsnprintf(s, sizeof(s), fmt, args);
	if (strstr(s, "patched insn") && (p = strstr(s, " -> "))) {
		p[strcspn(p, "\n")] = 0;
		snprintf(patched + strlen(patched), sizeof(patched) - strlen(patched), "%s%s", *patched ? "," : "", p + 4);
	}
	if ((p = strstr(s, "<invalid CO-RE relocation>")) && !*why) {
		if ((e = strstr(p, "\nprocessed")))
			*e = 0;
		for (e = p; *e; e++)
			if (*e == '\n')
				*e = ' ';
		snprintf(why, sizeof(why), "%s", p);
	}
	return 0;
}

static void play(const char *object, const char *btf, const char *bytes, const char *name)
{
	LIBBPF_OPTS(bpf_object_open_opts, open, .btf_custom_path = btf);
	struct bpf_object *o = bpf_object__open_file(object, &open);
	struct bpf_program *p;
	int err;

	*patched = *why = 0;
	bpf_object__for_each_program(p, o)
		bpf_program__set_autoload(p, !strcmp(bpf_program__name(p), name));
	err = bpf_object__load(o);
	printf("\"%s\":{\"patched\":[%s],\"loads\":%s", name, patched, err ? "false" : "true");
	if (*why)
		printf(",\"why\":\"%s\"", why);
	if (!err) {
		struct { __u64 out; char object[8192]; } *mem;
		__u64 ctx[2] = {};
		LIBBPF_OPTS(bpf_test_run_opts, run, .ctx_in = ctx, .ctx_size_in = sizeof(ctx));
		FILE *f = fopen(bytes, "rb");

		mem = bpf_map__initial_value(bpf_object__find_map_by_name(o, ".bss"), &(size_t){0});
		fread(mem->object, 1, sizeof(mem->object), f);
		fclose(f);
		err = bpf_prog_test_run_opts(bpf_program__fd(bpf_object__find_program_by_name(o, name)), &run);
		printf(",\"read\":\"%llu\"", (unsigned long long)mem->out);
		if (err)
			printf(",\"run\":%d", err);
	}
	printf("}");
	bpf_object__close(o);
}

int main(int argc, char **argv)
{
	char btf[512], bytes[512];

	libbpf_set_print(log_line);
	while (scanf("%511s %511s", btf, bytes) == 2) {
		printf("{");
		play(argv[1], btf, bytes, "plain");
		printf(",");
		play(argv[1], btf, bytes, "careful");
		printf("}\n");
	}
	return 0;
}
