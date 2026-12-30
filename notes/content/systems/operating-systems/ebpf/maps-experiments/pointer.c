// pointer replay [N]: random update scripts, one JSON line each, for the figure's test.
// pointer race HOLD: one CPU updates keys 1 and 2 while another reads key 1.
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
static volatile int stop;
static struct bpf_object *load(const char *var, const void *v, size_t n) {
    struct bpf_object *o = bpf_object__open_file("pointer.bpf.o", 0);
    struct bpf_map *ro = bpf_object__find_map_by_name(o, ".rodata");
    size_t sz; char *d = bpf_map__initial_value(ro, &sz);
    memcpy(d + (strcmp(var, "script") ? 8 : 0), v, n);
    return bpf_object__load(o) ? 0 : o;
}
static unsigned run(struct bpf_object *o, const char *p, int repeat) {
    char pkt[64] = {0};
    LIBBPF_OPTS(bpf_test_run_opts, t, .data_in = pkt, .data_size_in = 64, .repeat = repeat);
    if (bpf_prog_test_run_opts(bpf_program__fd(bpf_object__find_program_by_name(o, p)), &t)) exit(3);
    return t.duration;
}
static void bss(struct bpf_object *o, void *out) {
    int zero = 0; bpf_map_lookup_elem(bpf_map__fd(bpf_object__find_map_by_name(o, ".bss")), &zero, out);
}
static void pin(int c) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s); sched_setaffinity(0, sizeof s, &s); }
static void *writer(void *o) { pin(3); while (!stop) run(o, "write_two", 1); return 0; }
int main(int argc, char **argv) {
    static __u64 b[64];
    if (!strcmp(argv[1], "replay")) {
        int n = argc > 2 ? atoi(argv[2]) : 100;
        pin(1); srand(4);
        for (int i = 0; i < n; i++) {
            __u8 s[8] = {0}; int len = 1 + rand() % 8;
            for (int j = 0; j < len; j++) s[j] = 1 + rand() % 3;
            struct bpf_object *o = load("script", s, 8);
            if (!o) return 1;
            printf("{\"script\":\"");
            for (int j = 0; j < len; j++) printf("%d", s[j]);
            printf("\"");
            const char *ways[] = {"hash", "grown", "array"};
            for (int w = 0; w < 3; w++) {
                char name[32]; snprintf(name, 32, "replay_%s", ways[w]);
                run(o, name, 1); bss(o, b);
                printf(",\"%s\":[", ways[w]);
                for (int j = 0; j <= len; j++) printf("%s%llu", j ? "," : "", b[j]);
                printf("]");
            }
            puts("}");
            bpf_object__close(o);
        }
        return 0;
    }
    __u32 hold = atoi(argv[2]);
    struct bpf_object *o = load("hold", &hold, 4);
    if (!o) return 1;
    pthread_t t; pin(1); run(o, "write_two", 1);
    pthread_create(&t, 0, writer, o);
    unsigned ns = run(o, "read_one", 100);
    stop = 1; pthread_join(t, 0);
    memset(b, 0, sizeof b); bss(o, b);
    printf("{\"hold\":%u,\"lookups\":10000000,\"missed\":%llu,\"wrong_now\":%llu,\"wrong_later\":%llu,\"ns_per_read\":%.0f}\n", hold, b[9], b[10], b[11], ns / 1e5);
    return 0;
}
