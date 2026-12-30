// The same read answered by a file system inside the kernel (tmpfs) and by
// one in another process (FUSE, no library). All mounts are in a private
// mount namespace. Usage: ./wall time | ./wall kill
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/fuse.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/uio.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#define SIZE (1 << 20)
static void reply(int dev, uint64_t id, int err, void *d, size_t n) {
  struct fuse_out_header h = {sizeof h + n, err, id};
  struct iovec v[2] = {{&h, sizeof h}, {d, n}};
  writev(dev, v, n ? 2 : 1);
}
static struct fuse_attr attr(int dir) {
  struct fuse_attr a = {0};
  a.ino = dir ? 1 : 2; a.size = dir ? 0 : SIZE; a.nlink = 1; a.blksize = 4096;
  a.mode = dir ? S_IFDIR | 0755 : S_IFREG | 0444;
  return a;
}
static void serve(int dev, int backing) {
  static char in[SIZE + 65536], buf[SIZE];
  for (;;) {
    ssize_t n = read(dev, in, sizeof in);
    if (n < 0) { if (errno == EINTR || errno == ENOENT) continue; _exit(0); }
    struct fuse_in_header *h = (void *)in; void *arg = h + 1;
    switch (h->opcode) {
      case FUSE_INIT: {
        struct fuse_init_in *i = arg; struct fuse_init_out o = {0};
        o.major = 7; o.minor = FUSE_KERNEL_MINOR_VERSION; o.max_readahead = i->max_readahead;
        o.flags = i->flags & FUSE_MAX_PAGES; o.max_pages = 256; o.max_write = SIZE;
        reply(dev, h->unique, 0, &o, sizeof o); break; }
      case FUSE_GETATTR: { struct fuse_attr_out o = {.attr_valid = 1000, .attr = attr(h->nodeid == 1)}; reply(dev, h->unique, 0, &o, sizeof o); break; }
      case FUSE_LOOKUP:
        if (strcmp(arg, "f")) { reply(dev, h->unique, -ENOENT, 0, 0); break; }
        { struct fuse_entry_out o = {.nodeid = 2, .entry_valid = 1000, .attr_valid = 1000, .attr = attr(0)}; reply(dev, h->unique, 0, &o, sizeof o); break; }
      case FUSE_OPEN: { struct fuse_open_out o = {.fh = 1, .open_flags = FOPEN_DIRECT_IO}; reply(dev, h->unique, 0, &o, sizeof o); break; }
      case FUSE_READ: { struct fuse_read_in *r = arg; ssize_t k = pread(backing, buf, r->size, r->offset); reply(dev, h->unique, 0, buf, k < 0 ? 0 : k); break; }
      case FUSE_FORGET: case FUSE_BATCH_FORGET: case FUSE_INTERRUPT: break;
      case FUSE_RELEASE: case FUSE_FLUSH: reply(dev, h->unique, 0, 0, 0); break;
      default: reply(dev, h->unique, -ENOSYS, 0, 0);
    }
  }
}
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static int cmp(const void *a, const void *b) { double x = *(double *)a, y = *(double *)b; return (x > y) - (x < y); }
static void pin(int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); sched_setaffinity(0, sizeof s, &s); }
static int mount_fuse(pid_t *server) {
  int dev = open("/dev/fuse", O_RDWR | O_CLOEXEC);
  char o[99]; sprintf(o, "fd=%d,rootmode=40000,user_id=0,group_id=0,max_read=%d", dev, SIZE);
  if (mount("wall", "/mnt/fuse", "fuse", MS_NOSUID | MS_NODEV, o)) { perror("mount fuse"); exit(1); }
  if (!(*server = fork())) { pin(2); serve(dev, open("/mnt/mem/f", O_RDONLY)); }
  close(dev);
  return open("/mnt/fuse/f", O_RDONLY);
}
int main(int argc, char **argv) {
  if (unshare(CLONE_NEWNS)) return perror("unshare"), 1;
  mount("none", "/", 0, MS_REC | MS_PRIVATE, 0);
  mount("tmp", "/mnt", "tmpfs", 0, 0); mkdir("/mnt/mem", 0755); mkdir("/mnt/fuse", 0755);
  mount("mem", "/mnt/mem", "tmpfs", 0, 0);
  static char buf[SIZE]; memset(buf, 'x', SIZE);
  int f = open("/mnt/mem/f", O_RDWR | O_CREAT, 0644); write(f, buf, SIZE);
  pid_t server; pin(2);
  int u = mount_fuse(&server);
  if (u < 0) return perror("open fuse"), 1;
  if (!strcmp(argv[1], "kill")) {
    setvbuf(stdout, 0, _IOLBF, 0);
    printf("read through the server: %zd bytes\n", pread(u, buf, 4096, 0));
    kill(server, SIGKILL); waitpid(server, 0, 0);
    ssize_t n = pread(u, buf, 4096, 0);
    printf("server killed.  its file: %s\n                the file next door: %zd bytes\n", n < 0 ? strerror(errno) : "read?", pread(f, buf, 4096, 0));
    close(u); umount2("/mnt/fuse", MNT_DETACH);
    u = mount_fuse(&server);
    printf("mounted again: %zd bytes\n", pread(u, buf, 4096, 0));
    kill(server, SIGKILL); return 0;
  }
  int sizes[] = {1, 4096, 16384, 65536, 262144, SIZE};
  for (int rep = 0; rep < 5; rep++)
    for (int s = 0; s < 6; s++)
      for (int where = 0; where < 2; where++) {
        enum { N = 1500 }; static double t[N]; struct rusage a, b;
        int fd = where ? u : f;
        for (int i = 0; i < 100; i++) pread(fd, buf, sizes[s], 0);
        getrusage(RUSAGE_SELF, &a);
        for (int i = 0; i < N; i++) { double t0 = now(); if (pread(fd, buf, sizes[s], 0) != sizes[s]) return puts("short"), 1; t[i] = now() - t0; }
        getrusage(RUSAGE_SELF, &b);
        qsort(t, N, sizeof *t, cmp);
        printf("{\"rep\":%d,\"where\":\"%s\",\"bytes\":%d,\"median_ns\":%.0f,\"q1\":%.0f,\"q3\":%.0f,\"switches_per_read\":%.2f}\n", rep, where ? "process" : "kernel", sizes[s], t[N / 2], t[N / 4], t[3 * N / 4], (double)(b.ru_nvcsw - a.ru_nvcsw) / N);
      }
  kill(server, SIGKILL);
}
