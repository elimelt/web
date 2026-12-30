// Runs ordinary commands (a static busybox) in each of 72 setups and prints
// what they answer, one JSON object per setup. Needs root; writes to /tmp/ap.
//   gcc -O2 -o probe probe.c && ./probe > answers.jsonl
//
// Setup: d/ and d/f belong to root. The process has or lacks a seccomp filter
// (openat fails with EPERM) and a Landlock box (files may be read only below
// bin/, where busybox is). It is uid 1000, uid 1000 with CAP_DAC_READ_SEARCH,
// or root. d/ is 0755 or 0700; d/f is 0644, 0600 or missing. readme is 0644.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/capability.h>
#include <linux/filter.h>
#include <linux/landlock.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

#define N(a) (sizeof(a) / sizeof(*(a)))
static void die(const char *what) { perror(what); exit(99); }

static const char *COMMANDS[][5] = {
  {"cat", "cat", "d/f"},
  {"readme", "cat", "readme"},
  {"stat_d", "stat", "-c", "%a", "d"},
  {"stat_f", "stat", "-c", "%a", "d/f"},
};

static void confine(int filter, int caller, int box) {
  if (caller < 2) {
    unsigned cap = caller ? 1u << CAP_DAC_READ_SEARCH : 0;
    struct __user_cap_header_struct h = {_LINUX_CAPABILITY_VERSION_3, 0};
    struct __user_cap_data_struct d[2] = {{cap, cap, cap}, {0, 0, 0}};
    prctl(PR_SET_KEEPCAPS, 1);
    if (syscall(SYS_setgroups, 0, 0) || setresgid(1000, 1000, 1000) || setresuid(1000, 1000, 1000)) die("ids");
    if (syscall(SYS_capset, &h, d)) die("capset");
    // ambient, so that the command started later has it too
    if (cap && prctl(PR_CAP_AMBIENT, PR_CAP_AMBIENT_RAISE, CAP_DAC_READ_SEARCH, 0, 0)) die("ambient");
    prctl(PR_SET_DUMPABLE, 1);
  }
  if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0)) die("no_new_privs");
  if (box) {
    struct landlock_ruleset_attr r = {.handled_access_fs = LANDLOCK_ACCESS_FS_READ_FILE};
    int fd = syscall(SYS_landlock_create_ruleset, &r, sizeof r, 0);
    struct landlock_path_beneath_attr below = {.allowed_access = r.handled_access_fs, .parent_fd = open("bin", O_PATH)};
    if (fd < 0 || syscall(SYS_landlock_add_rule, fd, LANDLOCK_RULE_PATH_BENEATH, &below, 0)) die("ruleset");
    if (syscall(SYS_landlock_restrict_self, fd, 0)) die("restrict_self");
  }
  if (filter) {
    struct sock_filter f[] = {
      BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_openat, 0, 1),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | EPERM),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
    };
    struct sock_fprog p = {N(f), f};
    if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &p)) die("seccomp");
  }
}

// Runs one command in the setup; what it prints, errors without the busybox prefix.
static void run(int filter, int caller, int box, const char *const *cmd, char *out, size_t max) {
  int p[2];
  if (pipe(p)) die("pipe");
  if (!fork()) {
    confine(filter, caller, box);
    dup2(p[1], 1); dup2(p[1], 2);
    const char *argv[8] = {"busybox"};
    for (int i = 0; i < 4 && cmd[i]; i++) argv[i + 1] = cmd[i];
    execv("bin/busybox", (char **)argv);
    die("busybox");
  }
  close(p[1]);
  size_t n = 0; ssize_t k;
  while ((k = read(p[0], out + n, max - 1 - n)) > 0) n += k;
  out[n] = 0;
  close(p[0]); wait(0);
  char *nl = strchr(out, '\n'); if (nl) *nl = 0;
  char *colon = strrchr(out, ':'); if (colon) memmove(out, colon + 2, strlen(colon + 2) + 1);
}

// What root sees of the confined process from another terminal.
static void status(int filter, int caller, int box, char *out) {
  int up[2], down[2]; char b;
  if (pipe(up) || pipe(down)) die("pipe");
  pid_t pid = fork();
  if (!pid) { confine(filter, caller, box); write(up[1], "x", 1); read(down[0], &b, 1); _exit(0); }
  read(up[0], &b, 1);
  char path[64], line[256]; unsigned uid = 0, mode = 0; unsigned long long cap = 0;
  sprintf(path, "/proc/%d/status", pid);
  FILE *f = fopen(path, "r");
  while (fgets(line, sizeof line, f)) {
    sscanf(line, "Uid: %u", &uid); sscanf(line, "CapEff: %llx", &cap); sscanf(line, "Seccomp: %u", &mode);
  }
  fclose(f); write(down[1], "x", 1); wait(0);
  close(up[0]); close(up[1]); close(down[0]); close(down[1]);
  sprintf(out, "Uid %u, CapEff %llx, Seccomp %u", uid, cap, mode);
}

static void put(const char *path, const char *text, int mode) {
  FILE *f = fopen(path, "w"); if (!f) die(path);
  fputs(text, f); fclose(f); chmod(path, mode);
}

int main(void) {
  const char *callers[] = {"user", "reader", "root"}, *files[] = {"0644", "0600", "missing"};
  char out[512];
  umask(022);
  mkdir("/tmp/ap", 0755);
  if (chdir("/tmp/ap")) die("/tmp/ap");
  mkdir("bin", 0755); mkdir("d", 0755);
  if (system("cp /usr/bin/busybox bin/")) die("busybox");
  put("readme", "read me\n", 0644);
  for (int s = 0; s < 2; s++) for (int c = 0; c < 3; c++) for (int d = 0; d < 2; d++)
  for (int f = 0; f < 3; f++) for (int l = 0; l < 2; l++) {
    chmod("d", d ? 0700 : 0755); unlink("d/f");
    if (f < 2) put("d/f", "hello\n", f ? 0600 : 0644);
    printf("{\"filter\":%d,\"caller\":\"%s\",\"dir\":\"%s\",\"file\":\"%s\",\"landlock\":%d", s, callers[c], d ? "0700" : "0755", files[f], l);
    for (size_t i = 0; i < N(COMMANDS); i++) {
      run(s, c, l, COMMANDS[i] + 1, out, sizeof out);
      printf(",\"%s\":\"%s\"", COMMANDS[i][0], out);
    }
    status(s, c, l, out);
    printf(",\"status\":\"%s\"}\n", out);
    fflush(stdout);
  }
}
