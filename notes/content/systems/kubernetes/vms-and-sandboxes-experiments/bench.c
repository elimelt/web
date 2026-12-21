// bench.c: per-operation cost of common system calls, run inside a pod under
// runc and under gVisor. Each operation runs in a loop timed with
// CLOCK_MONOTONIC; the loop is repeated REPS times and every repetition is
// printed as one JSON line: {"op":..., "rep":..., "iters":..., "ns":...}.
//
//   bench [DIR_ROOTFS] [DIR_VOLUME]      (defaults /tmp and /vol)
//   bench --sigsys                       in-process SIGSYS trap-and-emulate cost
//                                        (host only; installs a seccomp filter)
//
// Build: gcc -O2 -static -o bench bench.c
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <ucontext.h>
#include <unistd.h>

#define REPS 5

static double now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}

static void die(const char *m) {
  perror(m);
  exit(1);
}

static const char *g_root, *g_vol;
static const char *image_small = "/data/small.txt";
static char vol_small[256], fsync_root[256], fsync_vol[256];
static int zero_fd, lfd, cfd, sfd;
static char buf[4096];
static volatile uint64_t sink;

static void op_getpid(void) { sink += syscall(SYS_getpid); }
static void op_clock(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  sink += t.tv_nsec;
}
static void op_read_zero(void) {
  if (read(zero_fd, buf, 64) != 64) die("read /dev/zero");
}
static void ocr(const char *p) {
  int fd = open(p, O_RDONLY);
  if (fd < 0) die("open");
  if (read(fd, buf, sizeof buf) <= 0) die("read");
  close(fd);
}
static void op_ocr_image(void) { ocr(image_small); }
static void op_ocr_vol(void) { ocr(vol_small); }
static char vol_tmp[256];
// create, close and unlink a new file: metadata operations the sandbox cannot
// serve from a cache, so each one reaches the host file system
static void op_creat_unlink_vol(void) {
  int fd = open(vol_tmp, O_WRONLY | O_CREAT | O_EXCL, 0644);
  if (fd < 0) die("creat");
  close(fd);
  if (unlink(vol_tmp) != 0) die("unlink");
}
static void wf(const char *p) {
  static int fds[2] = {-1, -1};
  int k = p == fsync_vol;
  if (fds[k] < 0 && (fds[k] = open(p, O_RDWR | O_CREAT, 0644)) < 0) die("open fsync");
  if (pwrite(fds[k], buf, 4096, 0) != 4096) die("pwrite");
  if (fsync(fds[k]) != 0) die("fsync");
}
static void op_wfsync_root(void) { wf(fsync_root); }
static void op_wfsync_vol(void) { wf(fsync_vol); }
static void op_mmap_touch(void) {
  char *p = mmap(NULL, 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  if (p == MAP_FAILED) die("mmap");
  p[0] = 1;
  munmap(p, 4096);
}
static struct sockaddr_in la;
static void op_tcp_connect(void) {
  int c = socket(AF_INET, SOCK_STREAM, 0);
  if (c < 0) die("socket");
  if (connect(c, (struct sockaddr *)&la, sizeof la) != 0) die("connect");
  int s = accept(lfd, NULL, NULL);
  if (s < 0) die("accept");
  // reset instead of FIN, so no TIME_WAIT state accumulates over the loop
  struct linger lg = {1, 0};
  setsockopt(c, SOL_SOCKET, SO_LINGER, &lg, sizeof lg);
  close(c);
  close(s);
}
static void op_tcp_rtt(void) {
  char b = 'x';
  if (write(cfd, &b, 1) != 1) die("w1");
  if (read(sfd, &b, 1) != 1) die("r1");
  if (write(sfd, &b, 1) != 1) die("w2");
  if (read(cfd, &b, 1) != 1) die("r2");
}

static void run(const char *name, void (*fn)(void), double target_ns) {
  // calibrate: grow the iteration count until one loop takes ~target_ns
  long n = 1;
  for (;;) {
    double t0 = now_ns();
    for (long i = 0; i < n; i++) fn();
    double dt = now_ns() - t0;
    if (dt > target_ns / 8 || n > (1L << 26)) {
      n = (long)(n * target_ns / (dt > 1 ? dt : 1));
      if (n < 1) n = 1;
      break;
    }
    n *= 4;
  }
  for (int r = 0; r < REPS; r++) {
    double t0 = now_ns();
    for (long i = 0; i < n; i++) fn();
    double dt = now_ns() - t0;
    printf("{\"op\":\"%s\",\"rep\":%d,\"iters\":%ld,\"ns\":%.2f}\n", name, r, n, dt / n);
    fflush(stdout);
  }
}

static void setup_tcp(void) {
  lfd = socket(AF_INET, SOCK_STREAM, 0);
  int one = 1;
  setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  la.sin_family = AF_INET;
  la.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  la.sin_port = 0;
  if (bind(lfd, (struct sockaddr *)&la, sizeof la) != 0) die("bind");
  socklen_t l = sizeof la;
  getsockname(lfd, (struct sockaddr *)&la, &l);
  if (listen(lfd, 128) != 0) die("listen");
  cfd = socket(AF_INET, SOCK_STREAM, 0);
  if (connect(cfd, (struct sockaddr *)&la, sizeof la) != 0) die("connect0");
  sfd = accept(lfd, NULL, NULL);
  setsockopt(cfd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
  setsockopt(sfd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
}

// --- SIGSYS trap-and-emulate, the mechanism under gVisor's systrap platform ---
// A seccomp filter returns SECCOMP_RET_TRAP for getppid; the kernel delivers
// SIGSYS, and the handler emulates the call by writing the result into RAX.
static void sigsys_handler(int sig, siginfo_t *si, void *ctx) {
  (void)sig;
  (void)si;
  ucontext_t *uc = ctx;
  uc->uc_mcontext.gregs[REG_RAX] = 4242;
}
static void op_trapped(void) { sink += syscall(SYS_getppid); }
static int sigsys_mode(void) {
  struct sigaction sa = {0};
  sa.sa_sigaction = sigsys_handler;
  sa.sa_flags = SA_SIGINFO;
  sigaction(SIGSYS, &sa, NULL);
  struct sock_filter f[] = {
      BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_getppid, 0, 1),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_TRAP),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
  };
  struct sock_fprog prog = {.len = sizeof f / sizeof f[0], .filter = f};
  run("getpid", op_getpid, 2e8);
  if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0)) die("nnp");
  if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog)) die("seccomp");
  if (syscall(SYS_getppid) != 4242) die("trap not taken");
  run("getpid_filtered", op_getpid, 2e8);
  run("sigsys_emulated", op_trapped, 2e8);
  return 0;
}

