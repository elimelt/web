// iopath.c: time one way of streaming a page-cached file and count the system
// calls it makes. Every system call in the timed region goes through a
// counting wrapper, so the counts need no strace; check_syscalls.py compares
// them with strace -c once.
//
//   iopath getpid N            N calls of getpid(2), for the cost of one call
//   iopath read FILE BUF       read(2) into a BUF-byte buffer, sum each buffer
//   iopath mmap FILE ADVICE    mmap(2) the file and sum it; ADVICE is none,
//                              seq (MADV_SEQUENTIAL), rand (MADV_RANDOM) or
//                              populate (MAP_POPULATE)
//   iopath send FILE PATH [DOMAIN]
//                              copy the file to a stream socket, TCP over
//                              loopback (DOMAIN tcp, the default) or AF_UNIX
//                              (unix); a child process on the next CPU
//                              receives and discards. PATH is rw (read +
//                              write, 128 KiB), mmapw (mmap + write),
//                              sendfile, or splice (file -> pipe -> socket)
//
// Output: one JSON object per run on stdout. Build: see run_iopath.sh.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <stddef.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/sendfile.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static long n_sys; // system calls made inside the timed region

#define SYS(call) (n_sys++, (call))
#define DIE(msg) do { perror(msg); exit(1); } while (0)

static double now(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec + ts.tv_nsec * 1e-9;
}

static double tv(struct timeval t) { return t.tv_sec + t.tv_usec * 1e-6; }

// The consumer: add up the buffer as 64-bit words, so every byte is loaded once.
static uint64_t sum64(const void *p, size_t n) {
  const uint64_t *w = p;
  uint64_t s = 0;
  for (size_t i = 0; i < n / 8; i++) s += w[i];
  return s;
}

static void report(const char *mode, const char *arg, long long bytes, double sec,
                   struct rusage *a, struct rusage *b, struct rusage *child, uint64_t check) {
  printf("{\"mode\":\"%s\",\"arg\":\"%s\",\"bytes\":%lld,\"sec\":%.6f,\"syscalls\":%ld,"
         "\"minflt\":%ld,\"majflt\":%ld,\"utime\":%.6f,\"stime\":%.6f,\"nvcsw\":%ld,\"nivcsw\":%ld",
         mode, arg, bytes, sec, n_sys, b->ru_minflt - a->ru_minflt, b->ru_majflt - a->ru_majflt,
         tv(b->ru_utime) - tv(a->ru_utime), tv(b->ru_stime) - tv(a->ru_stime),
         b->ru_nvcsw - a->ru_nvcsw, b->ru_nivcsw - a->ru_nivcsw);
  if (child)
    printf(",\"rx_utime\":%.6f,\"rx_stime\":%.6f", tv(child->ru_utime), tv(child->ru_stime));
  printf(",\"check\":%llu}\n", (unsigned long long)check);
}

static int do_getpid(long n) {
  struct rusage a, b;
  getrusage(RUSAGE_SELF, &a);
  double t0 = now();
  for (long i = 0; i < n; i++) SYS(syscall(SYS_getpid));
  double t1 = now();
  getrusage(RUSAGE_SELF, &b);
  report("getpid", "-", 0, t1 - t0, &a, &b, NULL, 0);
  return 0;
}

static int do_read(const char *path, size_t bufsz) {
  char *buf = aligned_alloc(4096, bufsz);
  if (!buf) DIE("alloc");
  memset(buf, 0, bufsz);
  struct rusage a, b;
  getrusage(RUSAGE_SELF, &a);
  double t0 = now();
  int fd = SYS(open(path, O_RDONLY));
  if (fd < 0) DIE("open");
  SYS(posix_fadvise(fd, 0, 0, POSIX_FADV_SEQUENTIAL));
  long long total = 0;
  uint64_t s = 0;
  for (;;) {
    ssize_t r = SYS(read(fd, buf, bufsz));
    if (r < 0) DIE("read");
    if (r == 0) break;
    s += sum64(buf, (size_t)r);
    total += r;
  }
  SYS(close(fd));
  double t1 = now();
  getrusage(RUSAGE_SELF, &b);
  char arg[32];
  snprintf(arg, sizeof arg, "%zu", bufsz);
  report("read", arg, total, t1 - t0, &a, &b, NULL, s);
  free(buf);
  return 0;
}

