// The calls on the page, made for real.
//   calls record       prints, as JSON, the 64 bytes a filter is given for each call.
//                      A supervisor reads them and refuses the call, so none runs.
//   calls run HEX...   installs each filter (16 hex digits an instruction) in a child
//                      per call and prints what became of the call.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <fcntl.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/openat2.h>
#include <linux/sched.h>
#include <linux/seccomp.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/personality.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

// One instruction makes every native call and one every 32-bit call, so the
// instruction pointer tells only the two entries apart. The kernel's own
// return value comes back, not errno.
static __attribute__((noinline)) long native(long nr, long a, long b, long c, long d) {
  register long r10 asm("r10") = d, r8 asm("r8") = 0, r9 asm("r9") = 0;
  long r;
  asm volatile("syscall" : "=a"(r) : "a"(nr), "D"(a), "S"(b), "d"(c), "r"(r10), "r"(r8), "r"(r9) : "rcx", "r11", "memory");
  return r;
}
static __attribute__((noinline)) long int80(long nr, long a, long b, long c) {
  long r;
  asm volatile("push %%rbp; xor %%ebp, %%ebp; int $0x80; pop %%rbp"
               : "=a"(r) : "a"(nr), "b"(a), "c"(b), "d"(c), "S"(0), "D"(0) : "memory", "r8", "r9", "r10", "r11");
  return r;
}

#define X32 0x40000000L
#define HIGH (1L << 32)
#define PAGE 0x20000000L  // every buffer sits at a fixed address below 4 GB
static char *const mem = (void *)PAGE;
#define NAME (PAGE + 0x40)
#define HOW (PAGE + 0x100)
#define ARGS (PAGE + 0x200)
#define ADDR (PAGE + 0x400)
#define BUF (PAGE + 0x800)

static const char *path;
static void file(const char *p, long flags) {
  memset(mem, 0, 0x800);
  strcpy((char *)NAME, p);
  ((struct open_how *)HOW)->flags = flags;
}
static void clone_flags(long flags) {
  memset(mem, 0, 0x800);
  *(struct clone_args *)ARGS = (struct clone_args){.flags = flags, .exit_signal = SIGCHLD};
}
static void peer(const char *ip) {
  struct sockaddr_in *a = (void *)ADDR;
  *a = (struct sockaddr_in){.sin_family = AF_INET, .sin_port = htons(443)};
  inet_aton(ip, &a->sin_addr);
}

static const char *names[64];
static int only = -1, made;
static const char *volatile now;
static long result;
// CALL("name", setup, call) makes the call when it is this one's turn.
#define CALL(n, setup, call) do { names[made] = n; if (only == made || only == -2) { setup; now = n; result = call; } made++; } while (0)

static void bench_calls(void) {
  CALL("read", , native(SYS_read, 3, BUF, 64, 0));
  CALL("write", , native(SYS_write, 1, BUF, 3, 0));
  CALL("fstat", , native(SYS_fstat, 3, BUF, 0, 0));
  CALL("exit_group", , native(SYS_exit_group, 0, 0, 0, 0));
  CALL("openat/notes/r", file(path, O_RDONLY), native(SYS_openat, AT_FDCWD, NAME, O_RDONLY, 0));
  CALL("x32 openat", file(path, O_RDONLY), native(X32 | SYS_openat, AT_FDCWD, NAME, O_RDONLY, 0));
  CALL("int80/notes/r", file(path, O_RDONLY), int80(5, NAME, O_RDONLY, 0));
  CALL("socket/inet", , native(SYS_socket, AF_INET, SOCK_STREAM, 0, 0));
  CALL("socket/inet high", , native(SYS_socket, HIGH | AF_INET, SOCK_STREAM, 0, 0));
  CALL("socket/alg", , native(SYS_socket, AF_ALG, SOCK_SEQPACKET, 0, 0));
  CALL("socket/alg high", , native(SYS_socket, HIGH | AF_ALG, SOCK_SEQPACKET, 0, 0));
}
static void more_calls(void) {
  static const struct { const char *name, *key; long flags; } F[] = {
    {"notes.txt", "notes/r", O_RDONLY}, {"notes.txt", "notes/w", O_WRONLY}, {"/etc/shadow", "shadow/r", O_RDONLY}, {"/etc/shadow", "shadow/w", O_WRONLY}};
  static char key[4][4][32];
  for (int i = 0; i < 4; i++) {
    long f = F[i].flags;
    const char *door[] = {"openat", "open", "openat2", "int80"};
    for (int d = 0; d < 4; d++) snprintf(key[i][d], 32, "%s/%s", door[d], F[i].key);
    if (i) CALL(key[i][0], file(F[i].name, f), native(SYS_openat, AT_FDCWD, NAME, f, 0));
    CALL(key[i][1], file(F[i].name, f), native(SYS_open, NAME, f, 0, 0));
    CALL(key[i][2], file(F[i].name, f), native(SYS_openat2, AT_FDCWD, NAME, HOW, sizeof(struct open_how)));
    if (i) CALL(key[i][3], file(F[i].name, f), int80(5, NAME, f, 0));
  }
  CALL("clone/plain", , native(SYS_clone, SIGCHLD, 0, 0, 0));
  CALL("clone/user", , native(SYS_clone, SIGCHLD | CLONE_NEWUSER, 0, 0, 0));
  CALL("clone3/plain", clone_flags(0), native(SYS_clone3, ARGS, sizeof(struct clone_args), 0, 0));
  CALL("clone3/user", clone_flags(CLONE_NEWUSER), native(SYS_clone3, ARGS, sizeof(struct clone_args), 0, 0));
  CALL("connect/a", peer("192.0.2.1"), native(SYS_connect, 3, ADDR, sizeof(struct sockaddr_in), 0));
  CALL("connect/b", peer("198.51.100.7"), native(SYS_connect, 3, ADDR, sizeof(struct sockaddr_in), 0));
}

