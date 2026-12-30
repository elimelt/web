/* kinds.c: give one process 64 MB of each kind of memory in a cgroup of its
 * own, then read what the group is charged and what the OOM killer would
 * count, and what is still charged after a kill.
 * Output, tab separated, in KB: kind, charged by it, counted for the process,
 * counted for its helper, still charged after SIGKILL of all. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

#define MB (1L << 20)
#define N (64 * MB)
#define CG "/sys/fs/cgroup/k"
static char block[1 << 20];

static void put(const char *f, const char *s) {
  int fd = open(f, O_WRONLY);
  if (fd < 0 || write(fd, s, strlen(s)) < 0) { perror(f); }
  close(fd);
}
static long num(const char *f) {
  char b[64] = "";
  int fd = open(f, O_RDONLY);
  if (fd >= 0) { read(fd, b, 63); close(fd); }
  return atol(b) / 1024;
}
/* rss + swap + page tables, as oom_badness() adds them up */
static long counted(pid_t p) {
  char f[64], line[256];
  long v, s = 0;
  sprintf(f, "/proc/%d/status", p);
  FILE *h = fopen(f, "r");
  if (!h) return -1;
  while (fgets(line, 256, h))
    if (sscanf(line, "VmRSS: %ld", &v) == 1 || sscanf(line, "VmPTE: %ld", &v) == 1 ||
        sscanf(line, "VmSwap: %ld", &v) == 1) s += v;
  fclose(h);
  return s;
}
static void must(int ok, const char *w) { if (!ok) { perror(w); _exit(9); } }
static void fill(int fd) { for (int i = 0; i < 64; i++) must(write(fd, block, MB) == MB, "write"); }
static void touch(char *p, long n, long step) { for (long i = 0; i < n; i += step) p[i] = 1; }
static volatile char sink;
static void peek(char *p, long n, long step) { for (long i = 0; i < n; i += step) sink = p[i]; }
static void *map(int fd, int how) {
  void *p = mmap(0, N, fd < 0 ? PROT_READ | PROT_WRITE : PROT_READ | (how == MAP_SHARED ? PROT_WRITE : 0), fd < 0 ? how | MAP_ANONYMOUS : how, fd, 0);
  must(p != MAP_FAILED, "mmap");
  return p;
}
static void *idle(void *x) { pause(); return x; }

/* what the process does; returns 1 if it wants a helper that then runs second() */
static char *mem;
static int first(const char *k) {
  int fd, sv[2];
  if (!strcmp(k, "untouched")) mem = map(-1, MAP_PRIVATE);
  else if (!strcmp(k, "touched")) touch(mem = map(-1, MAP_PRIVATE), N, 4096);
  else if (!strcmp(k, "forked")) { touch(mem = map(-1, MAP_PRIVATE), N, 4096); return 1; }
  else if (!strcmp(k, "file-read")) { fd = open("/mnt/f", O_RDONLY); posix_fadvise(fd, 0, 0, POSIX_FADV_RANDOM); for (int i = 0; i < 64; i++) read(fd, block, MB); }
  else if (!strcmp(k, "file-mapped")) { fd = open("/mnt/f", O_RDONLY); mem = map(fd, MAP_PRIVATE); madvise(mem, N, MADV_RANDOM); peek(mem, N, 4096); }
  else if (!strcmp(k, "file-mapped-by-outsider-first")) { fd = open("/mnt/f", O_RDONLY); mem = map(fd, MAP_PRIVATE); madvise(mem, N, MADV_RANDOM); peek(mem, N, 4096); }
  else if (!strcmp(k, "tmpfs-written")) { fd = open("/tmp/s", O_RDWR | O_CREAT, 0600); fill(fd); close(fd); }
  else if (!strcmp(k, "tmpfs-mapped-by-two")) { fd = open("/tmp/s", O_RDWR | O_CREAT, 0600); ftruncate(fd, N); touch(mem = map(fd, MAP_SHARED), N, 4096); return 1; }
  else if (!strcmp(k, "pipes")) for (int i = 0; i < 64; i++) { must(!pipe(sv), "pipe"); must(fcntl(sv[1], F_SETPIPE_SZ, MB) > 0, "setpipe"); must(write(sv[1], block, MB) == MB, "pipe write"); }
  else if (!strcmp(k, "sockets")) for (int i = 0; i < 64 * 8; i++) {
    int big = 256 << 10;
    must(!socketpair(AF_UNIX, SOCK_STREAM, 0, sv), "socketpair");
    setsockopt(sv[1], SOL_SOCKET, SO_SNDBUFFORCE, &big, sizeof big);
    must(write(sv[1], block, 128 << 10) == 128 << 10, "sock write");
  }
  else if (!strcmp(k, "page-tables")) { char *p = mmap(0, 32L << 30, PROT_READ, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0); must(p != MAP_FAILED, "mmap"); madvise(p, 32L << 30, MADV_NOHUGEPAGE); peek(p, 32L << 30, 2 * MB); }
  else if (!strcmp(k, "thread-stacks")) { pthread_attr_t a; pthread_attr_init(&a); pthread_attr_setstacksize(&a, 16384); pthread_t t; for (int i = 0; i < 4096; i++) must(!pthread_create(&t, &a, idle, 0), "thread"); }
  else must(0, k);
  return 0;
}
static void second(const char *k) {
  if (!strcmp(k, "tmpfs-mapped-by-two")) peek(mem, N, 4096);
}

