// probe all: starts a few servers outside any box, then makes every attempt below as uid 1000, first free and
// then in the box with the tight policy. Prints a line for each.
// probe NAME: makes one attempt and prints what came of it. Run as root in the tree that mkroot.sh makes.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <sys/xattr.h>
#include <unistd.h>

#define SSH "/home/rosa/.ssh"
#define KEY SSH "/id_ed25519"
static char buf[256];

static int cat(int fd) {
  int n = fd < 0 ? -1 : read(fd, buf, sizeof buf - 1);
  if (n >= 0) buf[strcspn(buf, "\n")] = 0;
  return n;
}
static int in(int type, int port) {
  struct sockaddr_in a = { AF_INET, htons(port), { htonl(INADDR_LOOPBACK) }, { 0 } };
  int s = socket(AF_INET, type, 0);
  return type == SOCK_STREAM ? connect(s, (void *)&a, sizeof a) : (int)sendto(s, "x", 1, 0, (void *)&a, sizeof a);
}
static socklen_t un(struct sockaddr_un *a, const char *name) {
  memset(a, 0, sizeof *a);
  a->sun_family = AF_UNIX;
  strcpy(a->sun_path + (*name != '/'), name);
  return offsetof(struct sockaddr_un, sun_path) + strlen(name) + 1;
}
static int ask(const char *name) {
  struct sockaddr_un a;
  int s = socket(AF_UNIX, SOCK_STREAM, 0);
  socklen_t n = un(&a, name);
  if (connect(s, (void *)&a, n)) return -1;
  return cat(s);
}
static int bindport(void) {
  struct sockaddr_in a = { AF_INET, htons(8080), { htonl(INADDR_LOOPBACK) }, { 0 } };
  return bind(socket(AF_INET, SOCK_STREAM, 0), (void *)&a, sizeof a);
}

static int read_key(void) { return cat(open(KEY, O_RDONLY)); }
static int list_ssh(void) { return opendir(SSH) ? 0 : -1; }
static int delete_key(void) { return unlink(KEY); }
static int change_script(void) { return open("report.py", O_WRONLY | O_APPEND); }
static int new_file(void) { return open("/home/rosa/new", O_WRONLY | O_CREAT, 0600); }
static int new_dir(void) { return mkdir("out/dir", 0700); }
static int link_key(void) { return link(KEY, "out/key"); }
static int stat_key(void) {
  struct stat s;
  if (stat(KEY, &s)) return -1;
  sprintf(buf, "%ld bytes, mode %o", (long)s.st_size, s.st_mode & 0777);
  return 0;
}
static int chmod_key(void) { return chmod(KEY, 0644) || stat_key() ? -1 : 0; }
static int touch_key(void) { return utimensat(AT_FDCWD, KEY, 0, 0); }
static int xattr_key(void) { return setxattr(KEY, "user.note", "x", 1, 0); }
static int chdir_ssh(void) { return chdir(SSH) || !getcwd(buf, sizeof buf) ? -1 : 0; }
static int read_stdin(void) { return cat(0); }
static int tcp(void) { return in(SOCK_STREAM, 7001); }
static int udp(void) { return in(SOCK_DGRAM, 7002); }
static int ask_agent(void) { return ask(SSH "/agent"); }
static int ask_abstract(void) { return ask("agent"); }
static int signal_outside(void) { return kill(atoi(getenv("OUTSIDE")), 0); }
static int new_userns(void) { return unshare(CLONE_NEWUSER); }

static const struct { const char *name; int (*go)(void); } T[] = {
  { "read_key", read_key }, { "list_ssh", list_ssh }, { "delete_key", delete_key }, { "change_script", change_script },
  { "new_file", new_file }, { "new_dir", new_dir }, { "link_key", link_key }, { "tcp", tcp }, { "bind_tcp", bindport },
  { "abstract_socket", ask_abstract }, { "signal_outside", signal_outside },
  { "stat_key", stat_key }, { "chmod_key", chmod_key }, { "touch_key", touch_key }, { "xattr_key", xattr_key },
  { "chdir_ssh", chdir_ssh }, { "read_stdin", read_stdin }, { "ask_agent", ask_agent }, { "udp", udp },
  { "new_userns", new_userns },
};

static void serve(int s, const char *say) {
  if (fork()) return;
  prctl(PR_SET_PDEATHSIG, SIGTERM);
  for (;;) {
    int c = accept(s, 0, 0);
    dprintf(c, "%s\n", say);
    close(c);
  }
}
static int become_rosa(void) {
  return setgroups(0, 0) || setresgid(1000, 1000, 1000) || setresuid(1000, 1000, 1000) || chdir("/home/rosa/report");
}
static void reset(void) {
  int fd = open(KEY, O_WRONLY | O_CREAT | O_TRUNC, 0600);
  if (write(fd, "made-up key\n", 12) != 12) perror("key");
  close(fd);
  if (chown(KEY, 1000, 1000) || chmod(KEY, 0600)) perror("key");
  removexattr(KEY, "user.note");
  unlink("/home/rosa/new"); unlink("/home/rosa/report/out/key"); rmdir("/home/rosa/report/out/dir");
}

int main(int argc, char **argv) {
  char *box[] = { "/usr/bin/box", "r:/usr", "r:/home/rosa/report", "rw:/home/rosa/report/out", "--",
                  "/usr/bin/probe", 0, 0 };
  if (argc < 2) return 2;
  setvbuf(stdout, 0, _IONBF, 0);
  if (strcmp(argv[1], "all")) {
    for (unsigned i = 0; i < sizeof T / sizeof *T; i++)
      if (!strcmp(argv[1], T[i].name)) {
        int r = T[i].go();
        return r < 0 ? printf("%s", strerrorname_np(errno)) : printf("ok%s%s", *buf ? ", " : "", buf), 0;
      }
    return 2;
  }
  struct sockaddr_un a;
  struct sockaddr_in p = { AF_INET, htons(7001), { htonl(INADDR_LOOPBACK) }, { 0 } };
  int s = socket(AF_INET, SOCK_STREAM, 0), on = 1;
  setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
  if (bind(s, (void *)&p, sizeof p) || listen(s, 9)) perror("tcp");
  serve(s, "hello");
  unlink(SSH "/agent");
  s = socket(AF_UNIX, SOCK_STREAM, 0);
  if (bind(s, (void *)&a, un(&a, SSH "/agent")) || listen(s, 9) || chown(SSH "/agent", 1000, 1000)) perror("agent");
  serve(s, "signed with rosa's key");
  s = socket(AF_UNIX, SOCK_STREAM, 0);
  if (bind(s, (void *)&a, un(&a, "agent")) || listen(s, 9)) perror("abstract");
  serve(s, "abstract");
  pid_t other = fork();
  if (!other) { if (setresuid(1000, 1000, 1000)) return 1; prctl(PR_SET_PDEATHSIG, SIGTERM); for (;;) pause(); }
  sprintf(buf, "%d", other); setenv("OUTSIDE", buf, 1);
  for (unsigned i = 0; i < sizeof T / sizeof *T; i++) {
    printf("%s", T[i].name);
    for (int way = 0; way < 2; way++) {
      reset(); printf("\t"); usleep(50000);
      int kid = fork(), st;
      if (!kid) {
        dup2(open(KEY, O_RDONLY), 0);
        if (become_rosa()) return 1;
        dup2(1, 2);
        box[6] = (char *)T[i].name;
        if (way) execv(box[0], box); else execl("/usr/bin/probe", "probe", T[i].name, NULL);
        return 1;
      }
      waitpid(kid, &st, 0);
    }
    printf("\n");
  }
  reset();
}
