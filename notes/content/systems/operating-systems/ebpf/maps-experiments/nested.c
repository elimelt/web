// nested: runs nested.bpf.c and prints what each update returned. As process 1 of a
// guest it also mounts what it needs and ends the machine (see run_guest.sh).
#include <stdio.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/utsname.h>
#include <unistd.h>
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
static struct bpf_object *load(int nest) {
    struct bpf_object *o = bpf_object__open_file("nested.bpf.o", 0);
    bpf_program__set_autoload(bpf_object__find_program_by_name(o, "interrupt"), nest);
    return bpf_object__load(o) ? 0 : o;
}
static void run(struct bpf_object *o, const char *p) {
    char pkt[64] = {0};
    LIBBPF_OPTS(bpf_test_run_opts, t, .data_in = pkt, .data_size_in = 64);
    if (bpf_prog_test_run_opts(bpf_program__fd(bpf_object__find_program_by_name(o, p)), &t)) perror(p);
}
static void *var(struct bpf_object *o, const char *sec) {
    static char b[2][256]; int z = 0, i = sec[1] == 'b';
    bpf_map_lookup_elem(bpf_map__fd(bpf_object__find_map_by_name(o, sec)), &z, b[i]);
    return b[i];
}
int main(void) {
    int guest = getpid() == 1;
    if (guest) { mount("p", "/proc", "proc", 0, 0); mount("s", "/sys", "sysfs", 0, 0); }
    struct utsname u; uname(&u);
    printf("@@{\"kernel\":\"%s\"}\n", u.release);
    for (int key = 1; key <= 2; key++) {
        struct bpf_object *o = load(1);
        if (!o) { puts("@@no fentry here"); break; }
        run(o, "update");  // inserts keys 1 and 2: nothing to cancel, so nothing is interrupted
        struct { __u64 t[3]; } v = {0}; __u32 two = 2;
        bpf_map_update_elem(bpf_map__fd(bpf_object__find_map_by_name(o, "m")), &two, &v, 0);
        char *b = var(o, ".bss"); int z = 0;
        memcpy(b + 48, &key, 4);  // inner_key
        bpf_map_update_elem(bpf_map__fd(bpf_object__find_map_by_name(o, ".bss")), &z, b, 0);
        struct bpf_link *l = bpf_program__attach(bpf_object__find_program_by_name(o, "interrupt"));
        if (!l) { puts("@@attach failed"); break; }
        run(o, "update");
        bpf_link__destroy(l);
        long *d = var(o, ".data");
        printf("@@{\"outer_key\":1,\"inner_key\":%d,\"inner\":%ld,\"outer\":%ld}\n", key, d[0], d[1]);
        bpf_object__close(o);
    }
    struct bpf_object *o = load(0);
    run(o, "refusals");
    printf("@@full, LRU full, exists, absent, ring full, records in it:");
    long *b = var(o, ".bss");
    for (int i = 0; i < 6; i++) printf(" %ld", b[i]);
    printf("\n@@END\n"); fflush(stdout);
    if (guest) { sync(); reboot(RB_AUTOBOOT); }
    return 0;
}
