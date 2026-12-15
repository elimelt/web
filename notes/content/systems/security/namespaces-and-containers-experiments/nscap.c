// Records whether setns(CLONE_NEWUSER) into user namespaces U1 and U2 succeeds
// for subjects in different user namespaces, and whether "root" in a user
// namespace can read a 0600 file owned by a UID that is or is not mapped into
// its namespace. The user namespace tree is
//   init  ->  U1 (created by UID 1000, map "0 1000 1")  ->  U2 (created by U1's root, map "0 0 1")
//   init  ->  W  (created by root, map "0 100000 65536")
// Output: JSON lines.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/capability.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

static void write_file(const char *path, const char *s) {
  int fd = open(path, O_WRONLY);
  if (fd < 0 || write(fd, s, strlen(s)) < 0) { fprintf(stderr, "%s: %s\n", path, strerror(errno)); exit(1); }
  close(fd);
}
static void map_self(pid_t pid, const char *uidmap, const char *gidmap) {
  char p[64];
  snprintf(p, sizeof p, "/proc/%d/setgroups", pid); write_file(p, "deny");
  snprintf(p, sizeof p, "/proc/%d/uid_map", pid); write_file(p, uidmap);
  snprintf(p, sizeof p, "/proc/%d/gid_map", pid); write_file(p, gidmap);
}
static void drop_cap(int cap) {
  struct __user_cap_header_struct h = {_LINUX_CAPABILITY_VERSION_3, 0};
  struct __user_cap_data_struct d[2];
  syscall(SYS_capget, &h, d);
  d[cap / 32].effective &= ~(1u << (cap % 32));
  syscall(SYS_capset, &h, d);
}

// a process that sits in a namespace until killed; returns pid
static pid_t holder(void (*setup)(void)) {
  int p[2]; if (pipe(p)) exit(1);
  pid_t c = fork();
  if (c == 0) { close(p[0]); setup(); char x = 1; if (write(p[1], &x, 1) < 0) {} pause(); _exit(0); }
  close(p[1]); char x; if (read(p[0], &x, 1) != 1) { fprintf(stderr, "holder failed\n"); exit(1); }
  close(p[0]);
  return c;
}

static pid_t u1, u2, w;
static void become_u1(void) {
  if (setresgid(1000, 1000, 1000) || setresuid(1000, 1000, 1000)) exit(1);
  prctl(PR_SET_DUMPABLE, 1);
  // the parent writes the maps for a child that is not privileged; do it ourselves
  // by unsharing and letting the grandparent (root) write them is not allowed for a
  // 1000-owned namespace unless the writer has the matching uid, so write our own
  if (unshare(CLONE_NEWUSER)) { perror("unshare u1"); exit(1); }
  map_self(getpid(), "0 1000 1", "0 1000 1");
}
static void become_u2(void) {
  char p[64]; snprintf(p, sizeof p, "/proc/%d/ns/user", u1);
  if (setresgid(1000, 1000, 1000) || setresuid(1000, 1000, 1000)) exit(1);
  prctl(PR_SET_DUMPABLE, 1);
  int fd = open(p, O_RDONLY); if (setns(fd, CLONE_NEWUSER)) { perror("join u1"); exit(1); }
  if (unshare(CLONE_NEWUSER)) { perror("unshare u2"); exit(1); }
  map_self(getpid(), "0 0 1", "0 0 1");
}
static void become_w(void) {
  if (unshare(CLONE_NEWUSER)) { perror("unshare w"); exit(1); }
}

// Run fn in a fresh child after `setup` and report errno.
static int in_child(void (*setup)(void), int (*fn)(void)) {
  int p[2]; if (pipe(p)) exit(1);
  pid_t c = fork();
  if (c == 0) { close(p[0]); setup(); int r = fn(); if (write(p[1], &r, sizeof r) < 0) {} _exit(0); }
  close(p[1]); int r = -999; if (read(p[0], &r, sizeof r) < 0) {} close(p[0]); waitpid(c, NULL, 0);
  return r;
}

static const char *target_name; static pid_t target_pid;
static int target_fd;
static int try_setns(void) { return setns(target_fd, CLONE_NEWUSER) ? errno : 0; }
static void s_root(void) {}
static void s_root_nosysadmin(void) { drop_cap(CAP_SYS_ADMIN); }
static void s_user1000(void) { if (setresgid(1000, 1000, 1000) || setresuid(1000, 1000, 1000)) exit(1);
  prctl(PR_SET_DUMPABLE, 1); }
