// A process number comes back and names a stranger. Runs in a PID namespace of
// its own with room for 400 numbers, so that it takes 100 forks and not 32,000.
// Needs root. Before Linux 6.14 the limit belonged to the whole machine, so
// there it refuses to run.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/pidfd.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <unistd.h>

pid_t start(void) {
  pid_t p = fork();
  if (p == 0) for (;;) pause();
  return p;
}

void finish(pid_t p) {
  kill(p, SIGKILL);
  waitpid(p, NULL, 0);
}

void demo(void) {
  pid_t old = start();
  int fd = pidfd_open(old, 0);
  finish(old);

  int forks = 1;
  pid_t p;
  while ((p = start()) != old) {
    finish(p);
    forks++;
  }
  printf("%d forks later, %d is running\n", forks, p);

  if (pidfd_send_signal(fd, SIGTERM, NULL, 0) < 0)
    printf("pidfd: %s\n", strerror(errno));
  if (kill(old, SIGTERM) == 0)
    printf("kill:  sent\n");
  int status;
  waitpid(p, &status, 0);
  printf("%d: %s\n", p, strsignal(WTERMSIG(status)));
}

int main(void) {
  struct utsname u;
  int major = 0, minor = 0;
  uname(&u);
  sscanf(u.release, "%d.%d", &major, &minor);
  if (major * 1000 + minor < 6014) return puts("needs Linux 6.14"), 1;

  if (unshare(CLONE_NEWPID | CLONE_NEWNS)) return perror("unshare"), 1;
  if (fork()) return wait(NULL), 0;
  mount("none", "/", NULL, MS_REC | MS_PRIVATE, NULL);
  mount("proc", "/proc", "proc", 0, NULL);
  int f = open("/proc/sys/kernel/pid_max", O_WRONLY);
  if (write(f, "400", 3) != 3) return perror("pid_max"), 1;
  close(f);
  // numbers below 300 are not handed out a second time, so go past them first
  pid_t p;
  do finish(p = start()); while (p < 319);
  demo();
}
