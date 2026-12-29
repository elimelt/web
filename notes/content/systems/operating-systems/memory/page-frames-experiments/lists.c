/* lists CMD...: runs CMD and prints the counters of lists.bpf.o for the whole machine while it ran. */
#include <stdio.h>
#include <stdlib.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>

static const char *names[] = { "allocs", "alloc_pages", "refills", "refill_blocks", "refill_pages", "unused",
			       "frees", "free_pages", "drains", "drain_pages" };
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static int quiet(enum libbpf_print_level l, const char *f, va_list a) { return l == LIBBPF_WARN ? vfprintf(stderr, f, a) : 0; }

int main(int c, char **v)
{
	char *obj = getenv("LISTS_BPF") ?: "lists.bpf.o";
	struct bpf_object *o;
	struct bpf_program *p;
	int cpus = libbpf_num_possible_cpus(), st = 0;
	unsigned long long per[256], sum[96];

	libbpf_set_print(quiet);
	o = bpf_object__open(obj);
	if (!o || bpf_object__load(o))
		return 1;
	bpf_object__for_each_program(p, o)
		if (!bpf_program__attach(p))
			return 1;
	int fd = bpf_object__find_map_fd_by_name(o, "n");
	double t = now();
	pid_t kid = fork();
	if (!kid) { execvp(v[1], v + 1); _exit(127); }
	waitpid(kid, &st, 0);
	t = now() - t;
	for (unsigned k = 0; k < 96; k++) {
		bpf_map_lookup_elem(fd, &k, per);
		sum[k] = 0;
		for (int i = 0; i < cpus; i++) sum[k] += per[i];
	}
	printf("{\"exit\": %d, \"seconds\": %.1f", st, t);
	for (int g = 0; g < 2; g++) {
		unsigned long long *s = sum + 48 * g;
		printf(", \"%s\": {", g ? "group" : "machine");
		for (int i = 0; i < 10; i++) if (i != 5 && i != 8) printf("%s\"%s\": %llu", i ? ", " : "", names[i], s[i]);
		printf(", \"allocs_by_order\": [");
		for (int i = 0; i < 11; i++) printf("%s%llu", i ? ", " : "", s[16 + i]);
		printf("], \"refills_by_log2_blocks\": [");
		for (int i = 0; i < 12; i++) printf("%s%llu", i ? ", " : "", s[32 + i]);
		printf("]}");
	}
	puts("}");
	return 0;
}
