// Records the errno openat(2) returns for every combination of
//   seccomp:  off | openat -> ERRNO(EPERM)
//   caller:   user (uid 1000, no caps) | user + CAP_DAC_READ_SEARCH | root (full caps)
//   dir:      /tmp/ap/d mode 0755 | 0700 (owner root)
//   file:     d/f mode 0644 | 0600 (owner root) | missing
//   landlock: off | ruleset handling READ_FILE|WRITE_FILE, rule only beneath /tmp/ap/other
//   access:   O_RDONLY | O_WRONLY
// One JSON object per line on stdout.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/capability.h>
#include <linux/filter.h>
#include <linux/landlock.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

static int capset_(unsigned lo) {
  struct __user_cap_header_struct h = {_LINUX_CAPABILITY_VERSION_3, 0};
  struct __user_cap_data_struct d[2] = {{lo, lo, 0}, {0, 0, 0}};
  return syscall(SYS_capset, &h, d);
}

static int child(int sec, int caller, int ll, int acc) {
  if (caller < 2) {
    prctl(PR_SET_KEEPCAPS, 1);
    if (setresgid(1000, 1000, 1000) || setresuid(1000, 1000, 1000)) return 100;
    if (capset_(caller == 1 ? 1u << CAP_DAC_READ_SEARCH : 0)) return 101;
  }
  prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
  if (ll) {
    struct landlock_ruleset_attr ra = {.handled_access_fs = LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_WRITE_FILE};
    int rs = syscall(SYS_landlock_create_ruleset, &ra, sizeof ra, 0);
    struct landlock_path_beneath_attr pb = {.allowed_access = ra.handled_access_fs, .parent_fd = open("/tmp/ap/other", O_PATH)};
    if (rs < 0 || syscall(SYS_landlock_add_rule, rs, LANDLOCK_RULE_PATH_BENEATH, &pb, 0) || syscall(SYS_landlock_restrict_self, rs, 0)) return 102;
  }
  if (sec) {
    struct sock_filter f[] = {
      BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_openat, 0, 1),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | EPERM),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
    };
    struct sock_fprog p = {4, f};
    if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &p)) return 103;
  }
  int fd = openat(AT_FDCWD, "/tmp/ap/d/f", acc ? O_WRONLY : O_RDONLY);
  return fd >= 0 ? 0 : errno;
}

int main(void) {
  const char *callers[] = {"user", "user+dac_read_search", "root"};
  const char *files[] = {"0644", "0600", "missing"};
  mkdir("/tmp/ap", 0755); mkdir("/tmp/ap/other", 0755); mkdir("/tmp/ap/d", 0755);
  chown("/tmp/ap/d", 0, 0);
  for (int sec = 0; sec < 2; sec++) for (int caller = 0; caller < 3; caller++)
  for (int dm = 0; dm < 2; dm++) for (int fm = 0; fm < 3; fm++)
  for (int ll = 0; ll < 2; ll++) for (int acc = 0; acc < 2; acc++) {
    chmod("/tmp/ap/d", dm ? 0700 : 0755);
    unlink("/tmp/ap/d/f");
    if (fm < 2) { close(open("/tmp/ap/d/f", O_CREAT | O_WRONLY, 0644)); chown("/tmp/ap/d/f", 0, 0); chmod("/tmp/ap/d/f", fm ? 0600 : 0644); }
    pid_t pid = fork();
    if (!pid) _exit(child(sec, caller, ll, acc));
    int st; waitpid(pid, &st, 0);
    int e = WEXITSTATUS(st);
    printf("{\"seccomp\":%d,\"caller\":\"%s\",\"dir\":\"%s\",\"file\":\"%s\",\"landlock\":%d,\"access\":\"%s\",\"errno\":%d,\"name\":\"%s\"}\n",
           sec, callers[caller], dm ? "0700" : "0755", files[fm], ll, acc ? "write" : "read", e,
           e == 0 ? "ok" : e == EPERM ? "EPERM" : e == EACCES ? "EACCES" : e == ENOENT ? "ENOENT" : "other");
  }
  return 0;
}
