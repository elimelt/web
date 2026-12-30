#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
  char line[256], *arg[256], *w;
  int n = 0, pid;
  int p[2];
  for (;;) {
    write(1, "% ", 2);
    if (!fgets(line, 256, stdin)) return 0;
    if (strncmp(line, "cd ", 3) == 0) {
      line[strlen(line) - 1] = 0;
      chdir(line + 3);
      continue;
    }
    pid = fork();
    if (pid == 0) {
      for (w = strtok(line, " \n"); w;
           w = strtok(0, " \n")) {
        if (*w == '>') {
          close(1);
          creat(w + 1, 0644);
          continue;
        }
        if (*w == '<') {
          close(0);
          open(w + 1, O_RDONLY);
          continue;
        }
        if (*w == '&') continue;
        if (*w == '|') {
          pipe(p);
          if (fork() == 0) {
            close(1); dup(p[1]);
            close(p[0]); close(p[1]);
            break;
          }
          close(0); dup(p[0]);
          close(p[0]); close(p[1]);
          n = 0;
          continue;
        }
        arg[n++] = w;
      }
      if (n == 0) _exit(0);
      arg[n] = 0;
      execvp(arg[0], arg);
      perror(arg[0]);
      _exit(127);
    }
    if (strchr(line, '&')) continue;
    while (wait(0) != pid) ;
  }
}