static volatile int listener = -1;
static void *supervise(void *unused) {
  struct seccomp_notif n;
  for (;;) {
    memset(&n, 0, sizeof n);
    if (ioctl(listener, SECCOMP_IOCTL_NOTIF_RECV, &n)) continue;
    if (!now) { puts("\n}"); fflush(stdout); _exit(0); }
    static int first = 1;
    printf("%s\n  \"%s\": \"", first ? "{" : ",", now);
    first = 0;
    for (unsigned i = 0; i < sizeof n.data; i++) printf("%02x", ((unsigned char *)&n.data)[i]);
    putchar('"');
    struct seccomp_notif_resp r = {.id = n.id, .error = -1};
    ioctl(listener, SECCOMP_IOCTL_NOTIF_SEND, &r);
  }
}

static void run(const char *hex) {
  struct sock_filter f[BPF_MAXINSNS];
  unsigned short n = 0;
  for (; hex[n * 16]; n++) {
    char t[17] = {0};
    memcpy(t, hex + n * 16, 16);
    unsigned long long v = strtoull(t, 0, 16);
    f[n] = (struct sock_filter){v >> 48, v >> 40, v >> 32, v};
  }
  // The child may be allowed nothing, so it leaves its answer in shared memory and ends in a fault.
  volatile long *out = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  only = -1, made = 0;
  bench_calls();
  int total = made;
  printf("{");
  for (int i = 0; i < total; i++) {
    *out = 1L << 40;
    pid_t pid = fork();
    if (!pid) {
      struct sock_fprog p = {n, f};
      dup2(3, 1);
      prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
      only = i, made = 0;
      if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &p)) { *out = 1L << 41; __builtin_trap(); }
      bench_calls();
      *out = result;
      __builtin_trap();
    }
    int st;
    waitpid(pid, &st, 0);
    const char *what = *out == 1L << 41 ? "rejected" : WIFSIGNALED(st) && WTERMSIG(st) == SIGSYS ? "killed" : *out == -1 ? "refused" : "allowed";
    printf("%s\"%s\":\"%s\"", i ? "," : "", names[i], what);
    // The kernel's own answer, when the filter let the call through.
    if (getenv("RESULTS")) fprintf(stderr, "%-16s %-8s %ld\n", names[i], what, *out);
  }
  puts("}");
}

int main(int argc, char **argv) {
  if (!(personality(0xffffffff) & ADDR_NO_RANDOMIZE)) {
    personality(ADDR_NO_RANDOMIZE);
    execv("/proc/self/exe", argv);
  }
  mmap(mem, 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_FIXED, -1, 0);
  if (argc > 2 && !strcmp(argv[1], "run")) {
    char tmp[] = "/tmp/notesXXXXXX";
    int fd = mkstemp(tmp);
    path = tmp;
    dup2(fd, 3);
    for (int i = 2; i < argc; i++) { run(argv[i]); fflush(stdout); }
    unlink(tmp);
    return 0;
  }
  path = "notes.txt";
  pthread_t t;
  pthread_create(&t, 0, supervise, 0);
  prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
  // Everything this thread asks of the kernel from here on goes to the supervisor.
  struct sock_filter all = BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_USER_NOTIF);
  struct sock_fprog p = {1, &all};
  listener = syscall(SYS_seccomp, SECCOMP_SET_MODE_FILTER, SECCOMP_FILTER_FLAG_NEW_LISTENER, &p);
  only = -2;
  bench_calls();
  more_calls();
  now = 0;
  native(SYS_getpid, 0, 0, 0, 0);
}
