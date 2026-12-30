// launch80 PROGRAM [ARGS]: started by root, runs PROGRAM as user 1000 with one right,
// to bind ports below 1024. The program can't gain any other by running something.
#define _GNU_SOURCE
#include <grp.h>
#include <linux/capability.h>
#include <stdio.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>

static int drop_to(uid_t uid) {
  const unsigned right = 1 << CAP_NET_BIND_SERVICE;
  struct __user_cap_header_struct me = {
      _LINUX_CAPABILITY_VERSION_3, 0};
  struct __user_cap_data_struct only[2] = {
      {right, right, right}, {0, 0, 0}};

  return prctl(PR_SET_KEEPCAPS, 1, 0, 0, 0)
      || setgroups(0, NULL)
      || setresgid(uid, uid, uid)
      || setresuid(uid, uid, uid)
      || syscall(SYS_capset, &me, only)
      || prctl(PR_CAP_AMBIENT, PR_CAP_AMBIENT_RAISE,
               CAP_NET_BIND_SERVICE, 0, 0)
      || prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
}

int main(int argc, char **argv) {
  if (argc < 2) return 2;
  if (drop_to(1000)) { perror("drop_to"); return 1; }
  execv(argv[1], argv + 1);
  perror(argv[1]);
  return 1;
}
