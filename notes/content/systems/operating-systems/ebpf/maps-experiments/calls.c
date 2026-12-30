// calls RUNS: one thread per CPU makes a million system calls with a number that
// no other process uses, while one program of calls.bpf.c counts them.
// calls first ROUNDS: the four threads make one call each, together, with a number the
// map has not seen. How many of the ROUNDS * 4 calls are counted?
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
enum { CPUS = 4, N = 1000000, NR = 1000 };
static pthread_barrier_t go;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static double took[CPUS];
static void *caller(void *a) {
    long cpu = (long)a;
    cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); sched_setaffinity(0, sizeof s, &s);
    pthread_barrier_wait(&go);
    double t = now();
    for (int i = 0; i < N; i++) syscall(NR);
    took[cpu] = (now() - t) / N;
    return 0;
}
static volatile int turn, done[CPUS];
static void *one_each(void *a) {
    long cpu = (long)a;
    cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); sched_setaffinity(0, sizeof s, &s);
    for (int t = 1;; t++) {
        while (turn < t) if (turn < 0) return 0;
        syscall(NR);
        done[cpu] = t;
    }
}
static void first(struct bpf_object *o, const char *way, int rounds) {
    struct bpf_map *m = bpf_object__find_map_by_name(o, "calls");
    struct bpf_link *l = bpf_program__attach(bpf_object__find_program_by_name(o, way));
    __u32 key = NR; __u64 n, sum = 0;
    pthread_t t[CPUS];
    turn = 0; memset((void *)done, 0, sizeof done);
    for (long c = 0; c < CPUS; c++) pthread_create(&t[c], 0, one_each, (void *)c);
    for (int r = 1; r <= rounds; r++) {
        bpf_map__delete_elem(m, &key, sizeof key, 0);
        turn = r;
        for (int c = 0; c < CPUS; c++) while (done[c] < r) sched_yield();
        n = 0; bpf_map__lookup_elem(m, &key, sizeof key, &n, sizeof n, 0);
        sum += n;
    }
    turn = -1;
    for (int c = 0; c < CPUS; c++) pthread_join(t[c], 0);
    bpf_link__destroy(l);
    printf("{\"program\":\"%s\",\"first_calls\":%d,\"counted\":%llu}\n", way, rounds * CPUS, sum);
}
int main(int argc, char **argv) {
    struct bpf_object *o = bpf_object__open_file("calls.bpf.o", 0);
    if (!o || bpf_object__load(o)) return 1;
    if (!strcmp(argv[1], "first")) {
        first(o, "count_atomic", atoi(argv[2])); first(o, "count_safe", atoi(argv[2]));
        return 0;
    }
    const char *ways[] = {"count_nothing", "count", "count_atomic", "count_update", "count_percpu", "count_safe"};
    int cpus = libbpf_num_possible_cpus();
    for (int r = 0; r < atoi(argv[1]); r++)
        for (int w = 0; w < 6; w++) {
            __u32 key = NR;
            struct bpf_map *m = bpf_object__find_map_by_name(o, w == 4 ? "percpu_calls" : "calls");
            bpf_map__delete_elem(m, &key, sizeof key, 0);
            struct bpf_link *l = bpf_program__attach(bpf_object__find_program_by_name(o, ways[w]));
            if (!l) return 2;
            pthread_t t[CPUS];
            pthread_barrier_init(&go, 0, CPUS);
            for (long c = 0; c < CPUS; c++) pthread_create(&t[c], 0, caller, (void *)c);
            double ns = 0;
            for (int c = 0; c < CPUS; c++) { pthread_join(t[c], 0); ns += took[c] / CPUS; }
            bpf_link__destroy(l);
            __u64 v[256] = {0}, sum = 0;
            bpf_map__lookup_elem(m, &key, sizeof key, v, w == 4 ? 8 * cpus : 8, 0);
            for (int c = 0; c < (w == 4 ? cpus : 1); c++) sum += v[c];
            printf("{\"program\":\"%s\",\"run\":%d,\"expected\":%d,\"counted\":%llu,\"ns_per_call\":%.0f}\n", ways[w], r, CPUS * N, sum, ns);
        }
    return 0;
}