static int do_mmap(const char *path, const char *adv) {
  struct rusage a, b;
  getrusage(RUSAGE_SELF, &a);
  double t0 = now();
  int fd = SYS(open(path, O_RDONLY));
  if (fd < 0) DIE("open");
  struct stat st;
  SYS(fstat(fd, &st));
  int flags = MAP_PRIVATE | (strcmp(adv, "populate") == 0 ? MAP_POPULATE : 0);
  void *p = SYS(mmap(NULL, st.st_size, PROT_READ, flags, fd, 0));
  if (p == MAP_FAILED) DIE("mmap");
  if (strcmp(adv, "seq") == 0) SYS(madvise(p, st.st_size, MADV_SEQUENTIAL));
  if (strcmp(adv, "rand") == 0) SYS(madvise(p, st.st_size, MADV_RANDOM));
  uint64_t s = sum64(p, st.st_size);
  SYS(munmap(p, st.st_size));
  SYS(close(fd));
  double t1 = now();
  getrusage(RUSAGE_SELF, &b);
  report("mmap", adv, st.st_size, t1 - t0, &a, &b, NULL, s);
  return 0;
}

// The receiving child: read the socket into a 256 KiB buffer until EOF and
// discard the data. Its copy out of the socket is the same for every path.
static void receiver(int lfd, int cpu) {
  cpu_set_t set;
  CPU_ZERO(&set);
  CPU_SET(cpu, &set);
  sched_setaffinity(0, sizeof set, &set);
  int c = accept(lfd, NULL, NULL);
  if (c < 0) DIE("accept");
  static char buf[256 * 1024];
  long long n = 0;
  for (;;) {
    ssize_t r = recv(c, buf, sizeof buf, 0);
    if (r < 0) DIE("recv");
    if (r == 0) break;
    n += r;
  }
  close(c);
  _exit(0);
}

static int write_all(int fd, const char *p, size_t n) {
  while (n > 0) {
    ssize_t w = SYS(write(fd, p, n));
    if (w < 0) DIE("write");
    p += w;
    n -= (size_t)w;
  }
  return 0;
}

