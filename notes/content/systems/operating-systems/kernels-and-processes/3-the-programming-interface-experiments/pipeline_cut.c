// The shell pipeline with every line after pipe() removable.
//   ./pipeline_cut MASK ls|yes   bit i set = line i was deleted
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
static unsigned cut;
#define L(i, stmt) do { if (!(cut >> (i) & 1)) { stmt; } } while (0)
int main(int argc, char **argv) {
  cut = strtoul(argv[1], NULL, 0);
  int yes = !strcmp(argv[2], "yes");
  int p[2];
  pipe(p);
  if (fork() == 0) {
    L(0, dup2(p[1], 1));
    L(1, close(p[0]));
    L(2, close(p[1]));
    if (yes) execlp("yes", "yes", NULL);
    else execlp("ls", "ls", "dir", NULL);
  }
  if (fork() == 0) {
    L(3, dup2(p[0], 0));
    L(4, close(p[0]));
    L(5, close(p[1]));
    if (yes) execlp("head", "head", "-n1", NULL);
    else execlp("wc", "wc", "-l", NULL);
  }
  L(6, close(p[0]));
  L(7, close(p[1]));
  L(8, wait(NULL));
  L(9, wait(NULL));
  return 0;
}
