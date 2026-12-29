/* Fills free memory with pages the kernel cannot move, then gives most of them back.
 * holes KEEP_ONE_IN MB: writes pages into pipes; every KEEP_ONE_IN-th page goes to pipes that stay open.
 * Then asks for one contiguous piece per order through sendmsg(), whose control buffer is a plain kmalloc(GFP_KERNEL). */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/sysinfo.h>
#include <unistd.h>

enum { SLOTS = 256 };                      /* pages in a 1 MB pipe */
struct bag { int (*fd)[2]; int n, used, cap; };

static void die(const char *s) { perror(s); exit(1); }
static void show(const char *path, const char *title) {
  char b[4096]; int fd = open(path, O_RDONLY); ssize_t n;
  printf("--- %s\n", title); fflush(stdout);
  while ((n = read(fd, b, sizeof b)) > 0) if (write(1, b, n) < 0) die("write");
  close(fd);
}
static void bag_open(struct bag *b, int pages) {
  b->n = pages / SLOTS + 1; b->used = 0; b->cap = b->n * SLOTS;
  b->fd = calloc(b->n, sizeof *b->fd);
  for (int i = 0; i < b->n; i++) {
    if (pipe(b->fd[i])) die("pipe");
    if (fcntl(b->fd[i][1], F_SETPIPE_SZ, SLOTS * 4096) < 0) die("F_SETPIPE_SZ");
  }
}
static void bag_put(struct bag *b) {
  static char page[4096];
  if (b->used >= b->cap) { puts("bag full"); exit(1); }
  if (write(b->fd[b->used / SLOTS][1], page, 4096) != 4096) die("write page");
  b->used++;
}
static void bag_close(struct bag *b) { for (int i = 0; i < b->n; i++) { close(b->fd[i][0]); close(b->fd[i][1]); } }

static int request(size_t bytes) {
  int s[2]; char data = 0, *ctl = calloc(1, bytes);
  struct iovec io = { &data, 1 };
  struct msghdr m = { .msg_iov = &io, .msg_iovlen = 1, .msg_control = ctl, .msg_controllen = bytes };
  if (socketpair(AF_UNIX, SOCK_DGRAM, 0, s)) die("socketpair");
  int r = sendmsg(s[0], &m, 0), e = errno;
  close(s[0]); close(s[1]); free(ctl);
  /* EINVAL: the buffer was allocated and its empty control header refused. ENOBUFS: no memory. */
  return r < 0 ? e : 0;
}

/* Holds one contiguous block of this order: the slot array of a pipe, 40 bytes a slot, is a single kmalloc. */
static int plug(int order) {
  int p[2];
  if (pipe(p)) die("pipe");
  if (fcntl(p[1], F_SETPIPE_SZ, 4096L << (order + 6)) < 0) { close(p[0]); close(p[1]); return 0; }
  return 1;
}
static long free_pages(void) { struct sysinfo i; sysinfo(&i); return i.freeram / 4096; }
/* One character per 4 frames, in hex: a set bit is a frame inside a free block of the buddy allocator. */
static void dump_free(const char *to) {
  unsigned long long f[4]; FILE *in = fopen("/proc/kpageflags", "r"), *out = fopen(to, "w");
  while (fread(f, 8, 4, in) == 4) {
    int d = 0;
    for (int i = 0; i < 4; i++) d |= (f[i] >> 10 & 1) << (3 - i);
    fputc("0123456789abcdef"[d], out);
  }
  fclose(in); fclose(out);
}

int main(int c, char **v) {
  /* holes KEEP_ONE_IN pipe|anon|full FROM_ORDER TO_ORDER [LEAVE_PAGES] */
  int one_in = atoi(v[1]), anon = !strcmp(v[2], "anon"), from = atoi(v[3]), to = atoi(v[4]);
  int cap = anon ? 64 : 4096;
  long leave = !strcmp(v[2], "full") ? 0 : 8192, total = free_pages(), n = 0, kept = 0;
  if (c > 5) leave = atol(v[5]);
  struct rlimit rl = { 65536, 65536 };
  struct bag keep, give;
  char *m = 0;
  if (setrlimit(RLIMIT_NOFILE, &rl)) die("rlimit");
  show("/proc/buddyinfo", "at the start");
  if (anon) {
    long size = (total - leave) * 4096;
    m = mmap(0, size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (m == MAP_FAILED || madvise(m, size, MADV_NOHUGEPAGE)) die("mmap");
    for (; free_pages() > leave && n < size / 4096; n++) m[n * 4096] = 1;
    for (long i = 0; i < n; i++) if (i % one_in) madvise(m + i * 4096, 4096, MADV_DONTNEED); else kept++;
  } else {
    bag_open(&keep, total / one_in + 1); bag_open(&give, total);
    for (; free_pages() > leave; n++) bag_put(n % one_in ? &give : &keep);
    bag_close(&give); kept = keep.used;
  }
  sleep(2);
  printf("wrote %ld pages, kept %ld, gave back %ld\n", n, kept, n - kept);
  show("/proc/buddyinfo", "given back");
  if (from > 0) {
    int sizes[11] = { 0 };
    for (int o = 10; o >= to; o--) while (sizes[o] < cap && plug(o)) sizes[o]++;
    printf("plugged"); for (int o = 10; o >= to; o--) printf(" %d*%dkB", sizes[o], 4 << o);
    puts("");
    sleep(2);
    show("/proc/buddyinfo", "large blocks plugged");
  }
  show("/proc/zoneinfo", "zoneinfo");
  dump_free("/tmp/free.hex");
  show("/proc/buddyinfo", "at the dump");
  printf("free now: %ld pages\n", free_pages());
  for (int o = from; o >= to && from > 0; o--) {
    int e = request((size_t)4096 << o);
    printf("order %d, %zu KB: %s\n", o, (size_t)4 << o, e == ENOBUFS ? "REFUSED" : e == EINVAL ? "served" : strerror(e));
    fflush(stdout);
  }
  show("/proc/buddyinfo", "after the requests");
  return 0;
}
