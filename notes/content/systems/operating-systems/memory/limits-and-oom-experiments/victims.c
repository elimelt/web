/* victims.c: three processes in a cgroup with a limit and no swap. Two hold
 * memory of their own, the third keeps asking for more, in one of five ways.
 * Reads one case per line from stdin:
 *   id kind serverMB serverAdj helperMB helperAdj jobAdj oomGroup
 * and prints whom the kernel killed, in the order of its log, with the
 * megabytes the third had got by then and what was charged afterwards. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define MB (1L << 20)
#define CG "/sys/fs/cgroup/v"
static int limit = 256, cap = 600;     /* MB; the third stops asking at cap */
static char block[1 << 20];
static volatile struct { int mb, err; } *job;

static void put(const char *f, const char *s) {
  int fd = open(f, O_WRONLY);
  if (fd < 0 || write(fd, s, strlen(s)) < 0) perror(f);
  close(fd);
}
static long mbs(const char *f) {
  char b[64] = "";
  int fd = open(f, O_RDONLY);
  if (fd >= 0) { read(fd, b, 63); close(fd); }
  return (atol(b) + MB / 2) / MB;
}
static void own(long n) {
  char *p = mmap(0, n, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  for (long i = 0; i < n; i += 4096) p[i] = 1;
}
static void ask(const char *k) {
  int fd = -1, sv[2];
  char *p = 0;
  if (!strcmp(k, "own")) p = mmap(0, cap * MB, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
  if (!strcmp(k, "shm") || !strcmp(k, "map")) fd = open("/tmp/s", O_RDWR | O_CREAT, 0600);
  if (!strcmp(k, "map")) { ftruncate(fd, cap * MB); p = mmap(0, cap * MB, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0); }
  if (!strcmp(k, "disk")) fd = open("/mnt/f", O_RDONLY);
  for (int i = 0; i < cap; i++) {
    if (p) for (long j = 0; j < MB; j += 4096) p[i * MB + j] = 1;
    else if (!strcmp(k, "shm")) { if (write(fd, block, MB) != MB) { job->err = errno ? errno : -1; break; } }
    else if (!strcmp(k, "disk")) { if (read(fd, block, MB) != MB) { job->err = errno ? errno : -1; break; } }
    else if (!strcmp(k, "pipe")) {
      if (pipe(sv) || fcntl(sv[1], F_SETPIPE_SZ, MB) < 0 || write(sv[1], block, MB) != MB) { job->err = errno ? errno : -1; break; }
    }
    job->mb = i + 1;
  }
}
static pid_t start(const char *name, int adj, int *go) {
  pid_t p = fork();
  if (p) return p;
  char s[16], c;
  sprintf(s, "%d", adj);
  put("/proc/self/oom_score_adj", s);
  put(CG "/cgroup.procs", "0");
  int fd = open("/proc/self/comm", O_WRONLY); write(fd, name, strlen(name)); close(fd);
  read(go[0], &c, 1);
  return 0;
}

int main(int argc, char **argv) {   /* victims [LIMIT_MB|max cap_MB] */
  if (argc > 2) { limit = atoi(argv[1]); cap = atoi(argv[2]); }
  char line[128], kind[16], id[16];
  int smb, sadj, hmb, hadj, jadj, group;
  struct rlimit rl = {65536, 65536};
  setrlimit(RLIMIT_NOFILE, &rl);
  put("/proc/self/oom_score_adj", "-1000");
  job = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  job->mb = 0;
  int log = open("/dev/kmsg", O_RDONLY | O_NONBLOCK);
  char rec[2048];
  while (fgets(line, sizeof line, stdin)) {
    if (sscanf(line, "%15s %15s %d %d %d %d %d %d", id, kind, &smb, &sadj, &hmb, &hadj, &jadj, &group) != 8) continue;
    mkdir(CG, 0755);
    char s[32];
    sprintf(s, limit ? "%dM" : "max", limit);
    put(CG "/memory.max", s);
    put(CG "/memory.oom.group", group ? "1" : "0");
    if (!strcmp(kind, "disk")) put("/proc/sys/vm/drop_caches", "1");
    lseek(log, 0, SEEK_END);
    job->mb = 0; job->err = 0;
    int go[3][2], up[2];
    pipe(up);
    for (int i = 0; i < 3; i++) pipe(go[i]);
    pid_t p[3];
    if (!(p[0] = start("server", sadj, go[0]))) { own(smb * MB); write(up[1], "x", 1); for (;;) pause(); }
    if (!(p[1] = start("helper", hadj, go[1]))) { own(hmb * MB); write(up[1], "x", 1); for (;;) pause(); }
    if (!(p[2] = start("job", jadj, go[2]))) { ask(kind); write(up[1], "x", 1); for (;;) pause(); }
    char c;
    for (int i = 0; i < 2; i++) { write(go[i][1], "x", 1); read(up[0], &c, 1); }
    fcntl(up[0], F_SETFL, O_NONBLOCK);
    write(go[2][1], "x", 1);
    printf("CASE %s %s %d %d %d %d %d %d :", id, kind, smb, sadj, hmb, hadj, jadj, group);
    int alive = 7, was = -1, still = 0, done = 0;
    const char *why = "";
    while (!*why) {
      usleep(20000);
      for (int i = 0; i < 3; i++) if (alive >> i & 1 && waitpid(p[i], 0, WNOHANG) == p[i]) alive &= ~(1 << i);
      long n;
      while ((n = read(log, rec, sizeof rec - 1)) > 0 || (n < 0 && errno == EPIPE)) {
        if (n < 0) continue;
        rec[n] = 0;
        char *k = strstr(rec, "Killed process");
        int pid;
        if (k && sscanf(k, "Killed process %d", &pid) == 1)
          for (int i = 0; i < 3; i++) if (pid == p[i]) printf(" %s@%d", i == 0 ? "server" : i == 1 ? "helper" : "job", job->mb);
      }
      if (read(up[0], &c, 1) == 1) done = 1;
      still = job->mb == was ? still + 1 : 0;
      was = job->mb;
      if (!(alive & 4) && still > 8) why = "dead";
      else if (done && still > 8) why = job->err ? "refused" : "through";
      else if (still > 150) why = "stuck";
    }
    printf(" | %s job=%d err=%d alive=%s%s%s charged=%ld\n", why, job->mb, job->err, alive & 1 ? "S" : "-", alive & 2 ? "H" : "-", alive & 4 ? "J" : "-", mbs(CG "/memory.current"));
    fflush(stdout);
    put(CG "/cgroup.kill", "1");
    for (int i = 0; i < 3; i++) if (alive >> i & 1) waitpid(p[i], 0, 0);
    for (int i = 0; i < 3; i++) { close(go[i][0]); close(go[i][1]); }
    close(up[0]); close(up[1]);
    unlink("/tmp/s");
    for (int j = 0; rmdir(CG) && j < 100; j++) usleep(20000);
  }
}
