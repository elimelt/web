// ls dir | wc -l, without error checks.
//   gcc -o pipeline pipeline.c && ./pipeline
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
  int p[2];
  pipe(p);  // p[0] is for reading, p[1] for writing

  if (fork() == 0) {
    dup2(p[1], 1);  // standard output
    close(p[0]);
    close(p[1]);
    execlp("ls", "ls", "dir", NULL);
    _exit(127);  // only if exec failed
  }
  if (fork() == 0) {
    dup2(p[0], 0);  // standard input
    close(p[0]);
    close(p[1]);
    execlp("wc", "wc", "-l", NULL);
    _exit(127);
  }
  close(p[0]);
  close(p[1]);
  wait(NULL);
  wait(NULL);
}
