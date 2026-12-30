#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/landlock.h>
#include <stdio.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>

#define FS(right) LANDLOCK_ACCESS_FS_##right
#define READ (FS(READ_FILE) | FS(READ_DIR) | FS(EXECUTE))
#define WRITE (FS(WRITE_FILE) | FS(TRUNCATE) \
               | FS(MAKE_REG) | FS(REMOVE_FILE))

// Refused unless a rule below grants it.
static struct landlock_ruleset_attr refuse = {
  .handled_access_fs = 2 * FS(IOCTL_DEV) - 1,  // all 16
  .handled_access_net = LANDLOCK_ACCESS_NET_BIND_TCP
                      | LANDLOCK_ACCESS_NET_CONNECT_TCP,
  .scoped = LANDLOCK_SCOPE_ABSTRACT_UNIX_SOCKET
          | LANDLOCK_SCOPE_SIGNAL,
};

int main(int argc, char **argv) {
  int i = 1, box = syscall(SYS_landlock_create_ruleset,
                           &refuse, sizeof refuse, 0);
  if (box < 0) return perror("landlock"), 1;
  for (; i < argc && strcmp(argv[i], "--"); i++) {
    char *path = strchr(argv[i], '/');  // r:/usr
    struct landlock_path_beneath_attr rule = {
      .allowed_access = argv[i][1] == 'w'
                        ? READ | WRITE : READ,
      .parent_fd = open(path, O_PATH) };
    if (syscall(SYS_landlock_add_rule, box,
                LANDLOCK_RULE_PATH_BENEATH, &rule, 0))
      return perror(path), 1;
  }
  close_range(3, ~0U, CLOSE_RANGE_CLOEXEC);
  prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
  if (syscall(SYS_landlock_restrict_self, box, 0))
    return perror("landlock"), 1;
  execvp(argv[i + 1], argv + i + 1);
  return perror(argv[i + 1]), 1;
}