static int do_send(const char *path, const char *how, const char *domain) {
  int unix_ = strcmp(domain, "unix") == 0;
  int lfd = socket(unix_ ? AF_UNIX : AF_INET, SOCK_STREAM, 0);
  struct sockaddr_in addr = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  struct sockaddr_un uaddr = {.sun_family = AF_UNIX};
  // An abstract-namespace name, unique to this process.
  snprintf(uaddr.sun_path + 1, sizeof uaddr.sun_path - 1, "iopath-%d", (int)getpid());
  socklen_t ulen = offsetof(struct sockaddr_un, sun_path) + 1 + strlen(uaddr.sun_path + 1);
  if (unix_) {
    if (bind(lfd, (struct sockaddr *)&uaddr, ulen) < 0) DIE("bind");
  } else {
    if (bind(lfd, (struct sockaddr *)&addr, sizeof addr) < 0) DIE("bind");
    socklen_t len = sizeof addr;
    getsockname(lfd, (struct sockaddr *)&addr, &len);
  }
  listen(lfd, 1);
  // The sender runs where taskset put it; the receiver takes the next CPU.
  int cpu = sched_getcpu();
  cpu_set_t mine;
  sched_getaffinity(0, sizeof mine, &mine);
  int other = cpu;
  for (int i = 1; i < CPU_SETSIZE; i++) {
    int c = (cpu + i) % CPU_SETSIZE;
    if (CPU_ISSET(c, &mine)) { other = c; break; }
  }
  for (int i = 0; i < CPU_SETSIZE; i++) {
    if (i != cpu && CPU_ISSET(i, &mine)) CPU_CLR(i, &mine);
  }
  sched_setaffinity(0, sizeof mine, &mine);
  pid_t pid = fork();
  if (pid == 0) receiver(lfd, other);
  int s = socket(unix_ ? AF_UNIX : AF_INET, SOCK_STREAM, 0);
  if (unix_ ? connect(s, (struct sockaddr *)&uaddr, ulen) : connect(s, (struct sockaddr *)&addr, sizeof addr)) DIE("connect");

  static char buf[128 * 1024];
  memset(buf, 0, sizeof buf);
  int pfd[2] = {-1, -1};
  if (strcmp(how, "splice") == 0) {
    if (pipe(pfd) < 0) DIE("pipe");
    fcntl(pfd[1], F_SETPIPE_SZ, 1 << 20);
  }
  struct rusage a, b, ch;
  getrusage(RUSAGE_SELF, &a);
  double t0 = now();
  int fd = SYS(open(path, O_RDONLY));
  struct stat st;
  SYS(fstat(fd, &st));
  long long total = 0;
  if (strcmp(how, "rw") == 0) {
    for (;;) {
      ssize_t r = SYS(read(fd, buf, sizeof buf));
      if (r <= 0) break;
      write_all(s, buf, (size_t)r);
      total += r;
    }
  } else if (strcmp(how, "mmapw") == 0) {
    char *p = SYS(mmap(NULL, st.st_size, PROT_READ, MAP_PRIVATE, fd, 0));
    if (p == MAP_FAILED) DIE("mmap");
    for (off_t off = 0; off < st.st_size; off += 1 << 20) {
      size_t n = st.st_size - off < (1 << 20) ? (size_t)(st.st_size - off) : (1 << 20);
      write_all(s, p + off, n);
    }
    SYS(munmap(p, st.st_size));
    total = st.st_size;
  } else if (strcmp(how, "sendfile") == 0) {
    off_t off = 0;
    while (off < st.st_size) {
      ssize_t w = SYS(sendfile(s, fd, &off, st.st_size - off));
      if (w <= 0) DIE("sendfile");
    }
    total = off;
  } else if (strcmp(how, "splice") == 0) {
    for (;;) {
      ssize_t r = SYS(splice(fd, NULL, pfd[1], NULL, 1 << 20, SPLICE_F_MOVE | SPLICE_F_MORE));
      if (r < 0) DIE("splice in");
      if (r == 0) break;
      while (r > 0) {
        ssize_t w = SYS(splice(pfd[0], NULL, s, NULL, (size_t)r, SPLICE_F_MOVE | SPLICE_F_MORE));
        if (w <= 0) DIE("splice out");
        r -= w;
        total += w;
      }
    }
  } else {
    fprintf(stderr, "unknown path %s\n", how);
    return 2;
  }
  SYS(close(fd));
  SYS(shutdown(s, SHUT_WR));
  int status;
  wait4(pid, &status, 0, &ch); // the receiver has read every byte when it exits
  double t1 = now();
  getrusage(RUSAGE_SELF, &b);
  char arg[32];
  snprintf(arg, sizeof arg, "%s%s", unix_ ? "unix-" : "", how);
  report("send", arg, total, t1 - t0, &a, &b, &ch, 0);
  return 0;
}

int main(int argc, char **argv) {
  if (argc >= 3 && strcmp(argv[1], "getpid") == 0) return do_getpid(atol(argv[2]));
  if (argc >= 4 && strcmp(argv[1], "read") == 0) return do_read(argv[2], strtoul(argv[3], NULL, 10));
  if (argc >= 4 && strcmp(argv[1], "mmap") == 0) return do_mmap(argv[2], argv[3]);
  if (argc >= 4 && strcmp(argv[1], "send") == 0) return do_send(argv[2], argv[3], argc >= 5 ? argv[4] : "tcp");
  fprintf(stderr, "usage: see the comment at the top of iopath.c\n");
  return 2;
}
