// Prints where six things sit in this process's memory, then runs the same
// file again in the same process with exec and prints them once more.
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

int global = 42;
void handler(int sig) { (void)sig; }

// 1 if some mapping of this process contains the address
int mapped(unsigned long a) {
  FILE *f = fopen("/proc/self/maps", "r");
  char line[512];
  unsigned long from, to;
  int hit = 0;
  while (fgets(line, sizeof line, f))
    if (sscanf(line, "%lx-%lx", &from, &to) == 2)
      hit |= from <= a && a < to;
  fclose(f);
  return hit;
}

int main(int argc, char **argv) {
  int local = 7;
  struct sigaction now;
  sigaction(SIGUSR1, NULL, &now);
  printf("pid     %d\n", getpid());
  if (argc > 1) {
    unsigned long old = strtoul(argv[1], NULL, 16);
    printf("on USR1 %s\n", now.sa_handler == SIG_DFL ? "default" : "handler");
    printf("old     %#lx is %s\n", old, mapped(old) ? "mapped" : "not mapped");
  }
  printf("stack   %p\n", (void *)&local);
  printf("library %p\n", (void *)printf);
  printf("heap    %p\n", malloc(100));
  printf("data    %p\n", (void *)&global);
  printf("handler %p\n", (void *)handler);
  printf("main    %p\n", (void *)main);
  fflush(stdout);
  if (argc > 1) return 0;
  signal(SIGUSR1, handler);
  char old[32];
  snprintf(old, sizeof old, "%p", (void *)handler);
  execl("/proc/self/exe", argv[0], old, NULL);
}