static void s_user1001(void) { if (setresgid(1001, 1001, 1001) || setresuid(1001, 1001, 1001)) exit(1); }
static void join(pid_t pid, uid_t as) {
  char p[64]; snprintf(p, sizeof p, "/proc/%d/ns/user", pid);
  int fd = open(p, O_RDONLY);
  if (as && (setresgid(as, as, as) || setresuid(as, as, as))) exit(1);
  prctl(PR_SET_DUMPABLE, 1);
  if (setns(fd, CLONE_NEWUSER)) { perror("join"); exit(1); }
  close(fd);
  if (setresuid(0, 0, 0)) {} // root inside
}
static void s_u1root(void) { join(u1, 1000); }
static void s_u1root_nosysadmin(void) { join(u1, 1000); drop_cap(CAP_SYS_ADMIN); }
static void s_u2root(void) { join(u1, 1000); join(u2, 0); }
static void s_wroot(void) { join(w, 0); }

static const char *file;
static int try_read(void) { int fd = open(file, O_RDONLY); if (fd < 0) return errno; close(fd); return 0; }

int main(void) {
  u1 = holder(become_u1);
  u2 = holder(become_u2);
  w = holder(become_w);
  char p[64]; snprintf(p, sizeof p, "/proc/%d/uid_map", w); write_file(p, "0 100000 65536");
  snprintf(p, sizeof p, "/proc/%d/gid_map", w); write_file(p, "0 100000 65536");
  struct { const char *name; void (*f)(void); } subj[] = {
    {"root in init", s_root}, {"root in init without CAP_SYS_ADMIN", s_root_nosysadmin},
    {"UID 1000 in init", s_user1000}, {"UID 1001 in init", s_user1001},
    {"root in U1", s_u1root}, {"root in U1 without CAP_SYS_ADMIN", s_u1root_nosysadmin},
    {"root in U2", s_u2root}, {"root in W", s_wroot}};
  struct { const char *name; pid_t pid; } tgt[] = {{"U1", u1}, {"U2", u2}, {"W", w}};
  for (unsigned i = 0; i < sizeof subj / sizeof subj[0]; i++)
    for (unsigned j = 0; j < 3; j++) {
      target_name = tgt[j].name; target_pid = tgt[j].pid;
      char q[64]; snprintf(q, sizeof q, "/proc/%d/ns/user", tgt[j].pid);
      target_fd = open(q, O_RDONLY);  // opened by root in init, so only setns's own check applies
      int r = in_child(subj[i].f, try_setns);
      close(target_fd);
      printf("{\"test\":\"setns\",\"subject\":\"%s\",\"target\":\"%s\",\"errno\":%d}\n", subj[i].name, tgt[j].name, r);
    }
  // files: owned by 2000 (unmapped everywhere but init), by 100005 (mapped in W as 5)
  mkdir("/tmp/nscap", 0755);
  int fd = open("/tmp/nscap/owned2000", O_CREAT | O_WRONLY, 0600); close(fd); chown("/tmp/nscap/owned2000", 2000, 2000); chmod("/tmp/nscap/owned2000", 0600);
  fd = open("/tmp/nscap/owned100005", O_CREAT | O_WRONLY, 0600); close(fd); chown("/tmp/nscap/owned100005", 100005, 100005); chmod("/tmp/nscap/owned100005", 0600);
  const char *files[] = {"/tmp/nscap/owned2000", "/tmp/nscap/owned100005"};
  struct { const char *name; void (*f)(void); } rs[] = {{"root in init", s_root}, {"UID 1000 in init", s_user1000}, {"root in U1", s_u1root}, {"root in W", s_wroot}};
  for (unsigned i = 0; i < 4; i++) for (unsigned j = 0; j < 2; j++) {
    file = files[j];
    int r = in_child(rs[i].f, try_read);
    printf("{\"test\":\"read0600\",\"subject\":\"%s\",\"file\":\"%s\",\"errno\":%d}\n", rs[i].name, files[j], r);
  }
  kill(u1, SIGKILL); kill(u2, SIGKILL); kill(w, SIGKILL);
  while (wait(NULL) > 0) {}
  return 0;
}
