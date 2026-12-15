// Compares what a sys_enter_openat BPF sensor recorded with what openat(2)
// actually opened, under two conditions:
//   race:  a second thread flips one byte of the path ("/tmp/tt/a" <-> "/tmp/tt/b")
//   fault: the path sits in a file-backed MAP_SHARED page that MADV_DONTNEED
//          has just unmapped, so the first touch must take a page fault
//   clean: neither (control)
// usage: race clean|race|fault fast|sleep ITER OUT.json
#define _GNU_SOURCE
#include <bpf/libbpf.h>
#include <bpf/bpf.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <sys/stat.h>

struct event { unsigned tid, kind; long long val; unsigned long long ptr; char path[32]; };

static long nev; static struct event *evs;
static int on_event(void *ctx, void *data, size_t sz) { evs[nev++] = *(struct event *)data; return 0; }

static void pin(int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); sched_setaffinity(0, sizeof s, &s); }

static char *volatile flipbuf; static atomic_int stop;
static void *flipper(void *arg) {
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(2, &s); pthread_setaffinity_np(pthread_self(), sizeof s, &s);
  volatile char *c = flipbuf + 8;
  while (!atomic_load_explicit(&stop, memory_order_relaxed)) { *c = 'b'; *c = 'a'; }
  return 0;
}

int main(int argc, char **argv) {
  if (argc != 5) { fprintf(stderr, "usage\n"); return 2; }
  const char *mode = argv[1], *sensor = argv[2]; long iter = atol(argv[3]);
  pin(1);
  mkdir("/tmp/tt", 0755);
  close(open("/tmp/tt/a", O_CREAT | O_WRONLY, 0644)); close(open("/tmp/tt/b", O_CREAT | O_WRONLY, 0644));

  char *path;
  if (!strcmp(mode, "fault")) {
    int pf = open("/tmp/tt/pathfile", O_CREAT | O_RDWR | O_TRUNC, 0644);
    char page[4096] = "/tmp/tt/b"; if (write(pf, page, sizeof page) != sizeof page) return 1;
    path = mmap(0, 4096, PROT_READ, MAP_SHARED, pf, 0);
  } else {
    path = aligned_alloc(4096, 4096); strcpy(path, "/tmp/tt/a");
  }
  flipbuf = path;

  struct bpf_object *obj = bpf_object__open_file("sensor.bpf.o", 0);
  if (!obj) { perror("open obj"); return 1; }
  unsigned tgid = getpid();
  struct bpf_map *ro = bpf_object__find_map_by_name(obj, ".rodata");
  bpf_map__set_initial_value(ro, &tgid, sizeof tgid);
  struct bpf_program *pf = bpf_object__find_program_by_name(obj, "on_enter");
  struct bpf_program *ps = bpf_object__find_program_by_name(obj, "on_enter_s");
  int sleepable = !strcmp(sensor, "sleep");
  bpf_program__set_autoload(sleepable ? pf : ps, false);
  if (sleepable) bpf_program__set_flags(ps, bpf_program__flags(ps) | BPF_F_SLEEPABLE);
  int err = bpf_object__load(obj);
  if (err) { fprintf(stderr, "load: %s\n", strerror(-err)); return 3; }
  struct bpf_program *p; bpf_object__for_each_program(p, obj) if (bpf_program__autoload(p) && !bpf_program__attach(p)) { fprintf(stderr, "attach %s: %s\n", bpf_program__name(p), strerror(errno)); return 4; }
  struct ring_buffer *rb = ring_buffer__new(bpf_map__fd(bpf_object__find_map_by_name(obj, "events")), on_event, 0, 0);

  evs = calloc(2 * iter + 16, sizeof *evs);
  char *actual = calloc(iter, 1); int *rets = calloc(iter, sizeof *rets);
  pthread_t th; if (!strcmp(mode, "race")) pthread_create(&th, 0, flipper, 0);

  char lnk[64], tgt[64];
  for (long i = 0; i < iter; i++) {
    if (!strcmp(mode, "fault")) madvise(path, 4096, MADV_DONTNEED);
    int fd = openat(AT_FDCWD, path, O_RDONLY);
    rets[i] = fd < 0 ? -errno : 0; actual[i] = '?';
    if (fd >= 0) {
      snprintf(lnk, sizeof lnk, "/proc/self/fd/%d", fd);
      ssize_t n = readlink(lnk, tgt, sizeof tgt - 1);
      if (n > 0) actual[i] = tgt[n - 1];
      close(fd);
    }
    if ((i & 1023) == 1023) ring_buffer__consume(rb);
  }
  atomic_store(&stop, 1); if (!strcmp(mode, "race")) pthread_join(th, 0);
  ring_buffer__consume(rb);

  // keep only the enter events for our openat calls (pointer == path), in order
  long k = 0, n_enter = 0, bpf_fail = 0, mismatch = 0, missing = 0, match = 0, open_fail = 0, efault = 0;
  long saw[2] = {0}, opened[2] = {0}, a_but_b = 0, b_but_a = 0;
  for (long i = 0; i < iter; i++) {
    while (k < nev && !(evs[k].kind != 1 && evs[k].ptr == (unsigned long long)path)) k++;
    if (k >= nev) { missing++; continue; }
    struct event *e = &evs[k++]; n_enter++;
    if (rets[i]) { open_fail++; continue; }
    opened[actual[i] == 'b']++;
    if (e->val < 0) { bpf_fail++; if (e->val == -EFAULT) efault++; continue; }
    char seen = e->path[8]; saw[seen == 'b']++;
    if (seen == actual[i]) match++; else { mismatch++; if (seen == 'a') a_but_b++; else b_but_a++; }
  }
  FILE *o = fopen(argv[4], "w");
  fprintf(o, "{\"mode\":\"%s\",\"sensor\":\"%s\",\"iter\":%ld,\"events\":%ld,\"enter\":%ld,\"missing\":%ld,"
             "\"open_fail\":%ld,\"bpf_fail\":%ld,\"efault\":%ld,\"match\":%ld,\"mismatch\":%ld,"
             "\"saw_a_opened_b\":%ld,\"saw_b_opened_a\":%ld,\"saw_a\":%ld,\"saw_b\":%ld,\"opened_a\":%ld,\"opened_b\":%ld}\n",
          mode, sensor, iter, nev, n_enter, missing, open_fail, bpf_fail, efault,
          match, mismatch, a_but_b, b_but_a, saw[0], saw[1], opened[0], opened[1]);
  fclose(o);
  return 0;
}
