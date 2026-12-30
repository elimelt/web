// wakes record N: N random sequences of 12 events, for the figure's test. After each
//   event the consumer runs if it was woken, reads all there is and sleeps again.
//   An event is s or d (submit, discard) and a flag: 0, n (NO_WAKEUP), f (FORCE_WAKEUP).
//   "read" is how many records the consumer has passed after each event.
// wakes stuck: one quiet discard, then 70,000 ordinary events, through ring_buffer__poll().
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
static struct bpf_object *o;
static struct ring_buffer *r;
static int bss_fd, got;
static int on_event(void *c, void *d, size_t n) { got++; return 0; }
static void event(char kind, char flag) {
    char pkt[64] = {0}; int z = 0;
    __u64 v[2] = {flag == 'n' ? BPF_RB_NO_WAKEUP : flag == 'f' ? BPF_RB_FORCE_WAKEUP : 0, 0}, old[2];
    bpf_map_lookup_elem(bss_fd, &z, old); v[1] = old[1];
    bpf_map_update_elem(bss_fd, &z, v, 0);
    LIBBPF_OPTS(bpf_test_run_opts, t, .data_in = pkt, .data_size_in = 64);
    if (bpf_prog_test_run_opts(bpf_program__fd(bpf_object__find_program_by_name(o, kind == 's' ? "submit" : "discard")), &t)) exit(3);
}
static unsigned long passed(void) { return ring__consumer_pos(ring_buffer__ring(r, 0)) / 16; }
// Polls as a consumer's loop does, until a call finds nothing: then it would sleep.
static void consumer(void) {
    unsigned long before;
    do { before = passed(); ring_buffer__poll(r, 0); } while (passed() != before);
}
static void fresh(void) {
    if (r) { ring_buffer__free(r); bpf_object__close(o); }
    o = bpf_object__open_file("wakes.bpf.o", 0);
    if (!o || bpf_object__load(o)) exit(1);
    bss_fd = bpf_map__fd(bpf_object__find_map_by_name(o, ".bss"));
    r = ring_buffer__new(bpf_map__fd(bpf_object__find_map_by_name(o, "events")), on_event, 0, 0);
    consumer();
}
int main(int argc, char **argv) {
    if (!strcmp(argv[1], "record")) {
        srand(12);
        for (int i = 0; i < atoi(argv[2]); i++) {
            fresh();
            char s[25] = {0}; int read[12];
            int calm = i % 3;  // two in three sequences keep most flags at 0
            for (int j = 0; j < 12; j++) {
                s[2 * j] = "sssd"[rand() % 4];
                s[2 * j + 1] = rand() % 4 && calm ? '0' : "0nf"[rand() % 3];
                event(s[2 * j], s[2 * j + 1]);
                consumer();
                read[j] = passed();
            }
            printf("{\"events\":\"%s\",\"read\":[", s);
            for (int j = 0; j < 12; j++) printf("%s%d", j ? "," : "", read[j]);
            puts("]}");
        }
        return 0;
    }
    fresh();
    event('s', '0'); printf("an event: poll read %d\n", ring_buffer__poll(r, 100));
    printf("nothing new: poll read %d\n", ring_buffer__poll(r, 100));
    event('d', 'n');
    for (int i = 0; i < 1000; i++) event('s', '0');
    printf("a quiet discard, then 1000 events: poll read %d", ring_buffer__poll(r, 100));
    printf(", %d", ring_buffer__poll(r, 100)); printf(", %d\n", ring_buffer__poll(r, 100));
    for (int i = 1000; i < 70000; i++) event('s', '0');
    __u64 b[2]; int z = 0; bpf_map_lookup_elem(bss_fd, &z, b);
    printf("70000 events: poll read %d, dropped %llu\n", ring_buffer__poll(r, 100), b[1]);
    printf("ring_buffer__consume read %d\n", ring_buffer__consume(r));
    return 0;
}
