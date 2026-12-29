// slowdisk BACKING MOUNTPOINT MB_PER_S US_PER_REQUEST: shows BACKING as the one file MOUNTPOINT, served one request at a
// time at a fixed speed. A loop device on top of it is a disk that slow. Speaks the FUSE protocol to the kernel itself.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/fuse.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <sys/uio.h>
#include <time.h>
#include <unistd.h>
#define MAX (1 << 20)
static int dev, file;
static off_t size;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static void reply(struct fuse_in_header *h, int err, const void *p, size_t n) {
  struct fuse_out_header o = {.len = sizeof o + n, .error = -err, .unique = h->unique};
  struct iovec v[2] = {{&o, sizeof o}, {(void *)p, n}};
  if (writev(dev, v, n ? 2 : 1) < 0 && errno != ENOENT) perror("reply");
}
int main(int c, char **v) {
  if (c < 5) return 2;
  double rate = atof(v[3]) * 1e6, each = atof(v[4]) / 1e6, free_at = 0;
  file = open(v[1], O_RDWR | O_DIRECT);
  struct stat st;
  if (file < 0 || fstat(file, &st)) { perror(v[1]); return 1; }
  size = st.st_size;
  dev = open("/dev/fuse", O_RDWR);
  char opt[100];
  sprintf(opt, "fd=%d,rootmode=100000,user_id=0,group_id=0,max_read=%d", dev, MAX);
  if (dev < 0 || mount("slowdisk", v[2], "fuse", 0, opt)) { perror("mount"); return 1; }
  if (fork()) return 0;
  setsid();
  char *in = mmap(0, MAX + 8192, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_POPULATE, -1, 0);
  char *data = aligned_alloc(4096, MAX);
  memset(data, 0, MAX);
  for (;;) {
    ssize_t n = read(dev, in, MAX + 8192);
    if (n < 0) { if (errno == EINTR || errno == ENOENT || errno == EAGAIN) continue; return 0; }
    struct fuse_in_header *h = (void *)in;
    void *arg = in + sizeof *h;
    size_t len = 0;
    double t = now();
    switch (h->opcode) {
    case FUSE_INIT: {
      struct fuse_init_in *i = arg;
      struct fuse_init_out o = {.major = 7, .minor = FUSE_KERNEL_MINOR_VERSION < i->minor ? FUSE_KERNEL_MINOR_VERSION : i->minor,
        .max_readahead = 0, .flags = FUSE_ASYNC_DIO | FUSE_BIG_WRITES | FUSE_MAX_PAGES, .max_background = 256,
        .congestion_threshold = 256, .max_write = MAX, .max_pages = MAX / 4096, .time_gran = 1};
      reply(h, 0, &o, sizeof o);
      break;
    }
    case FUSE_GETATTR: {
      struct fuse_attr_out o = {.attr_valid = 3600, .attr = {.ino = 1, .size = size, .blocks = size / 512, .mode = S_IFREG | 0600, .nlink = 1, .blksize = 4096}};
      reply(h, 0, &o, sizeof o);
      break;
    }
    case FUSE_OPEN: { struct fuse_open_out o = {.fh = 1, .open_flags = FOPEN_DIRECT_IO}; reply(h, 0, &o, sizeof o); break; }
    case FUSE_READ: {
      struct fuse_read_in *r = arg;
      len = r->size;
      ssize_t g = pread(file, data, len, r->offset);
      if (g < 0) { reply(h, errno, 0, 0); break; }
      free_at = (t - free_at < 0.002 ? free_at : t) + each + len / rate;
      double w = free_at - now();
      if (w > 0) { struct timespec s = {w, (w - (long)w) * 1e9}; nanosleep(&s, 0); }
      reply(h, 0, data, g);
      break;
    }
    case FUSE_WRITE: {
      struct fuse_write_in *w = arg;
      len = w->size;
      memcpy(data, (char *)arg + sizeof *w, len);
      if (pwrite(file, data, len, w->offset) != (ssize_t)len) { reply(h, EIO, 0, 0); break; }
      free_at = (t - free_at < 0.002 ? free_at : t) + each + len / rate;
      double d = free_at - now();
      if (d > 0) { struct timespec s = {d, (d - (long)d) * 1e9}; nanosleep(&s, 0); }
      struct fuse_write_out o = {.size = len};
      reply(h, 0, &o, sizeof o);
      break;
    }
    case FUSE_FSYNC: case FUSE_FLUSH: case FUSE_RELEASE: case FUSE_ACCESS: reply(h, 0, 0, 0); break;
    case FUSE_FORGET: case FUSE_BATCH_FORGET: case FUSE_INTERRUPT: break;
    case FUSE_DESTROY: return 0;
    default: reply(h, ENOSYS, 0, 0);
    }
  }
}