int main(int argc, char **argv) {
  if (argc > 1 && !strcmp(argv[1], "--sigsys")) return sigsys_mode();
  if (getenv("BENCH_IMAGE_FILE")) image_small = getenv("BENCH_IMAGE_FILE");  // for runs outside the image
  g_root = argc > 1 ? argv[1] : "/tmp";
  g_vol = argc > 2 ? argv[2] : "/vol";
  snprintf(fsync_root, sizeof fsync_root, "%s/fsync.dat", g_root);
  snprintf(fsync_vol, sizeof fsync_vol, "%s/fsync.dat", g_vol);
  snprintf(vol_small, sizeof vol_small, "%s/small.txt", g_vol);
  snprintf(vol_tmp, sizeof vol_tmp, "%s/tmp.%d", g_vol, (int)getpid());
  // copy the image's small file into the volume so both reads see 1 KiB
  {
    int in = open(image_small, O_RDONLY), out = open(vol_small, O_WRONLY | O_CREAT | O_TRUNC, 0644);
    if (in < 0 || out < 0) die("copy small");
    ssize_t k = read(in, buf, sizeof buf);
    if (k <= 0 || write(out, buf, k) != k) die("copy");
    close(in);
    close(out);
  }
  memset(buf, 'a', sizeof buf);
  zero_fd = open("/dev/zero", O_RDONLY);
  if (zero_fd < 0) die("/dev/zero");
  setup_tcp();
  run("getpid", op_getpid, 2e8);
  run("clock_gettime", op_clock, 2e8);
  run("read_dev_zero_64B", op_read_zero, 2e8);
  run("open_read_close_image", op_ocr_image, 3e8);
  run("open_read_close_volume", op_ocr_vol, 3e8);
  run("creat_close_unlink_volume", op_creat_unlink_vol, 3e8);
  run("mmap_touch_munmap", op_mmap_touch, 3e8);
  run("tcp_connect_accept", op_tcp_connect, 2e8);
  run("tcp_rtt_1B", op_tcp_rtt, 3e8);
  run("write4k_fsync_rootfs", op_wfsync_root, 5e8);
  run("write4k_fsync_volume", op_wfsync_vol, 5e8);
  return 0;
}
