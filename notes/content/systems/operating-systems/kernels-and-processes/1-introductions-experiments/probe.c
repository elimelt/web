// Runs as the first program on each kernel and tries four things that a
// protected system should refuse or survive. Prints one line for each.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static void say(const char *what, const char *result) {
  printf("%-34s %s\n", what, result);
}

// In a child: become user 1000 if there is such a thing, then read the diary.
static void other_user(void) {
  say("become user 1000", setuid(1000) ? strerror(errno) : "ok");
  int fd = open("/diary", O_RDONLY);
  say("then open root's private file", fd < 0 ? strerror(errno) : "opened");
}

// In a child: store a byte at an address that belongs to the kernel.
static void stray_write(void) {
  *(volatile char *)0xffffffff81000000UL = 1;
}

static int in_child(void (*f)(void)) {
  int status;
  fflush(stdout);
  pid_t pid = fork();
  if (!pid) {
    f();
    fflush(stdout);
    _exit(0);
  }
  waitpid(pid, &status, 0);
  return status;
}

int main(void) {
  struct utsname u;
  uname(&u);
  printf("---- %s %s\n", u.release, u.machine);
  int fd = open("/diary", O_CREAT | O_WRONLY, 0600);
  fchmod(fd, 0600);
  write(fd, "private\n", 8);
  close(fd);

  in_child(other_user);
  int status = in_child(stray_write);
  say("write into the kernel's memory",
      WIFSIGNALED(status) ? strsignal(WTERMSIG(status)) : "written");

  // One processor, and a neighbour that never gives it back.
  pid_t loop = fork();
  if (!loop)
    for (;;) __asm__ volatile("");
  struct timespec nap = {0, 200000000};
  nanosleep(&nap, NULL);
  say("run beside an endless loop", "still running");
  kill(loop, SIGKILL);

  printf("----\n");
  fflush(stdout);
  sync();
  reboot(RB_AUTOBOOT);
  return 0;
}
