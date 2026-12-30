// start WHO NNP BOUND PROGRAM [ARGS]: started by root, takes on one of these states and runs PROGRAM.
//   root      stays root                          noor     user 1001, no rights
//   nothing   user 1000, no rights                holds    user 1000, permitted and effective: port 80
//   inherit   the same, and inheritable           ambient  the same, and ambient
// NNP 1 sets no_new_privs. BOUND 1 first cuts the bounding set down to the one right.
#define _GNU_SOURCE
#include <errno.h>
#include <grp.h>
#include <linux/capability.h>
#include <stdio.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>
#define TRY(x) do { if (x) { perror(#x); return 3; } } while (0)

int main(int argc, char **argv) {
  const char *who = argv[1];
  const unsigned right = 1 << CAP_NET_BIND_SERVICE;
  if (argv[3][0] == '1')
    for (int c = 0; c <= CAP_LAST_CAP; c++) if (c != CAP_NET_BIND_SERVICE) TRY(prctl(PR_CAPBSET_DROP, c, 0, 0, 0));
  if (strcmp(who, "root")) {
    uid_t uid = strcmp(who, "noor") ? 1000 : 1001;
    int amb = !strcmp(who, "ambient"), inh = amb || !strcmp(who, "inherit"), hold = inh || !strcmp(who, "holds");
    TRY(prctl(PR_SET_KEEPCAPS, 1, 0, 0, 0));
    TRY(setgroups(0, NULL));
    TRY(setresgid(uid, uid, uid));
    TRY(setresuid(uid, uid, uid));
    struct __user_cap_header_struct me = {_LINUX_CAPABILITY_VERSION_3, 0};
    struct __user_cap_data_struct d[2] = {{hold ? right : 0, hold ? right : 0, inh ? right : 0}, {0, 0, 0}};
    TRY(syscall(SYS_capset, &me, d));
    if (amb) TRY(prctl(PR_CAP_AMBIENT, PR_CAP_AMBIENT_RAISE, CAP_NET_BIND_SERVICE, 0, 0));
  }
  if (argv[2][0] == '1') TRY(prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0));
  execv(argv[4], argv + 4);
  printf("{\"exec\":%d}\n", errno);
  return 0;
}