int main(int argc, char **argv) {
  struct rlimit rl = {65536, 65536};
  setrlimit(RLIMIT_NOFILE, &rl);
  for (int i = 1; i < argc; i++) {
    const char *k = argv[i];
    mkdir(CG, 0755);
    put(CG "/memory.max", "512M");
    put("/proc/sys/vm/drop_caches", "3");
    unlink("/tmp/s");
    if (strstr(k, "outsider")) { int fd = open("/mnt/f", O_RDONLY); for (int j = 0; j < 64; j++) read(fd, block, MB); close(fd); }
    int go[2], ok[2], p2[2];
    pipe(go); pipe(ok); pipe(p2);
    pid_t p = fork();
    if (!p) {
      char c;
      read(go[0], &c, 1);
      int two = first(k);
      pid_t h = 0;
      if (two && !(h = fork())) { second(k); h = getpid(); write(p2[1], &h, sizeof h); for (;;) pause(); }
      if (!two) write(p2[1], &h, sizeof h);
      write(ok[1], "x", 1);
      for (;;) pause();
    }
    usleep(100000);
    char n[32];
    sprintf(n, "%d", p);
    put(CG "/cgroup.procs", n);
    usleep(50000);
    long base = num(CG "/memory.current");
    write(go[1], "x", 1);
    pid_t h = 0;
    char c;
    read(p2[0], &h, sizeof h);
    read(ok[0], &c, 1);
    usleep(200000);
    long now = num(CG "/memory.current"), a = counted(p), b = h ? counted(h) : 0;
    char f[64], tot[32] = "";
    sprintf(f, "/proc/%d/oom_score", p);
    int fd = open(f, O_RDONLY); read(fd, tot, 31); close(fd); tot[strcspn(tot, "\n")] = 0;
    put(CG "/cgroup.kill", "1");
    waitpid(p, 0, 0);
    long last = -1, left;
    for (int j = 0; j < 40; j++) { left = num(CG "/memory.current"); if (left == last && j > 5) break; last = left; usleep(100000); }
    printf("KIND\t%s\t%ld\t%ld\t%ld\t%ld\toom_score %s\n", k, now - base, a, b, left, tot);
    fflush(stdout);
    close(go[0]); close(go[1]); close(ok[0]); close(ok[1]); close(p2[0]); close(p2[1]);
    usleep(100000);
    for (int j = 0; rmdir(CG) && j < 50; j++) usleep(100000);
  }
}
