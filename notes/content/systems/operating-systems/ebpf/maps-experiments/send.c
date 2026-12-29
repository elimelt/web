// send SECONDS: one event per system call from CPU 1 to a consumer on CPU 3, under
// each wakeup policy of send.bpf.c. The gap between calls is 0 or about 10 us.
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
struct event { __u64 time, pid; };
static volatile int stop;
static __u64 got, wakes, wait_sum, wait_max;
static __u64 ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000ull + t.tv_nsec; }
static void pin(int c) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(c, &s); sched_setaffinity(0, sizeof s, &s); }
static int on_event(void *c, void *d, size_t n) {
    __u64 w = ns() - ((struct event *)d)->time;
    got++; wait_sum += w; if (w > wait_max) wait_max = w;
    return 0;
}
static void *consumer(void *arg) {
    struct ring_buffer *r = arg;
    pin(3);
    while (!stop) {
        if (ring_buffer__poll(r, 10) > 0)  // 10 ms at most
            wakes++;
        else
            ring_buffer__consume(r);
    }
    ring_buffer__consume(r);
    return 0;
}
int main(int argc, char **argv) {
    const char *name[] = {"send", "send_default", "send_quiet", "send_nothing"};
    for (int gap = 0; gap <= 10000; gap += 10000)
        for (int how = -1; how < 4; how++) {
            struct bpf_object *o = 0; struct bpf_link *l = 0; struct ring_buffer *r = 0; pthread_t t;
            got = wakes = wait_sum = wait_max = stop = 0;
            if (how >= 0) {
                o = bpf_object__open_file("send.bpf.o", 0);
                *(__u64 *)bpf_map__initial_value(bpf_object__find_map_by_name(o, ".rodata"), &(size_t){0}) = 1000;
                if (bpf_object__load(o)) return 1;
                r = ring_buffer__new(bpf_map__fd(bpf_object__find_map_by_name(o, "events")), on_event, 0, 0);
                pthread_create(&t, 0, consumer, r);
                usleep(50000);
                l = bpf_program__attach(bpf_object__find_program_by_name(o, name[how]));
            }
            pin(1);
            __u64 calls = 0, busy = 0, t0 = ns(), end = t0 + atof(argv[1]) * 1e9;
            while (ns() < end) {
                if (gap) {
                    __u64 a = ns(); syscall(1000); __u64 b = ns();
                    busy += b - a; calls++;
                    while (ns() < b + gap);
                } else for (int i = 0; i < 1000; i++, calls++) syscall(1000);
            }
            if (!gap) busy = ns() - t0;
            if (l) bpf_link__destroy(l);
            __u64 lost = 0; int z = 0;
            if (o) {
                usleep(50000); stop = 1; pthread_join(t, 0);
                bpf_map_lookup_elem(bpf_map__fd(bpf_object__find_map_by_name(o, ".bss")), &z, &lost);
                ring_buffer__free(r); bpf_object__close(o);
            }
            printf("{\"program\":\"%s\",\"gap_ns\":%d,\"calls\":%llu,\"ns_per_call\":%.0f,\"dropped\":%llu,\"read\":%llu,\"wakes\":%llu,\"mean_wait_us\":%.1f,\"max_wait_us\":%.0f}\n",
                   how < 0 ? "none" : name[how], gap, calls, busy / (double)calls, lost, got, wakes, got ? wait_sum / 1e3 / got : 0, wait_max / 1e3);
        }
    return 0;
}
