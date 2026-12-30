// The same pipeline with fewer closes, two ways.
//   ./pipeline_fewer order|flag|none  ls|yes
// order: the shell closes its write end before the second fork, as dash does,
//        and the second program has no close at all.
// flag:  the pipe is made close-on-exec, and neither child has a close.
// none:  neither, for comparison: nobody but the shell closes anything.
#define _GNU_SOURCE
#include <fcntl.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

int main(int argc, char **argv) {
  if (argc != 3) return 2;
  int order = !strcmp(argv[1], "order"), flag = !strcmp(argv[1], "flag");
  int yes = !strcmp(argv[2], "yes");
  int p[2];
  pipe2(p, flag ? O_CLOEXEC : 0);
  if (fork() == 0) {
    dup2(p[1], 1);
    if (order) close(p[0]);
    if (yes) execlp("yes", "yes", NULL);
    else execlp("ls", "ls", "dir", NULL);
    _exit(127);
  }
  if (order) close(p[1]);
  if (fork() == 0) {
    dup2(p[0], 0);
    if (yes) execlp("head", "head", "-n1", NULL);
    else execlp("wc", "wc", "-l", NULL);
    _exit(127);
  }
  close(p[0]);
  if (!order) close(p[1]);
  wait(NULL);
  wait(NULL);
}
