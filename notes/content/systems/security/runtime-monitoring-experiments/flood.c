// How many events does a ring keep? Loads log_openat from sensors.bpf.o.
//   flood quiet RING N EVERY    N opens; the ring is read every EVERY opens (0: only at the end)
//   flood busy  RING THREADS S  THREADS threads open for S seconds while one thread
//                               reads the ring and writes each event out as a line
#define _GNU_SOURCE
#include <bpf/bpf.h>
#include <bpf/libbpf.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

struct event { unsigned sensor; int len; unsigned long long inode; char name[64]; };
static long kept;
static FILE *out;
static int on_event(void *c, void *data, size_t n) {
  struct event *e = data;
  kept++;
  if (out) fprintf(out, "{\"sensor\":%u,\"len\":%d,\"name\":\"%s\"}\n", e->sensor, e->len, e->name);
  return 0;
}
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }

static volatile int stop;
static void *opener(void *a) {
  long n = 0;
  for (; !stop; n++) close(syscall(SYS_openat, AT_FDCWD, "/dev/null", O_RDONLY));
  return (void *)n;
}

int main(int c, char **v) {
  if (c != 5) return 2;
  int busy = !strcmp(v[1], "busy");
  struct bpf_object *o = bpf_object__open_file("sensors.bpf.o", 0);
  unsigned me = getpid();
  bpf_map__set_initial_value(bpf_object__find_map_by_name(o, ".rodata"), &me, sizeof me);
  struct bpf_program *p, *want = bpf_object__find_program_by_name(o, "log_openat");
  bpf_object__for_each_program(p, o) bpf_program__set_autoload(p, p == want);
  struct bpf_map *m = bpf_object__find_map_by_name(o, "ring");
  bpf_map__set_max_entries(m, atol(v[2]));
  if (bpf_object__load(o)) return 3;
  if (!bpf_program__attach(want)) return 4;
  struct ring_buffer *rb = ring_buffer__new(bpf_map__fd(m), on_event, 0, 0);
  long opens = 0, a = atol(v[3]), b = atol(v[4]);
  double t = now();
  if (busy) {
    pthread_t th[64];
    out = fopen("/dev/null", "w");
    for (int i = 0; i < a; i++) pthread_create(&th[i], 0, opener, 0);
    while (now() - t < b) ring_buffer__poll(rb, 100);
    stop = 1;
    t = now() - t;
    for (int i = 0; i < a; i++) { void *n; pthread_join(th[i], &n); opens += (long)n; }
  } else {
    for (; opens < a; opens++) {
      close(syscall(SYS_openat, AT_FDCWD, "/dev/null", O_RDONLY));
      if (b && opens % b == b - 1) ring_buffer__consume(rb);
    }
    t = now() - t;
  }
  ring_buffer__consume(rb);
  __u32 zero = 0; __u64 per[256] = {0}, lost = 0;
  bpf_map_lookup_elem(bpf_map__fd(bpf_object__find_map_by_name(o, "lost")), &zero, per);
  for (int i = 0; i < 256; i++) lost += per[i];
  printf("{\"mode\":\"%s\",\"ring\":%s,\"%s\":%ld,\"%s\":%ld,\"opens\":%ld,\"kept\":%ld,\"lost\":%llu,\"seconds\":%.3f}\n",
         v[1], v[2], busy ? "threads" : "asked", a, busy ? "for" : "every", b, opens, kept, lost, t);
}
